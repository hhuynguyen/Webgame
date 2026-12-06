# Game plugins (Wasm ABI v1)

Each game lives in `games/<id>/` and needs:

- `game.json` – manifest (`id` must equal the folder name)
- `game.wasm` – the module, built by `npm run build -w games` from `assembly/index.ts`
  (AssemblyScript, `--runtime stub`: allocate only at init) or `game.wat`, or shipped prebuilt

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
  "thumbnail": "thumb.png",
  "assets": ["cards/back.jpg", "coin.png"]
}
```

`assets` (optional, max 64): images relative to the game folder, preloaded before
`game_init`. `draw_image(id, …)` uses the index in this list.

## Host imports (`env`)

| Import | Signature | Notes |
| --- | --- | --- |
| `clear` | `(color: i32)` | fill canvas, color `0xRRGGBB` |
| `fill_rect` | `(x: f32, y: f32, w: f32, h: f32, color: i32)` | |
| `draw_text` | `(ptr: i32, len: i32, x: f32, y: f32, size: f32, color: i32)` | UTF-8 string in memory, `y` is baseline |
| `net_send` | `(ptr: i32, len: i32)` | broadcast bytes to all peers (max 1200 B, unreliable + unordered) |
| `log` | `(ptr: i32, len: i32)` | console log |
| `now_ms` | `() -> f64` | `performance.now()` |
| `set_alpha` | `(alpha: f32)` | 0..1 for following draws |
| `set_glow` | `(blur: f32, color: i32)` | shadow glow, `blur = 0` turns it off |
| `set_text_align` | `(align: i32)` | 0 left, 1 center, 2 right |
| `set_font` | `(style: i32)` | 0 monospace, 1 bold display, 2 regular sans |
| `set_text_max_width` | `(w: f32)` | squeeze following text to `w` px, 0 = off |
| `set_origin` | `(x: f32, y: f32)` | translate following draws (screen shake) |
| `fill_round_rect` | `(x, y, w, h, r: f32, color: i32)` | |
| `stroke_round_rect` | `(x, y, w, h, r, lineWidth: f32, color: i32)` | |
| `fill_ellipse` | `(cx, cy, rx, ry: f32, color: i32)` | |
| `stroke_ellipse` | `(cx, cy, rx, ry, lineWidth: f32, color: i32)` | |
| `draw_image` | `(id: i32, x, y, w, h: f32)` | image `assets[id]` |
| `draw_image_rot` | `(id: i32, cx, cy, w, h, angle: f32)` | centered on `(cx, cy)`, angle in radians |
| `net_send_reliable` | `(to: i32, ptr: i32, len: i32)` | ordered + reliable, max 16 KiB; `to` = player index or `-1` for all |
| `rand_u32` | `() -> i32` | crypto random, different on every peer (use for hidden information) |
| `play_sound` | `(id: i32, param: i32)` | synthesized preset, ids in `client/src/engine/audio.ts` |
| `save_state` | `(ptr: i32, len: i32)` | persists save snapshot (max 256 KiB) to server SQLite |
| `report_progress` | `(stage: i32)` | host's game only: the room cleared campaign stage `stage` (1-based); the server credits every member, only if the host already cleared `stage - 1` |
| `abort` | `(msg, file, line, col)` | AssemblyScript runtime error, throws on the host |

`clear` also resets alpha, glow, text align, font, max text width and origin. A module may import any subset.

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

Optional exports:

- `game_pointer(x: f32, y: f32, buttons: i32)`: canvas-space pointer, every frame. A press
  shorter than one frame still shows up for one frame.
- `game_on_message(fromIndex: i32, len: i32)`: a `net_send_reliable` message is in the net
  buffer. Without this export, reliable messages go to `game_on_packet`.
- `game_player_name(index: i32, len: i32)`: called after `game_init` for each player, with the
  UTF-8 username in the net buffer.
- `game_player_progress(index: i32, stage: i32)`: called after `game_init` for each player,
  with the highest campaign stage that player cleared on their account (0 = none). Use it to
  lock stages the host has not unlocked yet (see `bastion-protocol`).
- `game_load_save(len: i32)`: called when loading a cloud save; bytes are written to
  `save_buffer_ptr()` (up to `save_buffer_size()`), or the net buffer if omitted.

Messages sent before the reliable channel opens are queued, but a message that arrives before
the receiver has loaded the game is lost: turn-based games should handshake (see
`quyen-luc-ngam`, where players repeat HELLO until the dealer answers).

When two players cannot open a direct WebRTC link within ~6 s (strict NAT or CGNAT, no TURN
server), the host sends both channels through the signaling server's WebSocket relay instead.
Games see the same calls; relayed `net_send` packets are ordered and may arrive later, and are
dropped when the socket is backed up. Set the server's `ICE_SERVERS` env var (JSON array of
RTCIceServer) to add a TURN server.

Input mask bits: `1` up (W/↑), `2` down (S/↓), `4` left (A/←), `8` right (D/→),
`16` action (Space/J), `32` action2 (Shift/C/K), `64` action3 (Z), `128` action4 (X).

`fromIndex` is assigned by the host from the sender's connection, not from packet contents,
so a peer cannot impersonate another player.

## `runtime: "iframe"` (optional, for Emscripten / HTML5 games)

Games compiled with Emscripten (or standalone HTML5/WebGL canvases) can set `"runtime": "iframe"` and `"entry": "index.html"` in `game.json` instead of `"wasm"`. `GameArena` mounts the relative `entry` inside a sandboxed same-origin `<iframe>` and relays `webgame-iframe-v1` `postMessage` frames (`ready`, `init`, `send`, `send_reliable`, `save`, `fps`, `muted`, `exit`) between the iframe and `PeerMesh`. `npm run build -w games` skips folders without `assembly/index.ts` or `game.wat`.

## Tests

`npm test -w games` runs headless logic tests against each built `game.wasm`, using its
`debug_*` exports:

- `tetris-battle/test.mjs`: SRS, spins, attacks, soft drop.
- `quyen-luc-ngam/test.mjs`: the full bluffing-game rules, with every player as a separate
  instance on an in-memory message bus (challenges, blocks, exchange, the Inquisitor variant,
  timeouts, and a 40-game random soak that checks card conservation).
- `tien-len-mien-nam/test.mjs`: card order, valid sets, beating and chặt rules, tới trắng, the
  first-game 3♠ opening, pass / new vòng, chặt scoring, and soaks over a bus that drops
  self-addressed messages like the real client (seat 0 must call its dealer directly).
- `catte/test.mjs`: card order and same-suit beating, the three Thắng Trắng hands and their
  priority, Đánh Tồn / Chết Tùng / Thắng Tùng, Chưng (round 5) and Lật bài (round 6), hidden
  information in every MSG_STATE, seat-0 pointer play over the local loopback, turn timeouts,
  and soaks (solo vs 3 bots, 2/4/5/6 players over a bus that drops self-addressed messages).
- `audition/test.mjs`: deterministic chart generation, timing windows, Perfect xN, Finish Move, P2P sync, malformed packet handling, full-song smoke & rematch.

## Web games (`"kind": "web"`)

Games that cannot run as an ABI v1 Wasm module (e.g. a native game with its own web client) can be
listed with `"kind": "web"`. The hub shows them in the library with a **Chơi ngay** button that
opens `url` full-window in a sandboxed iframe; they have no hub rooms and no `wasm`.

```json
{
  "kind": "web",
  "id": "crawl",
  "name": "Dungeon Crawl Stone Soup",
  "url": "http://localhost:8080/",
  "thumbnail": "assets/thumbnail.svg"
}
```

- `url` must be an absolute `http(s)` URL on a **different origin** from the hub.
- `GAME_URL_<ID>` (id upper-cased, `-` → `_`) overrides it at server start, e.g. `GAME_URL_CRAWL`.
- `"sso": true`: the hub opens `<url>/hub-sso?token=<jwt>` instead, a one-time HS256 token
  (`aud: "webgame-sso"`, `sub`: hub user id, `name`: username, 60 s) signed with
  `GAME_SSO_SECRET_<ID>` (>= 32 chars). Without that env var the plain `url` is used.
- The hub page is cross-origin isolated (`COEP: require-corp`), so the game's pages must send
  COEP/CORP headers to load in the iframe. A game that embeds third-party frames without those
  headers (e.g. Google Street View) sets `"credentialless": true` instead: the hub uses a
  credentialless iframe (Chromium only, ephemeral cookies/storage) and offers a new-tab link in
  other browsers. Example: `games/worldguessr`.
- The backing service is deployed separately, see `services/` (e.g. `services/crawl-webtiles`, `services/worldguessr`).
