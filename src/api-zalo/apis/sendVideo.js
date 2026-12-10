import path from "path";
import fs from "fs";
import { appContext } from "../context.js";
import { ZaloApiError } from "../Errors/ZaloApiError.js";
import { encodeAES, getVideoMetadata, handleZaloResponse, makeURL, request } from "../utils.js";
import { Zalo } from "../index.js";
import { MessageType } from "../models/Message.js";
import { deleteFile, downloadFile, execAsync } from "../../utils/util.js";
import { tempDir } from "../../utils/io-json.js";

export function sendVideoFactory(api) {
  const directMessageServiceURL = makeURL(`${api.zpwServiceMap.file[0]}/api/message/forward`, {
    zpw_ver: Zalo.API_VERSION,
    zpw_type: Zalo.API_TYPE,
    nretry: 0,
  });
  const groupMessageServiceURL = makeURL(`${api.zpwServiceMap.file[0]}/api/group/forward`, {
    zpw_ver: Zalo.API_VERSION,
    zpw_type: Zalo.API_TYPE,
    nretry: 0,
  });
  function handleMentions(type, msg, mentions) {
    let totalMentionLen = 0;
    const mentionsFinal =
      Array.isArray(mentions) && type == MessageType.GroupMessage
        ? mentions
          .filter((m) => m.pos >= 0 && m.uid && m.len > 0)
          .map((m) => {
            totalMentionLen += m.len;
            return {
              pos: m.pos,
              uid: m.uid,
              len: m.len,
              type: m.uid == "-1" ? 1 : 0,
            };
          })
        : [];
    if (totalMentionLen > msg.length) {
      throw new ZaloApiError("Invalid mentions: total mention characters exceed message length");
    }
    return {
      mentionsFinal,
      msgFinal: msg,
    };
  }
  return async function sendVideo({
    videoUrl,
    threadId,
    threadType,
    message = null,
    thumbnail = null,
    ttl = 0,
    duration = 0,
    width = 0,
    height = 0,
    fileSize = 0,
  }) {
    if (!appContext.secretKey || !appContext.imei || !appContext.cookie || !appContext.userAgent)
      throw new ZaloApiError("Missing required app context fields");
    let finalWidth = width || 1280;
    let finalHeight = height || 720;
    let thumbnailUrl = thumbnail || null;
    let finalFileSize = fileSize || 0;
    let tempLocalVideo = null;
    const randSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const tempThumbnail = path.join(tempDir, `thumbnail_${randSuffix}.jpg`);

    const isZaloCdn = /zdn\.vn|dlfl\.me|zadn\.vn/i.test(String(videoUrl));
    const hasPrecomputedMeta =
      isZaloCdn && Boolean(thumbnailUrl) && Number(duration) > 0 && Number(width) > 0 && Number(height) > 0 && Number(fileSize) > 0;

    if (!hasPrecomputedMeta) {
      try {
        let mediaInput = videoUrl;

        // Neu la link ngoai (imgur, catbox, tiktok...) -> tai ve va upload len Zalo CDN de phat muot tren moi thiet bi
        if (!isZaloCdn && /^https?:\/\//i.test(String(videoUrl))) {
          tempLocalVideo = path.join(tempDir, `video_${randSuffix}.mp4`);
          await downloadFile(videoUrl, tempLocalVideo);
          mediaInput = tempLocalVideo;
          const uploadedVideo = await api.uploadAttachment([tempLocalVideo], threadId, threadType);
          const zaloVideoUrl = uploadedVideo?.[0]?.fileUrl || uploadedVideo?.[0]?.normalUrl;
          if (zaloVideoUrl) {
            videoUrl = zaloVideoUrl;
          }
        }

        const { duration: videoDuration, width: videoWidth, height: videoHeight, fileSize: videoFileSize } = await getVideoMetadata(mediaInput);
        duration = videoDuration || duration || 0;
        finalWidth = videoWidth || finalWidth;
        finalHeight = videoHeight || finalHeight;
        finalFileSize = videoFileSize || (tempLocalVideo && fs.existsSync(tempLocalVideo) ? fs.statSync(tempLocalVideo).size : finalFileSize);

        if (!thumbnailUrl) {
          try {
            const seekTime = duration > 2000 ? "00:00:01" : "00:00:00";
            const ffmpegBin = process.env.FFMPEG_PATH || "ffmpeg";
            const ffmpegCommand = `"${ffmpegBin}" -y -ss ${seekTime} -i "${mediaInput}" -vframes 1 "${tempThumbnail}"`;
            await execAsync(ffmpegCommand);
            if (fs.existsSync(tempThumbnail)) {
              const linkThumbnail = await api.uploadAttachment([tempThumbnail], threadId, threadType);
              thumbnailUrl = linkThumbnail?.[0]?.hdUrl || linkThumbnail?.[0]?.normalUrl || "";
            }
          } catch (thumbErr) {
            thumbnailUrl = "";
          }
        }
      } catch (error) {
        throw new ZaloApiError(`Unable to get video content: ${error.message}`);
      } finally {
        if (tempLocalVideo) await deleteFile(tempLocalVideo).catch(() => {});
        await deleteFile(tempThumbnail).catch(() => {});
      }
    }

    const payload = {
      params: {
        clientId: String(Date.now()),
        ttl: ttl,
        zsource: 704,
        msgType: 5,
        msgInfo: JSON.stringify({
          videoUrl: String(videoUrl),
          thumbUrl: String(thumbnailUrl || ""),
          duration: Number(duration),
          width: Number(finalWidth),
          height: Number(finalHeight),
          fileSize: Number(finalFileSize),
          properties: {
            color: -1,
            size: -1,
            type: 1003,
            subType: 0,
            ext: {
              sSrcType: -1,
              sSrcStr: "",
              msg_warning_type: 0,
            },
          },
          title: message ? message.text : "",
        }),
      },
    };

    if (message && message.mentions) {
      const { mentionsFinal } = handleMentions(message.type, message, message.mentions);
      payload.params.mentionInfo = mentionsFinal;
    }

    let url;
    if (threadType === MessageType.DirectMessage) {
      url = directMessageServiceURL;
      payload.params.toId = String(threadId);
      payload.params.imei = appContext.imei;
    } else if (threadType === MessageType.GroupMessage) {
      url = groupMessageServiceURL;
      payload.params.visibility = 0;
      payload.params.grid = String(threadId);
      payload.params.imei = appContext.imei;
    } else {
      throw new ZaloApiError("Thread type is invalid");
    }

    const encryptedParams = encodeAES(appContext.secretKey, JSON.stringify(payload.params));
    if (!encryptedParams) throw new ZaloApiError("Failed to encrypt message");

    const response = await request(url, {
      method: "POST",
      body: new URLSearchParams({
        params: encryptedParams,
      }),
    });

    const result = await handleZaloResponse(response);
    if (result.error) throw new ZaloApiError(result.error.message, result.error.code);
    return result.data;
  };
}
