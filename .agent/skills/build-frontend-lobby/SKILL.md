---
name: build-frontend-lobby
description: Xây dựng UI Sảnh chờ, Quản lý phòng chơi và tích hợp Dummy Test Wasm để nghiệm thu Platform
---

Bạn là Frontend Architect. Nhiệm vụ của bạn là hoàn thiện ứng dụng React tại `client/src/`:

1. **State Management (Zustand):**
   - `useAuthStore`: Quản lý token, trạng thái đăng nhập, profile.
   - `useRoomStore`: Quản lý trạng thái kết nối signaling, danh sách người trong room, role (Host hay Client), game được chọn.

2. **Giao diện người dùng (Tailwind CSS, giao diện tối / Dark Theme):**
   - `AuthModal`: Đăng nhập / Đăng ký tài khoản.
   - `GameGrid`: Danh sách game hiện có (hiển thị thẻ game, số người chơi tối đa/tối thiểu).
   - `LobbyView`: Tạo phòng, nhập mã phòng 4 ký tự để tham gia.
   - `GameCanvas`: Màn hình chứa thẻ `<canvas>` chuẩn tỷ lệ, thanh trạng thái kết nối WebRTC (Connected / Disconnected / Ping), và nút "Rời phòng".

3. **Dummy Platform-Verification Module (`public/games/dummy-test/`):**
   - Tạo một module kiểm thử tối giản để nghiệm thu platform trước khi làm game thật:
     - `game.json`: Khai báo canvas 320x240, 2 người chơi.
     - Một module Wasm cực nhỏ (biên dịch từ Rust hoặc file WAT nhị phân thô) chỉ làm nhiệm vụ: Tô màu nền canvas đổi màu theo phím bấm và gửi 1 byte đổi màu qua peer đối diện.
   - Mục đích: Chứng minh luồng **Auth -> Lobby -> WebRTC P2P -> Wasm Linear Memory -> Canvas 60FPS** hoạt động hoàn hảo mà chưa cần đến logic game phức tạp.

4. **Quy tắc:**
   - Kiểm tra toàn bộ lỗi TypeScript build (`npm run build`).
   - Báo cáo kết quả bằng tiếng Việt và hướng dẫn mở 2 tab trình duyệt để tự nghiệm thu.
