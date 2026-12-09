import fs from "fs";
import path from "path";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { getGlobalPrefix } from "../../service.js";
import { getContent } from "../../../utils/format-util.js";
import { sendMessageComplete, sendMessageFailed, sendMessageProcessingRequest, sendMessageQuery, sendMessageStateQuote } from "../../chat-zalo/chat-style/chat-style.js";
import { nameServer } from "../../../database/index.js";

const API_KEYS_PATH = path.join(process.cwd(), "assets", "web-config", "api-keys.json");

function loadGeminiApiKey() {
  try {
    if (fs.existsSync(API_KEYS_PATH)) {
      const data = JSON.parse(fs.readFileSync(API_KEYS_PATH, "utf8"));
      if (data?.geminiApiKey && String(data.geminiApiKey).trim()) {
        return String(data.geminiApiKey).trim();
      }
    }
  } catch {}
  return (process.env.GEMINI_API_KEY || "").trim();
}

const chatSessions = new Map();

let geminiModel = null;
let loadedKey = "";

export function resetGeminiModel() {
  geminiModel = null;
  loadedKey = "";
  chatSessions.clear();
}

export function initGeminiModel() {
  const apiKey = loadGeminiApiKey();
  if (!apiKey) {
    throw new Error("NO_GEMINI_KEY");
  }
  if (geminiModel && loadedKey === apiKey) return;

  const genAI = new GoogleGenerativeAI(apiKey);
  loadedKey = apiKey;
  chatSessions.clear();

  const systemInstruction = `Bạn là trợ lý AI thông minh hỗ trợ người dùng trên Zalo.
Trả lời chính xác, ngắn gọn, tự nhiên bằng tiếng Việt, có thể dùng emoji phù hợp.`;

  geminiModel = genAI.getGenerativeModel({
    model: "gemini-2.0-flash",
    generationConfig: {
      temperature: 0.8,
      topK: 40,
      topP: 0.9,
    },
    systemInstruction: systemInstruction
  });
}

const requestQueue = [];
let isProcessing = false;
const DELAY_THINKING = 0;
const DELAY_BETWEEN_REQUESTS = 3000;

async function processQueue() {
  if (isProcessing || requestQueue.length === 0) return;

  isProcessing = true;

  while (requestQueue.length > 0) {
    const { api, message, question, userId, resolve, reject } = requestQueue.shift();

    if (DELAY_THINKING > 0) {
      await sendMessageProcessingRequest(api, message, {
        caption: "Chờ suy nghĩ xíu..."
      }, DELAY_THINKING);
      await new Promise(resolve => setTimeout(resolve, DELAY_THINKING));
    }

    try {
      initGeminiModel();
      const session = getChatSession(userId);
      session.lastInteraction = Date.now();

      session.history.push({
        role: "user",
        content: question
      });

      if (session.history.length > 20) {
        session.history = session.history.slice(-20);
      }

      const result = await session.chat.sendMessage(question);
      const response = result.response.text();

      session.history.push({
        role: "assistant",
        content: response
      });

      cleanupOldSessions();

      resolve(response);
    } catch (error) {
      reject(error);
    }

    await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_REQUESTS));
  }

  isProcessing = false;
}

function getChatSession(userId) {
  if (!chatSessions.has(userId)) {
    const chat = geminiModel.startChat({
      history: [],
      generationConfig: {
        temperature: 0.9,
        topK: 40,
        topP: 0.8,
      }
    });
    chatSessions.set(userId, {
      chat,
      history: [],
      lastInteraction: Date.now()
    });
  }
  return chatSessions.get(userId);
}

function cleanupOldSessions() {
  const MAX_IDLE_TIME = 30 * 60 * 1000;
  const now = Date.now();

  for (const [userId, session] of chatSessions.entries()) {
    if (now - session.lastInteraction > MAX_IDLE_TIME) {
      chatSessions.delete(userId);
    }
  }
}

export async function callGeminiAPI(api, message, question, userId) {
  return new Promise((resolve, reject) => {
    requestQueue.push({ api, message, question, userId, resolve, reject });
    processQueue();
  });
}

export async function askGeminiCommand(api, message, aliasCommand) {
  const content = getContent(message);
  const userId = message.data.uidFrom;
  const senderName = message.data.dName;
  const prefix = getGlobalPrefix();

  const question = content.replace(`${prefix}${aliasCommand}`, "").trim();
  if (question === "") {
    await sendMessageQuery(api, message, "Vui lòng nhập câu hỏi cần giải đáp! 🤔");
    return;
  }

  if (question.toLowerCase() === "reset") {
    chatSessions.delete(userId);
    await sendMessageComplete(api, message, "Đã xóa lịch sử cuộc trò chuyện của bạn! 🔄", false);
    return;
  }

  try {
    const replyText = await callGeminiAPI(api, message, senderName + ": " + question, userId);

    if (replyText === null) {
      replyText = "Xin lỗi, hiện tại tôi Không thể trả lời câu hỏi này. Bạn vui lòng thử lại sau nhé! 🙏";
    }

    // Hiển thị số tin nhắn trong lịch sử
    // const session = getChatSession(userId);
    // const historyCount = session.history.length;
    // replyText += `\n\n[Tin nhắn: ${historyCount}/20]`;

    await sendMessageStateQuote(api, message, replyText, true, 1800000, false);
  } catch (error) {
    console.error("Lỗi khi xử lý yêu cầu Gemini:", error);
    if (error?.message === "NO_GEMINI_KEY") {
      await sendMessageFailed(
        api,
        message,
        "Chưa cấu hình Gemini API Key! Hãy vào Web Panel → Cài đặt IP / Port để dán Gemini API Key (miễn phí tại aistudio.google.com/apikey).",
        true
      );
      return;
    }
    await sendMessageFailed(api, message, `Lỗi Gemini: ${error?.message || "Vui lòng thử lại sau."}`, true);
  }
}

export async function viewChatHistory(api, message) {
  const userId = message.senderID;
  const session = chatSessions.get(userId);

  if (!session || session.history.length === 0) {
    await sendMessageComplete(api, message, "Bạn chưa có lịch sử trò chuyện nào! 📝", false);
    return;
  }

  const history = session.history.map((msg, index) => {
    const role = msg.role === "user" ? "Bạn" : nameServer;
    return `${index + 1}. ${role}: ${msg.content}`;
  }).join("\n\n");

  await sendMessageComplete(api, message, `Lịch sử trò chuyện của bạn:\n\n${history}`, false);
}