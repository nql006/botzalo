import { getActiveGames, checkHasActiveGame } from "./index.js";

// Từ điển nối từ tiếng Việt nội bộ (hoạt động 100% offline, không phụ thuộc API ngoài)
const VIETNAMESE_PHRASES = [
  "học sinh", "sinh viên", "viên chức", "chức vụ", "vụ việc", "việc làm", "làm việc", "làm giàu", "làm quen",
  "học tập", "tập thể", "thể dục", "dục vọng", "vọng cổ", "cổ điển", "điển hình", "hình ảnh", "ảnh hưởng",
  "hưởng ứng", "ứng dụng", "dụng cụ", "cụ thể", "thể thao", "thao tác", "tác phẩm", "phẩm chất", "chất lượng",
  "lượng giác", "giác quan", "quan tâm", "tâm trạng", "trạng thái", "thái độ", "độ cao", "cao cấp", "cấp tốc",
  "tốc độ", "độ ẩm", "ẩm thực", "thực tế", "tế bào", "bào chữa", "chữa bệnh", "bệnh viện", "viện trợ",
  "trợ giúp", "giúp đỡ", "đỡ đần", "lớp học", "học bổng", "bổng lộc", "lộc lá", "lá cây", "cây xanh",
  "xanh biếc", "xanh tươi", "tươi cười", "cười đùa", "đùa giỡn", "nhà cửa", "cửa hàng", "hàng hóa", "hóa học",
  "học phí", "phí phạm", "phạm vi", "vi tính", "tính cách", "cách mạng", "mạng lưới", "lưới điện", "điện thoại",
  "thoại kịch", "kịch bản", "bản đồ", "đồ chơi", "chơi đùa", "máy tính", "tính toán", "toán học", "văn học",
  "văn hóa", "hóa đơn", "đơn giản", "giản dị", "dị ứng", "ứng xử", "xử lý", "lý do", "do dự", "dự án",
  "án mạng", "mạng xã", "xã hội", "hội nghị", "nghị lực", "lực lượng", "lượng mưa", "mưa rào", "rào cản",
  "cản trở", "trở ngại", "ngại ngùng", "bạn bè", "bè phái", "phái đẹp", "đẹp trai", "trai trẻ", "trẻ em",
  "em bé", "bé bỏng", "gia đình", "đình công", "công việc", "công ty", "công nghệ", "nghệ thuật", "thuật toán",
  "thành phố", "phố cổ", "cổ tích", "tích cực", "cực kỳ", "kỳ diệu", "diệu kỳ", "kỳ nghỉ", "nghỉ ngơi",
  "ngơi nghỉ", "thời gian", "gian khổ", "khổ sở", "sở thích", "thích thú", "thú vị", "vị trí", "trí tuệ",
  "tuệ giác", "thời tiết", "tiết kiệm", "kiệm lời", "lời nói", "nói chuyện", "chuyện trò", "trò chơi", "chơi game",
  "tình yêu", "yêu thương", "thương nhớ", "nhớ nhung", "tình bạn", "bạn thân", "thân thiết", "thiết kế", "kế hoạch",
  "hoạch định", "định hướng", "hướng dẫn", "dẫn đường", "đường phố", "đường đi", "đi học", "đi làm", "đi chơi",
  "ăn uống", "uống nước", "nước ngọt", "ngọt ngào", "ngào ngạt", "nước ngoài", "ngoài trời", "trời nắng", "nắng gió",
  "gió mùa", "mùa hè", "mùa xuân", "xuân sắc", "sắc đẹp", "mùa thu", "thu hoạch", "mùa đông", "đông đúc",
  "đúc kết", "kết quả", "quả bóng", "bóng đá", "đá bóng", "bóng rổ", "kết bạn", "bạn học", "kết nối", "nối từ",
  "từ điển", "từ vựng", "vựng tập", "ngôn ngữ", "ngữ pháp", "pháp luật", "luật sư", "sư phụ", "phụ huynh",
  "huynh đệ", "đệ tử", "tử tế", "sức khỏe", "khỏe mạnh", "mạnh mẽ", "mẽo", "an toàn", "toàn diện", "diện tích",
  "tích lũy", "lũy thừa", "thừa nhận", "nhận xét", "xét duyệt", "duyệt web", "an ninh", "ninh bình", "bình yên",
  "yên tĩnh", "tĩnh lặng", "lặng lẽ", "hạnh phúc", "phúc lợi", "lợi ích", "ích kỷ", "kỷ niệm", "niệm phật",
  "phật pháp", "vui vẻ", "vẻ đẹp", "vui mừng", "mừng rỡ", "buồn bã", "bã đậu", "đậu phộng", "đậu xanh",
  "trường học", "trường lớp", "thầy giáo", "giáo viên", "giáo dục", "cô giáo", "hiệu trưởng", "trưởng nhóm",
  "nhóm trưởng", "quản trị", "trị giá", "giá cả", "cả nhà", "nhà nước", "nước nhà", "đất nước", "nước mắt",
  "mắt kính", "kính trọng", "trọng tâm", "tâm lý", "lý thuyết", "thuyết trình", "trình độ", "độ tuổi", "tuổi trẻ",
  "tương lai", "lai lịch", "lịch sử", "sử dụng", "lịch sự", "sự thật", "thật thà", "thà rằng", "sự kiện",
  "kiện toàn", "toàn cầu", "cầu thủ", "thủ môn", "môn học", "thủ đô", "đô thị", "thị trường", "trường tồn",
  "tồn tại", "tại sao", "sao chép", "chép bài", "bài hát", "hát hò", "bài tập", "tập trung", "trung thực",
  "thực hành", "hành động", "động lực", "động vật", "vật lý", "vật chất", "âm nhạc", "nhạc sĩ", "sĩ diện",
  "ca sĩ", "nghệ sĩ", "diễn viên", "viên mãn", "mãn nhãn", "nhãn hiệu", "hiệu quả", "quả cảm", "cảm ơn",
  "ơn nghĩa", "nghĩa vụ", "cảm xúc", "xúc động", "động viên", "cảm giác", "tiền bạc", "bạc tỷ", "tỷ lệ",
  "lệ phí", "tiền lương", "lương thiện", "thiện nguyện", "nguyện vọng", "kinh tế", "kinh doanh", "doanh nghiệp",
  "nghiệp vụ", "thị xã", "xã giao", "giao tiếp", "tiếp tục", "tục lệ", "giao thông", "thông minh", "minh bạch",
  "bạch tuộc", "thông báo", "báo cáo", "cáo buộc", "báo chí", "chí hướng", "đồng hồ", "hồ nước", "hồ bơi",
  "bơi lội", "lội ngược", "ngược chiều", "chiều tối", "tối ưu", "ưu tiên", "tiên tiến", "tiến bộ", "bộ phim",
  "phim ảnh", "chụp ảnh", "ảnh đẹp", "sáng tạo", "tạo hóa", "sáng suốt", "suốt đời", "đời sống", "sống động",
  "tự do", "tự tin", "tin tức", "tức giận", "giận dữ", "dữ liệu", "liệu pháp", "tin nhắn", "nhắn nhủ",
  "trả lời", "lời giải", "giải pháp", "giải trí", "trí nhớ", "nhớ đời", "khởi động", "khởi nghiệp", "nghiệp dư",
  "dư luận", "luận văn", "văn phòng", "phòng ngủ", "ngủ ngon", "ngon miệng", "miệng lưỡi", "bầu trời", "trời đất",
  "đất đai", "đai ốc", "biển cả", "biển xanh", "rừng núi", "núi non", "non sông", "sông ngòi", "sông nước",
  "hoa hồng", "hồng hào", "hoa quả", "hoa sen", "sen đá", "cà phê", "phê duyệt", "trà sữa", "sữa chua",
  "chua ngọt", "bánh mì", "bánh kem", "kem đánh", "đánh giá", "giá trị", "chợ đêm", "đêm khuya", "khuya khoắt",
  "ngày mai", "mai mối", "mối quan", "hôm nay", "hôm qua", "qua lại", "lại gần", "gần gũi", "xa xôi",
  "chính xác", "xác nhận", "chính trị", "chính phủ", "phủ sóng", "sóng gió", "chiến thắng", "thắng lợi",
  "thất bại", "bại trận", "trận đấu", "đấu tranh", "tranh luận", "tranh vẽ", "vẽ tranh", "bảo vệ", "vệ sinh",
  "sinh hoạt", "hoạt động", "bảo mật", "mật khẩu", "khẩu trang", "trang web", "trang trí", "bảo hiểm", "hiểm nguy",
  "nguy hiểm", "nguy cơ", "cơ hội", "hội nhập", "nhập học", "xuất khẩu", "nhập khẩu", "phát triển", "triển lãm",
  "lãm cảnh", "cảnh đẹp", "cảnh báo", "cảnh sát", "sát thương", "thương hiệu", "phát minh", "minh họa", "họa sĩ",
];

// Xây chỉ mục theo từ đầu tiên để tìm nhanh O(1)
const PHRASE_INDEX = new Map();
for (const phrase of VIETNAMESE_PHRASES) {
  const firstWord = phrase.trim().toLowerCase().split(/\s+/)[0];
  if (!PHRASE_INDEX.has(firstWord)) PHRASE_INDEX.set(firstWord, []);
  PHRASE_INDEX.get(firstWord).push(phrase.trim().toLowerCase());
}

export async function handleWordChainCommand(api, message, args) {
  const threadId = message.threadId;
  const activeGames = getActiveGames();

  if (args.length > 0 && args[0].toLowerCase() === "cancel") {
    if (activeGames.has(threadId) && activeGames.get(threadId).type === "wordChain") {
      activeGames.delete(threadId);
      await api.sendMessage(
        { msg: "Trò chơi nối từ đã được hủy bỏ.", quote: message },
        threadId,
        message.type
      );
    } else {
      await api.sendMessage(
        { msg: "Không có trò chơi nối từ nào đang diễn ra để hủy bỏ.", quote: message },
        threadId,
        message.type
      );
    }
    return;
  }

  if (await checkHasActiveGame(api, message, threadId)) {
    return;
  }

  activeGames.set(threadId, {
    type: "wordChain",
    game: {
      lastPhrase: "",
      usedPhrases: new Set(),
      players: new Set(),
      turns: 0,
      botTurn: false,
    },
  });

  await api.sendMessage(
    {
      msg: "🎮 Trò chơi nối từ bắt đầu!\nHãy nhập một cụm từ tiếng Việt gồm 2 từ (VD: lớp học) để bắt đầu.\n(Gõ !noitu cancel để dừng)",
      quote: message,
    },
    threadId,
    message.type
  );
}

export async function handleWordChainMessage(api, message) {
  const threadId = message.threadId;
  const activeGames = getActiveGames();
  if (!activeGames.has(threadId) || activeGames.get(threadId).type !== "wordChain") return;

  const game = activeGames.get(threadId).game;
  const phrase = message.data.content.trim().toLowerCase().replace(/\s+/g, " ");
  const words = phrase.split(" ");

  if (words.length !== 2) {
    return;
  }

  if (game.usedPhrases.has(phrase)) {
    await api.sendMessage(
      { msg: `⚠️ Cụm từ "${phrase}" đã được dùng rồi! Hãy nhập cụm từ khác.`, quote: message, ttl: 15000 },
      threadId,
      message.type
    );
    return;
  }

  const requiredStart = game.lastPhrase ? game.lastPhrase.split(" ").pop() : "";
  if (requiredStart && words[0] !== requiredStart) {
    await api.sendMessage(
      { msg: `❌ Cụm từ phải bắt đầu bằng "${requiredStart}"!`, quote: message, ttl: 15000 },
      threadId,
      message.type
    );
    return;
  }

  game.usedPhrases.add(phrase);
  game.lastPhrase = phrase;
  game.players.add(message.data.uidFrom);
  game.turns++;

  const botPhrase = findNextPhrase(phrase, game.usedPhrases);
  if (botPhrase) {
    game.usedPhrases.add(botPhrase);
    game.lastPhrase = botPhrase;
    const nextStart = botPhrase.split(" ").pop();
    await api.sendMessage(
      {
        msg: `🤖 Bot nối: "${botPhrase}"\n👉 Tới lượt bạn (bắt đầu bằng "${nextStart}")!`,
        quote: message,
      },
      threadId,
      message.type
    );
  } else {
    await api.sendMessage(
      {
        msg: `🏆 Bot chịu thua với từ "${phrase}"! Bạn đã thắng sau ${game.turns} lượt!`,
        quote: message,
      },
      threadId,
      message.type
    );
    activeGames.delete(threadId);
  }
}

function findNextPhrase(lastPhrase, usedPhrases) {
  const lastWord = lastPhrase.trim().toLowerCase().split(/\s+/).pop();
  const candidates = (PHRASE_INDEX.get(lastWord) || []).filter((p) => !usedPhrases.has(p));
  if (!candidates.length) return null;
  return candidates[Math.floor(Math.random() * candidates.length)];
}
