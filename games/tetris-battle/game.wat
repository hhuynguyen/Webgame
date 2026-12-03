;; Tetris Battle: 2-player P2P Tetris for Game Hub Wasm ABI v1.
;; Supports 2-player garbage battle and 1-player solo practice fallback.
(module
  (import "env" "clear" (func $clear (param i32)))
  (import "env" "fill_rect" (func $fill_rect (param f32 f32 f32 f32 i32)))
  (import "env" "draw_text" (func $draw_text (param i32 i32 f32 f32 f32 i32)))
  (import "env" "net_send" (func $net_send (param i32 i32)))

  (memory (export "memory") 1)

  ;; Memory Layout
  ;;    0 ..  199  local_board (10x20 bytes, 0=empty, 1..7=pieces, 8=garbage)
  ;;  256 ..  455  opp_board   (10x20 bytes)
  ;;  512 ..  767  net_inbox   (256 bytes)
  ;; 1024 .. 1279  net_outbox  (256 bytes; packet is 216 bytes)
  ;; 1536 .. 1759  SHAPES      (7 pieces * 4 rotations * 4 cells * 2 bytes)
  ;; 1792 .. 1827  COLORS      (9 * 4 bytes little-endian 0xRRGGBB)
  ;; 1856 .. 1862  bag         (7-bag shuffle bytes)
  ;; 1920 .. 1951  num_buf     (32 bytes for decimal formatting)
  ;; 2048 ..       static UI labels
  ;;
  ;; Packet Format (216 bytes):
  ;;   0: u8  type = 1
  ;;   1: u8  flags (bit 0 = dead)
  ;;   2..3:   u16 total_garbage_sent
  ;;   4..7:   u32 score
  ;;   8..11:  u32 lines
  ;;  12..15:  u32 seq
  ;;  16..215: 200-byte snapshot of local_board + active piece

  (global $LOCAL_BOARD i32 (i32.const 0))
  (global $OPP_BOARD i32 (i32.const 256))
  (global $INBOX i32 (i32.const 512))
  (global $INBOX_SIZE i32 (i32.const 256))
  (global $OUTBOX i32 (i32.const 1024))
  (global $SHAPES i32 (i32.const 1536))
  (global $COLORS i32 (i32.const 1792))
  (global $BAG i32 (i32.const 1856))
  (global $NUM_BUF i32 (i32.const 1920))

  (global $PKT_STATE i32 (i32.const 1))
  (global $PKT_LEN i32 (i32.const 216))
  (global $SEND_INTERVAL f32 (f32.const 66))
  (global $DAS_MS f32 (f32.const 160))
  (global $ARR_MS f32 (f32.const 45))

  ;; Game state globals
  (global $local (mut i32) (i32.const 0))
  (global $count (mut i32) (i32.const 1))
  (global $seed_base (mut i32) (i32.const 1))
  (global $rng (mut i32) (i32.const 1))
  (global $bag_idx (mut i32) (i32.const 7))

  (global $cur_piece (mut i32) (i32.const 0))
  (global $cur_rot (mut i32) (i32.const 0))
  (global $cur_x (mut i32) (i32.const 3))
  (global $cur_y (mut i32) (i32.const 0))
  (global $next_piece (mut i32) (i32.const 0))
  (global $hold_piece (mut i32) (i32.const -1))
  (global $hold_used (mut i32) (i32.const 0))

  (global $score (mut i32) (i32.const 0))
  (global $lines (mut i32) (i32.const 0))
  (global $total_sent (mut i32) (i32.const 0))
  (global $pending_garbage (mut i32) (i32.const 0))
  (global $my_dead (mut i32) (i32.const 0))
  (global $seq (mut i32) (i32.const 0))

  ;; Opponent state globals
  (global $opp_connected (mut i32) (i32.const 0))
  (global $opp_dead (mut i32) (i32.const 0))
  (global $opp_score (mut i32) (i32.const 0))
  (global $opp_lines (mut i32) (i32.const 0))
  (global $opp_sent (mut i32) (i32.const 0))
  (global $opp_seq (mut i32) (i32.const 0))
  (global $opp_sent_seen (mut i32) (i32.const 0))

  ;; Input & timing globals
  (global $keys (mut i32) (i32.const 0))
  (global $prev_keys (mut i32) (i32.const 0))
  (global $das_dir (mut i32) (i32.const 0))
  (global $das_timer (mut f32) (f32.const 0))
  (global $arr_timer (mut f32) (f32.const 0))
  (global $fall_timer (mut f32) (f32.const 0))
  (global $send_timer (mut f32) (f32.const 0))

  ;; SHAPES: 7 pieces * 4 rotations * 4 cells * (dx, dy) = 224 bytes at 1536
  ;; 0: I
  (data (i32.const 1536)
    "\00\01\01\01\02\01\03\01"
    "\02\00\02\01\02\02\02\03"
    "\00\02\01\02\02\02\03\02"
    "\01\00\01\01\01\02\01\03"
  ;; 1: O
    "\01\00\02\00\01\01\02\01"
    "\01\00\02\00\01\01\02\01"
    "\01\00\02\00\01\01\02\01"
    "\01\00\02\00\01\01\02\01"
  ;; 2: T
    "\01\00\00\01\01\01\02\01"
    "\01\00\01\01\02\01\01\02"
    "\00\01\01\01\02\01\01\02"
    "\01\00\00\01\01\01\01\02"
  ;; 3: S
    "\01\00\02\00\00\01\01\01"
    "\01\00\01\01\02\01\02\02"
    "\01\01\02\01\00\02\01\02"
    "\00\00\00\01\01\01\01\02"
  ;; 4: Z
    "\00\00\01\00\01\01\02\01"
    "\02\00\01\01\02\01\01\02"
    "\00\01\01\01\01\02\02\02"
    "\01\00\00\01\01\01\00\02"
  ;; 5: J
    "\00\00\00\01\01\01\02\01"
    "\01\00\02\00\01\01\01\02"
    "\00\01\01\01\02\01\02\02"
    "\01\00\01\01\00\02\01\02"
  ;; 6: L
    "\02\00\00\01\01\01\02\01"
    "\01\00\01\01\01\02\02\02"
    "\00\01\01\01\02\01\00\02"
    "\00\00\01\00\01\01\01\02"
  )

  ;; COLORS: 9 * 4 bytes little-endian 0xRRGGBB at 1792
  (data (i32.const 1792)
    "\26\1b\16\00"   ;; 0: empty cell
    "\d4\b6\06\00"   ;; 1: I (cyan)
    "\15\cc\fa\00"   ;; 2: O (yellow)
    "\f7\55\a8\00"   ;; 3: T (purple)
    "\5e\c5\22\00"   ;; 4: S (green)
    "\44\44\ef\00"   ;; 5: Z (red)
    "\f6\82\3b\00"   ;; 6: J (blue)
    "\16\73\f9\00"   ;; 7: L (orange)
    "\8b\74\64\00"   ;; 8: garbage (slate)
  )

  ;; Static UI strings at 2048+
  (data (i32.const 2048) "HOLD")         ;; 4
  (data (i32.const 2056) "NEXT")         ;; 4
  (data (i32.const 2064) "YOU")          ;; 3
  (data (i32.const 2072) "OPPONENT")     ;; 8
  (data (i32.const 2088) "SOLO")         ;; 4
  (data (i32.const 2096) "SCORE")        ;; 5
  (data (i32.const 2104) "LINES")        ;; 5
  (data (i32.const 2112) "SENT")         ;; 4
  (data (i32.const 2120) "YOU WIN!")     ;; 8
  (data (i32.const 2136) "YOU LOSE!")    ;; 9
  (data (i32.const 2152) "GAME OVER")    ;; 9
  (data (i32.const 2168) "SPACE: RETRY") ;; 12
  (data (i32.const 2184) "L/R: Move")    ;; 9
  (data (i32.const 2200) "Up: Rotate")   ;; 10
  (data (i32.const 2216) "Dn: Soft")     ;; 8
  (data (i32.const 2232) "Spc: Drop")    ;; 9
  (data (i32.const 2248) "Shf: Hold")    ;; 9
  (data (i32.const 2264) "WAITING...")   ;; 10

  ;; ---------- Helpers ----------

  (func $zero_mem (param $ptr i32) (param $len i32)
    (local $i i32)
    (block $done
      (loop $loop
        (br_if $done (i32.ge_u (local.get $i) (local.get $len)))
        (i32.store8 (i32.add (local.get $ptr) (local.get $i)) (i32.const 0))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $loop))))

  (func $next_rand (result i32)
    (local $x i32)
    (local.set $x (global.get $rng))
    (local.set $x (i32.xor (local.get $x) (i32.shl (local.get $x) (i32.const 13))))
    (local.set $x (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 17))))
    (local.set $x (i32.xor (local.get $x) (i32.shl (local.get $x) (i32.const 5))))
    (if (i32.eqz (local.get $x))
      (then (local.set $x (i32.const 1))))
    (global.set $rng (local.get $x))
    (local.get $x))

  (func $shuffle_bag
    (local $i i32) (local $j i32) (local $tmp i32)
    (local.set $i (i32.const 0))
    (block $fill_done
      (loop $fill
        (br_if $fill_done (i32.ge_u (local.get $i) (i32.const 7)))
        (i32.store8 (i32.add (global.get $BAG) (local.get $i)) (local.get $i))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $fill)))
    (local.set $i (i32.const 6))
    (block $shuf_done
      (loop $shuf
        (br_if $shuf_done (i32.le_s (local.get $i) (i32.const 0)))
        (local.set $j
          (i32.rem_u (call $next_rand) (i32.add (local.get $i) (i32.const 1))))
        (local.set $tmp (i32.load8_u (i32.add (global.get $BAG) (local.get $i))))
        (i32.store8
          (i32.add (global.get $BAG) (local.get $i))
          (i32.load8_u (i32.add (global.get $BAG) (local.get $j))))
        (i32.store8 (i32.add (global.get $BAG) (local.get $j)) (local.get $tmp))
        (local.set $i (i32.sub (local.get $i) (i32.const 1)))
        (br $shuf)))
    (global.set $bag_idx (i32.const 0)))

  (func $next_from_bag (result i32)
    (local $p i32)
    (if (i32.ge_u (global.get $bag_idx) (i32.const 7))
      (then (call $shuffle_bag)))
    (local.set $p (i32.load8_u (i32.add (global.get $BAG) (global.get $bag_idx))))
    (global.set $bag_idx (i32.add (global.get $bag_idx) (i32.const 1)))
    (local.get $p))

  (func $shape_dx (param $piece i32) (param $rot i32) (param $cell i32) (result i32)
    (i32.load8_s
      (i32.add
        (global.get $SHAPES)
        (i32.add
          (i32.mul (local.get $piece) (i32.const 32))
          (i32.add
            (i32.mul (local.get $rot) (i32.const 8))
            (i32.shl (local.get $cell) (i32.const 1)))))))

  (func $shape_dy (param $piece i32) (param $rot i32) (param $cell i32) (result i32)
    (i32.load8_s
      (i32.add
        (i32.add (global.get $SHAPES) (i32.const 1))
        (i32.add
          (i32.mul (local.get $piece) (i32.const 32))
          (i32.add
            (i32.mul (local.get $rot) (i32.const 8))
            (i32.shl (local.get $cell) (i32.const 1)))))))

  (func $color_of (param $idx i32) (result i32)
    (i32.load (i32.add (global.get $COLORS) (i32.shl (local.get $idx) (i32.const 2)))))

  (func $can_place (param $piece i32) (param $rot i32) (param $px i32) (param $py i32) (result i32)
    (local $c i32) (local $nx i32) (local $ny i32)
    (local.set $c (i32.const 0))
    (block $done
      (loop $loop
        (br_if $done (i32.ge_u (local.get $c) (i32.const 4)))
        (local.set $nx (i32.add (local.get $px) (call $shape_dx (local.get $piece) (local.get $rot) (local.get $c))))
        (local.set $ny (i32.add (local.get $py) (call $shape_dy (local.get $piece) (local.get $rot) (local.get $c))))
        (if (i32.or (i32.lt_s (local.get $nx) (i32.const 0)) (i32.ge_s (local.get $nx) (i32.const 10)))
          (then (return (i32.const 0))))
        (if (i32.ge_s (local.get $ny) (i32.const 20))
          (then (return (i32.const 0))))
        (if (i32.ge_s (local.get $ny) (i32.const 0))
          (then
            (if (i32.ne
                  (i32.load8_u (i32.add (global.get $LOCAL_BOARD) (i32.add (i32.mul (local.get $ny) (i32.const 10)) (local.get $nx))))
                  (i32.const 0))
              (then (return (i32.const 0))))))
        (local.set $c (i32.add (local.get $c) (i32.const 1)))
        (br $loop)))
    (i32.const 1))

  (func $ghost_y (result i32)
    (local $gy i32)
    (local.set $gy (global.get $cur_y))
    (block $done
      (loop $loop
        (br_if $done
          (i32.eqz
            (call $can_place (global.get $cur_piece) (global.get $cur_rot) (global.get $cur_x) (i32.add (local.get $gy) (i32.const 1)))))
        (local.set $gy (i32.add (local.get $gy) (i32.const 1)))
        (br $loop)))
    (local.get $gy))

  (func $spawn_piece
    (global.set $cur_piece (global.get $next_piece))
    (global.set $next_piece (call $next_from_bag))
    (global.set $cur_rot (i32.const 0))
    (global.set $cur_x (i32.const 3))
    (global.set $cur_y (i32.const 0))
    (global.set $fall_timer (f32.const 0))
    (if (i32.eqz (call $can_place (global.get $cur_piece) (global.get $cur_rot) (global.get $cur_x) (global.get $cur_y)))
      (then (global.set $my_dead (i32.const 1)))))

  (func $try_move (param $dx i32) (param $dy i32) (result i32)
    (if (call $can_place
          (global.get $cur_piece)
          (global.get $cur_rot)
          (i32.add (global.get $cur_x) (local.get $dx))
          (i32.add (global.get $cur_y) (local.get $dy)))
      (then
        (global.set $cur_x (i32.add (global.get $cur_x) (local.get $dx)))
        (global.set $cur_y (i32.add (global.get $cur_y) (local.get $dy)))
        (return (i32.const 1))))
    (i32.const 0))

  (func $try_kick (param $new_rot i32) (param $kx i32) (param $ky i32) (result i32)
    (if (call $can_place
          (global.get $cur_piece)
          (local.get $new_rot)
          (i32.add (global.get $cur_x) (local.get $kx))
          (i32.add (global.get $cur_y) (local.get $ky)))
      (then
        (global.set $cur_rot (local.get $new_rot))
        (global.set $cur_x (i32.add (global.get $cur_x) (local.get $kx)))
        (global.set $cur_y (i32.add (global.get $cur_y) (local.get $ky)))
        (return (i32.const 1))))
    (i32.const 0))

  (func $try_rotate
    (local $nr i32)
    (local.set $nr (i32.and (i32.add (global.get $cur_rot) (i32.const 1)) (i32.const 3)))
    (if (call $try_kick (local.get $nr) (i32.const 0) (i32.const 0)) (then (return)))
    (if (call $try_kick (local.get $nr) (i32.const -1) (i32.const 0)) (then (return)))
    (if (call $try_kick (local.get $nr) (i32.const 1) (i32.const 0)) (then (return)))
    (if (call $try_kick (local.get $nr) (i32.const -2) (i32.const 0)) (then (return)))
    (if (call $try_kick (local.get $nr) (i32.const 2) (i32.const 0)) (then (return)))
    (drop (call $try_kick (local.get $nr) (i32.const 0) (i32.const -1))))

  (func $do_hold
    (local $tmp i32)
    (if (i32.ne (global.get $hold_used) (i32.const 0)) (then (return)))
    (global.set $hold_used (i32.const 1))
    (if (i32.lt_s (global.get $hold_piece) (i32.const 0))
      (then
        (global.set $hold_piece (global.get $cur_piece))
        (call $spawn_piece))
      (else
        (local.set $tmp (global.get $hold_piece))
        (global.set $hold_piece (global.get $cur_piece))
        (global.set $cur_piece (local.get $tmp))
        (global.set $cur_rot (i32.const 0))
        (global.set $cur_x (i32.const 3))
        (global.set $cur_y (i32.const 0))
        (global.set $fall_timer (f32.const 0))
        (if (i32.eqz (call $can_place (global.get $cur_piece) (global.get $cur_rot) (global.get $cur_x) (global.get $cur_y)))
          (then (global.set $my_dead (i32.const 1)))))))

  (func $apply_garbage (param $rows i32)
    (local $y i32) (local $x i32) (local $hole i32) (local $src i32) (local $dst i32)
    (if (i32.le_s (local.get $rows) (i32.const 0)) (then (return)))
    (if (i32.gt_s (local.get $rows) (i32.const 20))
      (then (local.set $rows (i32.const 20))))
    ;; Check if top rows about to be pushed off have blocks -> top out
    (local.set $y (i32.const 0))
    (block $top_done
      (loop $top_loop
        (br_if $top_done (i32.ge_s (local.get $y) (local.get $rows)))
        (local.set $x (i32.const 0))
        (block $tx_done
          (loop $tx_loop
            (br_if $tx_done (i32.ge_s (local.get $x) (i32.const 10)))
            (if (i32.ne (i32.load8_u (i32.add (i32.mul (local.get $y) (i32.const 10)) (local.get $x))) (i32.const 0))
              (then (global.set $my_dead (i32.const 1))))
            (local.set $x (i32.add (local.get $x) (i32.const 1)))
            (br $tx_loop)))
        (local.set $y (i32.add (local.get $y) (i32.const 1)))
        (br $top_loop)))
    ;; Shift existing rows up by $rows
    (local.set $y (i32.const 0))
    (block $shift_done
      (loop $shift_loop
        (br_if $shift_done (i32.ge_s (local.get $y) (i32.sub (i32.const 20) (local.get $rows))))
        (local.set $dst (i32.mul (local.get $y) (i32.const 10)))
        (local.set $src (i32.mul (i32.add (local.get $y) (local.get $rows)) (i32.const 10)))
        (local.set $x (i32.const 0))
        (block $sx_done
          (loop $sx_loop
            (br_if $sx_done (i32.ge_s (local.get $x) (i32.const 10)))
            (i32.store8
              (i32.add (local.get $dst) (local.get $x))
              (i32.load8_u (i32.add (local.get $src) (local.get $x))))
            (local.set $x (i32.add (local.get $x) (i32.const 1)))
            (br $sx_loop)))
        (local.set $y (i32.add (local.get $y) (i32.const 1)))
        (br $shift_loop)))
    ;; Fill bottom $rows rows with garbage (8) and one shared random hole
    (local.set $hole (i32.rem_u (call $next_rand) (i32.const 10)))
    (local.set $y (i32.sub (i32.const 20) (local.get $rows)))
    (block $fill_done
      (loop $fill_loop
        (br_if $fill_done (i32.ge_s (local.get $y) (i32.const 20)))
        (local.set $x (i32.const 0))
        (block $fx_done
          (loop $fx_loop
            (br_if $fx_done (i32.ge_s (local.get $x) (i32.const 10)))
            (i32.store8
              (i32.add (i32.mul (local.get $y) (i32.const 10)) (local.get $x))
              (select (i32.const 0) (i32.const 8) (i32.eq (local.get $x) (local.get $hole))))
            (local.set $x (i32.add (local.get $x) (i32.const 1)))
            (br $fx_loop)))
        (local.set $y (i32.add (local.get $y) (i32.const 1)))
        (br $fill_loop))))

  (func $send_state
    (local $i i32) (local $c i32) (local $nx i32) (local $ny i32) (local $val i32)
    (if (i32.le_s (global.get $count) (i32.const 1)) (then (return)))
    (global.set $seq (i32.add (global.get $seq) (i32.const 1)))
    (i32.store8 (global.get $OUTBOX) (global.get $PKT_STATE))
    (i32.store8 offset=1 (global.get $OUTBOX) (i32.and (global.get $my_dead) (i32.const 1)))
    (i32.store16 offset=2 (global.get $OUTBOX) (global.get $total_sent))
    (i32.store offset=4 (global.get $OUTBOX) (global.get $score))
    (i32.store offset=8 (global.get $OUTBOX) (global.get $lines))
    (i32.store offset=12 (global.get $OUTBOX) (global.get $seq))
    ;; Copy 200-byte board
    (local.set $i (i32.const 0))
    (block $cp_done
      (loop $cp_loop
        (br_if $cp_done (i32.ge_u (local.get $i) (i32.const 200)))
        (i32.store8
          (i32.add (i32.add (global.get $OUTBOX) (i32.const 16)) (local.get $i))
          (i32.load8_u (i32.add (global.get $LOCAL_BOARD) (local.get $i))))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $cp_loop)))
    ;; Bake active piece into packet snapshot if alive
    (if (i32.eqz (global.get $my_dead))
      (then
        (local.set $val (i32.add (global.get $cur_piece) (i32.const 1)))
        (local.set $c (i32.const 0))
        (block $pk_done
          (loop $pk_loop
            (br_if $pk_done (i32.ge_u (local.get $c) (i32.const 4)))
            (local.set $nx (i32.add (global.get $cur_x) (call $shape_dx (global.get $cur_piece) (global.get $cur_rot) (local.get $c))))
            (local.set $ny (i32.add (global.get $cur_y) (call $shape_dy (global.get $cur_piece) (global.get $cur_rot) (local.get $c))))
            (if (i32.and
                  (i32.and (i32.ge_s (local.get $nx) (i32.const 0)) (i32.lt_s (local.get $nx) (i32.const 10)))
                  (i32.and (i32.ge_s (local.get $ny) (i32.const 0)) (i32.lt_s (local.get $ny) (i32.const 20))))
              (then
                (i32.store8
                  (i32.add
                    (i32.add (global.get $OUTBOX) (i32.const 16))
                    (i32.add (i32.mul (local.get $ny) (i32.const 10)) (local.get $nx)))
                  (local.get $val))))
            (local.set $c (i32.add (local.get $c) (i32.const 1)))
            (br $pk_loop)))))
    (call $net_send (global.get $OUTBOX) (global.get $PKT_LEN)))

  (func $lock_piece
    (local $c i32) (local $nx i32) (local $ny i32) (local $val i32)
    (local $y i32) (local $wy i32) (local $x i32) (local $full i32)
    (local $cleared i32) (local $g i32) (local $cancel i32)
    ;; Write current piece to board
    (local.set $val (i32.add (global.get $cur_piece) (i32.const 1)))
    (local.set $c (i32.const 0))
    (block $wr_done
      (loop $wr_loop
        (br_if $wr_done (i32.ge_u (local.get $c) (i32.const 4)))
        (local.set $nx (i32.add (global.get $cur_x) (call $shape_dx (global.get $cur_piece) (global.get $cur_rot) (local.get $c))))
        (local.set $ny (i32.add (global.get $cur_y) (call $shape_dy (global.get $cur_piece) (global.get $cur_rot) (local.get $c))))
        (if (i32.lt_s (local.get $ny) (i32.const 0))
          (then (global.set $my_dead (i32.const 1)))
          (else
            (if (i32.and
                  (i32.and (i32.ge_s (local.get $nx) (i32.const 0)) (i32.lt_s (local.get $nx) (i32.const 10)))
                  (i32.lt_s (local.get $ny) (i32.const 20)))
              (then
                (i32.store8
                  (i32.add (i32.mul (local.get $ny) (i32.const 10)) (local.get $nx))
                  (local.get $val))))))
        (local.set $c (i32.add (local.get $c) (i32.const 1)))
        (br $wr_loop)))

    ;; Clear completed lines bottom-up
    (local.set $wy (i32.const 19))
    (local.set $y (i32.const 19))
    (block $clr_done
      (loop $clr_loop
        (br_if $clr_done (i32.lt_s (local.get $y) (i32.const 0)))
        (local.set $full (i32.const 1))
        (local.set $x (i32.const 0))
        (block $row_done
          (loop $row_loop
            (br_if $row_done (i32.ge_s (local.get $x) (i32.const 10)))
            (if (i32.eqz (i32.load8_u (i32.add (i32.mul (local.get $y) (i32.const 10)) (local.get $x))))
              (then
                (local.set $full (i32.const 0))
                (br $row_done)))
            (local.set $x (i32.add (local.get $x) (i32.const 1)))
            (br $row_loop)))
        (if (local.get $full)
          (then (local.set $cleared (i32.add (local.get $cleared) (i32.const 1))))
          (else
            (if (i32.ne (local.get $wy) (local.get $y))
              (then
                (local.set $x (i32.const 0))
                (block $mv_done
                  (loop $mv_loop
                    (br_if $mv_done (i32.ge_s (local.get $x) (i32.const 10)))
                    (i32.store8
                      (i32.add (i32.mul (local.get $wy) (i32.const 10)) (local.get $x))
                      (i32.load8_u (i32.add (i32.mul (local.get $y) (i32.const 10)) (local.get $x))))
                    (local.set $x (i32.add (local.get $x) (i32.const 1)))
                    (br $mv_loop)))))
            (local.set $wy (i32.sub (local.get $wy) (i32.const 1)))))
        (local.set $y (i32.sub (local.get $y) (i32.const 1)))
        (br $clr_loop)))
    ;; Zero remaining top rows 0..wy
    (block $z_done
      (loop $z_loop
        (br_if $z_done (i32.lt_s (local.get $wy) (i32.const 0)))
        (local.set $x (i32.const 0))
        (block $zx_done
          (loop $zx_loop
            (br_if $zx_done (i32.ge_s (local.get $x) (i32.const 10)))
            (i32.store8 (i32.add (i32.mul (local.get $wy) (i32.const 10)) (local.get $x)) (i32.const 0))
            (local.set $x (i32.add (local.get $x) (i32.const 1)))
            (br $zx_loop)))
        (local.set $wy (i32.sub (local.get $wy) (i32.const 1)))
        (br $z_loop)))

    ;; Scoring & battle garbage
    (if (i32.gt_s (local.get $cleared) (i32.const 0))
      (then
        (global.set $lines (i32.add (global.get $lines) (local.get $cleared)))
        (if (i32.eq (local.get $cleared) (i32.const 1))
          (then (global.set $score (i32.add (global.get $score) (i32.const 100)))))
        (if (i32.eq (local.get $cleared) (i32.const 2))
          (then
            (global.set $score (i32.add (global.get $score) (i32.const 300)))
            (local.set $g (i32.const 1))))
        (if (i32.eq (local.get $cleared) (i32.const 3))
          (then
            (global.set $score (i32.add (global.get $score) (i32.const 500)))
            (local.set $g (i32.const 2))))
        (if (i32.ge_s (local.get $cleared) (i32.const 4))
          (then
            (global.set $score (i32.add (global.get $score) (i32.const 800)))
            (local.set $g (i32.const 4))))
        ;; Cancel pending incoming garbage before sending outgoing
        (if (i32.and (i32.gt_s (local.get $g) (i32.const 0)) (i32.gt_s (global.get $pending_garbage) (i32.const 0)))
          (then
            (local.set $cancel
              (select (global.get $pending_garbage) (local.get $g)
                (i32.lt_s (global.get $pending_garbage) (local.get $g))))
            (global.set $pending_garbage (i32.sub (global.get $pending_garbage) (local.get $cancel)))
            (local.set $g (i32.sub (local.get $g) (local.get $cancel)))))
        (global.set $total_sent (i32.add (global.get $total_sent) (local.get $g))))
      (else
        ;; No lines cleared: apply pending garbage
        (if (i32.gt_s (global.get $pending_garbage) (i32.const 0))
          (then
            (call $apply_garbage (global.get $pending_garbage))
            (global.set $pending_garbage (i32.const 0))))))

    (global.set $hold_used (i32.const 0))
    (if (i32.eqz (global.get $my_dead))
      (then (call $spawn_piece)))
    (call $send_state))

  (func $hard_drop
    (local $gy i32)
    (local.set $gy (call $ghost_y))
    (global.set $score (i32.add (global.get $score) (i32.mul (i32.sub (local.get $gy) (global.get $cur_y)) (i32.const 2))))
    (global.set $cur_y (local.get $gy))
    (call $lock_piece))

  ;; ---------- Public ABI v1 Exports ----------

  (func (export "game_init") (param $player i32) (param $players i32) (param $seed i32)
    (local $s i32)
    (call $zero_mem (global.get $LOCAL_BOARD) (i32.const 512))
    (call $zero_mem (global.get $OUTBOX) (i32.const 256))
    (global.set $local (local.get $player))
    (global.set $count (select (i32.const 1) (local.get $players) (i32.lt_s (local.get $players) (i32.const 1))))
    (global.set $seed_base (local.get $seed))

    ;; Distinct per-player RNG seed
    (local.set $s
      (i32.xor (local.get $seed) (i32.mul (i32.add (local.get $player) (i32.const 1)) (i32.const 0x9e3779b1))))
    (if (i32.eqz (local.get $s)) (then (local.set $s (i32.const 1))))
    (global.set $rng (local.get $s))
    (global.set $bag_idx (i32.const 7))

    (global.set $hold_piece (i32.const -1))
    (global.set $hold_used (i32.const 0))
    (global.set $score (i32.const 0))
    (global.set $lines (i32.const 0))
    (global.set $total_sent (i32.const 0))
    (global.set $pending_garbage (i32.const 0))
    (global.set $my_dead (i32.const 0))
    (global.set $seq (i32.const 0))

    (global.set $opp_connected (i32.const 0))
    (global.set $opp_dead (i32.const 0))
    (global.set $opp_score (i32.const 0))
    (global.set $opp_lines (i32.const 0))
    (global.set $opp_sent (i32.const 0))
    (global.set $opp_seq (i32.const 0))
    (global.set $opp_sent_seen (i32.const 0))

    (global.set $keys (i32.const 0))
    (global.set $prev_keys (i32.const 0))
    (global.set $das_dir (i32.const 0))
    (global.set $das_timer (f32.const 0))
    (global.set $arr_timer (f32.const 0))
    (global.set $fall_timer (f32.const 0))
    (global.set $send_timer (f32.const 0))

    (global.set $next_piece (call $next_from_bag))
    (call $spawn_piece)
    (call $send_state))

  (func (export "game_input") (param $mask i32)
    (global.set $keys (local.get $mask)))

  (func (export "game_update") (param $dt f32)
    (local $pressed i32) (local $dir i32) (local $grav f32) (local $match_over i32)
    (local.set $pressed (i32.and (global.get $keys) (i32.xor (global.get $prev_keys) (i32.const -1))))
    (global.set $prev_keys (global.get $keys))

    ;; Solo retry on Space after game over
    (if (i32.and (i32.le_s (global.get $count) (i32.const 1)) (i32.ne (global.get $my_dead) (i32.const 0)))
      (then
        (if (i32.and (local.get $pressed) (i32.const 16))
          (then
            (call $game_init_restart)))
        (return)))

    (local.set $match_over
      (i32.or
        (i32.ne (global.get $my_dead) (i32.const 0))
        (i32.and (i32.gt_s (global.get $count) (i32.const 1)) (i32.ne (global.get $opp_dead) (i32.const 0)))))

    (if (i32.eqz (local.get $match_over))
      (then
        ;; Hold (Shift/K = bit 32)
        (if (i32.and (local.get $pressed) (i32.const 32))
          (then (call $do_hold)))
        ;; Rotate (Up/W = bit 1)
        (if (i32.and (local.get $pressed) (i32.const 1))
          (then (call $try_rotate)))
        ;; Horizontal movement (Left=4, Right=8) with DAS/ARR
        (local.set $dir (i32.const 0))
        (if (i32.and (global.get $keys) (i32.const 4))
          (then (local.set $dir (i32.sub (local.get $dir) (i32.const 1)))))
        (if (i32.and (global.get $keys) (i32.const 8))
          (then (local.set $dir (i32.add (local.get $dir) (i32.const 1)))))
        (if (i32.eqz (local.get $dir))
          (then
            (global.set $das_dir (i32.const 0))
            (global.set $das_timer (f32.const 0))
            (global.set $arr_timer (f32.const 0)))
          (else
            (if (i32.ne (local.get $dir) (global.get $das_dir))
              (then
                (global.set $das_dir (local.get $dir))
                (global.set $das_timer (f32.const 0))
                (global.set $arr_timer (f32.const 0))
                (drop (call $try_move (local.get $dir) (i32.const 0))))
              (else
                (global.set $das_timer (f32.add (global.get $das_timer) (local.get $dt)))
                (if (f32.ge (global.get $das_timer) (global.get $DAS_MS))
                  (then
                    (global.set $arr_timer (f32.add (global.get $arr_timer) (local.get $dt)))
                    (block $arr_done
                      (loop $arr_loop
                        (br_if $arr_done (f32.lt (global.get $arr_timer) (global.get $ARR_MS)))
                        (global.set $arr_timer (f32.sub (global.get $arr_timer) (global.get $ARR_MS)))
                        (drop (call $try_move (local.get $dir) (i32.const 0)))
                        (br $arr_loop)))))))))

        ;; Hard drop (Space/J = bit 16)
        (if (i32.and (local.get $pressed) (i32.const 16))
          (then
            (call $hard_drop))
          (else
            ;; Gravity & Soft drop (Down/S = bit 2)
            (local.set $grav
              (f32.max (f32.const 120)
                (f32.sub (f32.const 700)
                  (f32.mul (f32.convert_i32_s (i32.div_s (global.get $lines) (i32.const 10))) (f32.const 60)))))
            (if (i32.and (global.get $keys) (i32.const 2))
              (then (local.set $grav (f32.min (local.get $grav) (f32.const 45)))))
            (global.set $fall_timer (f32.add (global.get $fall_timer) (local.get $dt)))
            (if (f32.ge (global.get $fall_timer) (local.get $grav))
              (then
                (global.set $fall_timer (f32.const 0))
                (if (call $try_move (i32.const 0) (i32.const 1))
                  (then
                    (if (i32.and (global.get $keys) (i32.const 2))
                      (then (global.set $score (i32.add (global.get $score) (i32.const 1))))))
                  (else
                    (call $lock_piece)))))))))

    ;; Periodic P2P state sync
    (global.set $send_timer (f32.add (global.get $send_timer) (local.get $dt)))
    (if (f32.ge (global.get $send_timer) (global.get $SEND_INTERVAL))
      (then
        (global.set $send_timer (f32.const 0))
        (call $send_state))))

  (func $game_init_restart
    (local $s i32)
    (local.set $s (i32.add (global.get $seed_base) (i32.add (global.get $score) (i32.const 1))))
    (call $zero_mem (global.get $LOCAL_BOARD) (i32.const 256))
    (global.set $seed_base (local.get $s))
    (if (i32.eqz (local.get $s)) (then (local.set $s (i32.const 1))))
    (global.set $rng (local.get $s))
    (global.set $bag_idx (i32.const 7))
    (global.set $hold_piece (i32.const -1))
    (global.set $hold_used (i32.const 0))
    (global.set $score (i32.const 0))
    (global.set $lines (i32.const 0))
    (global.set $total_sent (i32.const 0))
    (global.set $pending_garbage (i32.const 0))
    (global.set $my_dead (i32.const 0))
    (global.set $fall_timer (f32.const 0))
    (global.set $next_piece (call $next_from_bag))
    (call $spawn_piece))

  (func (export "game_on_packet") (param $from i32) (param $len i32)
    (local $pseq i32) (local $otot i32) (local $delta i32) (local $i i32)
    (if (i32.lt_u (local.get $len) (global.get $PKT_LEN)) (then (return)))
    (if (i32.ne (i32.load8_u (global.get $INBOX)) (global.get $PKT_STATE)) (then (return)))
    (if (i32.eq (local.get $from) (global.get $local)) (then (return)))

    (local.set $pseq (i32.load offset=12 (global.get $INBOX)))
    (if (i32.and (i32.ne (global.get $opp_connected) (i32.const 0))
                 (i32.le_u (local.get $pseq) (global.get $opp_seq)))
      (then (return)))

    (global.set $opp_connected (i32.const 1))
    (global.set $opp_seq (local.get $pseq))
    (global.set $opp_dead (i32.and (i32.load8_u offset=1 (global.get $INBOX)) (i32.const 1)))

    (local.set $otot (i32.load16_u offset=2 (global.get $INBOX)))
    (if (i32.gt_u (local.get $otot) (global.get $opp_sent_seen))
      (then
        (local.set $delta (i32.sub (local.get $otot) (global.get $opp_sent_seen)))
        (if (i32.le_u (local.get $delta) (i32.const 20))
          (then
            (global.set $pending_garbage (i32.add (global.get $pending_garbage) (local.get $delta)))))
        (global.set $opp_sent_seen (local.get $otot))))

    (global.set $opp_score (i32.load offset=4 (global.get $INBOX)))
    (global.set $opp_lines (i32.load offset=8 (global.get $INBOX)))
    (global.set $opp_sent (local.get $otot))

    (local.set $i (i32.const 0))
    (block $cp_done
      (loop $cp_loop
        (br_if $cp_done (i32.ge_u (local.get $i) (i32.const 200)))
        (i32.store8
          (i32.add (global.get $OPP_BOARD) (local.get $i))
          (i32.load8_u (i32.add (i32.add (global.get $INBOX) (i32.const 16)) (local.get $i))))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $cp_loop))))

  ;; ---------- Rendering ----------

  (func $draw_num (param $val i32) (param $x f32) (param $y f32) (param $size f32) (param $color i32)
    (local $pos i32) (local $len i32)
    (local.set $pos (i32.const 32))
    (if (i32.eqz (local.get $val))
      (then
        (local.set $pos (i32.const 31))
        (i32.store8 (i32.add (global.get $NUM_BUF) (local.get $pos)) (i32.const 48))
        (local.set $len (i32.const 1)))
      (else
        (block $done
          (loop $loop
            (br_if $done (i32.eqz (local.get $val)))
            (local.set $pos (i32.sub (local.get $pos) (i32.const 1)))
            (i32.store8
              (i32.add (global.get $NUM_BUF) (local.get $pos))
              (i32.add (i32.rem_u (local.get $val) (i32.const 10)) (i32.const 48)))
            (local.set $val (i32.div_u (local.get $val) (i32.const 10)))
            (local.set $len (i32.add (local.get $len) (i32.const 1)))
            (br $loop)))))
    (call $draw_text
      (i32.add (global.get $NUM_BUF) (local.get $pos))
      (local.get $len)
      (local.get $x) (local.get $y) (local.get $size) (local.get $color)))

  (func $draw_board (param $base i32) (param $bx f32) (param $by f32)
    (local $y i32) (local $x i32) (local $cell i32)
    ;; Board frame border
    (call $fill_rect
      (f32.sub (local.get $bx) (f32.const 2))
      (f32.sub (local.get $by) (f32.const 2))
      (f32.const 184) (f32.const 364) (i32.const 0x263044))
    (call $fill_rect (local.get $bx) (local.get $by) (f32.const 180) (f32.const 360) (i32.const 0x0f131c))
    (local.set $y (i32.const 0))
    (block $ydone
      (loop $yloop
        (br_if $ydone (i32.ge_u (local.get $y) (i32.const 20)))
        (local.set $x (i32.const 0))
        (block $xdone
          (loop $xloop
            (br_if $xdone (i32.ge_u (local.get $x) (i32.const 10)))
            (local.set $cell
              (i32.load8_u (i32.add (local.get $base) (i32.add (i32.mul (local.get $y) (i32.const 10)) (local.get $x)))))
            (call $fill_rect
              (f32.add (local.get $bx) (f32.mul (f32.convert_i32_u (local.get $x)) (f32.const 18)))
              (f32.add (local.get $by) (f32.mul (f32.convert_i32_u (local.get $y)) (f32.const 18)))
              (f32.const 17) (f32.const 17)
              (call $color_of (local.get $cell)))
            (local.set $x (i32.add (local.get $x) (i32.const 1)))
            (br $xloop)))
        (local.set $y (i32.add (local.get $y) (i32.const 1)))
        (br $yloop))))

  (func $draw_piece_cells (param $piece i32) (param $rot i32) (param $px i32) (param $py i32)
                          (param $bx f32) (param $by f32) (param $color i32)
    (local $c i32) (local $nx i32) (local $ny i32)
    (local.set $c (i32.const 0))
    (block $done
      (loop $loop
        (br_if $done (i32.ge_u (local.get $c) (i32.const 4)))
        (local.set $nx (i32.add (local.get $px) (call $shape_dx (local.get $piece) (local.get $rot) (local.get $c))))
        (local.set $ny (i32.add (local.get $py) (call $shape_dy (local.get $piece) (local.get $rot) (local.get $c))))
        (if (i32.and
              (i32.and (i32.ge_s (local.get $nx) (i32.const 0)) (i32.lt_s (local.get $nx) (i32.const 10)))
              (i32.and (i32.ge_s (local.get $ny) (i32.const 0)) (i32.lt_s (local.get $ny) (i32.const 20))))
          (then
            (call $fill_rect
              (f32.add (local.get $bx) (f32.mul (f32.convert_i32_s (local.get $nx)) (f32.const 18)))
              (f32.add (local.get $by) (f32.mul (f32.convert_i32_s (local.get $ny)) (f32.const 18)))
              (f32.const 17) (f32.const 17) (local.get $color))))
        (local.set $c (i32.add (local.get $c) (i32.const 1)))
        (br $loop))))

  (func $draw_preview_box (param $piece i32) (param $bx f32) (param $by f32)
    (local $c i32) (local $dx i32) (local $dy i32) (local $color i32)
    (call $fill_rect (local.get $bx) (local.get $by) (f32.const 64) (f32.const 64) (i32.const 0x161b26))
    (if (i32.lt_s (local.get $piece) (i32.const 0)) (then (return)))
    (local.set $color (call $color_of (i32.add (local.get $piece) (i32.const 1))))
    (local.set $c (i32.const 0))
    (block $done
      (loop $loop
        (br_if $done (i32.ge_u (local.get $c) (i32.const 4)))
        (local.set $dx (call $shape_dx (local.get $piece) (i32.const 0) (local.get $c)))
        (local.set $dy (call $shape_dy (local.get $piece) (i32.const 0) (local.get $c)))
        (call $fill_rect
          (f32.add (f32.add (local.get $bx) (f32.const 6)) (f32.mul (f32.convert_i32_s (local.get $dx)) (f32.const 13)))
          (f32.add (f32.add (local.get $by) (f32.const 12)) (f32.mul (f32.convert_i32_s (local.get $dy)) (f32.const 13)))
          (f32.const 12) (f32.const 12) (local.get $color))
        (local.set $c (i32.add (local.get $c) (i32.const 1)))
        (br $loop))))

  (func (export "game_render")
    (local $gy i32) (local $gh f32) (local $pg i32)
    (call $clear (i32.const 0x0b0e14))

    ;; Hold Box (left)
    (call $draw_text (i32.const 2048) (i32.const 4) (f32.const 24) (f32.const 36) (f32.const 12) (i32.const 0x94a3b8))
    (call $draw_preview_box (global.get $hold_piece) (f32.const 12) (f32.const 44))

    ;; Local stats (below Hold)
    (call $draw_text (i32.const 2096) (i32.const 5) (f32.const 14) (f32.const 136) (f32.const 11) (i32.const 0x94a3b8))
    (call $draw_num (global.get $score) (f32.const 14) (f32.const 156) (f32.const 15) (i32.const 0xf8fafc))

    (call $draw_text (i32.const 2104) (i32.const 5) (f32.const 14) (f32.const 186) (f32.const 11) (i32.const 0x94a3b8))
    (call $draw_num (global.get $lines) (f32.const 14) (f32.const 206) (f32.const 15) (i32.const 0xf8fafc))

    (call $draw_text (i32.const 2112) (i32.const 4) (f32.const 14) (f32.const 236) (f32.const 11) (i32.const 0x94a3b8))
    (call $draw_num (global.get $total_sent) (f32.const 14) (f32.const 256) (f32.const 15) (i32.const 0x38bdf8))

    ;; Controls hint
    (call $draw_text (i32.const 2184) (i32.const 9)  (f32.const 12) (f32.const 316) (f32.const 10) (i32.const 0x64748b))
    (call $draw_text (i32.const 2200) (i32.const 10) (f32.const 12) (f32.const 334) (f32.const 10) (i32.const 0x64748b))
    (call $draw_text (i32.const 2216) (i32.const 8)  (f32.const 12) (f32.const 352) (f32.const 10) (i32.const 0x64748b))
    (call $draw_text (i32.const 2232) (i32.const 9)  (f32.const 12) (f32.const 370) (f32.const 10) (i32.const 0x64748b))
    (call $draw_text (i32.const 2248) (i32.const 9)  (f32.const 12) (f32.const 388) (f32.const 10) (i32.const 0x64748b))

    ;; Incoming garbage meter bar
    (call $fill_rect (f32.const 84) (f32.const 44) (f32.const 8) (f32.const 360) (i32.const 0x161b26))
    (local.set $pg (select (i32.const 20) (global.get $pending_garbage) (i32.gt_s (global.get $pending_garbage) (i32.const 20))))
    (if (i32.gt_s (local.get $pg) (i32.const 0))
      (then
        (local.set $gh (f32.mul (f32.convert_i32_s (local.get $pg)) (f32.const 18)))
        (call $fill_rect
          (f32.const 84)
          (f32.sub (f32.const 404) (local.get $gh))
          (f32.const 8)
          (local.get $gh)
          (i32.const 0xef4444))))

    ;; Local Board
    (call $draw_text (i32.const 2064) (i32.const 3) (f32.const 98) (f32.const 32) (f32.const 14) (i32.const 0x38bdf8))
    (call $draw_board (global.get $LOCAL_BOARD) (f32.const 98) (f32.const 44))
    (if (i32.eqz (global.get $my_dead))
      (then
        (local.set $gy (call $ghost_y))
        (if (i32.ne (local.get $gy) (global.get $cur_y))
          (then
            (call $draw_piece_cells
              (global.get $cur_piece) (global.get $cur_rot) (global.get $cur_x) (local.get $gy)
              (f32.const 98) (f32.const 44) (i32.const 0x2a3346))))
        (call $draw_piece_cells
          (global.get $cur_piece) (global.get $cur_rot) (global.get $cur_x) (global.get $cur_y)
          (f32.const 98) (f32.const 44) (call $color_of (i32.add (global.get $cur_piece) (i32.const 1))))))

    ;; Next Box (center)
    (call $draw_text (i32.const 2056) (i32.const 4) (f32.const 298) (f32.const 36) (f32.const 12) (i32.const 0x94a3b8))
    (call $draw_preview_box (global.get $next_piece) (f32.const 286) (f32.const 44))

    ;; Opponent Board (right)
    (if (i32.le_s (global.get $count) (i32.const 1))
      (then
        (call $draw_text (i32.const 2088) (i32.const 4) (f32.const 370) (f32.const 32) (f32.const 14) (i32.const 0x94a3b8))
        (call $draw_board (global.get $OPP_BOARD) (f32.const 370) (f32.const 44)))
      (else
        (call $draw_text (i32.const 2072) (i32.const 8) (f32.const 370) (f32.const 32) (f32.const 14) (i32.const 0xf472b6))
        (call $draw_board (global.get $OPP_BOARD) (f32.const 370) (f32.const 44))
        (if (i32.eqz (global.get $opp_connected))
          (then
            (call $draw_text (i32.const 2264) (i32.const 10) (f32.const 406) (f32.const 224) (f32.const 14) (i32.const 0x94a3b8))))
        ;; Opponent stats (far right)
        (call $draw_text (i32.const 2096) (i32.const 5) (f32.const 560) (f32.const 64) (f32.const 11) (i32.const 0x94a3b8))
        (call $draw_num (global.get $opp_score) (f32.const 560) (f32.const 84) (f32.const 14) (i32.const 0xf8fafc))

        (call $draw_text (i32.const 2104) (i32.const 5) (f32.const 560) (f32.const 114) (f32.const 11) (i32.const 0x94a3b8))
        (call $draw_num (global.get $opp_lines) (f32.const 560) (f32.const 134) (f32.const 14) (i32.const 0xf8fafc))

        (call $draw_text (i32.const 2112) (i32.const 4) (f32.const 560) (f32.const 164) (f32.const 11) (i32.const 0x94a3b8))
        (call $draw_num (global.get $opp_sent) (f32.const 560) (f32.const 184) (f32.const 14) (i32.const 0xf472b6))))

    ;; Match Result Overlays
    (if (i32.le_s (global.get $count) (i32.const 1))
      (then
        (if (i32.ne (global.get $my_dead) (i32.const 0))
          (then
            (call $fill_rect (f32.const 110) (f32.const 180) (f32.const 156) (f32.const 64) (i32.const 0x0b0e14))
            (call $draw_text (i32.const 2152) (i32.const 9) (f32.const 130) (f32.const 208) (f32.const 18) (i32.const 0xef4444))
            (call $draw_text (i32.const 2168) (i32.const 12) (f32.const 126) (f32.const 230) (f32.const 12) (i32.const 0xf8fafc)))))
      (else
        (if (i32.ne (global.get $my_dead) (i32.const 0))
          (then
            (call $fill_rect (f32.const 110) (f32.const 190) (f32.const 156) (f32.const 44) (i32.const 0x0b0e14))
            (call $draw_text (i32.const 2136) (i32.const 9) (f32.const 130) (f32.const 218) (f32.const 18) (i32.const 0xef4444)))
          (else
            (if (i32.ne (global.get $opp_dead) (i32.const 0))
              (then
                (call $fill_rect (f32.const 110) (f32.const 190) (f32.const 156) (f32.const 44) (i32.const 0x0b0e14))
                (call $draw_text (i32.const 2120) (i32.const 8) (f32.const 134) (f32.const 218) (f32.const 18) (i32.const 0x22c55e)))))))))

  (func (export "net_buffer_ptr") (result i32) (global.get $INBOX))
  (func (export "net_buffer_size") (result i32) (global.get $INBOX_SIZE))
)
