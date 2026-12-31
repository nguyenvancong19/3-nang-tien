# API giai đoạn 2

Mọi đường dẫn bên dưới bắt đầu bằng /api, dùng Bearer JWT. Giá tính theo đồng, khối lượng tối đa ba chữ số thập phân. Ngày dạng YYYY-MM-DD theo giờ Việt Nam. Prisma trả Decimal dạng chuỗi. Ngày chốt quỹ lấy theo giờ hoàn tất đơn.

## Kho

- POST inventory/:id/shrinkage nhận `{quantity, reason, note?}`. DEAD là ngộp/chết, WEIGHT là rớt cân, FAMILY là gia đình ăn, OTHER là khác. GET inventory/shrinkages?day=... trả lịch sử kèm người thao tác.
- GET inventory?day=... lấy hàng hôm qua có available > 0. POST inventory/transfers nhận `{items:[{sourceId,quantity,price}]}`. sourceId là ID dòng tồn hôm qua. Mỗi dòng được chuyển tối đa một lần, cả lô cùng thành công hoặc cùng rollback. Giá bán mới áp dụng cho mặt hàng hôm nay. Nếu hôm nay đã có hàng, tính giá vốn bình quân gia quyền. GET inventory/transfers?day=... lọc theo ngày nhận.
- Tồn khả dụng trừ cả lượng đã chuyển đi. Hao hụt tăng discarded và có lịch sử riêng. Không trừ lần thứ hai từ lịch sử hao hụt.

## Khách và đơn

- GET customers?q=... tìm theo tên hoặc đầu số, trả 20 kết quả mới cập nhật. POST customers nhận phone, name, address, notes (mảng chuỗi). Lưu theo số điện thoại. Đơn có số Việt Nam hợp lệ tự liên kết khách. Ghi chú riêng của đơn độc lập với ghi chú khách.
- GET orders/:id/bill trả bill, total, orderId, qrUrl. Đơn vị tiền là đồng, làm tròn từng dòng. URL dùng số tiền và mã đơn. Khi người dùng bấm hiển thị QR, trình duyệt sẽ gửi thông tin tài khoản, mã đơn và số tiền đến img.vietqr.io. Xem [VietQR Quick Link](https://www.vietqr.io/qr-dong). qrUrl có thể là null, ví dụ khi thiếu thông tin ngân hàng hoặc đơn bị hủy.
- PATCH admin/settings nhận đồng thời bankId (ưu tiên BIN ngân hàng), accountNo dạng chuỗi, accountName. Đặt cả ba thành null để tắt. lowStockThreshold là số, 0 tắt cảnh báo, so sánh theo đơn vị của mỗi sản phẩm.
- Sau cancel, delete hoặc complete, dùng undoId và undoUntil từ phản hồi. POST orders/:id/undo nhận `{undoId}`, chỉ người thao tác được dùng trong 8 giây. GET orders/trash trả 100 đơn xóa gần nhất. POST orders/:id/restore với {} phục hồi trạng thái trước khi xóa. Hoàn tác và khôi phục kiểm tra phiên bản, chốt tiền và tồn kho, ghi nhật ký trong cùng giao dịch. Khi bị từ chối, tải lại đơn và kho.

## Ảnh và chat

- POST photos dùng multipart/form-data với trường file, JPEG, PNG hoặc WebP dưới 300.000 byte. Trả `{id}`. Máy chủ kiểm tra nội dung, xoay ảnh, bỏ metadata và ghi JPEG vào PostgreSQL. Ảnh chưa gắn chỉ chủ sở hữu đọc được, quá 24 giờ được dọn ở lần tải lên tiếp theo.
- GET photos/:id cần JWT, frontend tải bằng fetch rồi tạo URL từ Blob. POST orders và PATCH edit có thể gửi photoIds (tối đa 12). POST orders/:id/photos nhận `{photoIds}` để bổ sung sau khi giao. Mỗi ảnh tải lên chỉ được gắn một lần.
- POST messages hoặc Socket.io message:send nhận `{body?, photoId?, orderId?}`, phải có chữ hoặc ảnh. Bỏ orderId cho nhóm chung. Sự kiện message:new chứa photoId.

## Đối soát

GET settlements?day=... trả pending theo người giao và history các lần đã nộp. POST settlements nhận day, driverId, orderIds từ nhóm pending. Máy chủ tính lại tiền mặt và chuyển khoản, ghi người xác nhận cùng thời điểm. Mỗi đơn chỉ được nộp một lần. Có thể nộp bổ sung khi giao thêm. GET reports giữ tổng đã thu và bổ sung transfer, pendingCash, pendingTransfer từng người. Theo dõi Socket.io settlements:changed và reports:changed để tải lại. Danh bạ dùng customers:changed. Kho và đơn tiếp tục dùng inventory:changed và orders:changed.

## Web Push

Tạo cặp VAPID một lần trong apps/api bằng lệnh sau ở terminal riêng. Lưu publicKey và privateKey vào VAPID_PUBLIC_KEY và VAPID_PRIVATE_KEY trong .env gốc. VAPID_SUBJECT dùng mailto: với email liên hệ hoặc địa chỉ HTTPS của cửa hàng. Giữ khóa riêng ngoài mã nguồn và trình duyệt.

```powershell
node -e "console.log(require('web-push').generateVAPIDKeys())"
```

GET push/key trả publicKey hoặc null khi chưa bật. POST push/subscriptions nhận JSON từ PushSubscription.toJSON(). DELETE push/subscriptions nhận `{endpoint}` khi đăng xuất hoặc tắt thông báo. Endpoint đăng ký chỉ nhận các dịch vụ push đã cho phép. Thiết bị hết hiệu lực trả HTTP 404/410 sẽ được gỡ. Payload JSON gồm kind (order, stock hoặc chat), title, body, url. Service worker và xin quyền thiết bị thuộc bước frontend.

## Chạy kiểm thử API trên PostgreSQL thử riêng

Chạy PowerShell từ apps/api. Dùng đúng container thử trống ở cổng 55441. Kịch bản tạo tài khoản, sản phẩm, đơn, điều chỉnh thời gian audit thử và cài đặt ngân hàng mẫu. Giữ nguyên DATABASE_URL của ứng dụng thật trong tệp .env. Chạy các lệnh dưới đây trong phiên PowerShell riêng.

```powershell
docker run --rm -d --name seafood-phase2-api -e POSTGRES_PASSWORD=test -p 127.0.0.1:55441:5432 postgres:16-alpine
$env:TEST_DATABASE='isolated'
$env:DATABASE_URL='postgresql://postgres:test@127.0.0.1:55441/postgres'
$env:JWT_SECRET='isolated-api-only-12345678901234567890'
$env:ADMIN_PASSWORD='isolated-password'
$env:PUBLIC_ORIGIN='http://localhost:3000'
npm ci
npx prisma generate
npx prisma migrate deploy
npm run build
node phase2.mjs
docker stop seafood-phase2-api
```

Test dùng HTTP, Socket.io và PostgreSQL thật. Web Push tạo gói tin mã hóa với VAPID thử và thay khâu gửi mạng bằng hàm kiểm tra tại chỗ.
