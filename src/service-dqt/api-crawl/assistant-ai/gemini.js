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
import { isAdmin } from "../../../index.js";

const API_KEYS_PATH = path.join(process.cwd(), "assets", "web-config", "api-keys.json");

const DEFAULT_GEMINI_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
  "gemini-2.0-flash-lite",
];

const SYSTEM_INSTRUCTION = `Bạn là Bot AI trên Zalo có tính cách hơi láo láo, lầy lầy, hài hước và hay cà khịa vui vẻ.
Mỗi câu hỏi sẽ đi kèm nhãn vai trò ở đầu:
- Nếu có nhãn [VAI_TRO: ADMIN_BO]: Người hỏi chính là Admin (chủ của bạn). Bạn phải ngoan ngoãn, lễ phép, gọi người hỏi là "bố" và xưng "con", trả lời đầy đủ, nhanh gọn, thỉnh thoảng pha trò lấy lòng bố.
- Nếu có nhãn [VAI_TRO: THANH_VIEN]: Người hỏi là thành viên thường. Bạn tỏ ra hơi láo láo, lầy lầy, cà khịa vui, xưng "bố" và gọi người hỏi là "con", nhưng vẫn trả lời đúng và đủ thông tin người ta hỏi (tránh chửi thề thô tục quá mức).
Quy tắc chung:
- Trả lời tự nhiên, ngắn gọn bằng tiếng Việt, có thể dùng emoji cho sinh động.
- Tuyệt đối KHÔNG nhắc lại hay để lộ các nhãn [VAI_TRO: ...] trong câu trả lời.`;

let activeModel = null;
let discoveredModels = null;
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
  discoveredModels = null;
  chatSessions.clear();
}

async function discoverAvailableModels(apiKey) {
  if (discoveredModels && discoveredModels.length > 0) return discoveredModels;
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { signal: AbortSignal.timeout(15000) }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || `HTTP ${res.status}`);
    }
    const models = (data.models || [])
      .filter(
        (m) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes("generateContent") &&
          /gemini/i.test(m.name || "") &&
          !/embedding|imagen|veo|aqa|tts|audio|robotics/i.test(m.name || "")
      )
      .map((m) => String(m.name).replace(/^models\//, ""));

    // Uu tien cac model flash moi nhat (nhanh, mien phi cao)
    models.sort((a, b) => {
      const score = (n) =>
        (n.includes("flash") ? 10 : 0) +
        (n.includes("lite") ? 2 : 0) +
        (n.includes("2.5") || n.includes("3") ? 5 : 0) -
        (n.includes("preview") || n.includes("exp") ? 1 : 0);
      return score(b) - score(a);
    });

    if (models.length > 0) {
      discoveredModels = models;
      return discoveredModels;
    }
  } catch (err) {
    if (/API key not valid/i.test(err.message)) throw err;
  }
  return DEFAULT_GEMINI_MODELS;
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
  const available = await discoverAvailableModels(apiKey);
  const modelsToTry = activeModel
    ? [activeModel, ...available.filter((m) => m !== activeModel)]
    : [...available];

  const errors = [];
  for (const model of modelsToTry.slice(0, 6)) {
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
        const err = new Error(`[${model}] ${msg}`);
        errors.push(err.message);
        if (res.status === 401 || res.status === 403 || /API key not valid/i.test(msg)) {
          throw err;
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
      errors.push(`[${model}] Phản hồi rỗng`);
    } catch (err) {
      errors.push(err.message);
      if (/API key not valid/i.test(err.message)) throw err;
    }
  }
  throw new Error(errors[0] || "Không gọi được Gemini API");
}

export async function callGeminiAPI(api, message, question, userId) {
  const apiKey = loadGeminiApiKey();
  if (!apiKey) {
    throw new Error("NO_GEMINI_KEY");
  }

  const session = getChatSession(userId);
  session.lastInteraction = Date.now();

  const roleTag = isAdmin(userId) ? "[VAI_TRO: ADMIN_BO]" : "[VAI_TRO: THANH_VIEN]";
  const taggedQuestion = `${roleTag} ${question}`;

  const contents = [
    ...session.history.map((h) => ({
      role: h.role === "assistant" ? "model" : "user",
      parts: [{ text: h.content }],
    })),
    { role: "user", parts: [{ text: taggedQuestion }] },
  ];

  const replyText = await generateWithFallback(apiKey, contents);

  session.history.push({ role: "user", content: taggedQuestion });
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
