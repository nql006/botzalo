import axios from "axios";
import fs from "fs";
import path from "path";
import { execFile } from "child_process";
import { pipeline } from "stream/promises";
import { promisify } from "util";
import ffprobeInstaller from "@ffprobe-installer/ffprobe";
import { getGlobalPrefix } from "../../../service.js";
import { MessageMention } from "../../../../api-zalo/index.js";
import { tempDir } from "../../../../utils/io-json.js";
import { removeMention } from "../../../../utils/format-util.js";
import { getVideoMetadata } from "../../../../api-zalo/utils.js";
import { isAdmin } from "../../../../index.js";
import { convertToWebp } from "./create-webp.js";
import { removeBackground } from "../../../utilities/remove-background.js";

const execFileAsync = promisify(execFile);
const stickerFormats = {
  mov: "mp4",
  matroska: "webm",
  png_pipe: "png",
  apng: "png",
  jpeg_pipe: "jpg",
  gif: "gif",
  gif_pipe: "gif",
  webp_pipe: "webp",
};

function parseMediaUrl(value) {
  if (typeof value !== "string") return null;

  try {
    const url = value.trim().replace(/\\\//g, "/");
    // Chỉ giải mã URL được mã hóa toàn bộ để giữ nguyên tham số của URL ký sẵn.
    const mediaUrl = /^https?%3a%2f%2f/i.test(url) ? decodeURIComponent(url) : url;
    const parsed = new URL(mediaUrl);
    if (["http:", "https:"].includes(parsed.protocol) && !parsed.username && !parsed.password) {
      return mediaUrl;
    }
  } catch {}

  return null;
}

async function getStickerMediaExtension(filePath) {
  const ffprobeBin = process.env.FFPROBE_PATH || ffprobeInstaller.path || "ffprobe";
  try {
    const { stdout } = await execFileAsync(ffprobeBin, [
      "-v", "error",
      "-protocol_whitelist", "file",
      "-format_whitelist", Object.keys(stickerFormats).join(","),
      "-select_streams", "V:0",
      "-show_entries", "stream=codec_type:format=format_name",
      "-of", "json",
      "-i", filePath,
    ], { timeout: 10000, windowsHide: true });
    const metadata = JSON.parse(stdout);
    const format = metadata.format?.format_name?.split(",")[0];
    return metadata.streams?.length ? stickerFormats[format] : null;
  } catch (error) {
    if (error.code === 1) return null;
    throw error;
  }
}

/**
 * Xử lý tạo và gửi sticker từ tệp đã tải
 */
async function processAndSendSticker(api, message, pathSticker) {
  const senderName = message.data.dName;
  const senderId = message.data.uidFrom;
  const workDir = path.dirname(pathSticker);
  const pathWebp = path.join(workDir, "sticker.webp");
  const pathPng = path.join(workDir, "preview.png");

  await convertToWebp(pathSticker, pathWebp);

  // Tạo ảnh tĩnh PNG để Zalo hiển thị ảnh xem trước của sticker.
  let staticUrl = null;
  try {
    const ffmpegBin = process.env.FFMPEG_PATH || "ffmpeg";
    await execFileAsync(ffmpegBin, [
      "-y", "-i", pathSticker, "-vframes", "1",
      "-vf", "scale=512:512:force_original_aspect_ratio=decrease", pathPng,
    ], { windowsHide: true });
    const uploadPng = await api.uploadAttachment([pathPng], message.threadId, message.type);
    staticUrl = uploadPng?.[0]?.hdUrl || uploadPng?.[0]?.normalUrl || uploadPng?.[0]?.fileUrl || null;
  } catch {}

  const linkUploadZalo = await api.uploadAttachment([pathWebp], message.threadId, message.type);
  const stickerData = await getVideoMetadata(pathWebp).catch(() => ({ width: 512, height: 512 }));
  const webpUrl = linkUploadZalo?.[0]?.fileUrl || linkUploadZalo?.[0]?.normalUrl || staticUrl;
  const finalStaticUrl = staticUrl || webpUrl;

  if (!finalStaticUrl || !webpUrl) {
    throw new Error("Không upload được sticker lên Zalo CDN.");
  }

  await api.sendCustomSticker(
    message,
    finalStaticUrl,
    webpUrl,
    stickerData.width || 512,
    stickerData.height || 512
  );

  await api.sendMessage(
    {
      msg: `${senderName} Sticker của bạn đây!`,
      quote: message,
      mentions: [MessageMention(senderId, senderName.length, 0)],
      ttl: 300000,
    },
    message.threadId,
    message.type
  );
}

/**
 * Xử lý lệnh tạo sticker
 */
export async function handleStickerCommand(api, message) {
  const quote = message.data.quote;
  const senderName = message.data.dName;
  const senderId = message.data.uidFrom;
  const threadId = message.threadId;
  const isAdminBot = isAdmin(senderId, threadId);
  const content = removeMention(message);
  const prefix = getGlobalPrefix();
  let workDir;

  if (!quote) {
    await api.sendMessage(
      {
        msg: `${senderName}, Hãy reply vào tin nhắn chứa ảnh hoặc video cần tạo sticker và dùng lại lệnh ${prefix}sticker.`,
        quote: message,
        mentions: [MessageMention(senderId, senderName.length, 0)],
        ttl: 30000,
      },
      message.threadId,
      message.type
    );
    return;
  }

  const attach = quote.attach;
  if (!attach) {
    await api.sendMessage(
      {
        msg: `${senderName}, Không có đính kèm nào trong nội dung reply của bạn.`,
        quote: message,
        mentions: [MessageMention(senderId, senderName.length, 0)],
        ttl: 30000,
      },
      message.threadId,
      message.type
    );
    return;
  }

  try {
    const attachData = typeof attach === "string" ? JSON.parse(attach) : attach;
    const quoteType = String(quote.cliMsgType ?? quote.msgType);
    const isVideoQuote = quoteType === "44" || quoteType === "chat.video.msg";
    const originalUrls = [attachData?.videoUrl, attachData?.href, attachData?.oriUrl, attachData?.normalUrl];
    const mediaUrls = isVideoQuote ? [...originalUrls, attachData?.hdUrl] : [attachData?.hdUrl, ...originalUrls];
    const mediaUrl = mediaUrls.map(parseMediaUrl).find(Boolean);

    if (!mediaUrl) {
      await api.sendMessage(
        {
          msg: `${senderName}, Không tìm thấy URL trong đính kèm của tin nhắn bạn đã reply.`,
          quote: message,
          mentions: [MessageMention(senderId, senderName.length, 0)],
          ttl: 30000,
        },
        message.threadId,
        message.type
      );
      return;
    }

    workDir = await fs.promises.mkdtemp(path.join(tempDir, "sticker_"));
    const downloadPath = path.join(workDir, "download");
    const signal = AbortSignal.timeout(25000);
    const response = await axios.get(mediaUrl, {
      responseType: "stream",
      signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      },
    });
    await pipeline(response.data, fs.createWriteStream(downloadPath), { signal });

    const extension = await getStickerMediaExtension(downloadPath);
    if (!extension) {
      await api.sendMessage(
        {
          msg: `${senderName}, URL trong tin nhắn bạn reply Không phải là ảnh, GIF hoặc video hợp lệ.`,
          quote: message,
          mentions: [MessageMention(senderId, senderName.length, 0)],
          ttl: 30000,
        },
        message.threadId,
        message.type
      );
      return;
    }

    const isVideo = extension === "mp4" || extension === "webm";
    const isXoaPhong = content.includes("xp");

    if (isXoaPhong && isVideo) {
      await api.sendMessage(
        {
          msg: `${senderName} Chưa hỗ trợ xóa phong cho sticker video!`,
          quote: message,
          mentions: [MessageMention(senderId, senderName.length, 0)],
          ttl: 6000,
        },
        message.threadId,
        message.type
      );
      return;
    }

    if (!isAdminBot && isVideo) {
      await api.sendMessage(
        {
          msg: `${senderName}, Đại ca tao Không cho phép thành viên tạo sticker video.`,
          quote: message,
          mentions: [MessageMention(senderId, senderName.length, 0)],
          ttl: 30000,
        },
        message.threadId,
        message.type
      );
      return;
    }

    await api.sendMessage(
      {
        msg: `${senderName} Ok, đang tạo sticker, chờ bố một chút!`,
        quote: message,
        mentions: [MessageMention(senderId, senderName.length, 0)],
        ttl: 6000,
      },
      message.threadId,
      message.type
    );

    if (isXoaPhong) {
      const imageData = await removeBackground(mediaUrl);
      if (!imageData) {
        await api.sendMessage(
          {
            msg: `${senderName}, Ựa, xóa phông lỗi hoặc hết cụ mịa ròi.`,
            quote: message,
            mentions: [MessageMention(senderId, senderName.length, 0)],
            ttl: 30000,
          },
          message.threadId,
          message.type
        );
        return;
      }
      const tempPath = path.join(workDir, "background-removed.png");
      await fs.promises.writeFile(tempPath, imageData);
      await processAndSendSticker(api, message, tempPath);
    } else {
      const pathSticker = path.join(workDir, `source.${extension}`);
      await fs.promises.rename(downloadPath, pathSticker);
      await processAndSendSticker(api, message, pathSticker);
    }
  } catch (error) {
    console.error("Lỗi khi xử lý lệnh sticker:", error.code || error.name);
    await api.sendMessage(
      {
        msg: `${senderName}, Không tải hoặc xử lý được nội dung tạo sticker. Nếu video hoặc ảnh đã hết hạn, hãy gửi lại rồi dùng lệnh ${prefix}sticker.`,
        quote: message,
        mentions: [MessageMention(senderId, senderName.length, 0)],
        ttl: 30000,
      },
      message.threadId,
      message.type
    );
  } finally {
    if (workDir) {
      await fs.promises.rm(workDir, { recursive: true, force: true, maxRetries: 3 }).catch((error) => {
        console.error("Lỗi khi dọn tệp tạm của sticker:", error.code);
      });
    }
  }
}
