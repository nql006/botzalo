import { GroupEventType, MessageType } from "../api-zalo/models/index.js";
import { getUserInfoData } from "../service-dqt/info-service/user-info.js";
import * as cv from "../utils/canvas/index.js";
import { readGroupSettings } from "../utils/io-json.js";
import { getBotId, isAdmin } from "../index.js";

const blockedMembers = new Map();
const BLOCK_CHECK_TIMEOUT = 300;

async function sendGroupMessage(api, threadId, imagePath, messageText) {
  const message = messageText ? messageText : "";
  try {
    await api.sendMessage(
      {
        msg: message,
        attachments: imagePath ? [imagePath] : [],
      },
      threadId,
      MessageType.GroupMessage
    );
  } catch (error) {
    console.error("Lỗi khi gửi tin nhắn tới group:", error);
  }
}

export async function gruopEvents(api, event) {
  const type = event.type;
  const { updateMembers } = event.data;
  const groupName = event.data.groupName;
  const threadId = event.threadId;
  const groupType = event.data.groupType;
  const idAction = event.data.sourceId;

  const groupSettings = readGroupSettings();
  const threadSettings = groupSettings[threadId] || {};
  const isJoinEvent = type === GroupEventType.JOIN;
  const isLeaveLikeEvent =
    type === GroupEventType.LEAVE ||
    type === GroupEventType.REMOVE_MEMBER ||
    type === GroupEventType.BLOCK_MEMBER;

  if ((isJoinEvent && threadSettings.welcomeGroup !== true) || (isLeaveLikeEvent && threadSettings.byeGroup !== true)) {
    return;
  }

  if (updateMembers) {
    if (updateMembers.length === 1) {
      const user = updateMembers[0];
      const userId = user.id;
      const userInfo = await getUserInfoData(api, userId);
      const userActionInfo = await getUserInfoData(api, idAction);
      const idBot = getBotId();
      const userActionName = userActionInfo.name;
      const isAdminBot = isAdmin(userId, threadId);

      let imagePath = null;
      let messageText = "";

      switch (type) {
        case GroupEventType.JOIN_REQUEST:
          console.log(event);
          break;

        case GroupEventType.JOIN:
          if (threadSettings.welcomeGroup === true) {
            if (threadSettings.welcomeImage === true) {
              imagePath = await cv.createWelcomeImage(userInfo, groupName, groupType, userActionName, isAdminBot);
            } else {
              messageText = `👋 Chào mừng ${userInfo.name} đã tham gia nhóm ${groupName}!`;
            }
          }
          break;

        case GroupEventType.LEAVE:
          if (idBot !== idAction && threadSettings.byeGroup === true) {
            if (threadSettings.byeImage === true) {
              imagePath = await cv.createGoodbyeImage(userInfo, groupName, groupType, isAdminBot);
            } else {
              messageText = `👋 Tạm biệt ${userInfo.name} đã rời khỏi nhóm ${groupName}.`;
            }
          }
          break;

        case GroupEventType.REMOVE_MEMBER:
          if (idBot !== idAction && threadSettings.byeGroup === true) {
            if (!blockedMembers.has(userId)) {
              await new Promise((resolve) => setTimeout(resolve, BLOCK_CHECK_TIMEOUT));
              if (!blockedMembers.has(userId)) {
                if (threadSettings.byeImage === true) {
                  imagePath = await cv.createKickImage(userInfo, groupName, groupType, userInfo.genderId, userActionName, isAdminBot);
                } else {
                  messageText = `🚫 ${userInfo.name} đã bị ${userActionName} mời khỏi nhóm ${groupName}.`;
                }
              }
            }
          }
          break;

        case GroupEventType.BLOCK_MEMBER:
          if (idBot !== idAction && threadSettings.byeGroup === true) {
            blockedMembers.set(userId, Date.now());
            if (threadSettings.byeImage === true) {
              imagePath = await cv.createBlockImage(userInfo, groupName, groupType, userInfo.genderId, userActionName, isAdminBot);
            } else {
              messageText = `⛔ ${userInfo.name} đã bị ${userActionName} chặn khỏi nhóm ${groupName}.`;
            }
            setTimeout(() => {
              blockedMembers.delete(userId);
            }, 1000);
          }
          break;

        default:
          return;
      }

      if (imagePath || messageText) {
        await sendGroupMessage(api, threadId, imagePath, messageText);
        if (imagePath) await cv.clearImagePath(imagePath);
      }
    } else if (type === GroupEventType.JOIN && updateMembers.length > 1 && threadSettings.welcomeGroup === true) {
      const userActionInfo = await getUserInfoData(api, idAction);
      const userActionName = userActionInfo.name;
      for (const user of updateMembers) {
        const userId = user.id;
        const userInfo = await getUserInfoData(api, userId);

        if (threadSettings.welcomeImage === true) {
          const imagePath = await cv.createWelcomeImage(userInfo, groupName, groupType, userActionName, isAdmin(userId, threadId));
          await sendGroupMessage(api, threadId, imagePath, "");
          await cv.clearImagePath(imagePath);
        } else {
          await sendGroupMessage(api, threadId, null, `👋 Chào mừng ${userInfo.name} đã tham gia nhóm ${groupName}!`);
        }
      }
    }
  } else {
    switch (type) {
      case GroupEventType.JOIN_REQUEST:
        if (threadSettings.memberApprove) {
          await api.handleGroupPendingMembers(threadId, true);
        }
        break;
    }
  }
}
