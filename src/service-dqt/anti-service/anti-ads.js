import { MessageMention, MessageType } from "zlbotdqt";
import { getBotId } from "../../index.js";
import { getGroupInfoData } from "../info-service/group-info.js";
import { getUserInfoData } from "../info-service/user-info.js";
import { createBlockSpamImage } from "../../utils/canvas/event-image.js";
import { clearImagePath } from "../../utils/canvas/index.js";
import { isInWhiteList } from "./white-list.js";
import { getAntiState, updateAntiConfig, getNotifyOptions } from "./index.js";
import { extractTextFromImage } from "./anti-link.js";
import { imageBufferCache } from "../../utils/image-buffer-cache.js";
import { analyzeAdImageWithGemini } from "../api-crawl/assistant-ai/gemini.js";

const DEFAULT_AD_KEYWORDS = [
  "thu mua",
  "tuyển ctv",
  "tuyen ctv",
  "bán kênh",
  "ban kenh",
  "mua bán",
  "nâng cấp chính chủ",
  "locket gold",
  "dịch vụ",
  "dich vu",
  "menu dịch vụ",
  "bảng giá",
  "fix hạn chế live",
  "cung cấp tài khoản",
  "chuyên cung cấp",
  "inbox ngay",
  "ib ngay",
  "ib cho ad",
  "ib ad",
  "nhận kéo",
  "cân gdtg",
  "gdtg",
  "giảm giá",
  "xoá cách",
  "xóa cách",
  "bỏ cách",
  "tăng follow",
  "tăng tim",
  "buff follow",
  "buff view",
  "via fb",
  "cày thuê",
  "backstages",
  "backstges",
  "kênh tiktok",
  "mở khoá kênh",
  "mở khóa kênh",
  "lên doanh nghiệp",
  "nhận tăng",
  "nhận chạy",
  "chạy quảng cáo",
  "bán acc",
  "bán nick",
  "tuyển sỉ",
  "tuyển đại lý",
  "uy tín",
  "hỗ trợ tận tâm",
  "vay vốn",
  "nhà cái",
  "tài xỉu",
  "nạp rút",
];

const DEFAULT_ANTI_ADS_CONFIG = {
  keywords: DEFAULT_AD_KEYWORDS,
  blockPhoneWithPromo: true,
  scanImageOcr: true,
  scanImageAi: true,
  minKeywordHits: 2,
  maxViolations: 3,
  memoryMinutes: 30,
};

const adViolations = new Map();
const imageAdCache = new Map(); // url -> { result, ts }

function stripVietnamese(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();
}

export function getAntiAdsConfig() {
  const antiState = getAntiState();
  if (!antiState.data.antiAdsConfig || typeof antiState.data.antiAdsConfig !== "object") {
    antiState.data.antiAdsConfig = { ...DEFAULT_ANTI_ADS_CONFIG };
    antiState.hasChanges = true;
  }
  const cfg = { ...DEFAULT_ANTI_ADS_CONFIG, ...antiState.data.antiAdsConfig };
  if (!Array.isArray(cfg.keywords)) cfg.keywords = [...DEFAULT_AD_KEYWORDS];
  return cfg;
}

export async function setAntiAdsConfig(patch) {
  const antiState = getAntiState();
  const cur = getAntiAdsConfig();
  const keywords = Array.isArray(patch?.keywords)
    ? [...new Set(patch.keywords.map((k) => String(k || "").trim().toLowerCase()).filter(Boolean))]
    : cur.keywords;
  antiState.data.antiAdsConfig = {
    keywords,
    blockPhoneWithPromo:
      patch?.blockPhoneWithPromo !== undefined ? Boolean(patch.blockPhoneWithPromo) : cur.blockPhoneWithPromo,
    scanImageOcr: patch?.scanImageOcr !== undefined ? Boolean(patch.scanImageOcr) : cur.scanImageOcr,
    scanImageAi: patch?.scanImageAi !== undefined ? Boolean(patch.scanImageAi) : cur.scanImageAi,
    minKeywordHits: Math.max(1, Math.min(Number(patch?.minKeywordHits) || cur.minKeywordHits, 10)),
    maxViolations: Math.max(1, Math.min(Number(patch?.maxViolations) || cur.maxViolations, 10)),
    memoryMinutes: Math.max(1, Math.min(Number(patch?.memoryMinutes) || cur.memoryMinutes, 1440)),
  };
  antiState.hasChanges = true;
  await updateAntiConfig();
  return antiState.data.antiAdsConfig;
}

function detectAdText(text, cfg) {
  if (!text || typeof text !== "string") return { isAd: false };
  const lower = text.toLowerCase();
  const stripped = stripVietnamese(text);

  // 1. Dem so tu khoa quang cao xuat hien (ho tro ca co dau & khong dau cho OCR)
  const matchedKeywords = [];
  const seenNormalized = new Set();
  for (const kw of cfg.keywords) {
    if (!kw) continue;
    const kwLower = kw.toLowerCase();
    const kwStripped = stripVietnamese(kwLower);
    if (seenNormalized.has(kwStripped)) continue;
    if (lower.includes(kwLower) || (kwStripped.length >= 3 && stripped.includes(kwStripped))) {
      seenNormalized.add(kwStripped);
      matchedKeywords.push(kw);
    }
  }

  // 2. Kiem tra SDT Viet Nam (03x/05x/07x/08x/09x) kem ngu canh lien he/quang cao
  const hasVnPhone = /(?:^|[^\d])(?:0|\+?84)[35789]\d{8}(?:[^\d]|$)/.test(stripped.replace(/[.\-\s]/g, ""));
  const hasContactHint = /\b(zl|zalo|ib|inbox|lh|lien he|hotline|call|mua|ban|dich vu|menu|ad|tele|telegram|fb)\b/i.test(stripped);

  if (cfg.blockPhoneWithPromo && hasVnPhone && (hasContactHint || matchedKeywords.length >= 1)) {
    return { isAd: true, reason: "quảng cáo kèm số điện thoại liên hệ" };
  }

  if (matchedKeywords.length >= cfg.minKeywordHits) {
    return { isAd: true, reason: `nội dung quảng cáo (${matchedKeywords.slice(0, 3).join(", ")})` };
  }

  return { isAd: false };
}

export async function antiAds(api, message, isAdminBox, groupSettings, botIsAdminBox, isSelf) {
  const senderId = message.data.uidFrom;
  const senderName = message.data.dName || "Thành viên";
  const threadId = message.threadId;

  if (
    isSelf ||
    isAdminBox ||
    !groupSettings[threadId]?.antiAds ||
    isInWhiteList(groupSettings, threadId, senderId)
  ) {
    return false;
  }

  const cfg = getAntiAdsConfig();
  const rawContent = message.data.content;
  const isImage = message.data.msgType === "chat.photo";
  const imageUrl = isImage ? (rawContent?.href || rawContent?.thumb || "") : "";
  let textToCheck = typeof rawContent === "string" ? rawContent : (rawContent?.title || "");

  let detection = detectAdText(textToCheck, cfg);

  // Neu la anh va chua phat hien tu caption -> Lop 1: OCR co tien xu ly anh nen toi + khong dau
  if (!detection.isAd && isImage && imageUrl && cfg.scanImageOcr) {
    const ocrText = await extractTextFromImage(imageUrl);
    if (ocrText) {
      const combined = textToCheck ? `${textToCheck}\n${ocrText}` : ocrText;
      detection = detectAdText(combined, cfg);
    }
  }

  // Lop 2: Nhan dien anh quang cao bang AI (Gemini Vision) — chinh xac cao voi banner neon/chu cach dieu
  if (!detection.isAd && isImage && imageUrl && cfg.scanImageAi) {
    try {
      const cached = imageAdCache.get(imageUrl);
      let aiRes = null;
      if (cached && Date.now() - cached.ts < 5 * 60 * 1000) {
        aiRes = cached.result;
      } else {
        const buffer = await imageBufferCache.getBuffer(imageUrl);
        aiRes = await analyzeAdImageWithGemini(buffer, textToCheck);
        if (aiRes) {
          imageAdCache.set(imageUrl, { result: aiRes, ts: Date.now() });
          if (imageAdCache.size > 200) {
            const firstKey = imageAdCache.keys().next().value;
            imageAdCache.delete(firstKey);
          }
        }
      }
      if (aiRes?.isAd && aiRes.confidence >= 75) {
        detection = {
          isAd: true,
          reason: `ảnh quảng cáo (${aiRes.reason || "banner dịch vụ"})`,
        };
      }
    } catch (err) {
      console.error("[Anti-Ads AI] Lỗi phân tích ảnh:", err.message);
    }
  }

  if (!detection.isAd) return false;

  if (botIsAdminBox) {
    await api.deleteMessage(message, false).catch(() => {});
  }

  const userKey = `${threadId}:${senderId}`;
  const now = Date.now();
  const memoryMs = (cfg.memoryMinutes || 30) * 60 * 1000;
  let rec = adViolations.get(userKey);
  if (!rec || now - rec.firstTime > memoryMs) {
    rec = { count: 0, firstTime: now };
  }
  rec.count++;
  rec.lastTime = now;
  adViolations.set(userKey, rec);

  const botId = getBotId();
  if (rec.count >= cfg.maxViolations && botIsAdminBox && senderId !== botId) {
    adViolations.delete(userKey);
    try {
      await api.blockUsers(threadId, [senderId]);
      if (getNotifyOptions().warnOnDelete) {
        await api.sendMessage(
          {
            msg: `🚫 Thành viên [ ${senderName} ] đã bị chặn khỏi nhóm vì gửi ${detection.reason} quá ${cfg.maxViolations} lần trong ${cfg.memoryMinutes} phút!`,
            ttl: 60000,
          },
          threadId,
          MessageType.GroupMessage
        );
      }
    } catch (err) {
      console.error("Lỗi chặn quảng cáo:", err.message);
    }
    return true;
  }

  if (getNotifyOptions().warnOnDelete) {
    const prefixText = "⚠️ Cảnh cáo ";
    await api.sendMessage(
      {
        msg: `${prefixText}${senderName} (lần ${rec.count}/${cfg.maxViolations})!\nNhóm cấm gửi ${detection.reason}. Vi phạm ${cfg.maxViolations} lần trong ${cfg.memoryMinutes} phút sẽ bị chặn khỏi nhóm!`,
        mentions: [MessageMention(senderId, senderName.length, prefixText.length)],
        ttl: 60000,
      },
      threadId,
      MessageType.GroupMessage
    );
  }
  return true;
}
