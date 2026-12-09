import fs from 'fs';
import path from 'path';
import axios from 'axios';
import { dataGifPath } from '../../../../utils/io-json.js';

const NEKOS_GIF_CATEGORIES = ['dance', 'happy', 'smile', 'wave', 'wink', 'hug', 'pat', 'thumbsup'];

async function getRandomGifUrl() {
  const category = NEKOS_GIF_CATEGORIES[Math.floor(Math.random() * NEKOS_GIF_CATEGORIES.length)];
  const res = await axios.get(`https://nekos.best/api/v2/${category}`, { timeout: 8000 });
  const url = res.data?.results?.[0]?.url;
  if (!url) throw new Error('Không lấy được URL GIF từ nguồn trực tuyến.');
  return url;
}

export async function sendGifRemote(api, message) {
  try {
    // 1. Nếu người dùng kèm link GIF trực tiếp trong tin nhắn thì dùng link đó
    const text = typeof message.data?.content === 'string' ? message.data.content : '';
    const urlMatch = text.match(/https?:\/\/\S+\.gif(\?\S*)?/i);

    let gifUrl = urlMatch ? urlMatch[0] : null;

    // 2. Nếu không kèm link, ưu tiên gửi GIF ngẫu nhiên trong thư mục assets/resources/gif (nếu có)
    if (!gifUrl && fs.existsSync(dataGifPath)) {
      const localGifs = fs.readdirSync(dataGifPath).filter((file) => file.toLowerCase().endsWith('.gif'));
      if (localGifs.length > 0) {
        return await sendGifLocal(api, message);
      }
    }

    // 3. Nếu thư mục gif trống, lấy GIF ngẫu nhiên từ API miễn phí ổn định
    if (!gifUrl) {
      gifUrl = await getRandomGifUrl();
    }

    await api.sendGif(gifUrl, message, '', 0);
  } catch (error) {
    console.error(`Lỗi trong quá trình xử lý gửi GIF: ${error.message}`);
    await api.sendMessage(
      {
        msg: 'Đã xảy ra lỗi khi gửi GIF. Vui lòng thử lại sau.',
        quote: message,
      },
      message.threadId,
      message.type
    );
  }
}

export async function sendGifLocal(api, message) {
  try {
    const gifFiles = fs.readdirSync(dataGifPath).filter((file) => file.toLowerCase().endsWith('.gif'));

    if (gifFiles.length === 0) {
      throw new Error('Không tìm thấy file GIF nào trong thư mục.');
    }

    const randomGif = gifFiles[Math.floor(Math.random() * gifFiles.length)];
    const gifPath = path.join(dataGifPath, randomGif);

    await api.sendMessage(
      {
        msg: '',
        attachments: [gifPath],
      },
      message.threadId,
      message.type
    );
  } catch (error) {
    console.error(`Lỗi trong quá trình xử lý gửi GIF local: ${error.message}`);
    await api.sendMessage(
      {
        msg: 'Đã xảy ra lỗi khi gửi GIF. Vui lòng thử lại sau.',
        quote: message,
      },
      message.threadId,
      message.type
    );
  }
}
