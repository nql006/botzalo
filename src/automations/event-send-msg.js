import schedule from "node-schedule";
import { MessageMention, MessageType } from "zlbotdqt";

import { getConnectedClientsCount, getIO, recordInboxMessage, getAutoReplyPrivateConfig } from "../web-service/web-server.js";

import { getBotId, isAdmin, admins, checkDisableProphylacticConfig } from "../index.js";

import { antiLink } from "../service-dqt/anti-service/anti-link.js";
import { antiAds } from "../service-dqt/anti-service/anti-ads.js";
import { antiSpam } from "../service-dqt/anti-service/anti-spam.js";
import { antiBadWord } from "../service-dqt/anti-service/anti-badword.js";
import { antiNotText } from "../service-dqt/anti-service/anti-not-text.js";
import { handleMute } from "../service-dqt/anti-service/mute-user.js";

import { Reactions } from "../api-zalo/index.js";
import { handleOnChatUser, handleOnReplyFromUser } from "../service-dqt/service.js";

// import { chatWithSimsimi } from "../service-dqt/chat-bot/simsimi/simsimi-api.js";
import { handleChatBot } from "../service-dqt/chat-bot/bot-learning/dqt-bot.js";

import { getGroupAdmins, getGroupInfoData } from "../service-dqt/info-service/group-info.js";
import { getUserInfoData } from "../service-dqt/info-service/user-info.js";

import { handleAdminHighLevelCommands } from "../commands/bot-manager/admin-manager.js";

import { updateUserRank } from "../service-dqt/info-service/rank-chat.js";

import { pushMessageToWebLog } from "../utils/io-json.js";
import { handleCommand, initGroupSettings, handleCommandPrivate } from "../commands/command.js";
import { logMessageToFile, readGroupSettings } from "../utils/io-json.js";

import { canvasTest, superCheckBox, testFutureGroup, testFutureUser } from "./ndq-test.js";
import { antiNude } from "../service-dqt/anti-service/anti-nude/anti-nude.js";
import { isUserBlocked } from "../commands/bot-manager/group-manage.js";
import { callGeminiAPI } from "../service-dqt/api-crawl/assistant-ai/gemini.js";
import { removeMention } from "../utils/format-util.js";
import { getBotPronouns } from "../utils/bot-pronouns.js";
import { getGlobalPrefix } from "../service-dqt/service.js";

const userLastMessageTime = new Map();
const COOLDOWN_TIME = 1000;

const lastBusinessCardTime = new Map();
const BUSINESS_CARD_COOLDOWN = 60 * 60 * 1000;

async function canReplyToUser(senderId) {
  const currentTime = Date.now();
  const lastMessageTime = userLastMessageTime.get(senderId);

  if (!lastMessageTime || currentTime - lastMessageTime >= COOLDOWN_TIME) {
    userLastMessageTime.set(senderId, currentTime);
    return true;
  }
  return false;
}

export async function checkAndSendBusinessCard(api, senderId, senderName) {
  if (isAdmin(senderId)) return false;
  const autoCfg = getAutoReplyPrivateConfig();
  if (!autoCfg.enabled) return false;

  const currentTime = Date.now();
  const lastSentTime = lastBusinessCardTime.get(senderId);

  if (!lastSentTime || currentTime - lastSentTime >= BUSINESS_CARD_COOLDOWN) {
    lastBusinessCardTime.set(senderId, currentTime);
    const idBot = getBotId();
    const replyMsg = String(autoCfg.message || "").replace(/\{name\}/g, senderName || "bạn");
    if (replyMsg) {
      await api.sendMessage(
        { msg: replyMsg },
        senderId,
        MessageType.DirectMessage
      );
    }
    if (autoCfg.sendBusinessCard && admins.length > 0) {
      for (const userId of admins) {
        if (userId != idBot) {
          await api.sendBusinessCard(null, userId, null, MessageType.DirectMessage, senderId);
        }
      }
    }
    return true;
  }
  return false;
}

schedule.scheduleJob("*/1 * * * *", () => {
  const currentTime = Date.now();
  for (const [userId, lastTime] of userLastMessageTime.entries()) {
    if (currentTime - lastTime > 60000) {
      userLastMessageTime.delete(userId);
    }
  }
  for (const [userId, lastTime] of lastBusinessCardTime.entries()) {
    if (currentTime - lastTime > BUSINESS_CARD_COOLDOWN) {
      lastBusinessCardTime.delete(userId);
    }
  }
  checkDisableProphylacticConfig();
});

export async function messagesUser(api, message) {
  const senderId = message.data.uidFrom;
  const threadId = message.threadId;
  let content = message.data.content;
  const isPlainText = typeof message.data.content === "string";
  const senderName = message.data.dName;
  let isAdminLevelHighest = false;
  let isAdminBot = false;
  isAdminLevelHighest = isAdmin(senderId);
  isAdminBot = isAdmin(senderId, threadId);
  const idBot = getBotId();
  const io = getIO();
  let isSelf = idBot === senderId;
  const contentText = isPlainText
    ? content
    : content.href
      ? "Caption: " + content.title + "\nLink: " + content.href
      : content.catId
        ? "Sticker ID: " + content.id + " | " + content.catId + " | " + content.type
        : null;

  switch (message.type) {
    case MessageType.DirectMessage: {
      let dmAvatar = "";
      try {
        const userInfo = await api.getGroupMembers([senderId + "_0"]);
        dmAvatar = userInfo?.profiles?.[senderId]?.avatar || "";
      } catch {}
      if (!isSelf) {
        recordInboxMessage({
          threadId,
          senderId,
          senderName,
          avatar: dmAvatar,
          content,
          isSelf: false,
          timestamp: Date.now(),
        });
      }
      if (getConnectedClientsCount() > 0) {
        pushMessageToWebLog(io, "Tin Nhắn Riêng Tư", senderName, content, dmAvatar);
      }
      if (contentText) {
        const logMessage = `Có Mesage Riêng tư mới:
              - Sender Name: [ ${senderName} ] | ID: ${threadId}
              - Content: ${contentText}\n`;
        logMessageToFile(logMessage);
      }
      if (isPlainText) {
        let continueProcessingChat = true;
        continueProcessingChat = !isUserBlocked(senderId);
        // continueProcessingChat = continueProcessingChat && (isAdminLevelHighest && !isSelf) && !(await testFutureUser(api, message));
        continueProcessingChat = continueProcessingChat && (await canReplyToUser(senderId));
        continueProcessingChat = continueProcessingChat && !(await handleOnReplyFromUser(api, message));
        if (continueProcessingChat) {
          const commandResult = await handleCommandPrivate(api, message);
          continueProcessingChat = continueProcessingChat && commandResult === 1 && !isSelf;
          continueProcessingChat =
            continueProcessingChat && !(!isSelf && (await checkAndSendBusinessCard(api, senderId, senderName)));
          // continueProcessingChat = continueProcessingChat && (await chatWithSimsimi(api, message));
        }
      }
      break;
    }
    case MessageType.GroupMessage: {
      let groupAdmins = [];
      let nameGroup = "";
      let isAdminBox = false;
      let botIsAdminBox = false;
      let groupInfo = {};
      if (threadId) {
        groupInfo = await getGroupInfoData(api, threadId);
        groupAdmins = (await getGroupAdmins(groupInfo)).map(String);
        botIsAdminBox = groupAdmins.includes(String(idBot));
        nameGroup = groupInfo.name;
        isAdminBox = isAdmin(senderId, threadId, groupAdmins);
      }

      if (contentText) {
        const logMessage = `Có Mesage nhóm mới:
              - Tên Nhóm: ${nameGroup} | Group ID: ${threadId}
              - Người Gửi: ${senderName} | Sender ID: ${senderId}
              - Nội Dung: ${contentText}\n`;
        logMessageToFile(logMessage);
      }

      const groupSettings = readGroupSettings();
      initGroupSettings(groupSettings, threadId, nameGroup);
      if (getConnectedClientsCount() > 0) {
        pushMessageToWebLog(io, nameGroup, senderName, content, groupInfo.avt);
      }

      if (!isSelf) {
        updateUserRank(threadId, senderId, message.data.dName, nameGroup);
      }

      let handleChat = true;
      handleChat = !(await antiSpam(api, message, isAdminBox, groupSettings, botIsAdminBox, isSelf));
      handleChat = handleChat && !(await handleMute(api, message, groupSettings, isAdminBox, botIsAdminBox, isSelf));
      handleChat = handleChat && !(await antiBadWord(api, message, groupSettings, isAdminBox, botIsAdminBox, isSelf));
      handleChat = handleChat && !(await superCheckBox(api, message, isSelf, botIsAdminBox, isAdminBox));
      handleChat = handleChat && !isUserBlocked(senderId);
      const numberHandleCommand = await handleCommand(
        api,
        message,
        groupInfo,
        groupAdmins,
        groupSettings,
        isAdminLevelHighest,
        isAdminBot,
        isAdminBox,
        handleChat
      );
      if (isPlainText) {
        // numberHandleCommand = -1: Không Có Lệnh Nào Được Xử Lý
        // numberHandleCommand = 1: Đã Xử Lý Lệnh activeBot
        // numberHandleCommand = 2: Bỏ Qua Xử Lý Lệnh Chat Bot
        // numberHandleCommand = 3: Đã Xử Lý Lệnh Quản Trị
        // numberHandleCommand = 5: Đã Xử Lý Lệnh Game
        // numberHandleCommand = 99: Phát Hiện Dùng Lệnh, Check Lệnh Hiện Tại (Nếu Không Có Lệnh Nào Được Xử Lý -> Đưa Ra Gợi Ý)
        handleChat = handleChat && groupSettings[threadId].activeBot === true;
        handleChat = handleChat && !isSelf;
        if (handleChat || (!isSelf && isAdminBot)) {
          await handleOnChatUser(api, message, numberHandleCommand === 5, groupSettings);
        }
        if (handleChat || isAdminBot) {
          handleChat = await handleOnReplyFromUser(
            api,
            message,
            groupInfo,
            groupAdmins,
            groupSettings,
            isAdminLevelHighest,
            isAdminBot,
            isAdminBox,
            handleChat || isAdminBot
          );
        }
        if (!isSelf) {
          // Tach rieng cong tac "Bot AI Tra Loi" (aiReply) khoi "Bat Bot" (activeBot)
          const mentions = message.data.mentions || [];
          const isBotMentioned =
            Array.isArray(mentions) && mentions.some((m) => String(m.uid) === String(idBot));
          if (
            groupSettings[threadId].aiReply === true &&
            numberHandleCommand === -1 &&
            isBotMentioned
          ) {
            const promptText = removeMention(message).trim();
            const prefix = getGlobalPrefix();
            const { self, selfCapitalized, recipient } = getBotPronouns(message);
            if (!promptText) {
              const greeting = self === "con" ? "👋 Dạ bố " : "👋 Con ";
              await api.sendMessage(
                {
                  msg: `${greeting}${senderName}, có chuyện gì thế? Nhắn câu hỏi kèm tag ${self} hoặc gõ ${prefix}help để xem danh sách lệnh nhé!`,
                  quote: message,
                  mentions: [MessageMention(senderId, senderName.length, greeting.length)],
                },
                threadId,
                message.type
              );
            } else {
              let replyText = "";
              try {
                replyText = await callGeminiAPI(api, message, `${senderName}: ${promptText}`, senderId);
              } catch (aiErr) {
                console.error("Lỗi @tag Bot gọi Gemini:", aiErr?.message || aiErr);
                if (aiErr?.message === "NO_GEMINI_KEY") {
                  replyText = `${selfCapitalized} đã nghe ${recipient} nói "${promptText}". Để dùng AI, quản trị bot cần thêm Gemini API Key trong Web Panel → Cài đặt IP / Port.`;
                } else {
                  replyText = `Xin lỗi ${recipient}, Gemini đang báo lỗi: ${aiErr?.message || "Thử lại sau nhé!"}`;
                }
              }
              if (replyText) {
                await api.sendMessage(
                  {
                    msg: `${senderName} ${replyText}`,
                    quote: message,
                    mentions: [MessageMention(senderId, senderName.length, 0)],
                  },
                  threadId,
                  message.type
                );
              }
            }
          } else {
            await handleChatBot(api, message, threadId, groupSettings, nameGroup, numberHandleCommand === 2);
          }
        }
      }

      await Promise.all([
        antiNotText(api, message, isAdminBox, groupSettings, botIsAdminBox, isSelf),
        antiLink(api, message, isAdminBox, groupSettings, botIsAdminBox, isSelf),
        antiAds(api, message, isAdminBox, groupSettings, botIsAdminBox, isSelf),
        antiNude(api, message, isAdminBox, groupSettings, botIsAdminBox, isSelf)
      ]);
      break;
    }
  }
}
