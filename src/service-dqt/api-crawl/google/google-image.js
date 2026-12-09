import { MessageMention } from "zlbotdqt";
import axios from "axios";
import fs from "fs";
import path from "path";
import * as cheerio from "cheerio";
import { getGlobalPrefix } from "../../service.js";
import { tempDir } from "../../../utils/io-json.js";
import { removeMention } from "../../../utils/format-util.js";
import { deleteFile, downloadFile } from "../../../utils/util.js";

const CONFIG = {
	paths: {
		saveDir: tempDir,
	},
	download: {
		maxAttempts: 10,
		timeout: 5000,
		minSize: 1024,
	},
	messages: {
		noQuery: (name, prefix, command) => `${name} Vui lòng nhập từ khóa tìm kiếm. Ví dụ: ${prefix}${command} anime girl`,
		searchResult: (name, query) => `[${name}] [${query}]`,
		downloadFailed: (name, attempts) => `${name} Không thể tải ảnh sau ${attempts} lần thử. Vui lòng thử lại sau.`,
		noResults: (name) => `${name} Không tìm thấy ảnh. Vui lòng thử lại sau.`,
		apiError: (name) => `${name} Lỗi khi tìm kiếm ảnh :(((.`,
		bannedKeyword: (name) => `${name} Từ khóa tìm kiếm này bị cấm!`,
	},
	headers: {
		userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
	},
	bannedKeywords: [
		// Từ nhạy cảm tiếng Việt
		"lồn", "l0n", "lon", "l.on", "l*n", "loz", "l0z", "l.z",
		"ngực", "nguc", "nguwc", "ngưc",
		"vú", "vu", "vếu", "veu", "du", "dú",
		"cặc", "cac", "cak", "kak", "cặk", "cứt", "cut", "shit",
		"buồi", "buoi", "b`uoi", "b.uoi",
		"địt", "dit", "đụ", "du", "đ!t", "đyt", "dyt",
		"Không", "deo", "đít", "dit", "đ!t", "đụ", "du",
		"nứng", "nung", "nug", "nung",
		"bím", "bim", "b!m", "bịm", "bym",
		"chim", "ch1m", "chym",
		"mông", "mong", "m0ng", "m.ong",

		// Từ nhạy cảm tiếng Anh
		"sex", "sexy", "porn", "pornhub", "xxx", "18+",
		"dick", "cock", "penis", "pussy", "vagina", "boob", "breast",
		"nude", "naked", "hentai", "nsfw", "adult", "strip",
		"fuck", "fucking", "fck", "fuk", "fuking",
		"horny", "hot", "erotic", "ero",

		// Cụm từ
		"khiêu dâm", "khieu dam", "làm tình", "lam tinh",
		"gái gọi", "gai goi", "cave", "gái ngành", "gai nganh",
		"phim sex", "clip sex", "anh sex", "ảnh sex",
		"bộ ngực", "bo nguc", "vú to", "vu to",
		"show hàng", "show hang", "lộ hàng", "lo hang",
		"Không mặc", "khong mac", "cởi đồ", "coi do",

		// Biến thể và viết tắt
		"ml", "đm", "dm", "vl", "vcl", "vlxx", "vlxxx",
		"cc", "cl", "đcm", "dcm", "cmm", "cdm", "đcmm",
		"s3x", "sexx", "sẽx", "sẽxx"
	]
};

async function searchBingImages(query) {
	try {
		const url = `https://www.bing.com/images/async?q=${encodeURIComponent(query)}&first=0&count=35&adlt=moderate`;
		const response = await axios.get(url, {
			timeout: 10000,
			headers: {
				'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
				'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
			}
		});
		const $ = cheerio.load(response.data);
		const images = [];
		$('a.iusc').each((_, el) => {
			try {
				const mAttr = $(el).attr('m');
				if (!mAttr) return;
				const parsed = JSON.parse(mAttr);
				if (parsed.murl && /^https?:\/\//i.test(parsed.murl)) {
					images.push(parsed.murl);
				}
			} catch {}
		});
		if (images.length === 0) {
			const regex = /murl&quot;:&quot;(https?:\/\/[^&"]+)&quot;/g;
			let match;
			while ((match = regex.exec(response.data)) !== null) {
				images.push(match[1]);
			}
		}
		return [...new Set(images)].slice(0, 25);
	} catch (error) {
		console.error('Lỗi khi tìm kiếm ảnh Bing:', error.message);
		return [];
	}
}

async function searchGoogleImages(query) {
	// Ưu tiên Bing Images (ổn định, không bị Google chặn HTML/JS)
	const bingImages = await searchBingImages(query);
	if (bingImages.length > 0) {
		return bingImages;
	}

	try {
		const params = new URLSearchParams({
			q: query,
			tbm: 'isch',
			hl: 'vi'
		});

		const url = `https://www.google.com/search?${params.toString()}`;

		const response = await axios.get(url, {
			timeout: 10000,
			headers: {
				'User-Agent': CONFIG.headers.userAgent
			}
		});

		const $ = cheerio.load(response.data);
		const images = [];

		$('script').each((i, element) => {
			const scriptContent = $(element).html();
			if (scriptContent) {
				try {
					const startMatch = scriptContent.indexOf('var m={');
					if (startMatch !== -1) {
						const endMatch = scriptContent.indexOf('var a=m;', startMatch);
						if (endMatch !== -1) {
							const mContent = scriptContent.substring(startMatch + 6, endMatch).trim();
							const matches = mContent.match(/\["(https:\/\/[^"]+)",\s*(\d+),\s*(\d+)\]/g);
							if (matches) {
								matches.forEach(match => {
									const [url, width, height] = JSON.parse(match);
									if (url && width && height && !url.startsWith('https://encrypted-tbn0.gst')) {
										images.push(url);
									}
								});
							}
						}
					}
				} catch (error) {
				}
			}
		});

		return images.slice(0, 20);
	} catch (error) {
		console.error('Lỗi khi tìm kiếm ảnh Google:', error.message);
		return [];
	}
}

async function downloadAndSendImage(api, message, imageUrls, query) {
	const { threadId, type } = message;
	const senderId = message.data.uidFrom;
	const senderName = message.data.dName;

	let attempts = 0;
	let success = false;

	while (attempts < CONFIG.download.maxAttempts && !success) {
		const randomIndex = Math.floor(Math.random() * imageUrls.length);
		const imageUrl = imageUrls[randomIndex];
		const tempFileName = `google_${Date.now()}.jpg`;
		const imagePath = path.join(CONFIG.paths.saveDir, tempFileName);

		try {
			await downloadFile(imageUrl, imagePath);
			const stat = fs.existsSync(imagePath) ? fs.statSync(imagePath) : null;
			if (!stat || stat.size < CONFIG.download.minSize) {
				throw new Error("Ảnh tải về không hợp lệ hoặc quá nhỏ");
			}
			await api.sendMessage(
				{
					msg: CONFIG.messages.searchResult(senderName, query),
					attachments: [imagePath],
					quote: message,
					mentions: [MessageMention(senderId, senderName.length, 1)],
					ttl: 300000,
				},
				threadId,
				type
			);

			success = true;
		} catch (error) {
			console.error(`Lần thử ${attempts + 1} thất bại:`, error.message);
			attempts++;

			if (attempts === CONFIG.download.maxAttempts) {
				await api.sendMessage(
					{
						msg: CONFIG.messages.downloadFailed(senderName, CONFIG.download.maxAttempts),
						quote: message,
						mentions: [MessageMention(senderId, senderName.length, 0)],
						ttl: 30000
					},
					threadId,
					type
				);
			}
		} finally {
			await deleteFile(imagePath);
		}
	}
	return success;
}

export async function searchImageGoogle(api, message, command) {
	const content = removeMention(message);
	const senderId = message.data.uidFrom;
	const senderName = message.data.dName;
	const threadId = message.threadId;
	const prefix = getGlobalPrefix();

	const query = content.replace(`${prefix}${command}`, "").trim().toLowerCase();

	if (!query) {
		await api.sendMessage(
			{
				msg: CONFIG.messages.noQuery(senderName, prefix, command),
				quote: message,
				mentions: [MessageMention(senderId, senderName.length, 0)],
				ttl: 30000
			},
			threadId,
			message.type
		);
		return;
	}

	const hasBannedKeyword = CONFIG.bannedKeywords.some(keyword =>
		query.includes(keyword.toLowerCase()) ||
		query.replace(/\s+/g, '').includes(keyword.toLowerCase())
	);

	if (hasBannedKeyword) {
		await api.sendMessage(
			{
				msg: CONFIG.messages.bannedKeyword(senderName),
				quote: message,
				mentions: [MessageMention(senderId, senderName.length, 0)],
				ttl: 30000
			},
			threadId,
			message.type
		);
		return;
	}

	try {
		const imageUrls = await searchGoogleImages(query);

		if (imageUrls.length === 0) {
			await api.sendMessage(
				{
					msg: CONFIG.messages.noResults(senderName),
					quote: message,
					mentions: [MessageMention(senderId, senderName.length, 0)],
					ttl: 30000
				},
				threadId,
				message.type
			);
			return;
		}

		await downloadAndSendImage(api, message, imageUrls, query);
	} catch (error) {
		console.error("Lỗi khi tìm kiếm ảnh:", error);
		await api.sendMessage(
			{
				msg: CONFIG.messages.apiError(senderName),
				quote: message,
				mentions: [MessageMention(senderId, senderName.length, 0)],
			},
			threadId,
			message.type
		);
	}
}
