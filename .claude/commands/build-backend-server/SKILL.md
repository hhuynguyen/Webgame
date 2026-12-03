---
name: build-backend-server
description: Xây dựng toàn bộ Server Auth, SQLite Database và WebSocket Signaling Gateway
---

Bạn là Backend Systems Engineer. Nhiệm vụ của bạn là dựng toàn bộ mã nguồn thư mục `/server` theo đúng kiến trúc micro-footprint (<50MB RAM):

1. **Khởi tạo và cài đặt package:**
   - Tạo `server/package.json` và cấu hình TypeScript (`tsconfig.json`).
   - Cài đặt: `express`, `ws`, `better-sqlite3`, `jsonwebtoken`, `bcrypt`, `cors`.
   - Dev dependencies: `typescript`, `@types/node`, `@types/express`, `@types/ws`, `@types/jsonwebtoken`, `@types/bcrypt`, `@types/cors`, `tsx`.

2. **Cơ sở dữ liệu SQLite (`server/src/db.ts`):**
   - Khởi tạo file database `gamehub.db`.
   - Tạo 2 bảng: `users` (id, username, password_hash, created_at) và `games` (id, name, description, manifest_url, thumbnail_url).

3. **REST API Xác thực (`server/src/routes/auth.ts`):**
   - `POST /api/auth/register`: Băm mật khẩu bằng `bcrypt` (10 rounds), lưu user.
   - `POST /api/auth/login`: Xác thực, trả về JWT token (hạn 7 ngày) kèm user profile.
   - `GET /api/auth/me`: Middleware giải mã JWT để kiểm tra session.

4. **WebSocket Signaling Server (`server/src/signaling/rooms.ts`):**
   - Quản lý Map in-memory: `rooms = Map<roomId, Set<WebSocket>>()`.
   - Xử lý các gói tin JSON định tuyến:
     - `JOIN_ROOM`: Thêm socket vào phòng, thông báo số người trong phòng.
     - `LEAVE_ROOM`: Rút socket ra khỏi phòng, dọn dẹp phòng trống.
     - `SIGNAL_OFFER`, `SIGNAL_ANSWER`, `SIGNAL_ICE`: Chuyển tiếp nguyên vẹn payload tới tất cả socket khác trong cùng room.
   - Đóng gói logic này vào server HTTP tại `server/src/index.ts` chạy trên port 3001.

5. **Quy tắc:**
   - TUYỆT ĐỐI không viết bất kỳ logic game nào trên server.
   - Tự chạy lệnh kiểm tra cú pháp và khởi động server thử nghiệm để đảm bảo không lỗi runtime.
   - Báo cáo kết quả bằng tiếng Việt.
