import { getUserInfoData } from "../../info-service/user-info.js";
import { isAdmin } from "../../../index.js";
import { getGlobalPrefix } from "../../service.js";
import { removeMention } from "../../../utils/format-util.js";
import { getBotPronouns } from "../../../utils/bot-pronouns.js";

const scoldUsers = new Map();
let isScoldingActive = false;

export async function scoldUser(api, message) {
  const prefix = getGlobalPrefix();
  const senderId = message.data.uidFrom;
  const threadId = message.threadId;
  const content = removeMention(message);

  if (content.toLowerCase() === `${prefix}scold tha`) {
    if (isAdmin(senderId, threadId) && isScoldingActive) {
      isScoldingActive = false;
      api.sendMessage({ msg: "Dạ bố, con sẽ dừng.", quote: message }, threadId, message.type);
      return;
    }
  }

  let delay = 2000;
  const args = content.split(' ').filter(arg => arg !== '');
  const delayArg = args.find(arg => {
    const cleanArg = arg.toLowerCase().replace('ms', '');
    return !isNaN(cleanArg);
  });

  if (delayArg) {
    const cleanDelay = parseInt(delayArg.toLowerCase().replace('ms', ''));
    delay = cleanDelay;
    if (delay < 100) delay = 100;
    delay = Math.min(delay, 10000);
  }

  if (!isScoldingActive) {
    isScoldingActive = true;
  }

  if (!message.data.mentions || message.data.mentions.length === 0) {
    const { self, recipientCapitalized } = getBotPronouns(message);
    await api.sendMessage({ msg: `${recipientCapitalized} muốn ${self} mắng ai? 🚀`, quote: message }, threadId, message.type);
    return;
  }

  const userId = message.data.mentions[0].uid;

  if (isAdmin(userId, threadId)) {
    await api.sendMessage(
      { msg: "Không thể ra lệnh chửi quản trị bot. 🚫", quote: message },
      threadId,
      message.type
    );
    return;
  }

  if (scoldUsers.has(userId)) {
    await api.sendMessage(
      {
        msg: "Người này đang bị chửi.",
        quote: message,
      },
      threadId,
      message.type
    );
    return;
  }

  const scoldMessages = [
    "Con ra đây bố bảo, hiện hồn nhanh",
    "Con dậy chưa, bố gọi nãy giờ",
    "Bố nói tử tế mà con vẫn chưa dậy à",
    "Nhanh ra đấu khẩu với bố",
    "Bố chờ con trả lời nãy giờ",
    "Hoá ra cũng chỉ là con chó mang hình dáng người",
    "Làm người thì khó, làm chó thì dễ ..!!",
    "Đừng tỏ vẻ máu liều nhiều hơn máu não",
    "Đụ con đĩ mẹ Bạn",
    "Con chó Bạn đứng lên đi",
    "Bố gọi mà con không nghe à",
    "Hiện hồn đi thằng mặt lồn",
    "Con ra đây bố xem nào",
    "Con định im lặng tới bao giờ?",
    "Bố sắp đọc rap cho con nghe",
    "Vậy thì mời con nghe bố rap",
    "Bố bắt đầu màn cà khịa đây",
    "Con nghe cho kỹ, bố chưa nói xong",
    "Lồn thì to như lồn trâu thủ dâm ống cống ấy nhé con",
    "Bố nói hai lần rồi mà con vẫn im à?",
    "Đụ con đĩ mẹ Bạn",
    "Thằng óc cức",
    "Mẹ m đẻ m ra đau lồn chứ được con cặc gì",
    "Con mẹ Bạn đẻ m ra đau lồn chứ được con cặc gì",
    "...",
    "Bố gọi con đến mấy lần rồi",
    "Tinh trùng khuyết tật",
    "Hồi đó ba Bạn Không dùng bao nên lòi ra thằng mặt cặc như Bạn đó",
    "Con mẹ Bạn",
    "Thằng lồn óc chó",
    "Thứ súc vật",
    "Bố vẫn đang chờ con lên tiếng",
    "Chửi chết con mẹ Bạn luôn",
    "Có giỏi thì bơi ra chửi tay đôi đi thằng lồn",
    "Con nghĩ gì mà động vào quản trị bot?",
    "Loại rác rưỡi như Bạn thì Không có tuổi",
    "Bạn có phải con chó Không?",
    "Người Không thể ngu vậy được",
    "Cút con mẹ Bạn đi...",
    "Thứ lồn, đỉ mẹ Bạn",
    "Bạn động nhầm người rồi con chó ạ",
    "Bố chấp con một lượt đấy",
    "Chửi chết mẹ Bạn luôn",
    "Lần sau gặp quản trị bot thì con nhớ nói chuyện tử tế"
  ];

  scoldUsers.set(userId, true);
  isScoldingActive = true;

  let count = 0;
  const interval = setInterval(async () => {
    if (!isScoldingActive) {
      const genderText = userTarget.genderId === 0 ? "Thằng Oắt Con" : userTarget.genderId === 1 ? "Oắc Con" : "Thằng Oắt Con";
      await api.sendMessage(
        {
          msg: `${genderText} ${userTarget.name}, quản trị bot bảo dừng nên bố tha cho con lần này!`,
          mentions: [{ pos: genderText.length + 1, uid: userTarget.uid, len: userTarget.name.length }],
        },
        threadId,
        message.type
      );
      scoldUsers.delete(userId);
      clearInterval(interval);
      return;
    }

    if (count >= scoldMessages.length) {
      count = 0;
    }

    const randomMessage = scoldMessages[count];
    await api.sendMessage(
      {
        msg: `${userTarget.name} ${randomMessage}`,
        mentions: [{ pos: 0, uid: userTarget.uid, len: userTarget.name.length }],
      },
      threadId,
      message.type
    );
    count++;
  }, delay);

  const userTarget = await getUserInfoData(api, userId);
  const caption = "Bố chuẩn bị mắng yêu ";
  await api.sendMessage(
    {
      msg: caption + `${userTarget.name}!!`,
      mentions: [{ pos: caption.length, uid: userId, len: userTarget.name.length }],
    },
    threadId,
    message.type
  );
}
