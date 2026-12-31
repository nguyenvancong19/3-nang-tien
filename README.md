# Ba Nàng Tiên

[Sao lưu PostgreSQL hằng đêm, đặt lịch Windows và thử khôi phục](docs/Backup-DB.md)

- apps/api/prisma chứa schema PostgreSQL và các migration.
- apps/api/src dự kiến gồm auth, inventory, orders, chat, reports, settings và gateway Socket.IO.
- apps/web/app dự kiến gồm kho, orders, chat, reports và admin/settings. Next.js chuyển tiếp /api và /socket.io tới api:3001.

## Quy ước dữ liệu

Ngày kinh doanh theo Asia/Ho_Chi_Minh. Tồn bán được = received − reserved − sold − discarded. Khi sửa cân, chỉ điều chỉnh phần chênh lệch. Khi hoàn tất, chuyển từ reserved sang sold. Hủy không hoàn chuyển sang discarded. Mỗi thao tác cập nhật đơn, kho và nhật ký trong cùng giao dịch, kiểm tra đủ tồn và phát sự kiện sau commit.

Giá tính bằng đồng, làm tròn từng dòng. Giá vốn trên dòng đơn là ảnh chụp tại thời điểm đặt. Thực thu theo completedAt. Tiền người giao giữ tính theo đơn tiền mặt đã giao trong kỳ, giả định chưa bàn giao quỹ.

## Triển khai dự kiến sau khi hoàn thành ứng dụng

Dùng Docker Desktop chế độ Linux containers. Sao chép .env.example thành .env, tạo ba bí mật riêng bằng chuỗi hex ngẫu nhiên 32 byte và đặt PUBLIC_ORIGIN theo tên miền HTTPS. Chạy docker compose up -d --build. Trỏ Cloudflare Tunnel chạy trên Windows tới http://127.0.0.1:3000. Chỉ mục data của Compose lưu dữ liệu PostgreSQL.
