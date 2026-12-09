import fs from "fs";
import path from "path";
import { getGlobalPrefix } from "../../service.js";
import { getContent } from "../../../utils/format-util.js";
import {
  sendMessageComplete,
  sendMessageFailed,
  sendMessageQuery,
  sendMessageStateQuote,
} from "../../chat-zalo/chat-style/chat-style.js";
import { nameServer } from "../../../database/index.js";

const API_KEYS_PATH = path.join(process.cwd(), "assets", "web-config", "api-keys.json");

const GEMINI_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
  "gemini-2.0-flash-lite",
  "gemini-1.5-flash",
];

const SYSTEM_INSTRUCTION = `Bạn là trợ lý AI thân thiện và thông minh trên Zalo.
Trả lời ngắn gọn, tự nhiên, chính xác bằng tiếng Việt, có thể dùng emoji phù hợp.`;

let activeModel = null;
const chatSessions = new Map();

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

export function resetGeminiModel() {
  activeModel = null;
  chatSessions.clear();
}

export function initGeminiModel() {
  const apiKey = loadGeminiApiKey();
  if (!apiKey) {
    throw new Error("NO_GEMINI_KEY");
  }
}

function getChatSession(userId) {
  const key = String(userId || "default");
  if (!chatSessions.has(key)) {
    chatSessions.set(key, {
      history: [],
      lastInteraction: Date.now(),
    });
  }
  return chatSessions.get(key);
}

function cleanupOldSessions() {
  const MAX_IDLE_TIME = 30 * 60 * 1000;
  const now = Date.now();
  for (const [uid, session] of chatSessions.entries()) {
    if (now - session.lastInteraction > MAX_IDLE_TIME) {
      chatSessions.delete(uid);
    }
  }
}

async function generateWithFallback(apiKey, contents) {
  const modelsToTry = activeModel
    ? [activeModel, ...GEMINI_MODELS.filter((m) => m !== activeModel)]
    : [...GEMINI_MODELS];

  let lastError = null;
  for (const model of modelsToTry) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(25000),
        body: JSON.stringify({
          system_instruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
          contents,
          generationConfig: {
            temperature: 0.8,
            topK: 40,
            topP: 0.9,
          },
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data?.error?.message || `HTTP ${res.status}`;
        lastError = new Error(`[${model}] ${msg}`);
        // Neu sai API key (400/401/403) thi khong can thu cac model khac
        if (res.status === 401 || res.status === 403 || /API key not valid/i.test(msg)) {
          throw lastError;
        }
        continue;
      }

      const text =
        data?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || "")
          .join("")
          .trim() || "";
      if (text) {
        activeModel = model;
        return text;
      }
      lastError = new Error(`[${model}] Phản hồi rỗng`);
    } catch (err) {
      lastError = err;
      if (/API key not valid/i.test(err.message)) throw err;
    }
  }
  throw lastError || new Error("Không gọi được Gemini API");
}

export async function callGeminiAPI(api, message, question, userId) {
  const apiKey = loadGeminiApiKey();
  if (!apiKey) {
    throw new Error("NO_GEMINI_KEY");
  }

  const session = getChatSession(userId);
  session.lastInteraction = Date.now();

  const contents = [
    ...session.history.map((h) => ({
      role: h.role === "assistant" ? "model" : "user",
      parts: [{ text: h.content }],
    })),
    { role: "user", parts: [{ text: question }] },
  ];

  const replyText = await generateWithFallback(apiKey, contents);

  session.history.push({ role: "user", content: question });
  session.history.push({ role: "assistant", content: replyText });
  if (session.history.length > 20) {
    session.history = session.history.slice(-20);
  }
  cleanupOldSessions();

  return replyText;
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
    chatSessions.delete(String(userId));
    await sendMessageComplete(api, message, "Đã xóa lịch sử cuộc trò chuyện của bạn! 🔄", false);
    return;
  }

  try {
    const replyText = await callGeminiAPI(api, message, `${senderName}: ${question}`, userId);
    await sendMessageStateQuote(api, message, replyText, true, 1800000, false);
  } catch (error) {
    console.error("Lỗi khi xử lý yêu cầu Gemini:", error.message);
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
  const userId = String(message.data?.uidFrom || message.senderID || "");
  const session = chatSessions.get(userId);

  if (!session || session.history.length === 0) {
    await sendMessageComplete(api, message, "Bạn chưa có lịch sử trò chuyện nào! 📝", false);
    return;
  }

  const history = session.history
    .map((msg, index) => {
      const role = msg.role === "user" ? "Bạn" : nameServer || "Bot";
      return `${index + 1}. ${role}: ${msg.content}`;
    })
    .join("\n\n");

  await sendMessageComplete(api, message, `Lịch sử trò chuyện của bạn:\n\n${history}`, false);
}
