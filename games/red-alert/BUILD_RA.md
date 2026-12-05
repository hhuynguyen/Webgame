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

## Bước 4: Đưa Engine & dữ liệu `.MIX` lên Server

1. Chép `ra.js` và `ra.wasm` vào `/home/huynghe/webgame/games/red-alert/`:
   ```bash
   cp ~/redalert-wasm/build-wasm/ra.js   /home/huynghe/webgame/games/red-alert/ra.js
   cp ~/redalert-wasm/build-wasm/ra.wasm /home/huynghe/webgame/games/red-alert/ra.wasm
   ```
2. Đặt các file `.MIX` vào thư mục `/home/huynghe/webgame/games/red-alert/data/` và tạo `manifest.json` để trình duyệt **tự động tải & vào thẳng game** (người chơi không cần tự chọn file):
   ```bash
   mkdir -p /home/huynghe/webgame/games/red-alert/data
   # Chép các file .MIX của bạn vào thư mục data/ trên, sau đó chạy lệnh tạo manifest.json:
   python3 -c 'import json, os; d="/home/huynghe/webgame/games/red-alert/data"; files=sorted(f for f in os.listdir(d) if f.lower().endswith((".mix",".ini"))); json.dump(files, open(os.path.join(d,"manifest.json"),"w")); print("Added:", files)'
   ```
3. Build lại WebGame Hub & khởi động lại PM2:
   ```bash
   cd /home/huynghe/webgame && npm run build && pm2 restart webgame
   ```

## Bước 5 (Tùy chọn): Nối Multiplayer C++ vào cầu `window.WebGameHub`

Khi `index.html` khởi động từ phòng Hub, nó đã cung cấp sẵn đối tượng toàn cục `window.WebGameHub`:
- `WebGameHub.localIndex`, `WebGameHub.playerCount`, `WebGameHub.seed`, `WebGameHub.players`
- `WebGameHub.sendReliable(toIndex, uint8Array)` (`toIndex = -1` để gửi cả phòng)
- `WebGameHub.onMessage((fromIndex, uint8Array) => ...)`

Trong phần backend socket/IPX của code C++, chỉ cần dùng macro `EM_JS` chuyển gói tin gửi đi sang `window.WebGameHub.sendReliable(...)` và đẩy dữ liệu nhận từ `onMessage(...)` vào hàng đợi nhận của engine.
