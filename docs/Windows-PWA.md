# Chạy Ba Nàng Tiên trên Windows

Mở PowerShell ở thư mục chứa docker-compose.yml. Dùng Docker Desktop ở chế độ Linux containers. Bật khởi động Docker Desktop khi đăng nhập Windows. Máy phải thức, có mạng và Docker phải chạy để điện thoại truy cập được.

## Kiểm tra tại máy chủ

Tệp .env ở thư mục gốc chứa mật khẩu và khóa bí mật. Giữ tệp này riêng trên máy chủ. Nếu cài mới từ mã nguồn và chưa có .env, sao chép .env.example, đặt ba giá trị bí mật riêng, mỗi giá trị dùng 32 byte ngẫu nhiên mã hóa hex. Đặt PUBLIC_ORIGIN=http://localhost:3000 khi thử nội bộ.

```powershell
docker compose up -d --build --wait
docker compose ps
Start-Process http://localhost:3000
```

Đăng nhập với tên admin và mật khẩu ADMIN_PASSWORD trong .env. Mật khẩu này dùng khi tạo quản trị viên lần đầu. Thay biến sau khi khởi tạo sẽ không đổi mật khẩu trong PostgreSQL. Mở Cài đặt → Tài khoản để tạo từng thành viên với mật khẩu riêng.

## Đặt tên miền cố định

1. Dùng tên miền đã hoạt động trên Cloudflare. Chọn một tên miền phụ còn trống, ví dụ don.example.com. Thay ví dụ bằng địa chỉ thật trong toàn bộ các bước.
2. Sửa duy nhất dòng PUBLIC_ORIGIN trong .env thành PUBLIC_ORIGIN=https://don.example.com, không thêm dấu / cuối. Giữ nguyên mật khẩu và khóa. Chạy lệnh bên dưới và chờ cả ba dịch vụ healthy.

```powershell
docker compose up -d --wait
docker compose ps
```

3. Vào [Cloudflare Dashboard](https://dash.cloudflare.com/) → Networking → Tunnels → Create tunnel. Chọn Cloudflared nếu được hỏi, đặt tên ba-nang-tien, chọn Windows 64-bit. Máy này đã có cloudflared và dịch vụ Windows cũ đang Disabled. Giữ nguyên dịch vụ cũ. Để chạy thử, sao chép riêng token của tunnel mới từ lệnh cài đặt, dán vào lời nhắc ẩn bên dưới rồi giữ cửa sổ PowerShell này mở. Chờ dashboard báo Healthy.

```powershell
$tunnelKey = Read-Host "Token tunnel mới" -AsSecureString
try {
  $env:TUNNEL_TOKEN = [System.Net.NetworkCredential]::new("", $tunnelKey).Password
  cloudflared tunnel run
} finally {
  Remove-Item Env:TUNNEL_TOKEN
  $tunnelKey.Dispose()
}
```

Để tự chạy sau khi khởi động lại, có thể tạo tác vụ riêng trong Task Scheduler chạy cloudflared.exe với đối số tunnel run --token-file "C:\duong-dan-rieng\tunnel-token.txt" khi đăng nhập Windows. Tệp chỉ chứa token, ở ngoài thư mục mã nguồn, giới hạn quyền đọc cho tài khoản chạy tác vụ. Dùng Ctrl+C để kết thúc phiên chạy thử sau khi tác vụ đã kết nối. Xem [tham số cloudflared](https://developers.cloudflare.com/tunnel/reference/run-parameters/).
4. Chọn tunnel → Routes → Add route → Published application. Nhập subdomain don, domain example.com, để trống Path. Chọn HTTP, địa chỉ 127.0.0.1:3000. Lưu lại. Địa chỉ này áp dụng cho cloudflared chạy trực tiếp trên Windows. Next.js chuyển tiếp /api và /socket.io đến NestJS trong Docker. Giữ cổng 3000 ở loopback và giữ cổng PostgreSQL, NestJS nội bộ.
5. Mở https://don.example.com trên hai điện thoại. Đăng nhập hai người, kiểm tra trạng thái Trực tuyến và gửi thử tin nhắn qua 4G. Nếu đăng nhập được nhưng chat mất kết nối, kiểm tra PUBLIC_ORIGIN khớp chính xác địa chỉ đang mở, bật WebSockets ở Network và bỏ các quy tắc Cache Everything áp lên ứng dụng. Với lỗi 502, kiểm tra docker compose ps và thử http://127.0.0.1:3000 ngay trên Windows.

Tham khảo [tạo tunnel và route](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel/) và [WebSockets](https://developers.cloudflare.com/network/websockets/).

## Cài ứng dụng

- iPhone mở tên miền HTTPS trong Safari → Chia sẻ → Thêm vào Màn hình chính → bật Mở dưới dạng ứng dụng web nếu có → Thêm. [Apple](https://support.apple.com/vi-vn/guide/iphone/iphea86e5236/ios)
- Android mở cùng địa chỉ trong Chrome → ⋮ → Thêm vào màn hình chính → Cài đặt. [Google](https://support.google.com/chrome/answer/9658361?hl=vi&co=GENIE.Platform%3DAndroid)

Mở biểu tượng vừa cài, đăng nhập và chạm vào ứng dụng để bật âm báo trong phiên. Khi mất mạng, ứng dụng hiển thị trang ngoại tuyến. Kết nối lại để thao tác với kho và đơn hàng.

## Vận hành

Xem lỗi bằng docker compose logs --tail 60 api web. Dùng docker compose stop để dừng và docker compose up -d --wait để mở lại. Giữ nguyên thư mục dự án và volume data. Lệnh docker compose down -v sẽ xóa volume dữ liệu.

Trước khi cập nhật, chạy sao lưu và kiểm tra khôi phục theo [hướng dẫn sao lưu hằng đêm](Backup-DB.md).

```powershell
.\scripts\backup-db.ps1
```
