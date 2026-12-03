;; Dot Arena: minimal sample game for the Game Hub Wasm ABI v1.
;; Each peer simulates its own square and broadcasts its position ~30 times/s.
(module
  (import "env" "clear" (func $clear (param i32)))
  (import "env" "fill_rect" (func $fill_rect (param f32 f32 f32 f32 i32)))
  (import "env" "draw_text" (func $draw_text (param i32 i32 f32 f32 f32 i32)))
  (import "env" "net_send" (func $net_send (param i32 i32)))

  (memory (export "memory") 1)

  ;; Memory layout
  ;;    0 ..   63  player positions: 8 x (f32 x, f32 y)
  ;;   64 ..   95  player colors: 8 x i32 (0xRRGGBB)
  ;;  256 ..  511  net inbox, host writes received packets here
  ;;  512 ..  523  net outbox, state packet we broadcast
  ;; 1024 ..       static strings
  ;;
  ;; State packet (12 bytes): u8 type=1, u8 player, u16 pad, f32 x, f32 y

  (global $MAX_PLAYERS i32 (i32.const 8))
  (global $INBOX i32 (i32.const 256))
  (global $INBOX_SIZE i32 (i32.const 256))
  (global $OUTBOX i32 (i32.const 512))
  (global $PKT_STATE i32 (i32.const 1))
  (global $PKT_LEN i32 (i32.const 12))
  (global $W f32 (f32.const 640))
  (global $H f32 (f32.const 360))
  (global $SIZE f32 (f32.const 20))
  (global $SPEED f32 (f32.const 0.25))          ;; pixels per millisecond
  (global $SEND_INTERVAL f32 (f32.const 33))    ;; ms between state packets

  (global $local (mut i32) (i32.const 0))
  (global $count (mut i32) (i32.const 1))
  (global $keys (mut i32) (i32.const 0))
  (global $send_acc (mut f32) (f32.const 0))

  ;; Colors stored little-endian: 0x4F8CFF -> ff 8c 4f 00
  (data (i32.const 64)
    "\ff\8c\4f\00" "\5f\5a\ff\00" "\97\dc\3d\00" "\57\c8\ff\00"
    "\ff\7c\b4\00" "\d8\8f\ff\00" "\e6\e1\5c\00" "\f2\f2\f2\00")
  (data (i32.const 1024) "WASD / Arrows: move")   ;; 19 bytes
  (data (i32.const 1056) "YOU")                   ;; 3 bytes

  (func $pos_addr (param $i i32) (result i32)
    (i32.shl (local.get $i) (i32.const 3)))

  (func $clamp (param $v f32) (param $max f32) (result f32)
    (f32.min (f32.max (local.get $v) (f32.const 0)) (local.get $max)))

  (func (export "game_init") (param $player i32) (param $players i32) (param $seed i32)
    (local $i i32)
    (global.set $local (i32.and (local.get $player) (i32.const 7)))
    (global.set $count
      (select
        (global.get $MAX_PLAYERS)
        (select (i32.const 1) (local.get $players) (i32.lt_s (local.get $players) (i32.const 1)))
        (i32.gt_s (local.get $players) (global.get $MAX_PLAYERS))))
    (global.set $keys (i32.const 0))
    (global.set $send_acc (f32.const 0))
    ;; Deterministic spawn row: x = 40 + i * 75, y = 170
    (block $done
      (loop $spawn
        (br_if $done (i32.ge_u (local.get $i) (global.get $MAX_PLAYERS)))
        (f32.store (call $pos_addr (local.get $i))
          (f32.add (f32.const 40) (f32.mul (f32.convert_i32_u (local.get $i)) (f32.const 75))))
        (f32.store offset=4 (call $pos_addr (local.get $i)) (f32.const 170))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $spawn))))

  (func (export "game_input") (param $mask i32)
    (global.set $keys (local.get $mask)))

  (func (export "game_update") (param $dt f32)
    (local $step f32) (local $dx f32) (local $dy f32)
    (local $addr i32) (local $x f32) (local $y f32)
    (local.set $step (f32.mul (local.get $dt) (global.get $SPEED)))
    (if (i32.and (global.get $keys) (i32.const 1))
      (then (local.set $dy (f32.sub (local.get $dy) (local.get $step)))))
    (if (i32.and (global.get $keys) (i32.const 2))
      (then (local.set $dy (f32.add (local.get $dy) (local.get $step)))))
    (if (i32.and (global.get $keys) (i32.const 4))
      (then (local.set $dx (f32.sub (local.get $dx) (local.get $step)))))
    (if (i32.and (global.get $keys) (i32.const 8))
      (then (local.set $dx (f32.add (local.get $dx) (local.get $step)))))

    (local.set $addr (call $pos_addr (global.get $local)))
    (local.set $x (call $clamp
      (f32.add (f32.load (local.get $addr)) (local.get $dx))
      (f32.sub (global.get $W) (global.get $SIZE))))
    (local.set $y (call $clamp
      (f32.add (f32.load offset=4 (local.get $addr)) (local.get $dy))
      (f32.sub (global.get $H) (global.get $SIZE))))
    (f32.store (local.get $addr) (local.get $x))
    (f32.store offset=4 (local.get $addr) (local.get $y))

    ;; Unreliable channel: resend full state periodically instead of deltas.
    (global.set $send_acc (f32.add (global.get $send_acc) (local.get $dt)))
    (if (f32.ge (global.get $send_acc) (global.get $SEND_INTERVAL))
      (then
        (global.set $send_acc (f32.const 0))
        (i32.store8 (global.get $OUTBOX) (global.get $PKT_STATE))
        (i32.store8 offset=1 (global.get $OUTBOX) (global.get $local))
        (i32.store16 offset=2 (global.get $OUTBOX) (i32.const 0))
        (f32.store offset=4 (global.get $OUTBOX) (local.get $x))
        (f32.store offset=8 (global.get $OUTBOX) (local.get $y))
        (call $net_send (global.get $OUTBOX) (global.get $PKT_LEN)))))

  ;; $from is the sender index assigned by the host, so peers cannot move each other.
  (func (export "game_on_packet") (param $from i32) (param $len i32)
    (local $x f32) (local $y f32) (local $addr i32)
    (if (i32.lt_u (local.get $len) (global.get $PKT_LEN)) (then (return)))
    (if (i32.ne (i32.load8_u (global.get $INBOX)) (global.get $PKT_STATE)) (then (return)))
    (if (i32.ge_u (local.get $from) (global.get $MAX_PLAYERS)) (then (return)))
    (if (i32.eq (local.get $from) (global.get $local)) (then (return)))
    (local.set $x (f32.load offset=4 (global.get $INBOX)))
    (local.set $y (f32.load offset=8 (global.get $INBOX)))
    ;; Reject NaN (NaN != NaN); clamp handles infinities.
    (if (f32.ne (local.get $x) (local.get $x)) (then (return)))
    (if (f32.ne (local.get $y) (local.get $y)) (then (return)))
    (local.set $addr (call $pos_addr (local.get $from)))
    (f32.store (local.get $addr)
      (call $clamp (local.get $x) (f32.sub (global.get $W) (global.get $SIZE))))
    (f32.store offset=4 (local.get $addr)
      (call $clamp (local.get $y) (f32.sub (global.get $H) (global.get $SIZE)))))

  (func (export "game_render")
    (local $i i32) (local $addr i32)
    (call $clear (i32.const 0x12141c))
    (block $done
      (loop $draw
        (br_if $done (i32.ge_u (local.get $i) (global.get $count)))
        (local.set $addr (call $pos_addr (local.get $i)))
        (call $fill_rect
          (f32.load (local.get $addr))
          (f32.load offset=4 (local.get $addr))
          (global.get $SIZE)
          (global.get $SIZE)
          (i32.load offset=64 (i32.shl (local.get $i) (i32.const 2))))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $draw)))
    (local.set $addr (call $pos_addr (global.get $local)))
    (call $draw_text (i32.const 1056) (i32.const 3)
      (f32.load (local.get $addr))
      (f32.sub (f32.load offset=4 (local.get $addr)) (f32.const 6))
      (f32.const 11) (i32.const 0xffffff))
    (call $draw_text (i32.const 1024) (i32.const 19)
      (f32.const 10) (f32.const 20) (f32.const 13) (i32.const 0x8a93a6)))

  (func (export "net_buffer_ptr") (result i32) (global.get $INBOX))
  (func (export "net_buffer_size") (result i32) (global.get $INBOX_SIZE))
)
