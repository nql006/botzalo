import axios from "axios";
import { MessageMention } from "zlbotdqt";
import fs from "fs";
import path from "path";
import { removeMention } from "../../../../utils/format-util.js";
import { MessageType } from "../../../../api-zalo/index.js";
import { getVideoMetadata } from "../../../../api-zalo/utils.js";
import { deleteFile, downloadFile, execAsync } from "../../../../utils/util.js";
import { tempDir } from "../../../../utils/io-json.js";

// Cấu hình chung
const CONFIG = {
  baseDataPath: path.resolve(process.cwd(), "src", "service-dqt", "chat-zalo", "chat-special", "send-video", "data-api"),
  maxRetries: 10,
  checkTimeout: 3000,
  retryDelay: 1000,
};

// Cấu hình video (ưu tiên nguồn file nội bộ data-api ổn định hơn API ngoài)
const VIDEO_TYPES = {
  girl: {
    variants: {
      default: { source: "vdgirl.txt", ttl: 300000 },
      sexy: { source: "vdsexy.txt", ttl: 60000, type: "Sexy" },
    },
  },
  sexy: {
    variants: {
      default: { source: "vdsexy.txt", ttl: 60000 },
    },
  },
  anime: {
    variants: {
      default: { source: "vdanime.txt", ttl: 300000 },
    },
  },
  cosplay: {
    variants: {
      default: { source: "vdcos.txt", ttl: 300000 },
    },
  },
  chill: {
    variants: {
      default: { api: "https://apiquockhanh.click/video/videotamtrang", fallbackSource: "vdanime.txt", ttl: 300000 },
    },
  },
  sex: {
    variants: {
      default: { source: "vdsex.txt", ttl: 60000 },
    },
  },
};

const KEYWORD_MAPPING = {
  girl: {
    sexy: ["sexy", "hot", "gợi cảm"]
  },
};

// Các hàm utility
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const checkVideoUrl = async (url) => {
  try {
    const res = await Promise.race([
      axios.head(url, { maxRedirects: 5 }),
      delay(CONFIG.checkTimeout).then(() => {
        throw new Error("Timeout khi kiểm tra URL -> Chuyển qua link khác");
      }),
    ]);
    const contentType = String(res?.headers?.["content-type"] || "").toLowerCase();
    if (contentType.includes("text/html")) return false;
    return res.status >= 200 && res.status < 400;
  } catch (error) {
    return false;
  }
};

// Xử lý video từ file API
async function handleApiSourceVideo(api, message, config, senderName, senderId) {
  const filePath = path.join(CONFIG.baseDataPath, config.variantConfig.source);
  let videoLinks = fs.readFileSync(filePath, "utf-8").split("\n").filter(Boolean);
  let isDieLink = false;
  
  while (videoLinks.length > 0) {
    const randomIndex = Math.floor(Math.random() * videoLinks.length);
    const videoUrl = videoLinks[randomIndex].trim();
    
    // Kiểm tra URL có hợp lệ Không
    const isValid = await checkVideoUrl(videoUrl);
    
    if (isValid) {
      try {
        await api.sendVideo({
          videoUrl,
          threadId: message.threadId,
          threadType: message.type,
          message: {
            text: `[ ${senderName} ] ${config.variant != "default" ? `( ${config.variant} )` : ""}`,
            mentions: [MessageMention(senderId, senderName.length, 2, false)],
          },
          ttl: config.ttl,
        });
        if (isDieLink) {
          fs.writeFileSync(filePath, videoLinks.join("\n"));
        }
        return true;
      } catch (error) {
        console.error("Lỗi khi gửi video:", error);
      }
    } else {
      videoLinks.splice(randomIndex, 1);
      isDieLink = true;
    }
  }
  
  return false;
}

// Xử lý video từ source API
async function handleApiExternalVideo(api, message, config, senderName, senderId) {
  let retryCount = 0;
  
  while (retryCount < CONFIG.maxRetries) {
    try {
      const response = await axios.get(config.variantConfig.api);
      if (response.status !== 200) throw new Error("Không thể lấy dữ liệu từ source");
      
      let videoUrl = response.data.data || response.data.url;
      videoUrl = videoUrl.trim();
      const isValid = await checkVideoUrl(videoUrl);
      
      if (isValid) {
        await api.sendVideo({
          videoUrl,
          threadId: message.threadId,
          threadType: message.type,
          message: {
            text: `[ ${senderName} ] ${config.variant != "default" ? `( ${config.variant} )` : ""}`,
            mentions: [MessageMention(senderId, senderName.length, 2, false)],
          },
          ttl: config.ttl,
        });
        return true;
      }
    } catch (error) {
      console.error(`Lỗi lần ${retryCount + 1}:`, error);
    }
    
    retryCount++;
    await delay(CONFIG.retryDelay);
  }
  
  return false;
}

// Hàm chính xử lý video command
export const handleVideoCommand = async (api, message, type) => {
  const { dName: senderName, uidFrom: senderId } = message.data;
  const content = removeMention(message);

  // Lấy config cho loại video
  const config = (() => {
    const typeConfig = VIDEO_TYPES[type];
    if (!typeConfig) return null;

    let variant = "default";
    const typeKeywords = KEYWORD_MAPPING[type];
    
    if (typeKeywords && content) {
      const normalizedContent = content.toLowerCase();
      for (const [variantName, keywords] of Object.entries(typeKeywords)) {
        if (keywords.some(keyword => normalizedContent.includes(keyword))) {
          variant = variantName;
          break;
        }
      }
    }

    const variantConfig = typeConfig.variants[variant];
    if (!variantConfig) {
      const defaultConfig = typeConfig.variants.default;
      if (!defaultConfig) return null;
      
      return {
        variantConfig: defaultConfig,
        ttl: defaultConfig.ttl,
        variant: defaultConfig.type || variant,
      };
    }

    return {
      variantConfig,
      ttl: variantConfig.ttl,
      variant: variantConfig.type || variant,
    };
  })();

  if (!config) return;

  let success = false;
  
  if (config.variantConfig.api) {
    success = await handleApiExternalVideo(api, message, config, senderName, senderId);
    if (!success && config.variantConfig.fallbackSource) {
      success = await handleApiSourceVideo(
        api,
        message,
        { ...config, variantConfig: { ...config.variantConfig, source: config.variantConfig.fallbackSource } },
        senderName,
        senderId
      );
    }
  } else if (config.variantConfig.source) {
    success = await handleApiSourceVideo(api, message, config, senderName, senderId);
  }

  if (!success) {
    await api.sendMessage(
      {
        msg: "Đã xảy ra lỗi khi xử lý lệnh video. Vui lòng thử lại sau.",
        quote: message,
      },
      message.threadId,
      message.type
    );
  }
};

function getGirlVideoFileName(type) {
  if (type === "anime") return "vdanime.txt";
  if (type === "cosplay") return "vdcos.txt";
  if (type === "sexy") return "vdsexy.txt";
  return "vdgirl.txt";
}

export async function prepareRandomGirlVideo(api, sampleThreadId, type = "default") {
  const filePath = path.join(CONFIG.baseDataPath, getGirlVideoFileName(type));
  if (!fs.existsSync(filePath)) return null;
  const videoLinks = fs.readFileSync(filePath, "utf-8").split("\n").map((l) => l.trim()).filter(Boolean);
  let attempts = 0;
  const maxAttempts = Math.min(15, videoLinks.length);

  while (videoLinks.length > 0 && attempts < maxAttempts) {
    attempts++;
    const randomIndex = Math.floor(Math.random() * videoLinks.length);
    const videoUrl = videoLinks.splice(randomIndex, 1)[0];

    const isValid = await checkVideoUrl(videoUrl);
    if (!isValid) continue;

    const randSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const tempLocalVideo = path.join(tempDir, `task_video_${randSuffix}.mp4`);
    const tempThumbnail = path.join(tempDir, `task_thumb_${randSuffix}.jpg`);

    try {
      const isZaloCdn = /zdn\.vn|dlfl\.me|zadn\.vn/i.test(videoUrl);
      let finalVideoUrl = videoUrl;
      let mediaInput = videoUrl;

      if (!isZaloCdn) {
        await downloadFile(videoUrl, tempLocalVideo);
        if (!fs.existsSync(tempLocalVideo) || fs.statSync(tempLocalVideo).size < 10000) {
          throw new Error("File video tải về không hợp lệ hoặc quá nhỏ");
        }
        mediaInput = tempLocalVideo;
        const uploadedVideo = await api.uploadAttachment([tempLocalVideo], sampleThreadId, MessageType.GroupMessage);
        const zaloVideoUrl = uploadedVideo?.[0]?.fileUrl || uploadedVideo?.[0]?.normalUrl;
        if (!zaloVideoUrl) throw new Error("Không lấy được link Zalo CDN sau khi upload video");
        finalVideoUrl = zaloVideoUrl;
      }

      const meta = await getVideoMetadata(mediaInput);
      const duration = meta?.duration || 0;
      const width = meta?.width || 1280;
      const height = meta?.height || 720;
      const fileSize = meta?.fileSize || (fs.existsSync(tempLocalVideo) ? fs.statSync(tempLocalVideo).size : 0);

      let thumbnailUrl = "";
      try {
        const seekTime = duration > 2000 ? "00:00:01" : "00:00:00";
        const ffmpegBin = process.env.FFMPEG_PATH || "ffmpeg";
        await execAsync(`"${ffmpegBin}" -y -ss ${seekTime} -i "${mediaInput}" -vframes 1 "${tempThumbnail}"`);
        if (fs.existsSync(tempThumbnail)) {
          const linkThumbnail = await api.uploadAttachment([tempThumbnail], sampleThreadId, MessageType.GroupMessage);
          thumbnailUrl = linkThumbnail?.[0]?.hdUrl || linkThumbnail?.[0]?.normalUrl || "";
        }
      } catch {
        thumbnailUrl = "";
      }

      return {
        videoUrl: finalVideoUrl,
        thumbnail: thumbnailUrl,
        duration,
        width,
        height,
        fileSize,
      };
    } catch (error) {
      console.error(`[SendTask] Lỗi chuẩn bị video (${videoUrl}):`, error.message || error);
    } finally {
      await deleteFile(tempLocalVideo).catch(() => {});
      await deleteFile(tempThumbnail).catch(() => {});
    }
  }

  return null;
}

export async function sendRandomGirlVideo(api, message, caption, type, ttl = 0) {
  const filePath = path.join(CONFIG.baseDataPath, getGirlVideoFileName(type));
  let videoLinks = fs.readFileSync(filePath, "utf-8").split("\n").map((l) => l.trim()).filter(Boolean);
  let sendAttempts = 0;

  while (videoLinks.length > 0 && sendAttempts < CONFIG.maxRetries) {
    const randomIndex = Math.floor(Math.random() * videoLinks.length);
    const videoUrl = videoLinks.splice(randomIndex, 1)[0];

    const isValid = await checkVideoUrl(videoUrl);
    if (!isValid) continue;

    sendAttempts++;
    try {
      await api.sendVideo({
        videoUrl,
        threadId: message.threadId,
        threadType: message.type,
        message: {
          text: caption,
        },
        ttl: ttl,
      });
      return true;
    } catch (error) {
      console.error("Lỗi khi gửi video:", error.message || error);
    }
  }

  return false;
}