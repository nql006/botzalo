import fs from "fs";
import path from "path";
import { getActiveGames, checkHasActiveGame } from "./index.js";

const DICT_PATH = path.join(process.cwd(), "assets", "json-data", "noitu-dict.txt");

const VALID_PHRASES = new Set();
const PHRASE_INDEX = new Map();

function loadDictionary() {
  try {
    const raw = fs.readFileSync(DICT_PATH, "utf8");
    const lines = raw.split(/\r?\n/);
    for (const line of lines) {
      const phrase = line.trim().toLowerCase().replace(/\s+/g, " ");
      if (!phrase) continue;
      const parts = phrase.split(" ");
      if (parts.length !== 2) continue;
      VALID_PHRASES.add(phrase);
      const firstWord = parts[0];
      if (!PHRASE_INDEX.has(firstWord)) PHRASE_INDEX.set(firstWord, []);
      PHRASE_INDEX.get(firstWord).push(phrase);
    }
    console.log(`[Nối Từ] Đã nạp ${VALID_PHRASES.size} cụm từ tiếng Việt từ từ điển.`);
  } catch (err) {
    console.error("[Nối Từ] Không đọc được file từ điển:", err.message);
  }
}

loadDictionary();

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
    },
  });

  await api.sendMessage(
    {
      msg: `🎮 Trò chơi nối từ bắt đầu! (Từ điển ${VALID_PHRASES.size.toLocaleString("vi-VN")} cụm từ tiếng Việt)\nHãy nhập một cụm từ tiếng Việt có nghĩa gồm 2 từ (VD: lớp học).\n(Gõ !noitu cancel để dừng)`,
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

  const requiredStart = game.lastPhrase ? game.lastPhrase.split(" ").pop() : "";
  if (requiredStart && words[0] !== requiredStart) {
    await api.sendMessage(
      { msg: `❌ Cụm từ phải bắt đầu bằng "${requiredStart}"!`, quote: message, ttl: 15000 },
      threadId,
      message.type
    );
    return;
  }

  // Kiểm tra cụm từ có trong từ điển tiếng Việt không
  if (VALID_PHRASES.size > 0 && !VALID_PHRASES.has(phrase)) {
    await api.sendMessage(
      {
        msg: `❌ "${phrase}" không có nghĩa trong từ điển tiếng Việt! Hãy nhập cụm từ hợp lệ${requiredStart ? ` bắt đầu bằng "${requiredStart}"` : ""}.`,
        quote: message,
        ttl: 15000,
      },
      threadId,
      message.type
    );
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

  // Ưu tiên chọn từ mà người chơi vẫn còn từ nối tiếp được để ván chơi hấp dẫn hơn
  const playable = candidates.filter((p) => {
    const endWord = p.split(" ").pop();
    const nextList = PHRASE_INDEX.get(endWord);
    return nextList && nextList.some((n) => !usedPhrases.has(n) && n !== p);
  });

  const pool = playable.length ? playable : candidates;
  return pool[Math.floor(Math.random() * pool.length)];
}
