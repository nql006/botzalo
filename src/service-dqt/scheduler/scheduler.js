import schedule from "node-schedule";
import fs from "fs";
import { readGroupSettings, writeGroupSettings } from "../../utils/io-json.js";
import { MessageType } from "../../api-zalo/index.js";
import { handleRandomChartZingMp3, prepareRandomChartZingMp3 } from "../api-crawl/music/zingmp3.js";
import { getRandomVideoFromArray, searchVideoTiktok } from "../api-crawl/tiktok/tiktok-service.js";
import { prepareRandomGirlVideo, sendRandomGirlVideo } from "../chat-zalo/chat-special/send-video/send-video.js";
import { sendVoiceMusicNotQuote } from "../chat-zalo/chat-special/send-voice/send-voice.js";

const SEND_TASK_GROUP_DELAY_MS = 1800;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function getSendTaskThreads(groupSettings) {
  return Object.keys(groupSettings).filter((threadId) => Boolean(groupSettings[threadId]?.sendTask));
}

const scheduledTasks = [
  {
    cronExpression: "5 3 * * *",
    task: async (api) => {
      const caption = `> SendTask 03:05 <\nNgày mới chúc các bạn may mắn!\n\n`;
      const timeToLive = 1000 * 60 * 60 * 3;
      await sendTaskMusic(api, caption, timeToLive);
    },
  },
  {
    cronExpression: "5 6 * * *",
    task: async (api) => {
      const caption =
        `> SendTask 06:05 <\nThức dậy cho một ngày mới\nđầy năng lượng thôi nào!` + `\n\nĐón bình minh ngày mới cùng tớ nhé!!!`;
      const timeToLive = 1000 * 60 * 60 * 3;
      await sendTaskVideo(api, caption, timeToLive, `ngắm bình minh chill ${Date.now()}`);
    },
  },
  {
    cronExpression: "5 9 * * *",
    task: async (api) => {
      const caption =
        `> SendTask 09:05 <\nChào buổi sáng\ncùng đón nắng ấm suơng mưa nhé!` + `\n\nGiải trí một chút để bớt căng thẳng thôi nào!!!`;
      const timeToLive = 1000 * 60 * 60 * 3;
      await sendTaskVideo(api, caption, timeToLive, `nhạc chill cảnh đẹp ${Date.now()}`);
    },
  },
  {
    cronExpression: "5 10 * * *",
    task: async (api) => {
      const caption = `> SendTask 10:05 <\nChào một buổi trưa đầy năng lượng!` + `\n\nCung cấp vitamin gái cho anh em đây!!!`;
      const timeToLive = 1000 * 60 * 60 * 1;
      await sendTaskGirlVideo(api, caption, timeToLive);
    },
  },
  {
    cronExpression: "5 11 * * *",
    task: async (api) => {
      const caption = `> SendTask 11:05 <\nChào một buổi trưa đầy năng lượng!` + `\n\nCung cấp vitamin gái cực sexy cho anh em đây!!!`;
      const timeToLive = 1000 * 60 * 60 * 1;
      await sendTaskGirlVideo(api, caption, timeToLive, "sexy");
    },
  },
  {
    cronExpression: "5 12 * * *",
    task: async (api) => {
      const caption = `> SendTask 12:05 <\nChào một buổi trưa đầy năng lượng!` + `\n\nGiải trí với nữ cosplay cho anh em đây!!!`;
      const timeToLive = 1000 * 60 * 60 * 1;
      await sendTaskGirlVideo(api, caption, timeToLive, "cosplay");
    },
  },
  {
    cronExpression: "5 13 * * *",
    task: async (api) => {
      const caption = `> SendTask 13:05 <\nChào một buổi trưa đầy năng lượng!` + `\n\nGiải trí anime cho bớt căng não anh em nhé!!!`;
      const timeToLive = 1000 * 60 * 60 * 1;
      await sendTaskGirlVideo(api, caption, timeToLive, "anime");
    },
  },
  {
    cronExpression: "5 14 * * *",
    task: async (api) => {
      const caption = `> SendTask 14:05 <\nChào một buổi trưa đầy năng lượng!` + `\n\nCung cấp vitamin gái cho anh em đây!!!`;
      const timeToLive = 1000 * 60 * 60 * 1;
      await sendTaskGirlVideo(api, caption, timeToLive);
    },
  },
  {
    cronExpression: "5 15 * * *",
    task: async (api) => {
      const caption = `> SendTask 15:05 <\nChào một buổi xế chiều đầy năng lượng!` + `\n\nCung cấp vitamin gái cực sexy cho anh em đây!!!`;
      const timeToLive = 1000 * 60 * 60 * 1;
      await sendTaskGirlVideo(api, caption, timeToLive, "sexy");
    },
  },
  {
    cronExpression: "5 16 * * *",
    task: async (api) => {
      const caption = `> SendTask 16:05 <\nChào một buổi xế chiều đầy năng lượng!` + `\n\nGiải trí với nữ cosplay cho anh em đây!!!`;
      const timeToLive = 1000 * 60 * 60 * 1;
      await sendTaskGirlVideo(api, caption, timeToLive, "cosplay");
    },
  },
  {
    cronExpression: "5 17 * * *",
    task: async (api) => {
      const caption = `> SendTask 17:05 <\nChúc buổi chiều thật chill và vui vẻ nhé!` + `\n\nĐón hoàng hôn ánh chiều tà thôi nào!!!`;
      const timeToLive = 1000 * 60 * 60 * 2;
      await sendTaskVideo(api, caption, timeToLive, `ngắm hoàng hôn chill ${Date.now()}`);
    },
  },
  {
    cronExpression: "5 19 * * *",
    task: async (api) => {
      const caption = `> SendTask 19:05 <\nChúc các bạn một buổi tối vui vẻ bên gia đình!` + `\n\nThư giãn cuối ngày thôi nào!!!`;
      const timeToLive = 1000 * 60 * 60 * 1;
      await sendTaskVideo(api, caption, timeToLive, "âm nhạc nhẹ nhàng");
    },
  },
  {
    cronExpression: "5 20 * * *",
    task: async (api) => {
      const caption = `> SendTask 20:05 <\nGiải trí bằng 1 bài nhạc` + `\ncho thời gian tỉnh táo nhất trong ngày!\n\n`;
      const timeToLive = 1000 * 60 * 60 * 2;
      await sendTaskMusic(api, caption, timeToLive);
    },
  },
  {
    cronExpression: "5 22 * * *",
    task: async (api) => {
      const caption = `> SendTask 22:05 <\nChúc các bạn ngủ ngon!\n\n`;
      const timeToLive = 1000 * 60 * 60 * 5;
      await sendTaskMusic(api, caption, timeToLive);
    },
  }
];

async function sendTaskGirlVideo(api, caption, timeToLive, type = "default") {
  const groupSettings = readGroupSettings();
  const threadIds = getSendTaskThreads(groupSettings);
  if (threadIds.length === 0) {
    console.log(`[SendTask] Không có nhóm nào đang bật sendTask.`);
    return { total: 0, success: 0, failed: 0, errors: [] };
  }

  console.log(`[SendTask] Bắt đầu gửi video (${type}) tới ${threadIds.length} nhóm...`);
  const prepared = await prepareRandomGirlVideo(api, threadIds, type);
  let successCount = 0;
  const errors = [];

  for (let i = 0; i < threadIds.length; i++) {
    const threadId = threadIds[i];
    const message = {
      threadId: threadId,
      type: MessageType.GroupMessage,
    };
    try {
      if (prepared) {
        await api.sendVideo({
          videoUrl: prepared.videoUrl,
          thumbnail: prepared.thumbnail,
          duration: prepared.duration,
          width: prepared.width,
          height: prepared.height,
          fileSize: prepared.fileSize,
          threadId: message.threadId,
          threadType: message.type,
          message: {
            text: caption,
          },
          ttl: timeToLive,
        });
        successCount++;
      } else {
        const sent = await sendRandomGirlVideo(api, message, caption, type, timeToLive);
        if (sent) {
          successCount++;
        } else {
          errors.push(`${threadId}: Không tìm được video hợp lệ để gửi`);
        }
      }
    } catch (error) {
      const msg = error?.message || String(error);
      console.error(`[SendTask] Lỗi khi gửi video gái tới ${threadId}:`, msg);
      errors.push(`${threadId}: ${msg}`);
      if (msg.includes("Không tồn tại")) {
        groupSettings[threadId].sendTask = false;
        writeGroupSettings(groupSettings);
      }
    }
    if (i < threadIds.length - 1) {
      await sleep(SEND_TASK_GROUP_DELAY_MS);
    }
  }
  console.log(`[SendTask] Hoàn tất gửi video (${type}): thành công ${successCount}/${threadIds.length} nhóm.`);
  return { total: threadIds.length, success: successCount, failed: threadIds.length - successCount, errors };
}

export async function runSendTaskNow(api, type = "default") {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const caption = `> SendTask ${hh}:${mm} <\nChúc anh em một ngày thật nhiều năng lượng!\n\nGiải trí một chút cùng bot nhé!!!`;
  const timeToLive = 1000 * 60 * 60 * 1;
  return await sendTaskGirlVideo(api, caption, timeToLive, type);
}

async function sendTaskVideo(api, caption, timeToLive, query) {
  const groupSettings = readGroupSettings();
  const threadIds = getSendTaskThreads(groupSettings);
  if (threadIds.length === 0) return;

  const chillListVideo = await searchVideoTiktok(query);
  if (!chillListVideo || chillListVideo.length === 0) {
    console.error(`[SendTask] Không tìm thấy video TikTok cho từ khóa: ${query}`);
    return;
  }

  console.log(`[SendTask] Bắt đầu gửi video TikTok tới ${threadIds.length} nhóm...`);
  let sharedVideoUrl = null;
  const sampleMessage = { threadId: threadIds[0], type: MessageType.GroupMessage };
  for (let attempt = 0; attempt < 5 && !sharedVideoUrl; attempt++) {
    try {
      sharedVideoUrl = await getRandomVideoFromArray(api, sampleMessage, chillListVideo);
    } catch (err) {
      console.error(`[SendTask] Lỗi tải video TikTok lần ${attempt + 1}:`, err?.message || err);
    }
  }
  if (!sharedVideoUrl) return;

  let successCount = 0;
  for (let i = 0; i < threadIds.length; i++) {
    const threadId = threadIds[i];
    try {
      await api.sendVideo({
        videoUrl: sharedVideoUrl,
        threadId: threadId,
        threadType: MessageType.GroupMessage,
        message: {
          text: caption,
        },
        ttl: timeToLive,
      });
      successCount++;
    } catch (error) {
      console.error(`[SendTask] Lỗi khi gửi video tiktok tới ${threadId}:`, error?.message || error);
      if (error?.message && error.message.includes("Không tồn tại")) {
        groupSettings[threadId].sendTask = false;
        writeGroupSettings(groupSettings);
      }
    }
    if (i < threadIds.length - 1) {
      await sleep(SEND_TASK_GROUP_DELAY_MS);
    }
  }
  console.log(`[SendTask] Hoàn tất gửi video TikTok: thành công ${successCount}/${threadIds.length} nhóm.`);
}

async function sendTaskMusic(api, caption, timeToLive) {
  const groupSettings = readGroupSettings();
  const threadIds = getSendTaskThreads(groupSettings);
  if (threadIds.length === 0) return;

  console.log(`[SendTask] Bắt đầu gửi nhạc ZingMP3 tới ${threadIds.length} nhóm...`);
  let musicObject = null;
  try {
    const sampleMessage = { threadId: threadIds[0], type: MessageType.GroupMessage };
    musicObject = await prepareRandomChartZingMp3(api, sampleMessage, caption);
  } catch (error) {
    console.error("[SendTask] Lỗi chuẩn bị nhạc ZingMP3:", error?.message || error);
    return;
  }

  let successCount = 0;
  for (let i = 0; i < threadIds.length; i++) {
    const threadId = threadIds[i];
    const message = {
      threadId: threadId,
      type: MessageType.GroupMessage,
    };
    try {
      await sendVoiceMusicNotQuote(api, message, { ...musicObject }, timeToLive);
      successCount++;
    } catch (error) {
      console.error(`[SendTask] Lỗi khi gửi nhạc tới ${threadId}:`, error?.message || error);
      if (error?.message && error.message.includes("Không tồn tại")) {
        groupSettings[threadId].sendTask = false;
        writeGroupSettings(groupSettings);
      }
    }
    if (i < threadIds.length - 1) {
      await sleep(SEND_TASK_GROUP_DELAY_MS);
    }
  }
  console.log(`[SendTask] Hoàn tất gửi nhạc ZingMP3: thành công ${successCount}/${threadIds.length} nhóm.`);
}

export async function initializeScheduler(api) {
  scheduledTasks.forEach((taskConfig) => {
    schedule.scheduleJob(taskConfig.cronExpression, () => {
      taskConfig.task(api).catch((error) => {
        console.error("Lỗi khi thực thi tác vụ định kỳ:", error);
      });
    });
  });
}
