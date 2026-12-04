# Handoff: Audition Rhythm (`games/audition/`)

Game nhịp điệu kiểu Audition 4 phím + Space, viết bằng AssemblyScript theo **Wasm ABI v1**.
Chơi Solo (đấu điểm với 0-3 bot) hoặc P2P 1-6 người. Toàn bộ logic chạy trên client: server không cần đổi gì.

Thư mục này là bản đầy đủ của `games/audition/`. Chưa có file nào ngoài `_handoff/` bị sửa.

## 1. Cách tích hợp vào repo

Chạy từ thư mục gốc của repo, theo đúng thứ tự:

1. Copy thư mục (không copy file README này):

   ```powershell
   New-Item -ItemType Directory -Force games/audition
   Copy-Item -Recurse -Force _handoff/Audition/* games/audition/ -Exclude README_HANDOFF.md
   ```

2. Thêm test vào script `test` trong `games/package.json` (nối vào cuối chuỗi hiện có):

   ```json
   "test": "node tetris-battle/test.mjs && node quyen-luc-ngam/test.mjs && node tien-len-mien-nam/test.mjs && node catan/test.mjs && node bastion-protocol/test.mjs && node poker/test.mjs && node audition/test.mjs"
   ```

3. Build và chạy test:

   ```powershell
   npm run build -w games
   ```

   ```powershell
   npm test -w games
   ```

4. Khởi động lại server để server quét `games/audition/game.json` và đưa game vào catalog.

(Tùy chọn) Thêm một dòng mô tả test vào mục `## Tests` của `games/README.md`:
`audition/test.mjs`: chart deterministic, timing windows, Perfect xN, Finish Move, đồng bộ P2P, packet lỗi, smoke cả bài + rematch.

## 2. Cấu trúc file

```
Audition/
├── game.json              Manifest ABI v1 (id "audition", 1280x720, maxPlayers 6)
├── game.wasm              Bản build sẵn (~21 KB) từ assembly/index.ts
├── test.mjs               12 test headless (node test.mjs)
├── assets/
│   ├── thumbnail.svg      Ảnh Lobby (640x360)
│   ├── arrow.svg          id 0: mũi tên xanh (hướng lên, xoay bằng draw_image_rot)
│   ├── arrow-red.svg      id 1: mũi tên đỏ (bấm NGƯỢC hướng)
│   ├── arrow-hit.svg      id 2: mũi tên đã nhập đúng
│   └── spotlight.svg      id 3: đèn sân khấu
└── assembly/
    ├── index.ts           Chỉ ABI exports + debug_* test hooks
    ├── host.ts            @external("env", ...) + scratch UTF-8 text buffer
    ├── shared.ts          Hằng số, bảng bài/BPM, enum phán định, layout packet, layout màn hình
    ├── chart.ts           Sinh chuỗi mũi tên deterministic từ (seed, round, song)
    ├── state.ts           Đồng hồ bài, input, chấm điểm, combo, Perfect xN, Finish Move, bot, nhạc nền
    ├── net.ts             Packet P2P + handshake HELLO/START/LOBBY/FINAL
    ├── fx.ts              Đèn sân khấu, particle, chữ PERFECT, flash, rung màn hình
    └── view.ts            Render sân khấu, vũ công, thanh nhịp, chuỗi phím, BXH, sảnh, kết quả
```

Import không có vòng: `shared` ← `chart` ← `state` ← `net` ← `view` ← `index`; `host` và `fx` chỉ import `shared`/`host`.
Mọi bộ nhớ là `StaticArray`/`memory.data` cấp phát ở top-level. Không cấp phát trong `game_update`, `game_render` hay callback mạng.

## 3. Gameplay

- **Bài / BPM:** Neon Sway 100, City Pulse 120, Starlight Rush 140. Chọn bằng ← → hoặc click thẻ bài.
- **Bot (chỉ Solo):** 0-3 bot, chọn bằng ↑ ↓ hoặc click. Bot chấm điểm deterministic theo seed, kỹ năng giảm dần theo bot và theo level.
- **Cấu trúc bài (25 nhịp, mỗi nhịp 4 beat):** nhịp 0 đếm ngược 3-2-1-GO, nhịp 1-22 là Lv1 → Lv9, nhịp 23 là **Finish Move**, nhịp 24 kết bài.
- **Chuỗi phím:** Lv L có `min(L + 2, 10)` mũi tên. Từ Lv6 có mũi tên đỏ (8% mỗi level, tăng dần). Finish Move có 8 mũi tên, khoảng 45% là mũi tên đỏ và luôn có ít nhất 1 mũi tên đỏ. Mũi tên đỏ phải bấm hướng ngược lại.
- **Nhập phím:** bắt edge (`pressed = mask & ~prevMask`). Bấm sai một phím thì chuỗi reset về đầu. Chuỗi kế tiếp mở ngay sau khi chuỗi trước được chấm, nên người chơi được gõ sớm.
- **Space:** điểm đánh nằm ở beat 3.5 của nhịp (`TARGET_FRACTION = 0.875`). Cửa sổ: Perfect ±45 ms, Great ±90, Cool ±140, Bad ±200, ngoài ra là Miss.
  - Chuỗi chưa đủ mà bấm Space thì Miss.
  - Bấm sớm hơn nửa nhịp thì bị bỏ qua (chống bấm đúp). Bấm sớm hơn 200 ms nhưng không quá nửa nhịp thì Miss.
  - Không bấm Space khi đã qua +200 ms thì tự động Miss.
- **Điểm:** `base × (4 + level) / 4`, với base là Perfect 1000, Great 700, Cool 400, Bad 100, Miss 0.
  Chuỗi **Perfect xN** nhân thêm `(10 + min(N-1, 10)) / 10`, tối đa ×2. Finish Move Perfect/Great được ×3.
  Combo tăng khi được Perfect, Great hoặc Cool. Bad và Miss làm combo về 0.
- **Âm thanh:** chỉ dùng `play_sound` preset 0..31. Kick = Lock(2), snare = Flip(24), hi-hat = Ready(17), giai điệu = Combo(8) với param là nốt.
  Tất cả được kích theo từng nốt móc đơn của đồng hồ bài. SFX phán định: Streak, Rotate, Hold, Cancel, Buzzer. Finish Move dùng Perfect + BigClear.
- **Kết quả:** bảng xếp hạng (điểm, max combo, số Perfect) và thống kê P/G/C/B/M của người chơi.
  Chủ phòng (seat 0) hoặc người chơi Solo bấm **Chơi lại (Space)** hoặc **Đổi bài (Shift)**. Có khóa 1.2 s để tránh bấm nhầm ngay khi hết bài.

## 4. Đồng bộ P2P

- Mọi peer sinh cùng chart từ `hash(seed, round, song)`. `round` tăng mỗi lần chơi lại, nên mỗi lần rematch có chuỗi mới nhưng vẫn giống nhau giữa các peer.
- **Unreliable `net_send`, 24 byte (`PKT_STATE = 1`):** gửi mỗi 100 ms và ngay sau mỗi lần Space.
  Layout: `type, round, judge, pose, level, finished, judgeSeq, measure, score i32, combo u16, maxCombo u16, perfectChain u16, perfects u16, song u8, pad`.
- **Reliable `net_send_reliable`:**
  - `MSG_HELLO (10)`: client gửi seat 0 mỗi 1 s cho tới khi nhận được tin của host.
  - `MSG_START (11)`: `[type, song, round, 0, elapsedMs i32]`. Đồng hồ bắt đầu từ -800 ms. Host trả lời HELLO đến muộn bằng START kèm thời gian hiện tại của bài, nên người vào muộn vẫn vào đúng nhịp.
  - `MSG_LOBBY (12)`: host đổi bài hoặc quay về sảnh.
  - `MSG_FINAL (13)`: trạng thái cuối, cùng layout với PKT_STATE, để BXH kết quả luôn chính xác.
- Seat 0 tự áp dụng hành động của mình trực tiếp (`hostStart`, `hostSetSong`, `hostToLobby`), vì host bỏ qua tin gửi cho chính mình.
- Kiểm tra đầu vào:
  - `fromIndex` phải nằm trong `[0, playerCount)` và khác index của mình.
  - `1 <= len <= 512`; `len` phải đủ cho từng loại tin.
  - `round` phải khớp, nếu không thì bỏ (packet cũ).
  - Điểm phải trong `[0, 99 999 999]`; judge, pose, level, measure, song bị kẹp về giá trị hợp lệ.
  - Chỉ seat 0 được gửi START/LOBBY.
  - Mỗi gói bị bỏ làm tăng `debug_net_rejected()`.

## 5. Kiểm thử đã chạy

- Build bằng đúng các cờ của `games/build.mjs`:
  `asc _handoff/Audition/assembly/index.ts --outFile _handoff/Audition/game.wasm --runtime stub --optimizeLevel 3 --shrinkLevel 1 --noAssert` cho 0 lỗi, 0 cảnh báo.
- `node _handoff/Audition/test.mjs` cho **12/12 pass**:
  - Manifest, asset, kích thước SVG, danh sách export bắt buộc/tùy chọn, import chỉ thuộc ABI v1.
  - Chart deterministic theo seed, round và bài; khác input thì chart khác.
  - Level tăng Lv1 → Lv9 → Finish Move; mũi tên đỏ có `expectedKey = dir ^ 1`.
  - Cửa sổ timing tại các biên và công thức điểm (so với bản tham chiếu JS).
  - Phím đúng/sai, edge-trigger, Perfect xN, Great cắt chuỗi, Space khi thiếu phím, Bad, bấm quá sớm, tự Miss.
  - Chơi Perfect toàn bài tới Finish Move ×3.
  - Nhạc nền: 3 tick + GO ở nhịp đếm ngược, kick/snare theo beat.
  - 3 peer: chỉ host bắt đầu được, đổi bài đồng bộ, chart giống nhau, điểm/combo đồng bộ.
  - Packet lỗi: sai index, tự gửi cho mình, len 0, len quá ngắn, len vượt buffer, type lạ, START từ không phải host, sai round, điểm âm, 500 gói fuzz. Không trap.
  - Người vào muộn: HELLO → START, đồng hồ lệch dưới 100 ms.
  - Smoke Solo 3 bot chơi cả bài → kết quả → khóa Space → Chơi lại (round 2) → click Đổi bài → sảnh.
  - Smoke phòng 6 người cả bài → FINAL đồng bộ BXH → client không rematch được, host rematch được.
- Kiểm tra bằng mắt qua harness canvas tạm (đã xóa): sảnh, màn chơi Lv8 có mũi tên đỏ và PERFECT x19, màn kết quả.

**Chưa chạy:** `npm run build -w games` và `npm test -w games` trên toàn repo. Lệnh build sẽ build lại mọi game trong `games/`, nên phải đợi sau khi copy vào. Cũng chưa test trong client thật (Lobby + WebRTC).

## 6. Ghi chú / việc có thể làm tiếp

- Spec cho phép mở rộng ABI bằng `play_bgm`/`stop_bgm` (sửa `client/src/engine/wasm-loader.ts`, `client/src/engine/audio.ts`, `games/README.md`). Bản này **không** làm, vì yêu cầu là không sửa file hệ thống. Nhạc nền được tổng hợp hoàn toàn bằng `play_sound`. Nếu sau này thêm BGM MP3 thì có thể gọi nó trong `startSong()` và `finishSong()` của `state.ts`.
- `play_sound` của host gộp cùng một id nếu gọi cách nhau dưới 28 ms. Giai điệu dùng `Combo(8)`, nên khi một Perfect trùng đúng nốt giai điệu thì một trong hai âm có thể bị nuốt. Không ảnh hưởng gameplay.
- Nếu một peer rời phòng giữa bài, dancer của họ đứng yên với điểm cuối cùng đã nhận, và BXH kết quả ghi "đang nhảy…" cho họ.
- Debug exports (`debug_*`) chỉ phục vụ test, giống các game khác trong repo.
