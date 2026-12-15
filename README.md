# Landing page tặng ebook

Trang của Nguyễn Việt Trung và VINQGROUP tại `https://nguyenviettrung.com/tangebook`, chạy với Node.js 22 trở lên. Biểu mẫu gửi đường dẫn Google Drive qua SMTP. Lựa chọn Zalo đưa người đọc đến nhóm nhận tài liệu.

## Chạy tại máy

```sh
npm ci
npm run check
npm start
```

Mở [trang xem tại máy](http://127.0.0.1:3000/tangebook). Để kiểm tra giao diện của cả hai phương thức khi chưa có cấu hình thật, chạy `SITE_PREVIEW=1 npm start` trên Bash hoặc `$env:SITE_PREVIEW='1'; npm start` trên PowerShell. Chế độ này mô phỏng phản hồi giao diện và bị tắt khi `NODE_ENV=production`.

## Cấu hình nhận ebook

- `EBOOK_DRIVE_URL` là link bản ebook trên Google Drive. Kiểm tra link bằng cửa sổ ẩn danh để chắc người nhận có quyền xem.
- `ZALO_GROUP_URL` là đường dẫn lời mời dạng `https://zalo.me/g/...`. Ghim link ebook trong nhóm để người mới vào nhóm tìm được tài liệu.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` và `MAIL_FROM` lấy từ dịch vụ gửi thư. Cổng 465 dùng TLS ngay khi kết nối. Các cổng khác yêu cầu STARTTLS. `MAIL_FROM` dùng địa chỉ email đã được xác thực với nhà cung cấp.
- Ứng dụng dùng họ tên và email để soạn và gửi thư nhận tài liệu. Mã băm địa chỉ và trạng thái gửi tồn tại tạm trong bộ nhớ để hạn chế gửi trùng. Lời mời Zalo có thể mở trực tiếp mà không điền biểu mẫu email.

Cấu hình giá trị thật trong biến môi trường của máy chủ. Với cách chạy `npm start`, có thể sao chép `.env.example` thành `.env` rồi sửa các giá trị trong bản sao. Chỉ chia sẻ link Drive qua email gửi từ máy chủ.

## Triển khai trên iNET

Tên miền gốc hiện phục vụ website GoHighLevel. Để dùng đúng `/tangebook`, cần định tuyến riêng đường dẫn này và các URL con đến ứng dụng iNET tại lớp proxy quản lý tên miền. Nếu chọn subdomain, tạo DNS cho subdomain đó và chỉnh `PUBLIC_ORIGIN` theo địa chỉ public. Để phục vụ ngay tại `/` của subdomain, đặt `BASE_PATH=`.

**Hosting cPanel có Setup Node.js App.** Tạo ứng dụng Node.js từ cPanel với môi trường Production, tên miền `nguyenviettrung.com`, Application URL `tangebook` và Startup file `server.js`. Chọn thư mục ứng dụng chứa mã nguồn và dùng trình cài phụ thuộc của cPanel hoặc chạy `npm ci --omit=dev` trong môi trường Node của ứng dụng. Đặt các biến môi trường theo `.env.example` trong cPanel, để cPanel quản lý cổng, sau đó restart ứng dụng. [Hướng dẫn của iNET](https://helpdesk.inet.vn/knowledgebase/huong-dan-cai-dat-nodejs-tren-cpanel-hosting)

**VPS iNET.** Chạy `npm ci --omit=dev`, rồi vận hành `npm start` dưới trình quản lý dịch vụ. Ứng dụng nghe tại `127.0.0.1:3000` theo mặc định. Trong cấu hình HTTPS đang dùng cho `nguyenviettrung.com`, định tuyến duy nhất `/tangebook` và `/tangebook/` tới ứng dụng, giữ nguyên URI và chuyển tiếp `Host` và IP khách. Chỉ bật `TRUST_PROXY=1` nếu reverse proxy ghi đè `X-Forwarded-For` bằng IP khách đã xác minh. [Hướng dẫn reverse proxy của iNET](https://helpdesk.inet.vn/blog/huong-dan-cau-hinh-nginx-lam-reverse-proxy-cho-ung-dung-nodejs)

Sau khi triển khai, mở `/tangebook/healthz` để kiểm tra tiến trình, kiểm tra các ảnh và biểu mẫu tại `/tangebook`, gửi thử đến hộp thư được phép dùng kiểm thử rồi mở đường dẫn ebook. Kiểm tra lời mời Zalo và bài ghim bằng tài khoản có thể tham gia nhóm.
