# Giai đoạn 2 · Kiểm tra giao diện di động

Bản Next.js production, NestJS và PostgreSQL chạy trong Compose riêng. Playwright MCP chạy Chromium hai phiên đăng nhập độc lập ở 390 × 844. Kịch bản kiểm tra chiều rộng trang và hộp thoại, chụp 16 màn hình, ghi lỗi JavaScript và phản hồi API thất bại.

| Luồng | Bằng chứng |
| --- | --- |
| Cấu hình VietQR, ngưỡng tồn và đồng bộ người dùng | [Cài đặt](01-admin.png) |
| Chuyển 3,5 kg từ hôm qua, nhập giá hôm nay và báo hụt 0,5 kg tôm | [Chuyển tồn](02-transfer.png) · [Hao hụt](03-loss.png) · [Tồn ở máy thứ hai](04-stock.png) · [Nhật ký](05-history.png) |
| Chọn khách quen và điền tên, địa chỉ, ghi chú khi nhập số | [Danh bạ](06-directory.png) · [Lên đơn](07-customer.png) |
| Sao chép bill 105.000 đồng, kiểm tra URL và hiển thị thông tin tài khoản khi mất kết nối QR | [Bill](08-bill.png) · [VietQR](09-qr-offline.png) |
| Nén ảnh dưới 300.000 byte và tải ảnh qua API xác thực | [Ảnh đơn](10-photo.png) · [Máy thứ hai nhận ảnh chat](15-chat.png) |
| Hủy, hoàn tác, xóa mềm và khôi phục, xác nhận lượng tồn ở tài khoản thứ hai | [Hoàn tác](11-undo.png) · [Thùng rác](12-trash.png) |
| Nhận giao, thu tiền mặt, xác nhận nộp quỹ và kiểm tra cập nhật từ xa | [Chờ nộp](13-settlements.png) · [Đã nộp](14-settled.png) |
| Đăng ký, hủy đăng ký và mở thông báo | [Thông báo](16-push.png) |

Kịch bản chặn truy cập VietQR bên ngoài, kiểm tra tham số tài khoản, số tiền và mã đơn, đồng thời kiểm tra chuyển khoản thủ công. Web Push mô phỏng PushManager và phản hồi quyền trình duyệt. Dùng API đăng ký thật với dữ liệu thử, phát PushEvent vào Service Worker và bấm thông báo bằng NotificationEvent để kiểm tra điều hướng đến Đơn hàng, Kho và Chat. Chưa gửi tin qua hạ tầng Apple hoặc Google. Cần kiểm tra quét mã ngân hàng và nhận tin khi khóa màn hình trên điện thoại thật qua HTTPS.

## Cách chạy lại với dữ liệu riêng

Chạy PowerShell mới từ gốc dự án. Bộ thử dùng cổng loopback 3201, 55443 và tên Compose riêng. PostgreSQL dùng tmpfs, dữ liệu thử mất khi dừng container DB. Chỉ chạy trên cơ sở dữ liệu thử mới. Cài thư viện npm trong apps/api và apps/web trước khi chạy.

```powershell
$env:TEST_DATABASE='isolated'
$env:DATABASE_URL='postgresql://postgres:test@127.0.0.1:55443/seafood'
$env:POSTGRES_PASSWORD='test'
$env:PUBLIC_ORIGIN='http://localhost:3201'
$env:ADMIN_PASSWORD='isolated-password'
$env:JWT_SECRET='only-step3-isolated-test-01234567890123456789'
$env:VAPID_SUBJECT='mailto:test@example.org'
$keys=node -e "console.log(JSON.stringify(require('./apps/api/node_modules/web-push').generateVAPIDKeys()))" | ConvertFrom-Json
$env:VAPID_PUBLIC_KEY=$keys.publicKey
$env:VAPID_PRIVATE_KEY=$keys.privateKey
docker compose -p phase2-ui-check -f docker-compose.yml -f apps/web/e2e/isolated.yml up -d --build --wait
if ($LASTEXITCODE -ne 0) { throw 'Compose failed' }
node apps/api/seed-mobile.mjs
if ($LASTEXITCODE -ne 0) { throw 'Fixture failed' }
Push-Location apps/web
try {
  npx playwright install chromium
  node e2e/run.mjs --phase2
} finally {
  Pop-Location
  docker compose -p phase2-ui-check -f docker-compose.yml -f apps/web/e2e/isolated.yml down
}
```

Khi máy đã có Chromium có thể đặt CHROME_PATH tới chrome.exe rồi bỏ bước cài trình duyệt. Dùng phiên PowerShell riêng để biến cấu hình test hết hiệu lực khi đóng cửa sổ.

## Dùng trên điện thoại

Thiết lập khóa VAPID theo [tài liệu NestJS](../../apps/api/PHASE2.md) và dùng đúng tên miền HTTPS đã đặt trong PUBLIC_ORIGIN. Bấm chuông trên thanh tiêu đề, chọn Bật thông báo và cấp quyền cho thiết bị. Trên iPhone, mở từ biểu tượng đã thêm vào Màn hình chính. Các thiết bị bật thông báo độc lập. Có thể đặt ngưỡng tồn bằng 0 để tắt cảnh báo sắp hết hàng.
