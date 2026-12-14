import { MessageType } from "zlbotdqt";
import { readWebConfig } from "../utils/io-json.js";

let bulkMessageInterval = null;

export function isBulkRunning() {
  return bulkMessageInterval !== null;
}

export async function sendBulkMessage(api, socket, data) {
  const { content } = data;
  const filePaths = Array.isArray(data?.filePaths) ? data.filePaths : [];
  const interval = Math.max(10000, Number(data?.interval) || 60000);
  console.log("Nhận yêu cầu startBulkMessage:", content, interval);

  if (bulkMessageInterval) {
    clearInterval(bulkMessageInterval);
    bulkMessageInterval = null;
  }

  // Ưu tiên danh sách do giao diện gửi lên; nếu không có thì dùng cấu hình đã lưu
  const resolveTargets = () => {
    const webConfig = readWebConfig() || {};
    const pick = (list, saved) =>
      Array.isArray(list)
        ? list.map(String)
        : Object.keys(saved || {}).filter((id) => saved[id]);
    return {
      friends: pick(data?.friends, webConfig.selectedFriends),
      groups: pick(data?.groups, webConfig.selectedGroups),
    };
  };

  const targets = resolveTargets();
  if (!targets.friends.length && !targets.groups.length) {
    socket.emit("error", "Chưa chọn nhóm/bạn bè nào để gửi định kỳ!");
    socket.emit("bulkMessageStatus", "stopped");
    return;
  }

  const sendOne = async (id, type) => {
    try {
      await api.sendMessage(
        { msg: content, attachments: filePaths.length ? filePaths : undefined },
        id,
        type
      );
    } catch (error) {
      console.error(`Gửi định kỳ tới ${id} thất bại:`, error?.message || error);
    }
  };

  const sendMessages = async () => {
    for (const id of targets.friends) await sendOne(id, MessageType.DirectMessage);
    for (const id of targets.groups) await sendOne(id, MessageType.GroupMessage);
  };

  bulkMessageInterval = setInterval(sendMessages, interval);
  socket.emit("bulkMessageStatus", "started");
  console.log("Đã bắt đầu gửi tin nhắn hàng loạt");
  await sendMessages();
}

export async function stopBulkMessage() {
  if (bulkMessageInterval) {
    clearInterval(bulkMessageInterval);
    bulkMessageInterval = null;
  }
}
