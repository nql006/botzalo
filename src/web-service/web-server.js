import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import path from "path";
import os from "os";
import crypto from "crypto";
import { execFile } from "child_process";
import { promisify } from "util";
import { fileURLToPath } from "url";

const execFileAsync = promisify(execFile);

const PRESERVED_VPS_FILES = [
  "assets/config.json",
  "assets/data/list_admin.json",
  "assets/data/group_settings.json",
  "assets/web-config/panel-config.json",
  "assets/web-config/web-config.json",
];

function backupVpsFiles() {
  const backups = [];
  for (const rel of PRESERVED_VPS_FILES) {
    const abs = path.join(process.cwd(), rel);
    if (fsSync.existsSync(abs)) {
      backups.push({ abs, content: fsSync.readFileSync(abs) });
    }
  }
  return backups;
}

function restoreVpsFiles(backups) {
  for (const item of backups) {
    fsSync.mkdirSync(path.dirname(item.abs), { recursive: true });
    fsSync.writeFileSync(item.abs, item.content);
  }
}

async function runGit(args) {
  const { stdout, stderr } = await execFileAsync("git", args, {
    cwd: process.cwd(),
    timeout: 60000,
    windowsHide: true,
  });
  return `${stdout || ""}${stderr || ""}`.trim();
}
import multer from "multer";
import chalk from "chalk";
import fs from "fs/promises";
import fsSync from "fs";
import { getDataAllGroup } from "../service-dqt/info-service/group-info.js";
import {
  readGroupSettings,
  readWebConfig,
  writeWebConfig,
  readCommandConfig,
  writeCommandConfig,
} from "../utils/io-json.js";
import { MessageType } from "../api-zalo/models/Message.js";
import { sendBulkMessage, stopBulkMessage, isBulkRunning } from "./bulk-message.js";
import { changeStatusConfig } from "./change-status-config.js";
import { runSendTaskNow } from "../service-dqt/scheduler/scheduler.js";
import {
  getAllowedLinkDomains,
  setAllowedLinkDomains,
  getAntiLinkOptions,
  setAntiLinkOptions,
} from "../service-dqt/anti-service/anti-link.js";
import { getAntiSpamConfig, setAntiSpamConfig } from "../service-dqt/anti-service/anti-spam.js";
import { getAntiAdsConfig, setAntiAdsConfig } from "../service-dqt/anti-service/anti-ads.js";
import { getBadWordsList, setBadWordsList } from "../service-dqt/anti-service/anti-badword.js";
import { getNotifyOptions, setNotifyOptions } from "../service-dqt/anti-service/index.js";
import { resetGeminiModel } from "../service-dqt/api-crawl/assistant-ai/gemini.js";
import { admins, getBotId, getCommandConfig, reloadCommandConfig } from "../index.js";
import { getGlobalPrefix, setGlobalPrefix } from "../service-dqt/service.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PANEL_CONFIG_PATH = path.join(process.cwd(), "assets", "web-config", "panel-config.json");
const ADMIN_LIST_PATH = path.join(process.cwd(), "assets", "data", "list_admin.json");
const INBOX_HISTORY_PATH = path.join(process.cwd(), "assets", "web-config", "inbox-history.json");

const inboxStore = new Map();

function loadInboxStore() {
  try {
    if (fsSync.existsSync(INBOX_HISTORY_PATH)) {
      const raw = JSON.parse(fsSync.readFileSync(INBOX_HISTORY_PATH, "utf8"));
      for (const [tid, conv] of Object.entries(raw || {})) {
        inboxStore.set(String(tid), conv);
      }
    }
  } catch {}
}

let inboxSaveTimer = null;
function scheduleSaveInbox() {
  clearTimeout(inboxSaveTimer);
  inboxSaveTimer = setTimeout(() => {
    try {
      const obj = {};
      for (const [k, v] of inboxStore.entries()) obj[k] = v;
      fsSync.mkdirSync(path.dirname(INBOX_HISTORY_PATH), { recursive: true });
      fsSync.writeFileSync(INBOX_HISTORY_PATH, JSON.stringify(obj, null, 2), "utf8");
    } catch {}
  }, 500);
}

loadInboxStore();

export function recordInboxMessage({ threadId, senderId, senderName, avatar, content, isSelf = false, timestamp = Date.now() }) {
  if (!threadId) return;
  const tid = String(threadId);
  const textContent =
    typeof content === "string"
      ? content
      : content?.title || content?.href || (content?.catId ? "[Sticker]" : "[Media/Tệp]");

  let conv = inboxStore.get(tid);
  if (!conv) {
    conv = {
      threadId: tid,
      name: (!isSelf && senderName) ? senderName : tid,
      avatar: (!isSelf && avatar) ? avatar : "",
      lastMessage: textContent,
      lastTime: timestamp,
      unread: 0,
      messages: [],
    };
    inboxStore.set(tid, conv);
  }

  if (!isSelf) {
    if (senderName) conv.name = senderName;
    if (avatar) conv.avatar = avatar;
    conv.unread = (conv.unread || 0) + 1;
  }
  conv.lastMessage = textContent;
  conv.lastTime = timestamp;

  const msgItem = {
    id: `${timestamp}_${Math.random().toString(36).slice(2, 7)}`,
    senderId: String(senderId || ""),
    senderName: senderName || (isSelf ? "Bot" : conv.name),
    content: textContent,
    isSelf: Boolean(isSelf),
    timestamp,
  };
  conv.messages.push(msgItem);
  if (conv.messages.length > 80) {
    conv.messages = conv.messages.slice(-80);
  }

  // Gioi han toi da 150 cuoc tro chuyen gan nhat
  if (inboxStore.size > 150) {
    const oldestKey = [...inboxStore.entries()].sort((a, b) => a[1].lastTime - b[1].lastTime)[0]?.[0];
    if (oldestKey) inboxStore.delete(oldestKey);
  }

  scheduleSaveInbox();

  if (io) {
    io.emit("inboxMessage", {
      threadId: tid,
      conversation: {
        threadId: conv.threadId,
        name: conv.name,
        avatar: conv.avatar,
        lastMessage: conv.lastMessage,
        lastTime: conv.lastTime,
        unread: conv.unread,
      },
      message: msgItem,
    });
  }
}

const DEFAULT_PANEL_CONFIG = {
  host: "0.0.0.0",
  port: 3300,
  username: "admin",
  password: "nql123456",
  autoReplyPrivate: {
    enabled: false,
    sendBusinessCard: true,
    message: "Xin chào {name}! Nếu bạn cần hỗ trợ, vui lòng liên hệ Admin qua danh thiếp bên dưới:",
  },
};

export function getAutoReplyPrivateConfig() {
  const cfg = loadPanelConfig();
  return {
    ...DEFAULT_PANEL_CONFIG.autoReplyPrivate,
    ...(cfg.autoReplyPrivate || {}),
  };
}

export async function setAutoReplyPrivateConfig(patch) {
  const cfg = loadPanelConfig();
  const current = {
    ...DEFAULT_PANEL_CONFIG.autoReplyPrivate,
    ...(cfg.autoReplyPrivate || {}),
  };
  cfg.autoReplyPrivate = {
    enabled: patch?.enabled !== undefined ? Boolean(patch.enabled) : current.enabled,
    sendBusinessCard:
      patch?.sendBusinessCard !== undefined ? Boolean(patch.sendBusinessCard) : current.sendBusinessCard,
    message:
      typeof patch?.message === "string" && patch.message.trim()
        ? patch.message.trim()
        : current.message,
  };
  await savePanelConfig(cfg);
  return cfg.autoReplyPrivate;
}

function loadPanelConfig() {
  try {
    if (fsSync.existsSync(PANEL_CONFIG_PATH)) {
      const raw = JSON.parse(fsSync.readFileSync(PANEL_CONFIG_PATH, "utf8"));
      return { ...DEFAULT_PANEL_CONFIG, ...raw };
    }
  } catch {}
  try {
    fsSync.mkdirSync(path.dirname(PANEL_CONFIG_PATH), { recursive: true });
    fsSync.writeFileSync(PANEL_CONFIG_PATH, JSON.stringify(DEFAULT_PANEL_CONFIG, null, 2), "utf8");
  } catch {}
  return { ...DEFAULT_PANEL_CONFIG };
}

async function savePanelConfig(cfg) {
  await fs.mkdir(path.dirname(PANEL_CONFIG_PATH), { recursive: true });
  await fs.writeFile(PANEL_CONFIG_PATH, JSON.stringify(cfg, null, 2), "utf8");
}

const TOKEN_SECRET = crypto.randomBytes(32).toString("hex");
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

function createSessionToken(username) {
  const payload = Buffer.from(
    JSON.stringify({ u: username, exp: Date.now() + TOKEN_TTL_MS })
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", TOKEN_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac("sha256", TOKEN_SECRET).update(payload).digest("base64url");
  if (sig !== expected) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function extractTokenFromReq(req) {
  const auth = req.headers.authorization || "";
  if (auth.startsWith("Bearer ")) return auth.slice(7).trim();
  if (req.headers["x-panel-token"]) return String(req.headers["x-panel-token"]);
  return null;
}

function getLocalIPv4Addresses() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === "IPv4" && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, path.join(__dirname, "../../assets/resources/"));
  },
  filename: function (req, file, cb) {
    const safeName = `${Date.now()}_${path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    cb(null, safeName);
  },
});

const upload = multer({ storage });

let io;
let connectedClients = new Map();
let cachedFriends = null;
let lastFriendsFetchTime = 0;
const CACHE_DURATION = 15000;

let cachedGroups = null;
let lastGroupsFetchTime = 0;
const GROUPS_CACHE_DURATION = 15000;

export async function startWebServer(api) {
  let panelConfig = loadPanelConfig();
  const app = express();
  const httpServer = createServer(app);
  io = new Server(httpServer, {
    cors: { origin: "*", methods: ["GET", "POST"] },
  });
  let filePaths = [];

  app.use(express.json({ limit: "5mb" }));
  app.use(express.static(path.join(__dirname, "../../public")));

  const requireAuth = (req, res, next) => {
    const token = extractTokenFromReq(req);
    const session = verifySessionToken(token);
    if (!session) {
      return res.status(401).json({ ok: false, error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." });
    }
    req.user = session.u;
    next();
  };

  // --- Auth ---
  app.post("/api/login", (req, res) => {
    panelConfig = loadPanelConfig();
    const { username, password } = req.body || {};
    if (username === panelConfig.username && password === panelConfig.password) {
      const token = createSessionToken(username);
      return res.json({ ok: true, token, username });
    }
    return res.status(401).json({ ok: false, error: "Sai tài khoản hoặc mật khẩu!" });
  });

  app.get("/api/verify", requireAuth, (req, res) => {
    res.json({ ok: true, username: req.user });
  });

  // --- System Stats ---
  app.get("/api/system-stats", requireAuth, (req, res) => {
    const mem = process.memoryUsage();
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    res.json({
      ok: true,
      botUid: String(getBotId()),
      prefix: getGlobalPrefix(),
      uptimeSec: Math.floor(process.uptime()),
      nodeVersion: process.version,
      platform: `${os.type()} ${os.release()}`,
      ramBotMB: Number((mem.rss / 1048576).toFixed(1)),
      ramTotalGB: Number((totalMem / 1073741824).toFixed(2)),
      ramUsedPercent: Number((((totalMem - freeMem) / totalMem) * 100).toFixed(1)),
      cpuCores: os.cpus().length,
      groupCount: cachedGroups ? cachedGroups.length : 0,
      friendCount: cachedFriends ? cachedFriends.length : 0,
      connectedClients: connectedClients.size,
      panelHost: panelConfig.host,
      panelPort: panelConfig.port,
      ips: getLocalIPv4Addresses(),
    });
  });

  // --- Admin Manager ---
  app.get("/api/admins", requireAuth, async (req, res) => {
    try {
      const list = JSON.parse(await fs.readFile(ADMIN_LIST_PATH, "utf8"));
      res.json({ ok: true, admins: list });
    } catch {
      res.json({ ok: true, admins: [...admins] });
    }
  });

  app.post("/api/admins/add", requireAuth, async (req, res) => {
    try {
      let { value } = req.body || {};
      value = String(value || "").trim();
      if (!value) return res.status(400).json({ ok: false, error: "Vui lòng nhập UID hoặc SĐT Zalo." });

      let uid = value;
      let displayName = "";
      // Nếu là SĐT (9-11 chữ số, bắt đầu bằng 0 hoặc 84) -> tra UID qua Zalo API
      if (/^(0\d{9}|84\d{9})$/.test(value)) {
        const user = await api.findUser(value);
        uid = user?.uid || user?.userId || user?.id;
        displayName = user?.display_name || user?.zalo_name || "";
        if (!uid) {
          return res.status(404).json({ ok: false, error: `Không tìm thấy tài khoản Zalo cho SĐT ${value}.` });
        }
      }

      uid = String(uid);
      let list = [];
      try {
        list = JSON.parse(await fs.readFile(ADMIN_LIST_PATH, "utf8"));
      } catch {}
      if (!list.includes(uid)) {
        list.push(uid);
        await fs.writeFile(ADMIN_LIST_PATH, JSON.stringify(list, null, 2), "utf8");
        if (!admins.includes(uid)) admins.push(uid);
      }
      res.json({ ok: true, admins: list, addedUid: uid, displayName });
    } catch (error) {
      res.status(500).json({ ok: false, error: error.message });
    }
  });

  app.post("/api/admins/remove", requireAuth, async (req, res) => {
    try {
      const uid = String(req.body?.uid || "").trim();
      let list = [];
      try {
        list = JSON.parse(await fs.readFile(ADMIN_LIST_PATH, "utf8"));
      } catch {}
      list = list.filter((id) => String(id) !== uid);
      await fs.writeFile(ADMIN_LIST_PATH, JSON.stringify(list, null, 2), "utf8");
      const idx = admins.indexOf(uid);
      if (idx !== -1) admins.splice(idx, 1);
      res.json({ ok: true, admins: list });
    } catch (error) {
      res.status(500).json({ ok: false, error: error.message });
    }
  });

  // --- Commands & Prefix ---
  app.get("/api/commands", requireAuth, (req, res) => {
    const cfg = getCommandConfig();
    res.json({ ok: true, prefix: getGlobalPrefix(), commands: cfg?.commands || [] });
  });

  app.post("/api/commands/toggle", requireAuth, (req, res) => {
    try {
      const { name, active } = req.body || {};
      const cfg = readCommandConfig();
      const target = (cfg.commands || []).find((c) => c.name === name);
      if (!target) return res.status(404).json({ ok: false, error: "Không tìm thấy lệnh." });
      target.active = Boolean(active);
      writeCommandConfig(cfg);
      reloadCommandConfig();
      res.json({ ok: true, name, active: target.active });
    } catch (error) {
      res.status(500).json({ ok: false, error: error.message });
    }
  });

  app.post("/api/prefix", requireAuth, (req, res) => {
    try {
      const newPrefix = String(req.body?.prefix || "").trim();
      if (!newPrefix || newPrefix.length > 5) {
        return res.status(400).json({ ok: false, error: "Prefix không hợp lệ (1-5 ký tự)." });
      }
      const cfg = readCommandConfig();
      cfg.prefix = newPrefix;
      writeCommandConfig(cfg);
      reloadCommandConfig();
      setGlobalPrefix(newPrefix);
      res.json({ ok: true, prefix: newPrefix });
    } catch (error) {
      res.status(500).json({ ok: false, error: error.message });
    }
  });

  // --- Panel Settings & Bot Control ---
  app.get("/api/panel-settings", requireAuth, (req, res) => {
    panelConfig = loadPanelConfig();
    res.json({
      ok: true,
      host: panelConfig.host,
      port: panelConfig.port,
      username: panelConfig.username,
    });
  });

  app.post("/api/panel-settings", requireAuth, async (req, res) => {
    try {
      const { host, port, username, password } = req.body || {};
      panelConfig = loadPanelConfig();
      if (host) panelConfig.host = String(host).trim();
      if (port && Number(port) >= 1024 && Number(port) <= 65535) panelConfig.port = Number(port);
      if (username && String(username).trim()) panelConfig.username = String(username).trim();
      if (password && String(password).trim()) panelConfig.password = String(password).trim();
      await savePanelConfig(panelConfig);
      res.json({
        ok: true,
        message: "Đã lưu cấu hình Panel! Nếu đổi Port/Host, hãy khởi động lại bot để áp dụng.",
      });
    } catch (error) {
      res.status(500).json({ ok: false, error: error.message });
    }
  });

  app.post("/api/bot/restart", requireAuth, (req, res) => {
    res.json({ ok: true, message: "Đang khởi động lại bot..." });
    setTimeout(() => process.exit(0), 600);
  });

  app.post("/api/sendtask/run-now", requireAuth, async (req, res) => {
    try {
      const type = String(req.body?.type || "default").trim();
      const result = await runSendTaskNow(api, type);
      res.json({ ok: true, ...result });
    } catch (error) {
      res.status(500).json({ ok: false, error: error?.message || String(error) });
    }
  });

  // --- API Keys (Gemini...) luu rieng tren VPS, khong push len Git ---
  const API_KEYS_PATH = path.join(process.cwd(), "assets", "web-config", "api-keys.json");

  app.get("/api/keys", requireAuth, (req, res) => {
    try {
      let data = {};
      if (fsSync.existsSync(API_KEYS_PATH)) {
        data = JSON.parse(fsSync.readFileSync(API_KEYS_PATH, "utf8"));
      }
      const hasGemini = Boolean(data.geminiApiKey || process.env.GEMINI_API_KEY);
      res.json({ ok: true, hasGeminiKey: hasGemini });
    } catch {
      res.json({ ok: true, hasGeminiKey: false });
    }
  });

  app.post("/api/keys", requireAuth, async (req, res) => {
    try {
      let data = {};
      if (fsSync.existsSync(API_KEYS_PATH)) {
        data = JSON.parse(await fs.readFile(API_KEYS_PATH, "utf8"));
      }
      if (typeof req.body?.geminiApiKey === "string") {
        data.geminiApiKey = req.body.geminiApiKey.trim();
      }
      await fs.mkdir(path.dirname(API_KEYS_PATH), { recursive: true });
      await fs.writeFile(API_KEYS_PATH, JSON.stringify(data, null, 2), "utf8");
      resetGeminiModel();
      res.json({ ok: true, message: "Đã lưu Gemini API Key! Lệnh !gemini có thể dùng ngay lập tức." });
    } catch (error) {
      res.status(500).json({ ok: false, error: error.message });
    }
  });

  // --- Tong hop cau hinh bao ve (Anti-Spam, Anti-Link, Anti-Ads, BadWords) ---
  app.get("/api/anti-settings", requireAuth, (req, res) => {
    res.json({
      ok: true,
      antiSpam: getAntiSpamConfig(),
      antiLink: {
        domains: getAllowedLinkDomains(),
        options: getAntiLinkOptions(),
      },
      antiAds: getAntiAdsConfig(),
      badWords: getBadWordsList(),
      notifyOptions: getNotifyOptions(),
    });
  });

  app.post("/api/anti-settings/notify", requireAuth, async (req, res) => {
    try {
      const saved = await setNotifyOptions(req.body || {});
      res.json({ ok: true, notifyOptions: saved, message: "Đã lưu tùy chọn thông báo & cảnh cáo!" });
    } catch (error) {
      res.status(500).json({ ok: false, error: error.message });
    }
  });

  app.post("/api/anti-settings/spam", requireAuth, async (req, res) => {
    try {
      const saved = await setAntiSpamConfig(req.body || {});
      res.json({ ok: true, antiSpam: saved, message: "Đã lưu cấu hình Chống Spam!" });
    } catch (error) {
      res.status(500).json({ ok: false, error: error.message });
    }
  });

  app.post("/api/anti-settings/ads", requireAuth, async (req, res) => {
    try {
      const saved = await setAntiAdsConfig(req.body || {});
      res.json({ ok: true, antiAds: saved, message: "Đã lưu cấu hình Chống Quảng Cáo!" });
    } catch (error) {
      res.status(500).json({ ok: false, error: error.message });
    }
  });

  app.post("/api/anti-settings/badwords", requireAuth, async (req, res) => {
    try {
      const words = Array.isArray(req.body?.words) ? req.body.words : [];
      const saved = await setBadWordsList(words);
      res.json({ ok: true, badWords: saved, message: `Đã lưu ${saved.length} từ cấm!` });
    } catch (error) {
      res.status(500).json({ ok: false, error: error.message });
    }
  });

  // --- Anti-Link Allowed Domains & QR/Image Options ---
  app.get("/api/antilink/domains", requireAuth, (req, res) => {
    res.json({
      ok: true,
      domains: getAllowedLinkDomains(),
      options: getAntiLinkOptions(),
    });
  });

  // --- Hop thu / Tra loi tin nhan rieng voi Bot ---
  app.get("/api/inbox/auto-reply", requireAuth, (req, res) => {
    res.json({ ok: true, config: getAutoReplyPrivateConfig() });
  });

  app.post("/api/inbox/auto-reply", requireAuth, async (req, res) => {
    try {
      const saved = await setAutoReplyPrivateConfig(req.body || {});
      res.json({
        ok: true,
        config: saved,
        message: `Đã ${saved.enabled ? "BẬT" : "TẮT"} tự động trả lời tin nhắn riêng!`,
      });
    } catch (error) {
      res.status(500).json({ ok: false, error: error.message });
    }
  });

  app.get("/api/inbox/conversations", requireAuth, (req, res) => {
    const list = [...inboxStore.values()]
      .sort((a, b) => (b.lastTime || 0) - (a.lastTime || 0))
      .map((c) => ({
        threadId: c.threadId,
        name: c.name,
        avatar: c.avatar,
        lastMessage: c.lastMessage,
        lastTime: c.lastTime,
        unread: c.unread || 0,
      }));
    res.json({ ok: true, conversations: list });
  });

  app.get("/api/inbox/messages/:threadId", requireAuth, (req, res) => {
    const tid = String(req.params.threadId || "");
    const conv = inboxStore.get(tid);
    if (!conv) return res.json({ ok: true, messages: [], conversation: null });
    conv.unread = 0;
    scheduleSaveInbox();
    res.json({
      ok: true,
      conversation: {
        threadId: conv.threadId,
        name: conv.name,
        avatar: conv.avatar,
        lastMessage: conv.lastMessage,
        lastTime: conv.lastTime,
        unread: 0,
      },
      messages: conv.messages || [],
    });
  });

  app.post("/api/inbox/reply", requireAuth, async (req, res) => {
    try {
      const threadId = String(req.body?.threadId || "").trim();
      const message = String(req.body?.message || "").trim();
      const attachedFiles = [...filePaths];
      if (!threadId) return res.status(400).json({ ok: false, error: "Thiếu threadId người nhận." });
      if (!message && attachedFiles.length === 0) {
        return res.status(400).json({ ok: false, error: "Nhập nội dung tin nhắn hoặc chọn file đính kèm." });
      }
      filePaths = [];
      try {
        await api.sendMessage(
          { msg: message, attachments: attachedFiles, ttl: 0, linkOn: true },
          threadId,
          MessageType.DirectMessage
        );
      } catch (err) {
        if (attachedFiles.length === 0 && message && typeof api.sendPrivate === "function") {
          await api.sendPrivate(message, threadId, 0);
        } else {
          throw err;
        }
      } finally {
        await deleteFiles(attachedFiles);
      }

      recordInboxMessage({
        threadId,
        senderId: String(getBotId()),
        senderName: "Bot (Bạn)",
        content: message || `[Đã gửi ${attachedFiles.length} tệp]`,
        isSelf: true,
        timestamp: Date.now(),
      });

      const conv = inboxStore.get(threadId);
      if (conv) conv.unread = 0;
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({ ok: false, error: error.message });
    }
  });

  app.post("/api/antilink/domains", requireAuth, async (req, res) => {
    try {
      const domains = Array.isArray(req.body?.domains) ? req.body.domains : getAllowedLinkDomains();
      const savedDomains = await setAllowedLinkDomains(domains);
      const savedOptions = req.body?.options
        ? await setAntiLinkOptions(req.body.options)
        : getAntiLinkOptions();
      res.json({
        ok: true,
        domains: savedDomains,
        options: savedOptions,
        message: "Đã lưu cấu hình Anti-Link!",
      });
    } catch (error) {
      res.status(500).json({ ok: false, error: error.message });
    }
  });

  // --- Quet thanh vien nhom, Gui ket ban, Vao nhom ---
  const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

  app.post("/api/group/scan-members", requireAuth, async (req, res) => {
    try {
      const { groupId, link } = req.body || {};
      const members = [];
      let groupName = "";
      let totalMember = 0;

      if (link && String(link).trim()) {
        const cleanLink = String(link).trim();
        let page = 1;
        let hasMore = true;
        while (hasMore && page <= 10) {
          const info = await api.getGroupInfoByLink(cleanLink, { page });
          if (!info) break;
          if (page === 1) {
            groupName = info.name || cleanLink;
            totalMember = info.totalMember || 0;
          }
          const pageMems = info.currentMems || [];
          for (const m of pageMems) {
            const uid = String(m.id || m.uid || "");
            if (uid && !members.some((x) => x.uid === uid)) {
              members.push({
                uid,
                displayName: m.dName || m.displayName || m.zaloName || uid,
                zaloName: m.zaloName || m.dName || "",
                avatar: m.avatar || "",
                isAdmin: false,
              });
            }
          }
          hasMore = Boolean(info.hasMoreMember) && pageMems.length > 0;
          page++;
        }
        return res.json({ ok: true, groupName, totalMember: totalMember || members.length, members });
      }

      if (!groupId) {
        return res.status(400).json({ ok: false, error: "Vui lòng chọn nhóm hoặc nhập link nhóm." });
      }

      const gInfoRes = await api.getGroupInfo(groupId);
      const gInfo = gInfoRes?.gridInfoMap?.[groupId];
      if (!gInfo) {
        return res.status(404).json({ ok: false, error: "Không lấy được thông tin nhóm." });
      }
      groupName = gInfo.name || String(groupId);
      totalMember = gInfo.totalMember || 0;
      const adminSet = new Set([
        String(gInfo.creatorId || ""),
        ...(gInfo.adminIds || []).map(String),
      ]);

      // Tap hop tat ca UID quet duoc tu danh sach cong khai + lich su tin nhan (nhom an TV)
      const uidSet = new Set();
      const fallbackNames = new Map();

      const rawVerList = (gInfo.memVerList || []).map((v) => String(v));
      for (const item of rawVerList) {
        const uid = item.split("_")[0];
        if (uid && uid !== "0") uidSet.add(uid);
      }
      for (const aid of adminSet) {
        if (aid && aid !== "0") uidSet.add(aid);
      }

      const publicCount = uidSet.size;
      const deepScan = req.body?.deepScan !== false;
      const isHiddenGroup = totalMember > 0 && publicCount < totalMember;
      let scannedFromHistoryCount = 0;

      // Neu nhom an danh sach thanh vien (hoac bat quet sau) -> quet them tu rank-info + lich su tin nhan nhom
      if (deepScan || isHiddenGroup) {
        // 1. Nguon rank-info.json (tat ca thanh vien tung nhan tin tu khi bot vao nhom)
        try {
          const rankPath = path.join(process.cwd(), "assets", "json-data", "rank-info.json");
          if (fsSync.existsSync(rankPath)) {
            const rankData = JSON.parse(fsSync.readFileSync(rankPath, "utf8"));
            const rankUsers = rankData?.groups?.[groupId]?.users || [];
            for (const u of rankUsers) {
              const uid = String(u.UID || "").trim();
              if (uid && uid !== "0") {
                if (!uidSet.has(uid)) scannedFromHistoryCount++;
                uidSet.add(uid);
                if (u.UserName) fallbackNames.set(uid, u.UserName);
              }
            }
          }
        } catch {}

        // 2. Nguon lich su tin nhan gan day qua Zalo API (toi da 6 trang ~ 300 tin nhan)
        if (typeof api.getRecentMessages === "function") {
          let cursorMsgId = 10000000000000000;
          for (let page = 0; page < 6; page++) {
            try {
              const recentRes = await api.getRecentMessages(groupId, cursorMsgId, 50);
              const msgs =
                recentRes?.groupMsgs ||
                recentRes?.msgs ||
                (Array.isArray(recentRes) ? recentRes : []);
              if (!msgs || msgs.length === 0) break;

              let minMsgId = cursorMsgId;
              for (const m of msgs) {
                const uidFrom = String(m.uidFrom || m.senderId || "").trim();
                if (uidFrom && uidFrom !== "0") {
                  if (!uidSet.has(uidFrom)) scannedFromHistoryCount++;
                  uidSet.add(uidFrom);
                  if (m.dName) fallbackNames.set(uidFrom, m.dName);
                }
                if (Array.isArray(m.mentions)) {
                  for (const mt of m.mentions) {
                    const mUid = String(mt.uid || "").trim();
                    if (mUid && mUid !== "-1" && mUid !== "0") {
                      if (!uidSet.has(mUid)) scannedFromHistoryCount++;
                      uidSet.add(mUid);
                    }
                  }
                }
                const mid = Number(m.msgId || m.globalMsgId || 0);
                if (mid > 0 && mid < minMsgId) minMsgId = mid;
              }
              if (minMsgId === cursorMsgId || msgs.length < 10) break;
              cursorMsgId = minMsgId - 1;
            } catch {
              break;
            }
          }
        }
      }

      const allVersionedIds = [...uidSet].map((uid) => `${uid}_0`);
      const fetchedUids = new Set();
      const chunkSize = 50;
      for (let i = 0; i < allVersionedIds.length; i += chunkSize) {
        const chunk = allVersionedIds.slice(i, i + chunkSize);
        try {
          const profRes = await api.getGroupMembers(chunk);
          const profiles = profRes?.profiles || {};
          for (const uid of Object.keys(profiles)) {
            const p = profiles[uid];
            fetchedUids.add(String(uid));
            members.push({
              uid: String(uid),
              displayName: p.displayName || p.zaloName || fallbackNames.get(String(uid)) || uid,
              zaloName: p.zaloName || "",
              avatar: p.avatar || "",
              isAdmin: adminSet.has(String(uid)),
            });
          }
        } catch (chunkErr) {
          console.error("Lỗi quét batch thành viên:", chunkErr.message);
        }
      }

      // Bo sung cac UID lay tu lich su chat nhung API getGroupMembers khong tra ve profile
      for (const uid of uidSet) {
        if (!fetchedUids.has(uid)) {
          members.push({
            uid,
            displayName: fallbackNames.get(uid) || uid,
            zaloName: "",
            avatar: "",
            isAdmin: adminSet.has(uid),
          });
        }
      }

      res.json({
        ok: true,
        groupId,
        groupName,
        totalMember: totalMember || members.length,
        isHiddenGroup,
        scannedFromHistoryCount,
        members,
      });
    } catch (error) {
      res.status(500).json({ ok: false, error: error.message });
    }
  });

  let stopFriendJob = false;
  let friendJobRunning = false;

  app.post("/api/friend/stop", requireAuth, (req, res) => {
    stopFriendJob = true;
    res.json({ ok: true, message: "Đã gửi lệnh dừng kết bạn." });
  });

  app.post("/api/friend/send-request", requireAuth, async (req, res) => {
    try {
      if (friendJobRunning) {
        return res.status(409).json({ ok: false, error: "Đang có tiến trình gửi kết bạn chạy. Hãy bấm Dừng trước!" });
      }
      const { targets, message = "Xin chào, mình kết bạn nhé!", delayMs = 3000 } = req.body || {};
      if (!Array.isArray(targets) || targets.length === 0) {
        return res.status(400).json({ ok: false, error: "Danh sách UID/SĐT trống." });
      }
      const cleanTargets = targets.map((s) => String(s || "").trim()).filter(Boolean);
      if (!cleanTargets.length) {
        return res.status(400).json({ ok: false, error: "Danh sách UID/SĐT trống." });
      }
      const msgText = String(message || "Xin chào, mình kết bạn nhé!").trim();
      const safeDelay = Math.max(800, Math.min(Number(delayMs) || 3000, 30000));
      const botUid = String(getBotId());

      stopFriendJob = false;
      friendJobRunning = true;

      // Tra ve ngay lap tuc va phat tien do realtime qua Socket.IO de khong bi timeout HTTP
      res.json({ ok: true, started: true, total: cleanTargets.length });

      (async () => {
        let successCount = 0;
        let failCount = 0;
        try {
          for (let i = 0; i < cleanTargets.length; i++) {
            if (stopFriendJob) {
              io.emit("friendReqProgress", {
                done: true,
                stopped: true,
                successCount,
                failCount,
                total: cleanTargets.length,
                line: `[DỪNG] Đã dừng tại ${i}/${cleanTargets.length}. Thành công: ${successCount} | Thất bại: ${failCount}`,
              });
              return;
            }

            const raw = cleanTargets[i];
            try {
              let uid = raw;
              const digits = raw.replace(/^\+/, "").replace(/\s+/g, "");
              if (/^(0\d{9}|84\d{9})$/.test(digits)) {
                const found = await api.findUser(digits);
                uid = found?.uid || found?.userId || found?.id;
                if (!uid) throw new Error(`Không tìm thấy Zalo cho SĐT ${raw}`);
              }
              uid = String(uid);
              if (uid === botUid) {
                failCount++;
                io.emit("friendReqProgress", {
                  index: i + 1,
                  total: cleanTargets.length,
                  ok: false,
                  line: `[${i + 1}/${cleanTargets.length}] [BỎ QUA] ${raw} -> Chính là nick Bot`,
                });
                continue;
              }
              await api.sendFriendRequest(uid, msgText);
              successCount++;
              io.emit("friendReqProgress", {
                index: i + 1,
                total: cleanTargets.length,
                ok: true,
                line: `[${i + 1}/${cleanTargets.length}] [OK] ${raw} (${uid}) -> Đã gửi lời mời kết bạn`,
              });
            } catch (err) {
              failCount++;
              io.emit("friendReqProgress", {
                index: i + 1,
                total: cleanTargets.length,
                ok: false,
                line: `[${i + 1}/${cleanTargets.length}] [LỖI] ${raw} -> ${err.message}`,
              });
            }
            if (i < cleanTargets.length - 1 && !stopFriendJob) await sleepMs(safeDelay);
          }

          io.emit("friendReqProgress", {
            done: true,
            successCount,
            failCount,
            total: cleanTargets.length,
            line: `\n=== HOÀN TẤT: Thành công ${successCount} | Thất bại ${failCount} ===`,
          });
        } finally {
          friendJobRunning = false;
          stopFriendJob = false;
        }
      })();
    } catch (error) {
      friendJobRunning = false;
      res.status(500).json({ ok: false, error: error.message });
    }
  });

  let stopDirectJob = false;
  let directJobRunning = false;

  app.get("/api/jobs/status", requireAuth, (req, res) => {
    res.json({ ok: true, friend: friendJobRunning, direct: directJobRunning, bulk: isBulkRunning() });
  });

  app.post("/api/direct/stop", requireAuth, (req, res) => {
    stopDirectJob = true;
    res.json({ ok: true, message: "Đã gửi lệnh dừng nhắn tin." });
  });

  app.post("/api/direct/send", requireAuth, async (req, res) => {
    try {
      if (directJobRunning) {
        return res.status(409).json({ ok: false, error: "Đang có tiến trình nhắn tin chạy. Hãy bấm Dừng trước!" });
      }
      const { targets, message = "", delayMs = 3000, ttlMs = 0 } = req.body || {};
      const cleanTargets = Array.isArray(targets)
        ? targets.map((s) => String(s || "").trim()).filter(Boolean)
        : [];
      if (!cleanTargets.length) {
        return res.status(400).json({ ok: false, error: "Danh sách UID/SĐT trống." });
      }
      const msgText = String(message || "").trim();
      const attachedFiles = [...filePaths];
      if (!msgText && attachedFiles.length === 0) {
        return res.status(400).json({ ok: false, error: "Vui lòng nhập nội dung tin nhắn hoặc chọn file đính kèm." });
      }

      const safeDelay = Math.max(800, Math.min(Number(delayMs) || 3000, 30000));
      const safeTtl = Math.max(0, Number(ttlMs) || 0);
      const botUid = String(getBotId());

      stopDirectJob = false;
      directJobRunning = true;
      filePaths = [];

      res.json({ ok: true, started: true, total: cleanTargets.length });

      (async () => {
        let successCount = 0;
        let failCount = 0;
        try {
          for (let i = 0; i < cleanTargets.length; i++) {
            if (stopDirectJob) {
              io.emit("directMsgProgress", {
                done: true,
                stopped: true,
                successCount,
                failCount,
                total: cleanTargets.length,
                line: `[DỪNG] Đã dừng tại ${i}/${cleanTargets.length}. Thành công: ${successCount} | Thất bại: ${failCount}`,
              });
              return;
            }

            const raw = cleanTargets[i];
            try {
              let uid = raw;
              const digits = raw.replace(/^\+/, "").replace(/\s+/g, "");
              if (/^(0\d{9}|84\d{9})$/.test(digits)) {
                const found = await api.findUser(digits);
                uid = found?.uid || found?.userId || found?.id;
                if (!uid) throw new Error(`Không tìm thấy Zalo cho SĐT ${raw}`);
              }
              uid = String(uid);
              if (uid === botUid) {
                failCount++;
                io.emit("directMsgProgress", {
                  index: i + 1,
                  total: cleanTargets.length,
                  ok: false,
                  line: `[${i + 1}/${cleanTargets.length}] [BỎ QUA] ${raw} -> Chính là nick Bot`,
                });
                continue;
              }

              try {
                await api.sendMessage(
                  { msg: msgText, attachments: attachedFiles, ttl: safeTtl, linkOn: true },
                  uid,
                  MessageType.DirectMessage
                );
              } catch (sendErr) {
                if (attachedFiles.length === 0 && msgText && typeof api.sendPrivate === "function") {
                  await api.sendPrivate(msgText, uid, safeTtl);
                } else {
                  throw sendErr;
                }
              }

              successCount++;
              io.emit("directMsgProgress", {
                index: i + 1,
                total: cleanTargets.length,
                ok: true,
                line: `[${i + 1}/${cleanTargets.length}] [OK] ${raw} (${uid}) -> Đã gửi tin nhắn`,
              });
            } catch (err) {
              failCount++;
              io.emit("directMsgProgress", {
                index: i + 1,
                total: cleanTargets.length,
                ok: false,
                line: `[${i + 1}/${cleanTargets.length}] [LỖI] ${raw} -> ${err.message}`,
              });
            }
            if (i < cleanTargets.length - 1 && !stopDirectJob) await sleepMs(safeDelay);
          }

          io.emit("directMsgProgress", {
            done: true,
            successCount,
            failCount,
            total: cleanTargets.length,
            line: `\n=== HOÀN TẤT: Thành công ${successCount} | Thất bại ${failCount} ===`,
          });
        } finally {
          await deleteFiles(attachedFiles);
          directJobRunning = false;
          stopDirectJob = false;
        }
      })();
    } catch (error) {
      directJobRunning = false;
      res.status(500).json({ ok: false, error: error.message });
    }
  });

  app.post("/api/group/join", requireAuth, async (req, res) => {
    try {
      const { links, delayMs = 2000 } = req.body || {};
      if (!Array.isArray(links) || links.length === 0) {
        return res.status(400).json({ ok: false, error: "Vui lòng nhập ít nhất 1 link nhóm Zalo." });
      }
      const safeDelay = Math.max(800, Math.min(Number(delayMs) || 2000, 30000));
      const results = [];
      let successCount = 0;
      let pendingCount = 0;
      let failCount = 0;

      for (let i = 0; i < links.length; i++) {
        const link = String(links[i] || "").trim();
        if (!link) continue;
        try {
          await api.joinGroup(link);
          results.push({ link, ok: true, pending: false, message: "Đã tham gia nhóm thành công!" });
          successCount++;
        } catch (err) {
          const errMsg = String(err?.message || "");
          if (/waiting for approve|approve|phê duyệt|chờ duyệt/i.test(errMsg) || err?.code === 240) {
            results.push({
              link,
              ok: true,
              pending: true,
              message: "Đã gửi yêu cầu vào nhóm — đang chờ quản trị viên phê duyệt!",
            });
            pendingCount++;
          } else {
            results.push({ link, ok: false, pending: false, error: errMsg });
            failCount++;
          }
        }
        if (i < links.length - 1) await sleepMs(safeDelay);
      }

      cachedGroups = null;
      res.json({ ok: true, successCount, pendingCount, failCount, results });
    } catch (error) {
      res.status(500).json({ ok: false, error: error.message });
    }
  });

  // --- Git Auto-Update ---
  app.get("/api/git/status", requireAuth, async (req, res) => {
    try {
      const version = await runGit(["--version"]);
      const isRepo = fsSync.existsSync(path.join(process.cwd(), ".git"));
      if (!isRepo) {
        return res.json({ ok: true, installed: true, version, isRepo: false });
      }
      let remoteUrl = "";
      let branch = "main";
      let lastCommit = "";
      try { remoteUrl = await runGit(["remote", "get-url", "origin"]); } catch {}
      try { branch = await runGit(["rev-parse", "--abbrev-ref", "HEAD"]); } catch {}
      try { lastCommit = await runGit(["log", "-1", "--pretty=format:%h - %s (%cr)"]); } catch {}
      res.json({ ok: true, installed: true, version, isRepo: true, remoteUrl, branch, lastCommit });
    } catch (error) {
      res.json({ ok: true, installed: false, error: "Chưa cài Git trên VPS." });
    }
  });

  async function safeSyncFromOrigin(branch, isInitial = false) {
    const logs = [];
    const fetchOut = await runGit(["fetch", "origin", branch]);
    if (fetchOut) logs.push(fetchOut);

    let filesToCheckout = [];
    if (isInitial) {
      filesToCheckout = [
        "src",
        "public",
        "package.json",
        "run.bat",
        "setup-vps.bat",
        "setup-auth.js",
        "DANH_SACH_LENH.md",
        ".gitignore",
      ];
    } else {
      const diffOut = await runGit(["diff", "--name-only", "HEAD", `origin/${branch}`]).catch(() => "");
      filesToCheckout = diffOut
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((f) => f && !/\.(ttf|otf)$/i.test(f));
    }

    // Dung reset --mixed de cap nhat HEAD/index ma KHONG xoa file font .ttf dang bi Windows khoa
    await runGit(["reset", "--mixed", `origin/${branch}`]);
    try {
      await runGit(["branch", "-M", branch]);
    } catch {}

    let updatedCount = 0;
    const skipped = [];
    for (const target of filesToCheckout) {
      try {
        await runGit(["checkout", `origin/${branch}`, "--", target]);
        updatedCount++;
      } catch (e) {
        skipped.push(`${target} (${e.message.split("\n")[0]})`);
      }
    }
    logs.push(`Đã cập nhật ${updatedCount} mục từ origin/${branch}.`);
    if (skipped.length) logs.push(`Bỏ qua file đang khóa/không tồn tại: ${skipped.join(", ")}`);
    return logs.join("\n");
  }

  app.post("/api/git/config", requireAuth, async (req, res) => {
    const backups = backupVpsFiles();
    try {
      const repoUrl = String(req.body?.repoUrl || "").trim();
      const branch = String(req.body?.branch || "main").trim() || "main";
      if (!repoUrl || !/^https?:\/\/\S+|^git@\S+/i.test(repoUrl)) {
        return res.status(400).json({ ok: false, error: "URL Git không hợp lệ (ví dụ: https://github.com/ten/repo.git)" });
      }

      const logs = [];
      if (!fsSync.existsSync(path.join(process.cwd(), ".git"))) {
        logs.push(await runGit(["init"]));
      }
      try {
        await runGit(["remote", "set-url", "origin", repoUrl]);
      } catch {
        await runGit(["remote", "add", "origin", repoUrl]);
      }
      logs.push(`Đã gắn remote origin: ${repoUrl}`);
      logs.push(await safeSyncFromOrigin(branch, true));
      restoreVpsFiles(backups);
      const lastCommit = await runGit(["log", "-1", "--pretty=format:%h - %s (%cr)"]).catch(() => "");
      res.json({ ok: true, message: "Đã kết nối Git & đồng bộ code thành công!", lastCommit, log: logs.filter(Boolean).join("\n") });
    } catch (error) {
      restoreVpsFiles(backups);
      res.status(500).json({ ok: false, error: error.stderr || error.message });
    }
  });

  app.post("/api/git/pull", requireAuth, async (req, res) => {
    const backups = backupVpsFiles();
    try {
      const autoRestart = req.body?.restart !== false;
      let branch = String(req.body?.branch || "").trim();
      if (!branch) {
        try { branch = await runGit(["rev-parse", "--abbrev-ref", "HEAD"]); } catch { branch = "main"; }
      }
      const oldHash = await runGit(["rev-parse", "HEAD"]).catch(() => "");
      const syncLog = await safeSyncFromOrigin(branch, false);
      restoreVpsFiles(backups);
      const newHash = await runGit(["rev-parse", "HEAD"]).catch(() => "");
      const lastCommit = await runGit(["log", "-1", "--pretty=format:%h - %s (%cr)"]).catch(() => "");

      const changed = oldHash !== newHash;
      res.json({
        ok: true,
        changed,
        restarting: autoRestart,
        lastCommit,
        message: changed
          ? `Đã kéo code mới (${lastCommit})!${autoRestart ? " Bot đang khởi động lại..." : ""}`
          : `Code đã là bản mới nhất (${lastCommit}).${autoRestart ? " Đang khởi động lại..." : ""}`,
        log: syncLog,
      });

      if (autoRestart) {
        setTimeout(() => process.exit(0), 800);
      }
    } catch (error) {
      restoreVpsFiles(backups);
      res.status(500).json({ ok: false, error: error.stderr || error.message });
    }
  });

  // --- Upload ---
  app.post("/upload", requireAuth, upload.array("files"), (req, res) => {
    filePaths = (req.files || []).map((file) => file.path);
    res.json({ ok: true, message: "Tải lên thành công", filePaths });
  });

  // --- Socket.IO Auth Middleware ---
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    if (!verifySessionToken(token)) {
      return next(new Error("UNAUTHORIZED"));
    }
    next();
  });

  io.on("connection", (socket) => {
    console.log(chalk.green(`Panel Client ${socket.id} đã kết nối`));

    connectedClients.set(socket.id, {
      id: socket.id,
      connectTime: new Date(),
      lastActivity: new Date(),
    });

    socket.use(([event, ...args], next) => {
      const client = connectedClients.get(socket.id);
      if (client) client.lastActivity = new Date();
      next();
    });

    socket.on("getAllFriends", async (force = false) => {
      try {
        const currentTime = Date.now();
        if (force || !cachedFriends || currentTime - lastFriendsFetchTime > CACHE_DURATION) {
          cachedFriends = await api.getAllFriends();
          lastFriendsFetchTime = currentTime;
        }
        socket.emit("friendsList", cachedFriends);
      } catch (error) {
        console.error(chalk.red("Lỗi khi lấy danh sách bạn bè:"), error);
        socket.emit("error", "Không thể lấy danh sách bạn bè");
      }
    });

    socket.on("getAllGroups", async (force = false) => {
      try {
        const currentTime = Date.now();
        if (force || !cachedGroups || currentTime - lastGroupsFetchTime > GROUPS_CACHE_DURATION) {
          const groups = await getDataAllGroup(api);
          const groupSettings = readGroupSettings();
          cachedGroups = groups.map((group) => ({
            ...group,
            settings: groupSettings[group.groupId] || {},
          }));
          lastGroupsFetchTime = currentTime;
        }
        socket.emit("groupsList", cachedGroups);
      } catch (error) {
        console.error(chalk.red("Lỗi khi lấy danh sách nhóm:"), error);
        socket.emit("error", "Không thể lấy danh sách nhóm");
      }
    });

    socket.on("sendMessageToSingle", async (data) => {
      const { id, type, message, delay } = data || {};
      const messageType = type === "friend" ? MessageType.DirectMessage : MessageType.GroupMessage;
      try {
        await api.sendMessage(
          {
            msg: message,
            attachments: filePaths,
            ttl: delay ? Number(delay) : 0,
            linkOn: true,
          },
          id,
          messageType
        );
        await deleteFiles(filePaths);
        filePaths = [];
        socket.emit("messageSent", "Đã gửi tin nhắn thành công!");
      } catch (error) {
        socket.emit("error", "Không thể gửi tin nhắn: " + error.message);
      }
    });

    socket.on("sendMessageAll", async (data) => {
      try {
        const { message, messageType, delay } = data || {};
        const type = messageType === "DirectMessage" ? MessageType.DirectMessage : MessageType.GroupMessage;
        const allDataList = type === MessageType.DirectMessage ? await api.getAllFriends() : await getDataAllGroup(api);

        let sent = 0;
        for (const item of allDataList) {
          try {
            if (item) {
              await api.sendMessage(
                {
                  msg: message,
                  attachments: filePaths,
                  ttl: delay ? Number(delay) : 0,
                  linkOn: false,
                },
                type === MessageType.DirectMessage ? item.userId : item.groupId,
                type
              );
              sent++;
            }
          } catch {}
        }
        socket.emit("messageSent", `Đã gửi tin nhắn tới ${sent} đối tượng!`);
        await deleteFiles(filePaths);
        filePaths = [];
      } catch (error) {
        socket.emit("error", "Không thể gửi tin nhắn hàng loạt");
      }
    });

    socket.on("sendMessageForSelected", async (data) => {
      try {
        const { message, delay, groups = [], friends = [] } = data || {};
        const webConfig = readWebConfig();
        const groupIds = groups.length ? groups : Object.keys(webConfig.selectedGroups || {});
        const friendIds = friends.length ? friends : Object.keys(webConfig.selectedFriends || {});

        let sent = 0;
        for (const friendId of friendIds) {
          try {
            await api.sendMessage(
              { msg: message, attachments: filePaths, ttl: delay ? Number(delay) : 0, linkOn: false },
              friendId,
              MessageType.DirectMessage
            );
            sent++;
          } catch {}
        }
        for (const groupId of groupIds) {
          try {
            await api.sendMessage(
              { msg: message, attachments: filePaths, ttl: delay ? Number(delay) : 0, linkOn: false },
              groupId,
              MessageType.GroupMessage
            );
            sent++;
          } catch {}
        }
        socket.emit("messageSent", `Đã gửi tin nhắn tới ${sent} mục đã chọn!`);
        await deleteFiles(filePaths);
        filePaths = [];
      } catch (error) {
        socket.emit("error", "Không thể gửi tin nhắn");
      }
    });

    socket.on("updateSelectedGroups", async (selectedGroups) => {
      try {
        const configPath = path.join(process.cwd(), "assets", "web-config", "web-config.json");
        const config = JSON.parse(await fs.readFile(configPath, "utf8"));
        config.selectedGroups = selectedGroups;
        await fs.writeFile(configPath, JSON.stringify(config, null, 2));
      } catch (error) {
        console.error("Lỗi khi cập nhật selectedGroups:", error);
      }
    });

    socket.on("updateSelected", (selected) => {
      try {
        const webConfig = readWebConfig();
        webConfig.selectedGroups = selected.groups;
        webConfig.selectedFriends = selected.friends;
        writeWebConfig(webConfig);
        socket.emit("configUpdated", { success: true, message: "Cập nhật cấu hình thành công" });
      } catch (error) {
        socket.emit("configUpdated", { success: false, message: "Lỗi khi cập nhật cấu hình" });
      }
    });

    socket.on("getSelectedData", () => {
      try {
        const webConfig = readWebConfig();
        socket.emit("selectedData", {
          selectedGroups: webConfig.selectedGroups || {},
          selectedFriends: webConfig.selectedFriends || {},
        });
      } catch {
        socket.emit("error", "Không thể đọc dữ liệu đã chọn");
      }
    });

    socket.on("updateActiveBotStatus", async ({ groupId, groupName, isActive }) => {
      try {
        await changeStatusConfig({ api, groupId, groupName, command: "activeBot", isActive });
        cachedGroups = null;
        socket.emit("statusUpdated", { groupId, command: "activeBot", isActive });
      } catch (error) {
        socket.emit("error", "Lỗi khi cập nhật trạng thái Bot");
      }
    });

    socket.on("updateFutureStatus", async ({ groupId, groupName, command, isActive }) => {
      try {
        await changeStatusConfig({ api, groupId, groupName, command, isActive });
        cachedGroups = null;
        socket.emit("statusUpdated", { groupId, command, isActive });
      } catch (error) {
        socket.emit("error", `Lỗi khi cập nhật ${command}`);
      }
    });

    socket.on("getInitialData", () => {
      try {
        const webConfig = readWebConfig();
        const groupSettings = readGroupSettings();
        socket.emit("initialData", { ...webConfig, groupSettings });
      } catch {
        socket.emit("initialData", {});
      }
    });

    socket.on("disconnect", () => {
      connectedClients.delete(socket.id);
    });

    socket.on("startBulkMessage", async (data) => {
      try {
        await sendBulkMessage(api, socket, { ...data, filePaths: [...filePaths] });
        filePaths = [];
      } catch {
        socket.emit("error", "Không thể bắt đầu gửi tin nhắn hàng loạt");
      }
    });

    socket.on("stopBulkMessage", async () => {
      try {
        await stopBulkMessage();
        socket.emit("bulkMessageStatus", "stopped");
      } catch {
        socket.emit("error", "Không thể dừng gửi tin nhắn hàng loạt");
      }
    });

    socket.on("getCommands", () => {
      try {
        socket.emit("commandList", getCommandConfig());
      } catch {
        socket.emit("error", "Không thể lấy danh sách lệnh");
      }
    });
  });

  const HOST = panelConfig.host || "0.0.0.0";
  const PORT = Number(panelConfig.port) || 3300;
  httpServer.listen(PORT, HOST, () => {
    const ips = getLocalIPv4Addresses();
    console.log(chalk.yellow(`Web Panel da khoi tao thanh cong tai http://localhost:${PORT}`));
    for (const ip of ips) {
      console.log(chalk.cyan(` -> Truy cap tu xa qua IP: http://${ip}:${PORT}`));
    }
    console.log(chalk.gray(` -> Tai khoan dang nhap mac dinh: ${panelConfig.username} (doi trong assets/web-config/panel-config.json)`));
  });
}

export function getIO() {
  return io;
}

async function deleteFiles(paths) {
  for (const p of paths) {
    try {
      await fs.unlink(p);
    } catch {}
  }
}

export function getConnectedClients() {
  return Array.from(connectedClients.values());
}

export function getConnectedClientsCount() {
  return connectedClients.size;
}
