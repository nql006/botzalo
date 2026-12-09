# Tổng Hợp Tất Cả Lệnh Bot Zalo (v1.5.3)

- **Prefix mặc định:** `!` (có thể đổi trong `assets/json-data/command.json` hoặc lệnh `!prefix`)
- **Tổng số lệnh:** **118 lệnh**
- **Nguồn dữ liệu:** `assets/json-data/command.json`

## Thống kê theo quyền sử dụng

| Nhóm quyền | Số lượng lệnh |
| --- | ---: |
| Lệnh dành cho Tất cả thành viên (`all`) | 66 |
| Lệnh dành cho Quản trị Nhóm (`adminBox`) | 6 |
| Lệnh dành cho Quản trị Bot (`adminBot`) | 28 |
| Lệnh dành cho Quản trị Cấp Cao (`adminLevelHigh`) | 18 |

---

## 1. Lệnh dành cho Tất cả thành viên (`all`) (66 lệnh)

| # | Lệnh | Tên gọi khác (Alias) | Cú pháp | Nhóm | Chờ (s) | Trạng thái | Mô tả |
| ---: | --- | --- | --- | --- | ---: | --- | --- |
| 1 | `!help` | `!menu` | `!help` | Tiện ích / Giải trí | 5 | Bật | Hiển thị danh sách và hướng dẫn sử dụng các lệnh cơ bản |
| 2 | `!game` | - | `!game` | Trò chơi (Minigame) | 5 | Bật | Hiển thị danh sách và hướng dẫn các trò chơi có sẵn |
| 3 | `!command` | `!cmd` | `!command [số trang] \|\| !command admin [số trang] \|\| !command (map/map admin/find <cmd>)...` | Tiện ích / Giải trí | 5 | Bật | Hiển thị toàn bộ danh sách lệnh bot và chi tiết các lệnh cụ thể |
| 4 | `!simsimi` | `!sim` | `!simsimi <nội dung>` | Tiện ích / Giải trí | 30 | Bật | Trò chuyện với Bot AI (Simsimi) |
| 5 | `!gemini` | `!gem`, `!ei` | `!gemini <nội dung câu hỏi>` | Tiện ích / Giải trí | 1 | Bật | Đặt câu hỏi cho Gemini - Trợ lý AI thông minh |
| 6 | `!gpt` | - | `!gpt <nội dung câu hỏi>` | Tiện ích / Giải trí | 1 | Tắt | Đặt câu hỏi cho ChatGPT - Trợ lý AI hơi hơi thông minh |
| 7 | `!google` | `!gg`, `!search` | `!google <từ khóa>` | Tiện ích / Giải trí | 5 | Bật | Tìm kiếm và gửi kết quả tìm kiếm từ Google |
| 8 | `!image` | `!img` | `!image <từ khóa>` | Tiện ích / Giải trí | 5 | Tắt | Tìm kiếm và gửi ảnh ngẫu nhiên từ kho ảnh lớn nhất thế giới |
| 9 | `!pinterest` | `!pin` | `!pinterest <từ khóa>` | Tiện ích / Giải trí | 5 | Bật | Tìm kiếm và gửi ảnh ngẫu nhiên theo từ khóa từ Pinterest |
| 10 | `!girl` | - | `!girl \|\| !girl map \|\| !girl [đối số trong girl map]` | Tiện ích / Giải trí | 3 | Bật | Gửi ảnh gái xinh ngẫu nhiên từ bộ sưu tập |
| 11 | `!boy` | - | `!boy \|\| !boy map \|\| !boy [đối số trong boy map]` | Tiện ích / Giải trí | 3 | Bật | Gửi ảnh trai đẹp ngẫu nhiên từ bộ sưu tập |
| 12 | `!cosplay` | `!cos` | `!cosplay` | Tiện ích / Giải trí | 3 | Bật | Gửi ảnh cosplay anime/game ngẫu nhiên từ bộ sưu tập |
| 13 | `!anime` | - | `!anime` | Tiện ích / Giải trí | 3 | Bật | Gửi ảnh anime ngẫu nhiên từ bộ sưu tập |
| 14 | `!vdgirl` | `!vdgai` | `!vdgirl` | Tiện ích / Giải trí | 10 | Bật | Gửi video ngắn về gái xinh bất kỳ |
| 15 | `!vdsexy` | - | `!vdsexy` | Tiện ích / Giải trí | 10 | Bật | Gửi video ngắn về gái sexy bất kỳ |
| 16 | `!vdcos` | - | `!vdcos` | Tiện ích / Giải trí | 10 | Bật | Gửi video short về cosplay bất kỳ |
| 17 | `!vdanime` | - | `!vdanime` | Tiện ích / Giải trí | 10 | Bật | Gửi video short về anime bất kỳ |
| 18 | `!vdchill` | - | `!vdchill` | Tiện ích / Giải trí | 10 | Bật | Gửi video ngắn về tâm trạng |
| 19 | `!info` | `!i4` | `!info \|\| !info [@người_tag]` | Tiện ích / Giải trí | 5 | Bật | Xem thông tin chi tiết tài khoản Zalo của bạn hoặc người được tag |
| 20 | `!card` | - | `!card \|\| !card [@người_tag]` | Tiện ích / Giải trí | 5 | Bật | Tạo danh thiếp Zalo của bạn hoặc người được tag |
| 21 | `!group` | `!gr` | `!group` | Tiện ích / Giải trí | 1 | Bật | Xem thông tin chi tiết về nhóm/cộng đồng hiện tại |
| 22 | `!detail` | `!uptime` | `!detail` | Tiện ích / Giải trí | 1 | Bật | Xem thông tin chi tiết về bot (phiên bản, tính năng, v.v) |
| 23 | `!speedtest` | `!spdt` | `!speedtest` | Tiện ích / Giải trí | 60 | Bật | Kiểm tra tốc độ mạng của bạn |
| 24 | `!topchat` | - | `!topchat` | Tiện ích / Giải trí | 1 | Bật | Xem bảng xếp hạng tương tác của các thành viên trong nhóm |
| 25 | `!rank` | - | `!rank` | Trò chơi (Minigame) | 5 | Bật | Xem bảng xếp hạng top 10 người chơi có nhiều tiền nhất |
| 26 | `!sticker` | `!stk` | `!sticker <cần reply tin nhắn>` | Tiện ích / Giải trí | 10 | Bật | Chuyển đổi hình ảnh thành sticker Zalo |
| 27 | `!stickercustom` | `!stkc` | `!stickercustom <tên tệp sticker đã lưu trữ>` | Tiện ích / Giải trí | 10 | Bật | Gửi sticker custom từ thư mục lưu trữ của Bot |
| 28 | `!phatnguoi` | `!phng` | `!phatnguoi <biển số xe> [loại xe]` | Tiện ích / Giải trí | 30 | Bật | Tra cứu thông tin phạt nguội từ cục CSGT |
| 29 | `!gif` | - | `!gif` | Tiện ích / Giải trí | 5 | Bật | Gửi ảnh động GIF ngẫu nhiên |
| 30 | `!login` | - | `!login <tên_tài_khoản> <mật_khẩu>` | Trò chơi (Minigame) | 3 | Bật | Đăng nhập vào tài khoản game trên hệ thống bot |
| 31 | `!dangky` | `!dk` | `!dangky <tên_tài_khoản> <mật_khẩu>` | Trò chơi (Minigame) | 3 | Bật | Đăng ký tài khoản game mới trên hệ thống bot |
| 32 | `!logout` | - | `!logout` | Trò chơi (Minigame) | 3 | Bật | Đăng xuất khỏi tài khoản game hiện tại trên hệ thống bot |
| 33 | `!mycard` | - | `!mycard` | Trò chơi (Minigame) | 5 | Bật | Xem thông tin chi tiết tài khoản game của bạn trên hệ thống bot |
| 34 | `!daily` | - | `!daily` | Trò chơi (Minigame) | 3 | Bật | Nhận phần thưởng hàng ngày. Reset vào 0h mỗi ngày |
| 35 | `!nap` | - | `!nap <số_tiền>` | Trò chơi (Minigame) | 3 | Bật | Nạp tiền vào tài khoản bot từ tài khoản đăng ký |
| 36 | `!rut` | - | `!rut <số_tiền>` | Trò chơi (Minigame) | 3 | Bật | Rút tiền từ tài khoản bot về tài khoản game |
| 37 | `!bank` | - | `!bank <@người_nhận> <số_tiền>` | Trò chơi (Minigame) | 3 | Bật | Chuyển tiền cho người chơi khác trên tài khoản bot |
| 38 | `!nongtrai` | `!ntr` | `!nongtrai` | Trò chơi (Minigame) | 3 | Bật | Chơi trò chơi Nông Trại |
| 39 | `!mybag` | - | `!mybag` | Trò chơi (Minigame) | 5 | Bật | Xem túi đồ của bạn |
| 40 | `!baucua` | `!bc` | `!baucua <bầu/cua/tôm/cá/gà/nai> <số_tiền>` | Trò chơi (Minigame) | 5 | Bật | Chơi trò chơi Bầu Cua |
| 41 | `!taixiu` | `!tx` | `!taixiu <tài/xỉu> <số_tiền>` | Trò chơi (Minigame) | 3 | Bật | Chơi tài xỉu |
| 42 | `!chanle` | `!cl` | `!chanle <chẵn/lẻ> <số_tiền>` | Trò chơi (Minigame) | 5 | Bật | Chơi chẵn lẻ |
| 43 | `!keobuabao` | `!kbb` | `!keobuabao <búa/bao/kéo> <số_tiền>` | Trò chơi (Minigame) | 3 | Bật | Chơi kéo búa bao |
| 44 | `!vietlott655` | `!vl655`, `!vietlot` | `!vietlott655 <số_tiền> <số lô \|\| random>` | Trò chơi (Minigame) | 3 | Bật | Chơi Minigame Vietlott 6/55 |
| 45 | `!tiktok` | `!tt` | `!tiktok <từ khóa>` | Tiện ích / Giải trí | 10 | Bật | Send 1 video TikTok cụ thể dựa vào từ khóa |
| 46 | `!youtube` | `!yt`, `!ytb`, `!dutup` | `!youtube <từ khóa>(&&số lượng kết quả)` | Tiện ích / Giải trí | 30 | Bật | Tìm và gửi 1 video Youtube dựa vào từ khóa |
| 47 | `!capcut` | `!cpct` | `!capcut <từ khóa>(&&số lượng kết quả)` | Tiện ích / Giải trí | 10 | Bật | Tìm và gửi 1 video CapCut dựa vào từ khóa |
| 48 | `!download` | `!dl`, `!down`, `!đaoloát` | `!download <link>` | Tiện ích / Giải trí | 60 | Bật | Tải video link đa nền tảng |
| 49 | `!dich` | - | `!dich <nội dung cần dịch>&&(ngôn ngữ cần dịch)` | Tiện ích / Giải trí | 1 | Bật | Dịch văn bản |
| 50 | `!qrbank` | `!qrb` | `!qrbank <tên ngân hàng> <số tài khoản> <số tiền> <nội dung chuyển khoản>` | Tiện ích / Giải trí | 3 | Bật | Tạo QR code thông tin chuyển khoản |
| 51 | `!getlink` | `!gl` | `!getlink (quote tin nhắn cần lấy link)` | Tiện ích / Giải trí | 1 | Bật | Lấy link trong tin nhắn được reply |
| 52 | `!getvoice` | `!gvc`, `!gvoice`, `!xuankien` | `!getvoice (link hoặc quote tin nhắn cần tách âm thanh)` | Tiện ích / Giải trí | 10 | Bật | Lấy voice từ video |
| 53 | `!thoitiet` | - | `!thoitiet` | Tiện ích / Giải trí | 1 | Bật | Xem thời tiết |
| 54 | `!soundcloud` | `!scl`, `!ms`, `!music` | `!soundcloud <từ khóa>(&&số lượng kết quả)` | Tiện ích / Giải trí | 30 | Bật | Tìm và tải 1 bài hát (nhạc) từ SoundCloud theo yêu cầu |
| 55 | `!zingmp3` | `!zmp3`, `!ms3` | `!zingmp3 <từ khóa>(&&số lượng kết quả)` | Tiện ích / Giải trí | 30 | Bật | Tìm và tải 1 bài hát (nhạc) từ ZingMP3 theo yêu cầu |
| 56 | `!zingchart` | `!topzingmp3`, `!zmp3c` | `!zingchart` | Tiện ích / Giải trí | 30 | Bật | Xem danh sách bài hát (nhạc) hot nhất trên ZingMP3 thời điểm hiện tại |
| 57 | `!nhaccuatui` | `!nct`, `!ms2` | `!nhaccuatui <từ khóa>(&&số lượng kết quả)` | Tiện ích / Giải trí | 30 | Bật | Tìm và tải 1 bài hát (nhạc) từ NhacCuaTui theo yêu cầu |
| 58 | `!voice` | - | `!voice <nội dung cần chuyển>` | Tiện ích / Giải trí | 5 | Bật | Chuyển văn bản thành giọng nói |
| 59 | `!truyencuoi` | - | `!truyencuoi` | Tiện ích / Giải trí | 5 | Bật | Kể 1 câu truyện cười |
| 60 | `!tarrot` | - | `!tarrot` | Tiện ích / Giải trí | 5 | Bật | Kể 1 câu truyện cười |
| 61 | `!poststatus` | `!ps`, `!status`, `!stt` | `!poststatus` | Tiện ích / Giải trí | 5 | Bật | Tạo ảnh bài đăng trạng thái |
| 62 | `!createqr` | `!cqr`, `!qr`, `!qrcode` | `!createqr <nội dung cần tạo QR>` | Tiện ích / Giải trí | 5 | Bật | Tạo mã QR |
| 63 | `!scanqr` | `!sqr` | `!scanqr <link hoặc reply tin nhắn chứa nội dung hoặc link qr cần quét>` | Tiện ích / Giải trí | 5 | Bật | Quét mã QR |
| 64 | `!doanso` | `!ds` | `!doanso <số lớn nhất bạn muốn>` | Trò chơi (Minigame) | 5 | Bật | Chơi trò đoán số |
| 65 | `!noitu` | - | `!noitu <số từ>` | Trò chơi (Minigame) | 5 | Bật | Chơi trò nối từ |
| 66 | `!doantu` | - | `!doantu` | Trò chơi (Minigame) | 5 | Bật | Chơi trò đoán từ |

---

## 2. Lệnh dành cho Quản trị Nhóm (`adminBox`) (6 lệnh)

| # | Lệnh | Tên gọi khác (Alias) | Cú pháp | Nhóm | Chờ (s) | Trạng thái | Mô tả |
| ---: | --- | --- | --- | --- | ---: | --- | --- |
| 1 | `!manager` | - | `!manager` | Quản trị / Hệ thống | 5 | Bật | Xem danh sách lệnh admin |
| 2 | `!listmute` | - | `!listmute` | Quản trị / Hệ thống | 1 | Bật | Xem danh sách mute |
| 3 | `!settinggroup` | `!stg` | `!settinggroup <loại cài đặt> <giá trị on\|off\|0\|1>` | Quản trị / Hệ thống | 0 | Bật | Sửa đổi cài đặt nhóm |
| 4 | `!changelink` | - | `!changelink` | Quản trị / Hệ thống | 0 | Bật | Đổi link nhóm ngẫu nhiên |
| 5 | `!kick` | `!sut`, `!da` | `!kick <@người_tag>` | Quản trị / Hệ thống | 1 | Bật | Kick thành viên |
| 6 | `!block` | `!chan` | `!block <@người_tag>` | Quản trị / Hệ thống | 1 | Bật | Chặn thành viên |

---

## 3. Lệnh dành cho Quản trị Bot (`adminBot`) (28 lệnh)

| # | Lệnh | Tên gọi khác (Alias) | Cú pháp | Nhóm | Chờ (s) | Trạng thái | Mô tả |
| ---: | --- | --- | --- | --- | ---: | --- | --- |
| 1 | `!listadmin` | - | `!listadmin` | Quản trị / Hệ thống | 1 | Bật | Xem danh sách admin bot nhóm |
| 2 | `!bot` | - | `!bot [on\|off]` | Quản trị / Hệ thống | 1 | Bật | bật tương tác với bot trong nhóm hiện tại |
| 3 | `!gameactive` | - | `!gameactive [on\|off]` | Quản trị / Hệ thống | 1 | Bật | bật xử lý tương tác trò chơi trong nhóm hiện tại |
| 4 | `!mute` | - | `!mute <@người_tag>` | Quản trị / Hệ thống | 1 | Bật | Mute thành viên (Yêu cầu bot quyền hạn phó cộng đồng trở lên) |
| 5 | `!unmute` | - | `!unmute <@người_tag>` | Quản trị / Hệ thống | 1 | Bật | Unmute thành viên |
| 6 | `!prefix` | - | `prefix <prefix_mới>` | Quản trị / Hệ thống | 1 | Bật | Xem hoặc thay đổi prefix của bot |
| 7 | `!sendtask` | - | `!sendtask [on\|off]` | Quản trị / Hệ thống | 1 | Bật | Tắt bật chức năng gửi nội dung tự động sau mỗi giờ vào nhóm |
| 8 | `!welcome` | - | `!welcome [on\|off]` | Quản trị / Hệ thống | 1 | Bật | Chào mừng thành viên mới |
| 9 | `!bye` | - | `!bye [on\|off]` | Quản trị / Hệ thống | 1 | Bật | Tạm biệt thành viên rời nhóm |
| 10 | `!antibadword` | `!atbw`, `!loctu`, `!loctukhoa`, `!loctk` | `!antibadword [on\|off\|list] \|\| !antibadword <add\|remove> <từ_cấm> \|\| !antibadword <show> <@người_tag>` | Quản trị / Hệ thống | 1 | Bật | Lọc từ thô tục |
| 11 | `!antilink` | `!xoalink`, `!loclink` | `!antilink [on\|off]` | Quản trị / Hệ thống | 1 | Bật | Chặn gửi liên kết |
| 12 | `!antispam` | `!xoaspam` | `!antispam [on\|off]` | Quản trị / Hệ thống | 1 | Bật | Chống spam tin nhắn |
| 13 | `!antinude` | `!chongnude` | `!antinude [on\|off]` | Quản trị / Hệ thống | 1 | Bật | Chặn hình ảnh có nội dung nhạy cảm |
| 14 | `!antiundo` | `!chongundo` | `!antiundo [on\|off]` | Quản trị / Hệ thống | 1 | Bật | Chống thu hồi tin nhắn |
| 15 | `!onlytext` | `!vanban` | `!onlytext [on\|off]` | Quản trị / Hệ thống | 1 | Bật | Chỉ nhắn tin văn bản |
| 16 | `!ban` | - | `!ban <@người_tag>` | Quản trị / Hệ thống | 1 | Bật | Khóa tài khoản người chơi |
| 17 | `!unban` | - | `!unban <@người_tag>` | Quản trị / Hệ thống | 1 | Bật | Mở khóa tài khoản người chơi |
| 18 | `!tagall` | - | `!tagall <nội_dung>` | Quản trị / Hệ thống | 1 | Bật | Tag tất cả thành viên trong nhóm với nội dung |
| 19 | `!approve` | `!duyetmem` | `!approve [on\|off]` | Quản trị / Hệ thống | 1 | Bật | Bật/tắt tự động phê duyệt thành viên mới |
| 20 | `!learn` | - | `!learn [on\|off]` | Tải / Đa phương tiện | 1 | Bật | Bật theo dõi và học câu trả lời mới cho bot |
| 21 | `!learnnow` | - | `!learnnow <câu hỏi>_<câu trả lời>` | Tải / Đa phương tiện | 1 | Bật | Học câu trả lời mới cho bot ngay lập tức |
| 22 | `!unlearn` | - | `!unlearn <câu trả lời>` | Tải / Đa phương tiện | 1 | Bật | Hủy bỏ câu trả lời mà bot đã học |
| 23 | `!reply` | - | `!reply [on\|off]` | Quản trị / Hệ thống | 1 | Bật | Bật/tắt tự động trả lời tin nhắn |
| 24 | `!undo` | - | `!undo (Tag vào tin nhắn cần undo)` | Quản trị / Hệ thống | 1 | Bật | Undo tin nhắn bot |
| 25 | `!todo` | - | `!todo <nội_dung_việc>_[số lần]_<@người_tag>` | Quản trị / Hệ thống | 1 | Bật | Giao việc cho người khác |
| 26 | `!sendp` | - | `!sendp <nội dung>_<số lần>_<@người_tag>` | Quản trị / Hệ thống | 1 | Bật | Send message private cho người khác |
| 27 | `!listblockbot` | `!lsbot` | `!listblockbot` | Quản trị / Hệ thống | 1 | Bật | Xem danh sách người dùng đã bị chặn tương tác với bot |
| 28 | `!whitelist` | `!wl` | `!whitelist` | Quản trị / Hệ thống | 1 | Bật | Xem, thêm hoặc xóa người dùng được bot liệt vào danh sách trắng |

---

## 4. Lệnh dành cho Quản trị Cấp Cao (`adminLevelHigh`) (18 lệnh)

| # | Lệnh | Tên gọi khác (Alias) | Cú pháp | Nhóm | Chờ (s) | Trạng thái | Mô tả |
| ---: | --- | --- | --- | --- | ---: | --- | --- |
| 1 | `!add` | - | `!add <@người_tag>` | Quản trị / Hệ thống | 1 | Bật | Thêm người tag vào admin bot nhóm |
| 2 | `!remove` | - | `!remove <@người_tag>` | Quản trị / Hệ thống | 1 | Bật | Xóa người tag vào admin bot nhóm |
| 3 | `!setcmd` | - | `!setcmd [on/off/p/cd] [tên_lệnh] [đối số]` | Quản trị / Hệ thống | 1 | Bật | Quản lý cài đặt lệnh bot (bật/tắt, phân quyền, thời gian chờ) |
| 4 | `!scold` | `!reo`, `!var`, `!chui` | `!scold <@người_tag>` | Quản trị / Hệ thống | 1 | Bật | Dùng để chửi người khác |
| 5 | `!buff` | - | `!buff <số_tiền>_<@người_tag>` | Quản trị / Hệ thống | 3 | Bật | Tặng tiền cho người chơi |
| 6 | `!keygold` | `!keyvang` | `!keygold [@người_tag]` | Quản trị / Hệ thống | 1 | Bật | Nhường key vàng cho người được đề cập |
| 7 | `!keysilver` | `!keybac` | `! [@người_tag]` | Quản trị / Hệ thống | 1 | Bật | Phong key bạc cho người được đề cập |
| 8 | `!unkey` | `!xoakey` | `!unkey [@người_tag]` | Quản trị / Hệ thống | 1 | Bật | Xóa key của người được đề cập |
| 9 | `!join` | `!thamgianhom` | `!join [link]` | Quản trị / Hệ thống | 1 | Bật | Tham gia nhóm thông qua link |
| 10 | `!leave` | `!uotnhom` | `!leave` | Quản trị / Hệ thống | 1 | Bật | Ra lệnh bot rời khỏi nhóm hiện tại |
| 11 | `!listgroups` | `!lgr` | `!listgroups` | Quản trị / Hệ thống | 1 | Bật | Xem danh sách nhóm |
| 12 | `!scangroups` | `!scgr` | `!scangroups <hành_động> <cụm_từ_tìm_kiếm>` | Quản trị / Hệ thống | 1 | Bật | Quét thành viên nhóm và thực hiện hành động theo yêu cầu |
| 13 | `!deletemessage` | `!delmsg` | `!deletemessage <số_tin_nhắn> (@mention cụ thể nếu có)` | Quản trị / Hệ thống | 1 | Bật | Xóa tin nhắn nhóm theo số lượng tin nhắn |
| 14 | `!blockbot` | `!blbot` | `!blockbot <@người_tag>` | Quản trị / Hệ thống | 1 | Bật | Chặn người dùng tương tác với bot |
| 15 | `!unblockbot` | `!unblbot` | `!unblockbot <@người_tag>` | Quản trị / Hệ thống | 1 | Bật | Bỏ chặn người dùng tương tác với bot |
| 16 | `!alias` | - | `!alias <add\|remove> <lệnh_gốc> <lệnh_alias>` | Tiện ích / Giải trí | 5 | Bật | Quản lý alias cho các lệnh |
| 17 | `!downloadresource` | `!dlrsrc` | `!downloadresource [thư mục]\|[tên file]\|[link (nếu Không reply)]` | Quản trị / Hệ thống | 5 | Bật | Tải file vào thư mục resource |
| 18 | `!deleteresource` | `!delrsrc` | `!deleteresource [thư mục]\|[tên file]` | Quản trị / Hệ thống | 5 | Bật | Xóa file từ thư mục resource |
