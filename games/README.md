# Game plugins (Wasm ABI v1)

Each game lives in `games/<id>/` and needs:

- `game.json` – manifest (`id` must equal the folder name)
- `game.wasm` – the module (built from `game.wat` by `npm run build -w games`, or shipped prebuilt)

The server scans this folder at startup, upserts each game into the `games` table and serves
the files under `/games/<id>/`. Restart the server after adding a game.

## game.json

```json
{
  "abi": 1,
  "id": "dot-arena",
  "name": "Dot Arena",
  "version": "1.0.0",
  "description": "…",
  "wasm": "game.wasm",
  "canvas": { "width": 640, "height": 360 },
  "maxPlayers": 8,
  "thumbnail": "thumb.png"
}
```

## Host imports (`env`)

| Import | Signature | Notes |
| --- | --- | --- |
| `clear` | `(color: i32)` | fill canvas, color `0xRRGGBB` |
| `fill_rect` | `(x: f32, y: f32, w: f32, h: f32, color: i32)` | |
| `draw_text` | `(ptr: i32, len: i32, x: f32, y: f32, size: f32, color: i32)` | UTF-8 string in memory, `y` is baseline |
| `net_send` | `(ptr: i32, len: i32)` | broadcast bytes to all peers (max 1200 B, unreliable + unordered) |
| `log` | `(ptr: i32, len: i32)` | console log |
| `now_ms` | `() -> f64` | `performance.now()` |

## Required exports

| Export | Signature | Called |
| --- | --- | --- |
| `memory` | memory | |
| `game_init` | `(localIndex: i32, playerCount: i32, seed: i32)` | once at start; same `seed` on every peer |
| `game_input` | `(mask: i32)` | every frame before update |
| `game_update` | `(dtMs: f32)` | every frame, `dtMs <= 100` |
| `game_render` | `()` | every frame |
| `game_on_packet` | `(fromIndex: i32, len: i32)` | after the host copies a packet to `net_buffer_ptr()` |
| `net_buffer_ptr` | `() -> i32` | inbox address |
| `net_buffer_size` | `() -> i32` | inbox capacity; larger packets are dropped |

Optional: `game_pointer(x: f32, y: f32, buttons: i32)` – canvas-space pointer, every frame.

Input mask bits: `1` up (W/↑), `2` down (S/↓), `4` left (A/←), `8` right (D/→),
`16` action (Space/J), `32` action2 (Shift/K).

`fromIndex` is assigned by the host from the sender's connection, not from packet contents,
so a peer cannot impersonate another player.
