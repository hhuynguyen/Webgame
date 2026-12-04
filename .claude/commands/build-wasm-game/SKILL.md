---
name: build-wasm-game
description: Tạo game WebAssembly plugin theo ABI v1 và tích hợp vào WebGame Hub
---

# Skill: Phát triển game WASM cho WebGame Hub

Khi được yêu cầu tạo hoặc tích hợp một game WASM vào dự án này, hãy làm theo các yêu cầu dưới đây. Mục tiêu là tạo một plugin độc lập, được client tải động qua `game.json`; server chỉ quản lý danh mục game, xác thực và signaling, không chạy game loop hay giữ trạng thái trận đấu.

## 1. Khảo sát trước khi làm

- Đọc `games/README.md` để nắm ABI v1 đầy đủ và các giới hạn hiện tại.
- Xem game có lối chơi gần nhất trong `games/` để tái sử dụng cách tổ chức state, render, input, networking và test.
- Đọc `client/src/engine/wasm-loader.ts` nếu cần xác nhận cách host gọi export, chuyển packet hoặc cung cấp import.
- Chỉ mở rộng ABI hoặc sửa runtime khi yêu cầu thực sự cần API chưa có; phối hợp thay đổi hai phía và cập nhật tài liệu ABI.

## 2. Cấu trúc plugin

Tạo thư mục `games/<id>/`, trong đó `<id>` phải:

- Chỉ gồm chữ thường ASCII, chữ số và dấu gạch ngang; dài tối đa 32 ký tự.
- Bắt đầu bằng chữ thường hoặc chữ số.
- Khớp chính xác với trường `id` trong manifest.

Plugin cần có `game.json` và file WASM được manifest tham chiếu. Mã nguồn có thể dùng AssemblyScript tại `assembly/index.ts`, WebAssembly Text tại `game.wat`, hoặc cung cấp sẵn `game.wasm` (ví dụ build từ Rust/C). Với game có tài nguyên, đặt chúng trong thư mục game và khai báo đường dẫn tương đối trong manifest.

Manifest tối thiểu:

```json
{
  "abi": 1,
  "id": "my-game",
  "name": "My Game",
  "version": "1.0.0",
  "description": "Short game description",
  "wasm": "game.wasm",
  "canvas": {
    "width": 960,
    "height": 540
  },
  "maxPlayers": 4
}
```

`canvas.width` và `canvas.height` phải là số nguyên dương. Có thể khai báo thêm `thumbnail`, `tags`, `controls` và `assets`. `assets` là danh sách tối đa 64 đường dẫn tương đối trong thư mục game; host tải ảnh trước `game_init`, và `draw_image`/`draw_image_rot` dùng chỉ số trong danh sách làm ID ảnh.

## 3. Hợp đồng ABI bắt buộc

Export các hàm và vùng nhớ sau; kiểu số nguyên của ABI là `i32`, số thực là `f32`, trừ khi ghi khác:

| Export | Chữ ký | Quy ước |
| --- | --- | --- |
| `memory` | `WebAssembly.Memory` | Bộ nhớ tuyến tính của game |
| `game_init` | `(localIndex: i32, playerCount: i32, seed: i32) -> void` | Được gọi một lần khi bắt đầu |
| `game_input` | `(mask: i32) -> void` | Input dạng bitmask, mỗi frame |
| `game_update` | `(dtMs: f32) -> void` | Cập nhật state mỗi frame; `dtMs` không vượt quá 100 ms |
| `game_render` | `() -> void` | Vẽ frame hiện tại qua các import vẽ |
| `game_on_packet` | `(fromIndex: i32, len: i32) -> void` | Nhận packet không đảm bảo thứ tự |
| `net_buffer_ptr` | `() -> i32` | Con trỏ tới vùng nhận packet |
| `net_buffer_size` | `() -> i32` | Sức chứa vùng nhận packet, tính bằng byte |

Game phải giữ vùng nhận packet hợp lệ trong suốt phiên chơi. Host chép packet vào vùng này rồi mới gọi callback; chỉ đọc tối đa `len` byte và kiểm tra kích thước trước khi xử lý.

Export tùy chọn:

- `game_pointer(x: f32, y: f32, buttons: i32)`: tọa độ trên canvas, gọi mỗi frame; sự kiện nhấn ngắn được giữ lại ít nhất một frame.
- `game_on_message(fromIndex: i32, len: i32)`: callback cho thông điệp tin cậy; nếu không export, host chuyển thông điệp tới `game_on_packet`.
- `game_player_name(index: i32, len: i32)`: nhận tên UTF-8 trong vùng `net_buffer_ptr()`.
- `game_player_progress(index: i32, stage: i32)`: nhận tiến độ campaign của người chơi, `0` nghĩa là chưa hoàn thành stage nào.
- `game_load_save(len: i32)`: nhận save trong `save_buffer_ptr()`/`save_buffer_size()` nếu có; nếu không, host dùng vùng network buffer.
- `save_buffer_ptr()`, `save_buffer_size()`: vùng đệm save tùy chọn.
- `game_should_exit() -> i32`: trả giá trị khác 0 khi muốn thoát game.

## 4. Import từ host

Chỉ import hàm cần dùng từ module `env`. ABI hiện hỗ trợ:

- Đồ họa 2D: `clear`, `fill_rect`, `draw_text`, `set_alpha`, `set_glow`, `set_text_align`, `set_font`, `set_text_max_width`, `set_origin`, `fill_round_rect`, `stroke_round_rect`, `fill_ellipse`, `stroke_ellipse`, `draw_image`, `draw_image_rot`.
- Thời gian và chẩn đoán: `now_ms() -> f64`, `log(ptr, len)`, `abort(msg, file, line, col)`.
- Mạng: `net_send(ptr, len)`, `net_send_reliable(to, ptr, len)`.
- Host services: `rand_u32() -> i32`, `play_sound(id, param)`, `save_state(ptr, len)`, `report_progress(stage)`.

Chữ truyền qua con trỏ/độ dài của `draw_text` và `log` là UTF-8. Màu là `0xRRGGBB`. `clear` đặt lại trạng thái vẽ (alpha, glow, căn lề, font, độ rộng text và origin). Xem bảng chữ ký và hành vi chi tiết trong `games/README.md`; không tự giả định host hỗ trợ import khác.

## 5. Input và multiplayer

- Input mask: `1` lên (W/↑), `2` xuống (S/↓), `4` trái (A/←), `8` phải (D/→), `16` action (Space/J), `32` action2 (Shift/C/K), `64` action3 (Z), `128` action4 (X).
- Dùng `game_pointer` cho thao tác chuột/touch; chuyển đổi tọa độ theo kích thước canvas trong manifest.
- Mọi peer chạy bản game cục bộ. Server không mô phỏng luật chơi, nên tự thiết kế đồng bộ state, phân vai, timeout, khởi tạo và xử lý peer rời trận.
- `game_init` nhận cùng seed ban đầu trên mọi peer; không dùng điều này để giả định mọi yếu tố ngẫu nhiên sau đó tự đồng bộ. `rand_u32` trả giá trị ngẫu nhiên riêng trên mỗi peer, thích hợp cho thông tin ẩn cục bộ.
- `net_send` là broadcast không tin cậy, không thứ tự, tối đa 1200 byte. Chỉ dùng cho state/update có thể mất hoặc gửi lại.
- `net_send_reliable` là ordered + reliable, tối đa 16 KiB; `to` là chỉ số người chơi hoặc `-1` để gửi tất cả. Dùng cho hành động/handshake không được mất.
- Packet callback cung cấp `fromIndex` do host gán theo kết nối; không lấy danh tính người gửi từ nội dung packet. Kiểm tra sender, loại message, độ dài, phiên bản và giá trị trước khi áp dụng.
- Thông điệp reliable có thể đến trước khi game phía nhận tải xong; game theo lượt nên có handshake/retry thay vì giả định chỉ gửi một lần lúc bắt đầu.
- Kết nối P2P có thể chuyển qua relay signaling; xử lý packet đến muộn và không dựa vào độ trễ hoặc thứ tự của `net_send`.

## 6. Giới hạn bộ nhớ và hiệu năng

- Nếu dùng AssemblyScript, build hiện tại dùng `--runtime stub --noAssert`; thiết kế phù hợp với việc cấp phát bộ nhớ tĩnh/khởi tạo một lần, tránh cấp phát heap lặp lại trong update, render hoặc callback mạng.
- Khởi tạo mọi buffer cần thiết trong `game_init`; dùng vùng nhớ cố định cho packet và kiểm tra giới hạn trước mọi thao tác đọc/ghi.
- Giữ packet không tin cậy ở kích thước nhỏ; host giới hạn save ở 256 KiB. Không đưa vòng lặp game lên server.
- Cập nhật dựa trên `dtMs`, giới hạn bước mô phỏng để game ổn định khi tab bị treo hoặc frame bị trễ.
- Không giữ lại con trỏ/view JavaScript qua lần gọi host; `memory.grow()` có thể làm thay đổi buffer nền.

## 7. Build, tích hợp và kiểm thử

1. Tạo `game.json` và mã nguồn đúng cấu trúc; xác nhận `id` trùng tên thư mục.
2. Từ root repository, chạy `npm run build -w games`. Script tự build các thư mục có `assembly/index.ts` hoặc `game.wat`; không commit phụ thuộc vào một file build cục bộ chưa được khai báo.
3. Nếu game dùng Rust/C hoặc toolchain riêng, bảo đảm đầu ra `games/<id>/game.wasm` và cấu hình build/tài liệu cần thiết rõ ràng.
4. Chạy `WebAssembly.validate`/khởi tạo module và kiểm tra đủ export/import tương thích với host.
5. Viết test headless cho luật chơi, khởi tạo và trao đổi packet bằng nhiều instance WASM. Chạy test riêng của game; thêm lệnh test của game vào script `test` trong `games/package.json` để suite chung thực thi nó.
6. Chạy `npm test -w games` và `npm run typecheck` nếu có thay đổi mã TypeScript của client/server.
7. Xác nhận server nhận game từ `game.json`, client tải được manifest/WASM/tài nguyên và game có thể vào/thoát phòng sạch sẽ. Server quét lại danh mục khi khởi động, vì vậy cần restart server sau khi thêm game.
8. Cập nhật `games/README.md` nếu thay đổi hoặc mở rộng ABI.

## 8. Tiêu chí hoàn thành

- Manifest hợp lệ; ABI là `1`; `id` khớp tên thư mục; WASM và mọi tài nguyên đều tồn tại.
- Đủ export bắt buộc; import chỉ thuộc ABI hiện có hoặc được bổ sung đồng bộ trong runtime và tài liệu.
- Một người chơi có thể khởi tạo, update, render, nhập liệu và thoát; trường hợp nhiều người chơi xử lý đúng kết nối, packet lặp/mất/trễ và thứ tự khởi tạo.
- Packet không vượt giới hạn kênh và vùng đệm; dữ liệu nhận được được kiểm tra trước khi dùng.
- Build và các test liên quan chạy thành công; không làm hỏng game plugin hiện có.
