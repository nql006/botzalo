import { MessageMention, MessageType } from "zlbotdqt";
import schedule from "node-schedule";
import { getGroupInfoData } from "../../service-dqt/info-service/group-info.js";
import { getUserInfoData } from "../../service-dqt/info-service/user-info.js";
import * as cv from "../../utils/canvas/index.js";
import { sendMessageStateQuote } from "../chat-zalo/chat-style/chat-style.js";
import { isInWhiteList } from "./white-list.js";
import { removeMention } from "../../utils/format-util.js";
import { getAntiState, updateAntiConfig, getNotifyOptions } from "./index.js";

const kickedUsers = new Set();
const userMessage = new Map();
const userMessageTimestamps = new Map();
const userWarnings = new Map();

const DEFAULT_ANTISPAM_CONFIG = {
  maxMessages: 3,          // 3 tin nhắn trong 5 giây -> spam nhanh
  timeWindowSec: 5,        // Cửa sổ tính spam nhanh (giây)
  repeatedThreshold: 3,    // 3 tin nhắn giống nhau trong 15 giây -> spam lặp
  repeatedWindowSec: 15,   // Cửa sổ tính spam lặp (giây)
  maxWarnings: 3,          // Số lần cảnh cáo trước khi chặn
  memoryMinutes: 30,       // Thời gian nhớ cảnh cáo (phút)
};

export function getAntiSpamConfig() {
  const antiState = getAntiState();
  if (!antiState.data.antiSpamConfig || typeof antiState.data.antiSpamConfig !== "object") {
    antiState.data.antiSpamConfig = { ...DEFAULT_ANTISPAM_CONFIG };
    antiState.hasChanges = true;
  }
  return { ...DEFAULT_ANTISPAM_CONFIG, ...antiState.data.antiSpamConfig };
}

export async function setAntiSpamConfig(patch) {
  const antiState = getAntiState();
  const cur = getAntiSpamConfig();
  antiState.data.antiSpamConfig = {
    maxMessages: Math.max(2, Math.min(Number(patch?.maxMessages) || cur.maxMessages, 30)),
    timeWindowSec: Math.max(1, Math.min(Number(patch?.timeWindowSec) || cur.timeWindowSec, 120)),
    repeatedThreshold: Math.max(2, Math.min(Number(patch?.repeatedThreshold) || cur.repeatedThreshold, 20)),
    repeatedWindowSec: Math.max(5, Math.min(Number(patch?.repeatedWindowSec) || cur.repeatedWindowSec, 300)),
    maxWarnings: Math.max(1, Math.min(Number(patch?.maxWarnings) || cur.maxWarnings, 10)),
    memoryMinutes: Math.max(1, Math.min(Number(patch?.memoryMinutes) || cur.memoryMinutes, 1440)),
  };
  antiState.hasChanges = true;
  await updateAntiConfig();
  return antiState.data.antiSpamConfig;
}

const MESSAGE_THRESHOLD_LONG = 3;     // 3 tin nhắn dài (>100 ký tự) -> spam dài

const SPAM_PATTERNS = {
  RAPID_MESSAGES: "RAPID_MESSAGES",
  REPEATED_CONTENT: "REPEATED_CONTENT",
  BULK_MESSAGES: "BULK_MESSAGES",
};

export async function antiSpam(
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
  const userKey = `${threadId}:${senderId}`;

  if (
    isAdminBox ||
    kickedUsers.has(userKey) ||
    isSelf ||
    isInWhiteList(groupSettings, threadId, senderId)
  ) {
    return false;
  }

  if (groupSettings[threadId]?.antiSpam ?? false) {
    const cfg = getAntiSpamConfig();
    const historyWindowMs = Math.max(cfg.timeWindowSec, cfg.repeatedWindowSec) * 1000;
    // Dùng Date.now() đồng nhất để không bị lỗi lệch đồng hồ giữa VPS và server Zalo
    const currentTime = Date.now();

    if (!userMessageTimestamps.has(userKey)) {
      userMessageTimestamps.set(userKey, []);
    }
    if (!userMessage.has(userKey)) {
      userMessage.set(userKey, []);
    }

    const timestamps = userMessageTimestamps.get(userKey);
    timestamps.push({
      time: currentTime,
      content: message.data.content,
      length: typeof message.data.content === "string" ? message.data.content.length : 0,
    });

    const recentMessages = userMessage.get(userKey);
    recentMessages.push({ time: currentTime, msg: message });

    const recentTimestamps = timestamps.filter(
      (msg) => currentTime - msg.time <= historyWindowMs
    );
    const keptMessages = recentMessages.filter(
      (item) => currentTime - item.time <= historyWindowMs
    );

    userMessageTimestamps.set(userKey, recentTimestamps);
    userMessage.set(userKey, keptMessages);

    const spamAnalysis = analyzeSpamBehavior(recentTimestamps, currentTime, cfg);

    if (spamAnalysis.isSpam) {
      // Xóa bộ đệm tin nhắn vừa spam để tránh kích hoạt trùng lặp liên tiếp
      const spamMsgsToDelete = [...(userMessage.get(userKey) || [])];
      userMessageTimestamps.set(userKey, []);
      userMessage.set(userKey, []);

      try {
        console.log(`[Anti-Spam] Phát hiện ${senderName} (${senderId}) spam (${spamAnalysis.type}) tại nhóm ${threadId} | botIsAdminBox=${botIsAdminBox}`);

        // Xóa các tin nhắn spam trong nhóm nếu bot có quyền Phó/Trưởng nhóm
        if (botIsAdminBox) {
          for (const item of spamMsgsToDelete) {
            await api.deleteMessage(item.msg, false).catch(() => {});
          }
        }

        const warningResult = await handleWarning(
          api,
          message,
          threadId,
          senderId,
          senderName,
          userKey,
          spamAnalysis.type,
          botIsAdminBox
        );

        if (warningResult.shouldBlock && botIsAdminBox) {
          await handleSpamDetected(
            api,
            message,
            threadId,
            senderId,
            senderName,
            userKey,
            spamAnalysis.type
          );
        }
        return true;
      } catch (error) {
        console.error("Lỗi khi xử lý spam:", error);
      }
    }
  }
  return false;
}

function analyzeSpamBehavior(messages, currentTime, cfg) {
  const rapidWindowMs = (cfg.timeWindowSec || 5) * 1000;
  // 1. Kiểm tra gửi tin nhắn quá nhanh
  const rapidMessages = messages.filter((m) => currentTime - m.time <= rapidWindowMs);
  if (rapidMessages.length >= (cfg.maxMessages || 3)) {
    return { isSpam: true, type: SPAM_PATTERNS.RAPID_MESSAGES };
  }

  // 2. Kiểm tra gửi nội dung lặp lại
  const contentMap = new Map();
  for (const msg of messages) {
    let normalizedContent = "";

    if (typeof msg.content === "object") {
      normalizedContent = normalizeObjectContent(msg.content);
    } else {
      normalizedContent = String(msg.content || "").trim();
    }

    if (normalizedContent) {
      let isContentSimilar = false;
      for (const [existingContent] of contentMap) {
        const similarity = calculateContentSimilarity(
          normalizedContent,
          existingContent
        );
        if (similarity > 0.8) {
          const count = contentMap.get(existingContent) + 1;
          contentMap.set(existingContent, count);
          if (count >= (cfg.repeatedThreshold || 3)) {
            return { isSpam: true, type: SPAM_PATTERNS.REPEATED_CONTENT };
          }
          isContentSimilar = true;
          break;
        }
      }

      if (!isContentSimilar) {
        contentMap.set(normalizedContent, 1);
      }
    }
  }

  // 3. Kiểm tra gửi nhiều tin nhắn dài liên tiếp
  const longMessages = messages.filter((msg) => {
    const contentLength =
      typeof msg.content === "object"
        ? JSON.stringify(msg.content).length
        : msg.content?.length || 0;
    return contentLength > 100;
  });

  if (longMessages.length >= MESSAGE_THRESHOLD_LONG) {
    return { isSpam: true, type: SPAM_PATTERNS.BULK_MESSAGES };
  }

  return { isSpam: false };
}

function normalizeObjectContent(content) {
  try {
    if (!content) return "";

    if (content.title) return content.title;
    if (content.text) return content.text;
    if (content.caption) return content.caption;
    if (content.description) return content.description;
    if (content.message) return content.message;

    const contentCopy = { ...content };
    delete contentCopy.timestamp;
    delete contentCopy.id;
    delete contentCopy.time;
    delete contentCopy.date;

    return JSON.stringify(contentCopy);
  } catch (error) {
    console.error("Lỗi khi chuẩn hóa content:", error);
    return "";
  }
}

function calculateContentSimilarity(str1, str2) {
  if (typeof str1 !== "string" || typeof str2 !== "string") {
    return 0;
  }

  str1 = str1.toLowerCase().trim();
  str2 = str2.toLowerCase().trim();

  if (str1 === str2) return 1;

  const maxLength = Math.max(str1.length, str2.length);
  if (maxLength === 0) return 1;

  const distance = levenshteinDistance(str1, str2);
  return 1 - distance / maxLength;
}

function levenshteinDistance(str1, str2) {
  const m = str1.length;
  const n = str2.length;
  const dp = Array(m + 1)
    .fill()
    .map(() => Array(n + 1).fill(0));

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (str1[i - 1] === str2[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] = Math.min(
          dp[i - 1][j - 1] + 1,
          dp[i - 1][j] + 1,
          dp[i][j - 1] + 1
        );
      }
    }
  }

  return dp[m][n];
}

async function handleSpamDetected(
  api,
  message,
  threadId,
  senderId,
  senderName,
  userKey,
  spamType
) {
  let imagePath = null;
  try {
    // Luôn chặn thành viên trước để đảm bảo kick thành công kể cả khi tạo ảnh lỗi
    await api.blockUsers(threadId, [senderId]);
    kickedUsers.add(userKey);

    try {
      const groupInfo = await getGroupInfoData(api, threadId);
      const userInfo = await getUserInfoData(api, senderId);
      imagePath = await cv.createBlockSpamImage(
        userInfo,
        groupInfo.name,
        groupInfo.groupType,
        userInfo.gender
      );
    } catch (imgErr) {
      console.error("Không thể tạo ảnh thông báo chặn spam:", imgErr.message);
    }

    let spamMessage = "spam tin nhắn";
    switch (spamType) {
      case SPAM_PATTERNS.RAPID_MESSAGES:
        spamMessage = "gửi tin nhắn quá nhanh";
        break;
      case SPAM_PATTERNS.REPEATED_CONTENT:
        spamMessage = "gửi tin nhắn lặp lại nhiều lần";
        break;
      case SPAM_PATTERNS.BULK_MESSAGES:
        spamMessage = "gửi nhiều tin nhắn dài trong thời gian ngắn";
        break;
    }

    await api.sendMessage(
      {
        msg: `Thành viên [ ${senderName} ] đã bị chặn do ${spamMessage}! 🚫`,
        attachments: imagePath ? [imagePath] : [],
      },
      threadId,
      MessageType.GroupMessage
    );

    try {
      await api.sendMessage(
        {
          msg: `Bạn đã bị chặn do ${spamMessage}! 🚫\nVui lòng không lặp lại hành vi này.`,
          attachments: imagePath ? [imagePath] : [],
        },
        senderId,
        MessageType.DirectMessage
      );
    } catch (error) {
      console.error(`Không thể gửi tin nhắn tới ${senderId}:`, error.message);
    }
  } catch (error) {
    console.error("Lỗi khi xử lý kick spam:", error);
  } finally {
    if (imagePath) {
      await cv.clearImagePath(imagePath);
    }
  }

  setTimeout(() => {
    kickedUsers.delete(userKey);
  }, 5000);

  userMessage.delete(userKey);
  userMessageTimestamps.delete(userKey);
}

async function handleWarning(
  api,
  message,
  threadId,
  senderId,
  senderName,
  userKey,
  spamType,
  botIsAdminBox = true
) {
  if (!userWarnings.has(userKey)) {
    userWarnings.set(userKey, {
      count: 0,
      lastWarningTime: Date.now(),
    });
  }

  const cfg = getAntiSpamConfig();
  const memoryMs = (cfg.memoryMinutes || 30) * 60 * 1000;
  const maxWarnings = cfg.maxWarnings || 3;

  const warning = userWarnings.get(userKey);
  const currentTime = Date.now();

  if (currentTime - warning.lastWarningTime > memoryMs) {
    warning.count = 0;
  }

  warning.count++;
  warning.lastWarningTime = currentTime;

  const safeName = senderName || "Thành viên";
  const shouldWarn = getNotifyOptions().warnOnDelete;
  if (warning.count < maxWarnings) {
    if (shouldWarn) {
      const prefixText = "⚠️ Cảnh cáo ";
      let caption = `${prefixText}${safeName} (lần ${warning.count}/${maxWarnings})!\nChậm cái tay lại bạn êy, đừng spam tin nhắn!`;
      if (warning.count === maxWarnings - 1) {
        caption = `${prefixText}${safeName} (lần ${warning.count}/${maxWarnings})!\nNhắn chậm lại, thêm 1 lần nữa trong ${cfg.memoryMinutes} phút sẽ bị chặn khỏi nhóm!`;
      }
      if (!botIsAdminBox) {
        caption += "\n(Lưu ý: Hãy cấp quyền Phó nhóm cho Bot để Bot có thể xóa tin & chặn spam)";
      }
      await api.sendMessage(
        {
          msg: caption,
          mentions: senderName ? [MessageMention(senderId, safeName.length, prefixText.length)] : [],
          ttl: 15000,
        },
        threadId,
        MessageType.GroupMessage
      );
    }
    return { shouldBlock: false };
  } else {
    userWarnings.delete(userKey);
    if (!botIsAdminBox) {
      if (shouldWarn) {
        await api.sendMessage(
          {
            msg: `🚫 ${safeName} đã vi phạm spam ${maxWarnings}/${maxWarnings} lần! (Bot cần quyền Phó nhóm để tự động chặn thành viên này)`,
            ttl: 15000,
          },
          threadId,
          MessageType.GroupMessage
        );
      }
      return { shouldBlock: false };
    }
    return { shouldBlock: true };
  }
}

schedule.scheduleJob("*/1 * * * *", () => {
  const cfg = getAntiSpamConfig();
  const memoryMs = (cfg.memoryMinutes || 30) * 60 * 1000;
  const currentTime = Date.now();
  for (const [userKey, warning] of userWarnings.entries()) {
    if (currentTime - warning.lastWarningTime > memoryMs) {
      userWarnings.delete(userKey);
    }
  }
});

export async function handleAntiSpamCommand(
  api,
  message,
  groupSettings
) {
  const threadId = message.threadId;
  const content = removeMention(message);
  const status = content.split(" ")[1];

  if (!groupSettings[threadId]) {
    groupSettings[threadId] = {};
  }

  let newStatus;
  if (status === "on") {
    groupSettings[threadId].antiSpam = true;
    newStatus = "bật";
  } else if (status === "off") {
    groupSettings[threadId].antiSpam = false;
    newStatus = "tắt";
  } else {
    groupSettings[threadId].antiSpam = !groupSettings[threadId].antiSpam;
    newStatus = groupSettings[threadId].antiSpam ? "bật" : "tắt";
  }
  const caption = `Chức năng chống spam đã được ${newStatus}!`;
  await sendMessageStateQuote(
    api,
    message,
    caption,
    groupSettings[threadId].antiSpam,
    300000
  );

  return true;
}
