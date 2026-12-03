---
name: build-wasm-p2p-engine
description: Xây dựng Engine nạp Wasm, cầu nối WebRTC P2P DataChannel và vòng lặp render Framebuffer
---

Bạn là WebAssembly & Low-Latency Network Engineer. Nhiệm vụ của bạn là dựng tầng Engine client tại `client/src/engine/`:

1. **WebRTC P2P Manager (`client/src/engine/webrtc-peer.ts`):**
   - Kết nối tới WebSocket signaling ở `/server`.
   - Khởi tạo `RTCPeerConnection` dùng STUN: `stun:stun.l.google.com:19302`.
   - Tạo `RTCDataChannel` với cấu hình game: `{ ordered: false, maxRetransmits: 0, binaryType: 'arraybuffer' }`.
   - Tự động bắt tay trao đổi SDP Offer/Answer và ICE Candidate khi 2 người vào chung phòng.
   - Expose hàm `sendPacket(data: Uint8Array)` và event listener `onPacketReceived(callback)`.

2. **Wasm Dynamic Loader & Bridge (`client/src/engine/wasm-loader.ts`):**
   - Đọc manifest `game.json` và tải nhị phân `game.wasm` qua `WebAssembly.instantiateStreaming`.
   - Đăng ký `importObject.env`:
     - `host_send_packet(ptr, len)`: Cắt slice từ `memory.buffer` và gọi `webrtcPeer.sendPacket()`.
     - `host_log(ptr, len)`: In string console.
     - `host_play_sound(id)`: Gọi qua Web Audio API synthesizer (tự sinh tần số beep mà không cần file âm thanh).
     - `host_get_time()`: Trả về `performance.now()`.
   - Quản lý các hàm export: `game_init`, `game_update`, `game_get_framebuffer`, `game_on_key`, `game_on_network_packet`, `game_cleanup`.

3. **Vòng lặp Render Framebuffer (`client/src/engine/render-loop.ts`):**
   - Quản lý vòng lặp `requestAnimationFrame`.
   - Mỗi tick: Gọi `game_update(dt)`, lấy con trỏ pixel qua `game_get_framebuffer()`, tạo `ImageData(new Uint8ClampedArray(memory.buffer, ptr, w*h*4), w, h)` và đổ lên Canvas bằng `ctx.putImageData()`.
   - Lắng nghe sự kiện bàn phím trên Canvas và forward trực tiếp vào `game_on_key`.

4. **Quy tắc:**
   - Đảm bảo việc giải phóng bộ nhớ (cleanup) hoàn chỉnh khi người dùng thoát game về sảnh.
   - Báo cáo kết quả bằng tiếng Việt.
