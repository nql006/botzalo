import { MessageMention, MessageType } from "zlbotdqt";
import { getBotId } from "../../index.js";
import { sendMessageStateQuote } from "../chat-zalo/chat-style/chat-style.js";
import { createBlockSpamLinkImage } from "../../utils/canvas/event-image.js";
import { clearImagePath } from "../../utils/canvas/index.js";
import { getGroupInfoData } from "../info-service/group-info.js";
import { getUserInfoData } from "../info-service/user-info.js";
import { isInWhiteList } from "./white-list.js";
import { removeMention } from "../../utils/format-util.js";
import { getAntiState, updateAntiConfig, getNotifyOptions, punishMember } from "./index.js";
import { scanQRCode } from "../utilities/qr-scan.js";
import { imageBufferCache } from "../../utils/image-buffer-cache.js";
import { createWorker } from "tesseract.js";
import sharp from "sharp";

const DEFAULT_ALLOWED_DOMAINS = ["drive.google.com", "mediafire.com"];
const DEFAULT_ANTILINK_OPTIONS = {
  blockInvalidQrLink: true,        // Xoa anh chua QR link khong hop le
  blockAllQrImage: true,           // Xoa moi anh co chua ma QR
  blockImageWithInvalidLink: true, // Xoa anh co in link khong hop le (OCR + caption)
  blockObfuscatedLink: true,       // Xoa link xoa cach (VD: https:// 2607227 .click)
  memoryMinutes: 30,               // Thoi gian nho vi pham (phut)
  maxViolations: 3,                // So lan vi pham trong khoang thoi gian nho -> ban
};

let ocrWorkerPromise = null;
async function getOcrWorker() {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = createWorker("eng").catch((err) => {
      ocrWorkerPromise = null;
      throw err;
    });
  }
  return ocrWorkerPromise;
}

async function preprocessForOcr(buffer) {
  try {
    const img = sharp(buffer);
    const meta = await img.metadata();
    const stats = await img.stats();
    const avgBrightness =
      stats.channels && stats.channels.length
        ? stats.channels.slice(0, 3).reduce((s, c) => s + (c.mean || 0), 0) / Math.min(3, stats.channels.length)
        : 128;

    let pipeline = sharp(buffer);
    // Phong to anh nho hoac thu gon anh qua lon de chu OCR sac net hon
    if (meta.width && meta.width < 900) {
      pipeline = pipeline.resize({ width: Math.min(1400, meta.width * 2), kernel: sharp.kernel.lanczos3 });
    } else if (meta.width && meta.width > 1600) {
      pipeline = pipeline.resize({ width: 1600 });
    }

    pipeline = pipeline.grayscale().normalize();
    // Neu la poster/banner nen toi (chu trang/neon) -> dao mau thanh chu den tren nen trang cho Tesseract doc chinh xac
    if (avgBrightness < 128) {
      pipeline = pipeline.negate({ alpha: false });
    }
    return await pipeline.sharpen().png().toBuffer();
  } catch {
    return buffer;
  }
}

export async function extractTextFromImage(imageUrl) {
  try {
    const buffer = await imageBufferCache.getBuffer(imageUrl);
    const processed = await preprocessForOcr(buffer);
    const worker = await getOcrWorker();
    const { data } = await worker.recognize(processed);
    return String(data?.text || "");
  } catch (err) {
    console.error("Lỗi OCR ảnh Anti-Link:", err.message);
    return "";
  }
}

export function getAntiLinkOptions() {
  const antiState = getAntiState();
  if (!antiState.data.antiLinkOptions || typeof antiState.data.antiLinkOptions !== "object") {
    antiState.data.antiLinkOptions = { ...DEFAULT_ANTILINK_OPTIONS };
    antiState.hasChanges = true;
  }
  return { ...DEFAULT_ANTILINK_OPTIONS, ...antiState.data.antiLinkOptions };
}

export async function setAntiLinkOptions(opts) {
  const antiState = getAntiState();
  const current = getAntiLinkOptions();
  antiState.data.antiLinkOptions = {
    blockInvalidQrLink: opts?.blockInvalidQrLink !== undefined ? Boolean(opts.blockInvalidQrLink) : current.blockInvalidQrLink,
    blockAllQrImage: opts?.blockAllQrImage !== undefined ? Boolean(opts.blockAllQrImage) : current.blockAllQrImage,
    blockImageWithInvalidLink: opts?.blockImageWithInvalidLink !== undefined ? Boolean(opts.blockImageWithInvalidLink) : current.blockImageWithInvalidLink,
    blockObfuscatedLink: opts?.blockObfuscatedLink !== undefined ? Boolean(opts.blockObfuscatedLink) : current.blockObfuscatedLink,
    memoryMinutes: Math.max(1, Math.min(Number(opts?.memoryMinutes) || current.memoryMinutes, 1440)),
    maxViolations: Math.max(1, Math.min(Number(opts?.maxViolations) || current.maxViolations, 10)),
  };
  antiState.hasChanges = true;
  await updateAntiConfig();
  return antiState.data.antiLinkOptions;
}

export function getAllowedLinkDomains() {
  const antiState = getAntiState();
  if (!Array.isArray(antiState.data.allowedLinkDomains)) {
    antiState.data.allowedLinkDomains = [...DEFAULT_ALLOWED_DOMAINS];
    antiState.hasChanges = true;
  }
  return antiState.data.allowedLinkDomains;
}

export async function setAllowedLinkDomains(domains) {
  const antiState = getAntiState();
  const cleaned = [
    ...new Set(
      (domains || [])
        .map((d) =>
          String(d || "")
            .trim()
            .toLowerCase()
            .replace(/^https?:\/\//, "")
            .replace(/^www\./, "")
            .split("/")[0]
        )
        .filter(Boolean)
    ),
  ];
  antiState.data.allowedLinkDomains = cleaned;
  antiState.hasChanges = true;
  await updateAntiConfig();
  return cleaned;
}

function extractHostname(rawUrl) {
  try {
    let urlStr = String(rawUrl || "").trim();
    if (!urlStr) return "";
    if (!/^https?:\/\//i.test(urlStr)) urlStr = "https://" + urlStr;
    const parsed = new URL(urlStr);
    return parsed.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return String(rawUrl || "")
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split("/")[0];
  }
}

function isUrlAllowed(rawUrl, allowedDomains) {
  if (!allowedDomains || allowedDomains.length === 0) return false;
  const host = extractHostname(rawUrl);
  if (!host) return false;
  return allowedDomains.some((d) => {
    const cleanDomain = String(d).toLowerCase().replace(/^www\./, "");
    return host === cleanDomain || host.endsWith("." + cleanDomain);
  });
}

function normalizeObfuscatedLinks(text) {
  // Bat cac dang lach luat xoa cach: "https:// 2607227 .click", "zalo . me / g / abc", "abc (chấm) com"
  return String(text || "")
    .replace(/https?\s*:\s*\/\s*\/\s*/gi, "https://")
    .replace(/\s*(?:\(\s*ch[aấ]m\s*\)|\[\s*\.\s*\]|\(\s*\.\s*\)|\s+\.\s*)\s*(com|net|org|vn|info|biz|io|xyz|me|tv|online|store|club|site|app|blog|dev|tech|cloud|game|shop|click|space|asia|fun|website|top|pro|vip|cc|gg|ly)\b/gi, ".$1")
    .replace(/zalo\s*\.\s*me\s*\/\s*/gi, "zalo.me/");
}

function hasDisallowedLink(text, allowedDomains) {
  if (!text || typeof text !== "string" || !linkRegex) return false;
  const opts = getAntiLinkOptions();
  const candidateText = opts.blockObfuscatedLink ? normalizeObfuscatedLinks(text) : text;
  linkRegex.lastIndex = 0;
  const matches = candidateText.match(linkRegex);
  if (!matches || matches.length === 0) return false;
  // Chi cho phep neu TAT CA link trong tin nhan deu thuoc danh sach domain cho phep
  return matches.some((url) => !isUrlAllowed(url, allowedDomains));
}

async function loadLinkRegex() {
  try {
    const antiState = getAntiState();
    if (!antiState.data.linkRegex) {
      antiState.data.linkRegex =
        "(?:https?:\\/\\/|www\\.)\\S+|(?<!\\w)[a-zA-Z0-9-]+[.,](?:com|net|org|vn|info|biz|io|xyz|me|tv|online|store|club|site|app|blog|dev|tech|cloud|game|shop|click|space|asia|fun|tokyo|xyz|website)(?:\\/\\S*)?(?!\\w)";
    }
    return new RegExp(antiState.data.linkRegex, "gi");
  } catch (error) {
    console.error("Lỗi khi đọc regex link:", error);
    return null;
  }
}

const linkRegex = await loadLinkRegex();

let linkSendCount = {}; // Đếm số link đã gửi của mỗi người dùng
let linkSendTime = {}; // Thời gian gửi link của mỗi người dùng

function checkLink(content) {
  if (!linkRegex || typeof content !== "string") return false;
  linkRegex.lastIndex = 0;
  return linkRegex.test(content);
}

export async function antiLink(
  api,
  message,
  isAdminBox,
  groupSettings,
  botIsAdminBox,
  isSelf
) {
  const senderId = message.data.uidFrom;
  const senderName = message.data.dName;
  const threadId = message.threadId;

  if (
    isSelf ||
    isAdminBox ||
    !botIsAdminBox ||
    !groupSettings[threadId]?.removeLinks
  )
    return false;

  // Kiểm tra và xử lý tin nhắn chứa link
  await handleLinkMessage(
    api,
    message,
    groupSettings,
    isAdminBox,
    threadId,
    senderId,
    senderName
  );
}

export async function handleAntiLinkCommand(
  api,
  message,
  groupSettings
) {
  const threadId = message.threadId;
  let isChangeSetting = false;
  const content = removeMention(message);
  const parts = content.trim().split(/\s+/);
  const subCmd = parts[1]?.toLowerCase();
  const arg = parts[2]?.toLowerCase();
  if (!groupSettings[threadId]) {
    groupSettings[threadId] = {};
  }

  // Quan ly danh sach domain duoc phep gui (VD: !antilink allow drive.google.com)
  if (subCmd === "list") {
    const domains = getAllowedLinkDomains();
    const text = domains.length
      ? `✅ Danh sách link được phép gửi:\n- ${domains.join("\n- ")}\n\n(Mọi link khác như nhóm Zalo sẽ bị xóa khi bật Anti-Link)`
      : "⚠️ Hiện chưa có domain nào được phép (tất cả link đều bị xóa).";
    await sendMessageStateQuote(api, message, text, true, 300000);
    return false;
  }

  if ((subCmd === "allow" || subCmd === "add") && arg) {
    const current = getAllowedLinkDomains();
    const updated = await setAllowedLinkDomains([...current, arg]);
    await sendMessageStateQuote(
      api,
      message,
      `✅ Đã thêm "${arg}" vào danh sách link được phép!\nDanh sách hiện tại: ${updated.join(", ")}`,
      true,
      300000
    );
    return false;
  }

  if ((subCmd === "remove" || subCmd === "del") && arg) {
    const cleanArg = arg.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
    const current = getAllowedLinkDomains();
    const updated = await setAllowedLinkDomains(current.filter((d) => d !== cleanArg));
    await sendMessageStateQuote(
      api,
      message,
      `🗑️ Đã xóa "${cleanArg}" khỏi danh sách link được phép!\nDanh sách còn lại: ${updated.length ? updated.join(", ") : "(trống)"}`,
      true,
      300000
    );
    return false;
  }

  const status = subCmd;
  const newStatus =
    status === "on"
      ? true
      : status === "off"
        ? false
        : !groupSettings[threadId].removeLinks;
  groupSettings[threadId].removeLinks = newStatus;
  isChangeSetting = true;
  const statusText = newStatus ? "bật" : "tắt";
  const domains = getAllowedLinkDomains();
  const caption = `Chức năng xóa link đã được ${statusText}!${newStatus && domains.length ? `\nLink được phép: ${domains.join(", ")}` : ""}`;
  await sendMessageStateQuote(api, message, caption, newStatus, 300000);

  return isChangeSetting;
}

async function handleLinkMessage(
  api,
  message,
  groupSettings,
  isAdminBox,
  threadId,
  senderId,
  senderName
) {
  const rawContent = message.data.content;
  let content = rawContent?.title ? rawContent.title : rawContent;
  const isRecommendedMessage = message.data.msgType === "chat.recommended";
  const isImage = message.data.msgType === "chat.photo";
  const isPlainText = typeof content === "string";
  let isDeleteLink = false;
  const botId = getBotId();
  const isUserWhiteList = isInWhiteList(groupSettings, threadId, senderId);
  const allowedDomains = getAllowedLinkDomains();

  if (isUserWhiteList) return isDeleteLink;

  // Kiem tra the link / moi nhom Zalo (chat.recommended)
  if (isRecommendedMessage) {
    const cardHref = rawContent?.href || "";
    const cardAllowed = cardHref && isUrlAllowed(cardHref, allowedDomains);
    if (!cardAllowed) {
      await api.deleteMessage(message, false).catch(console.error);
      isDeleteLink = true;
    }
  }

  if (!isDeleteLink && isImage) {
    const antiLinkOpts = getAntiLinkOptions();
    const linkImage = message.data?.content?.href;
    const captionText = typeof rawContent?.title === "string" ? rawContent.title : "";

    // 1. Kiem tra caption dinh kem anh co link khong hop le khong
    if (antiLinkOpts.blockImageWithInvalidLink && captionText && hasDisallowedLink(captionText, allowedDomains)) {
      await api.deleteMessage(message, false).catch(console.error);
      isDeleteLink = true;
    }

    if (!isDeleteLink && linkImage) {
      // 2. Quet ma QR trong anh
      if (antiLinkOpts.blockAllQrImage || antiLinkOpts.blockInvalidQrLink) {
        const qrResult = await scanQRCode(linkImage);
        if (qrResult.success) {
          const qrContent = qrResult.data?.content || "";
          const qrIsDisallowedLink = hasDisallowedLink(qrContent, allowedDomains);

          if (antiLinkOpts.blockAllQrImage) {
            // Xoa moi anh co chua ma QR (tru khi la link trong whitelist neu muon, con lai xoa het)
            if (!qrContent || !isUrlAllowed(qrContent, allowedDomains)) {
              await api.deleteMessage(message, false).catch(console.error);
              isDeleteLink = true;
            }
          } else if (antiLinkOpts.blockInvalidQrLink && qrIsDisallowedLink) {
            await api.deleteMessage(message, false).catch(console.error);
            isDeleteLink = true;
          }
        }
      }

      // 3. Quet chu trong anh bang OCR xem co in link khong hop le khong
      if (!isDeleteLink && antiLinkOpts.blockImageWithInvalidLink) {
        const ocrText = await extractTextFromImage(linkImage);
        if (ocrText && hasDisallowedLink(ocrText, allowedDomains)) {
          await api.deleteMessage(message, false).catch(console.error);
          isDeleteLink = true;
        }
      }
    }
  }

  if (!isDeleteLink && isPlainText && hasDisallowedLink(content, allowedDomains)) {
    await api.deleteMessage(message, false).catch(console.error);
    isDeleteLink = true;
  }

  if (isDeleteLink) {
    if (!isUserWhiteList) {
      await updateLinkCount(
        api,
        message,
        threadId,
        senderId,
        senderName,
        botId,
        isAdminBox
      );
    }
  }
  return isDeleteLink;
}

async function updateLinkCount(
  api,
  message,
  threadId,
  senderId,
  senderName,
  botId,
  isAdminBox
) {
  const opts = getAntiLinkOptions();
  const memoryMs = (opts.memoryMinutes || 30) * 60 * 1000;
  const maxViolations = opts.maxViolations || 3;
  const userKey = `${threadId}:${senderId}`;

  if (!linkSendCount[userKey] || Date.now() - (linkSendTime[userKey] || 0) > memoryMs) {
    linkSendCount[userKey] = 0;
    linkSendTime[userKey] = Date.now();
  }

  linkSendCount[userKey]++;

  if (isAdminBox && senderId !== botId) {
    return;
  }

  if (linkSendCount[userKey] >= maxViolations) {
    delete linkSendCount[userKey];
    delete linkSendTime[userKey];
    await blockUser(api, message, threadId, senderId, senderName);
    return;
  }

  if (getNotifyOptions().warnOnDelete) {
    await sendWarningMessage(api, message, senderId, senderName, linkSendCount[userKey], maxViolations, opts.memoryMinutes || 30);
  }
}

async function blockUser(api, message, threadId, senderId, senderName) {
  try {
    const punished = await punishMember(api, threadId, [senderId]);
    if (punished === "none") return;

    // Nếu đã tắt cảnh cáo (warnOnDelete = false) -> chặn âm thầm, KHÔNG gửi ảnh/thông báo vào nhóm
    if (!getNotifyOptions().warnOnDelete) {
      return;
    }

    await api.sendMessage(
      {
        msg: `🚫 Thành viên [ ${senderName} ] đã bị chặn khỏi nhóm vì gửi link không hợp lệ quá nhiều lần!`,
        ttl: 60000,
      },
      threadId,
      MessageType.GroupMessage
    );
  } catch {
    console.error(`Không thể chặn người dùng ${senderName}`);
  }
}

async function sendWarningMessage(api, message, senderId, senderName, count, maxViolations = 3, memoryMinutes = 30) {
  try {
    // Không tiết lộ số lần / thời gian ghi nhớ để người vi phạm không lách được ngưỡng
    let caption = `⚠️ Cảnh cáo ${senderName}!\nNhóm cấm gửi link hoặc mã QR không hợp lệ. Tái phạm sẽ bị chặn khỏi nhóm!`;
    if (count >= maxViolations - 1) {
      caption = `⚠️ Cảnh cáo ${senderName}!\nVui lòng dừng gửi link không hợp lệ ngay, tái phạm sẽ bị chặn khỏi nhóm!`;
    }
    await api.sendMessage(
      {
        msg: caption,
        mentions: [
          MessageMention(senderId, senderName.length, "⚠️ Cảnh cáo ".length),
        ],
        quote: message,
        ttl: 300000,
      },
      message.threadId,
      MessageType.GroupMessage
    );
    await api.sendMessage(
      {
        msg: `Admin đã chặn gửi link trong nhóm, link của ${senderName} bị xóa!`,
        quote: message,
      },
      senderId,
      MessageType.DirectMessage
    );
  } catch (error) {
    console.error(`Không thể gửi tin nhắn tới ${senderId}:`, error.message);
  }
}
