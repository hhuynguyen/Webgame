# Hướng dẫn biên dịch Red Alert 1 nguyên bản sang Emscripten WebAssembly

Thư mục `games/red-alert/` đã tích hợp sẵn giao diện Hub (`runtime: "iframe"`), bộ lưu `.MIX` vào **IndexedDB**, và cầu nối `window.WebGameHub` (`postMessage` ↔ WebRTC/WS Relay).

Vì máy Windows hiện chưa cài Emscripten (`emcc`) và `cmake`, bạn chỉ cần build **1 lần** trên Ubuntu Server (hoặc cài `emsdk` trên Windows), rồi chép 2 file đầu ra `ra.js` và `ra.wasm` vào `games/red-alert/`.

---

## Bước 1: Cài Emscripten SDK (`emsdk`) & CMake (trên Ubuntu Server hoặc WSL)

```bash
sudo apt-get update && sudo apt-get install -y git cmake build-essential python3
git clone https://github.com/emscripten-core/emsdk.git ~/emsdk
cd ~/emsdk
./emsdk install latest
./emsdk activate latest
source ./emsdk_env.sh
```

## Bước 2: Lấy mã nguồn Red Alert 1 tương thích Emscripten

Bạn có thể dùng nhánh port WebAssembly/Emscripten dựa trên mã nguồn mở chính thức của EA (`TheAssemblyArmada/Vanilla-Conquer` hoặc `hughobrien/battlecontrol`):

```bash
git clone https://github.com/hughobrien/battlecontrol.git ~/redalert-wasm
cd ~/redalert-wasm
```

*(Hoặc nếu dùng `TheAssemblyArmada/Vanilla-Conquer`, cấu hình `emcmake cmake` bật `REDALERT=ON`, `SDL2=ON`, `OPENAL=OFF` để build single-thread).*

## Bước 3: Biên dịch sang `ra.js` và `ra.wasm`

Chạy với cờ single-thread + cho phép cấp phát bộ nhớ động + xuất `FS` để shell `index.html` nạp được các file `.MIX` từ IndexedDB:

```bash
emcmake cmake -B build-wasm -DCMAKE_BUILD_TYPE=Release
cmake --build build-wasm -j4
```

Kiểm tra các cờ link quan trọng khi tạo output (`ra.js` + `ra.wasm`):
- `-sUSE_SDL=2`
- `-sALLOW_MEMORY_GROWTH=1`
- `-sEXPORTED_RUNTIME_METHODS=['FS']`
- **Không** bật `-pthread` (nếu không bật `pthread`, server không cần header `COOP/COEP`).

## Bước 4: Đưa vào WebGame Hub

1. Đổi tên hoặc xuất đầu ra thành `ra.js` và `ra.wasm`, chép thẳng vào:
   - `d:\WebGame\games\red-alert\ra.js`
   - `d:\WebGame\games\red-alert\ra.wasm`
   *(Nếu build có kèm gói tài nguyên đóng gói sẵn `ra.data`, chép luôn `ra.data` vào cùng thư mục).*
2. Khởi động lại server Node.js để quét `games/red-alert/game.json`.
3. Mở game **Red Alert (Nguyên bản)** trên Hub -> kéo thả bộ file `.MIX` hợp lệ của bạn (`MAIN.MIX`, `REDALERT.MIX`, `CONQUER.MIX`, `ALLIES.MIX`, `RUSSIAN.MIX`...) 1 lần duy nhất -> bấm **Khởi chạy Red Alert**.

## Bước 5 (Tùy chọn): Nối Multiplayer C++ vào cầu `window.WebGameHub`

Khi `index.html` khởi động từ phòng Hub, nó đã cung cấp sẵn đối tượng toàn cục `window.WebGameHub`:
- `WebGameHub.localIndex`, `WebGameHub.playerCount`, `WebGameHub.seed`, `WebGameHub.players`
- `WebGameHub.sendReliable(toIndex, uint8Array)` (`toIndex = -1` để gửi cả phòng)
- `WebGameHub.onMessage((fromIndex, uint8Array) => ...)`

Trong phần backend socket/IPX của code C++, chỉ cần dùng macro `EM_JS` chuyển gói tin gửi đi sang `window.WebGameHub.sendReliable(...)` và đẩy dữ liệu nhận từ `onMessage(...)` vào hàng đợi nhận của engine.
