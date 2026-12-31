# API gia đình

NestJS dùng cổng 3001. Đặt DATABASE_URL, JWT_SECRET (ít nhất 32 ký tự), ADMIN_PASSWORD (8–72 byte), PUBLIC_ORIGIN (đúng origin HTTPS, bỏ dấu / cuối). Chạy npm ci, npx prisma generate, npx prisma migrate deploy, npm run build rồi npm start. Lần đầu hệ thống tạo admin. Tạo tối đa 5 USER qua API quản trị.

## HTTP dưới /api

POST auth/login nhận username, password và trả token cùng user. Dùng Authorization: Bearer <token> cho các yêu cầu khác. GET auth/me trả tài khoản hiện tại.

- GET settings. PATCH admin/settings nhận từng phần gồm shopName, logo, themeColor, fontSizeScale, categories, units, showCost, quickNotes, fields.
- GET/POST admin/users (username, name, password). PATCH admin/users/:id nhận locked, password hoặc name. GET admin/logs?orderId=... trả tối đa 200 bản ghi mới nhất.
- GET/POST products (name, category, unit). POST inventory nhận productId, quantity, cost, price. Giá mới nhất áp dụng cho lượt bán tiếp theo. GET inventory?day=YYYY-MM-DD trả available và các lượng thành phần.
- POST orders nhận requestId duy nhất cho mỗi lần đặt, name, phone, address, notes dạng mảng và items gồm inventoryId, quantity, price tùy chọn. GET orders trả đơn hôm nay và đơn đang mở. Có thể lọc theo day. GET orders/:id trả chi tiết.
- PATCH orders/:id nhận action claim, complete kèm payment CASH hoặc TRANSFER, cancel kèm restocked boolean, hoặc edit kèm updatedAt ISO và toàn bộ items. Chỉ người nhận giao được hoàn tất. DELETE orders/:id nhận restocked boolean. Chỉ xóa mềm đơn đang mở hoặc đã hủy.
- GET reports?period=today hỗ trợ yesterday, week, month. Tổng đơn loại đơn hủy. Thực thu theo thời điểm hoàn thành.
- GET messages trả 100 tin mới nhất, có thể thêm orderId và before dạng ISO UTC. POST messages nhận body và orderId tùy chọn.

## Socket.IO

Kết nối /socket.io với auth.token. Lắng nghe presence (mảng ID), settings:changed (cấu hình), orders:changed (ID), inventory:changed (tải lại kho), message:new (tin đã lưu). Gửi message:send với cùng cấu trúc POST messages và nhận ACK. Tải lại dữ liệu khi kết nối lại.

## Kiểm thử

Chỉ dùng CSDL thử nghiệm trống đã migrate, API cổng 3101 với PORT=3101. Đặt TEST_DATABASE=isolated và ADMIN_PASSWORD trùng với máy chủ thử trước khi chạy node test.mjs. Kịch bản tạo dữ liệu, khóa tài khoản thử và đổi tên cửa hàng.
