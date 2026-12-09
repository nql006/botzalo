import { checkHasActiveGame, getActiveGames } from "./index.js";

const words = [
  "zalo", "chatbot", "trò chơi", "lập trình", "trí tuệ nhân tạo",
  "mạng xã hội", "công nghệ", "internet", "điện thoại", "máy tính",
  "bóng đá", "âm nhạc", "phim ảnh", "du lịch", "cà phê", "trà sữa",
  "bánh mì", "phở bò", "học sinh", "sinh viên", "mùa xuân", "mùa hè",
  "hoa sen", "việt nam", "hà nội", "sài gòn", "đà nẵng", "mặt trời",
];

function chooseRandomWord() {
  return words[Math.floor(Math.random() * words.length)];
}

export async function handleWordGuessCommand(api, message, threadId, args) {
  if (args.length > 0 && args[0].toLowerCase() === "cancel") {
    await cancelWordGuessGame(api, message, threadId);
  } else {
    await startWordGuessGame(api, message, threadId);
  }
}

export async function startWordGuessGame(api, message, threadId) {
  if (await checkHasActiveGame(api, message, threadId)) {
    return;
  }
  const activeGames = getActiveGames();
  const word = chooseRandomWord();
  const masked = word
    .split(" ")
    .map((w) => w[0] + "_".repeat(Math.max(0, w.length - 1)))
    .join(" ");

  activeGames.set(threadId, {
    type: "wordGuess",
    game: { word, guesses: 0, maxGuesses: 10 },
  });

  await api.sendMessage(
    {
      msg: `🎮 Trò chơi Đoán Từ bắt đầu!\n🔤 Gợi ý: ${masked} (${word.length} ký tự)\nBạn có tối đa 10 lượt đoán! (Gõ !doantu cancel để hủy)`,
      quote: message,
    },
    threadId,
    message.type
  );
}

export async function handleWordGuessGame(api, message, threadId) {
  const activeGames = getActiveGames();
  if (!activeGames.has(threadId) || activeGames.get(threadId).type !== "wordGuess") return;

  const game = activeGames.get(threadId).game;
  const content = message.data.content.trim().toLowerCase();
  if (!content) return;

  game.guesses++;

  if (content === game.word.toLowerCase()) {
    await api.sendMessage(
      {
        msg: `🎉 Chúc mừng! Bạn đã đoán đúng từ "${game.word}" sau ${game.guesses} lần thử!`,
        quote: message,
      },
      threadId,
      message.type
    );
    activeGames.delete(threadId);
    return;
  }

  if (game.guesses >= game.maxGuesses) {
    await api.sendMessage(
      {
        msg: `⏰ Hết lượt! Từ cần đoán là "${game.word}".`,
        quote: message,
      },
      threadId,
      message.type
    );
    activeGames.delete(threadId);
    return;
  }

  await api.sendMessage(
    {
      msg: `❌ Chưa đúng! Còn ${game.maxGuesses - game.guesses} lượt thử.`,
      quote: message,
      ttl: 12000,
    },
    threadId,
    message.type
  );
}

export async function cancelWordGuessGame(api, message, threadId) {
  const activeGames = getActiveGames();
  if (!activeGames.has(threadId) || activeGames.get(threadId).type !== "wordGuess") {
    await api.sendMessage(
      { msg: "Không có trò chơi Đoán Từ nào đang diễn ra để hủy.", quote: message },
      threadId,
      message.type
    );
    return;
  }

  const game = activeGames.get(threadId).game;
  activeGames.delete(threadId);
  await api.sendMessage(
    { msg: `Trò chơi Đoán Từ đã bị hủy. Từ cần đoán là: "${game.word}"`, quote: message },
    threadId,
    message.type
  );
}
