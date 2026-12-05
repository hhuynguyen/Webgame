// Headless rule & multiplayer tests for catte/game.wasm.
// Run: node catte/test.mjs (from games/) after `node build.mjs`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const wasmModule = new WebAssembly.Module(fs.readFileSync(path.join(DIR, 'game.wasm')));

// Card id = rank * 4 + suit. Ranks: 0 = 2 .. 12 = A. Suits: 0 ♠, 1 ♣, 2 ♦, 3 ♥.
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const SUITS = { s: 0, c: 1, d: 2, h: 3 };
const card = (name) => {
  const r = RANKS.indexOf(name.slice(0, -1));
  assert.ok(r >= 0 && name.slice(-1) in SUITS, `bad card ${name}`);
  return r * 4 + SUITS[name.slice(-1)];
};
const cards = (s) => s.split(' ').map(card);
const NO = 255;
const FOLD_MARK = 254;

const PH = { SHUFFLE: 0, PLAY: 1, REVEAL: 2, OVER: 3 };
const WIN = { NONE: 0, NORMAL: 1, TUNG: 2, TRANG: 3 };
const TRANG = { NONE: 0, NHO: 1, DONG_HOA: 2, TU_QUY: 3 };
const MSG = { HELLO: 1, PLAY: 2, FOLD: 3, REMATCH: 4, STATE: 10 };
const FL = { TON: 1, CHET: 2, ACTED: 4, FOLDED: 8 };
const STATE_LEN = 160;
const OFF = { MY_LEN: 24, MY_HAND: 25, HIGH_CARD: 8, TRICK: 49, REVEAL: 115, UP_HIST: 121, TRANG_HAND: 151 };

class Peer {
  constructor(index, bus, seed) {
    this.index = index;
    this.sounds = [];
    let rng = seed >>> 0 || 1;
    const noop = () => {};
    const env = {
      clear: noop, fill_rect: noop, fill_round_rect: noop, stroke_round_rect: noop,
      fill_ellipse: noop, stroke_ellipse: noop, draw_text: noop, set_alpha: noop, set_glow: noop,
      set_text_align: noop, set_font: noop, set_text_max_width: noop, set_origin: noop,
      draw_image: noop, draw_image_rot: noop, net_send: noop, log: noop, now_ms: () => 0,
      play_sound: (id) => this.sounds.push(id),
      rand_u32: () => {
        rng ^= rng << 13;
        rng >>>= 0;
        rng ^= rng >>> 17;
        rng ^= rng << 5;
        rng >>>= 0;
        return rng | 0;
      },
      net_send_reliable: (to, ptr, len) => bus(index, to, new Uint8Array(this.e.memory.buffer, ptr, len).slice()),
      abort: (m, f, line) => {
        throw new Error(`wasm abort in peer ${index} at line ${line}`);
      },
    };
    this.e = new WebAssembly.Instance(wasmModule, { env }).exports;
  }

  write(bytes) {
    new Uint8Array(this.e.memory.buffer, this.e.net_buffer_ptr(), bytes.length).set(bytes);
  }

  deliver(from, bytes) {
    this.write(bytes);
    this.e.game_on_message(from, bytes.length);
  }

  hand() {
    const out = [];
    for (let i = 0; i < this.e.debug_hand_len(); i++) out.push(this.e.debug_my_card(i));
    return out;
  }

  /** Mouse click at canvas (x, y): press for one frame, release the next. */
  click(x, y) {
    this.e.game_pointer(x, y, 1);
    this.e.game_pointer(x, y, 0);
  }

  key(mask) {
    this.e.game_input(mask);
    this.e.game_input(0);
  }
}

/**
 * `count` players wired like the real client (GameArena): a message to your own index is
 * dropped, `-1` goes to everyone else. Every message is logged for the hidden-info checks.
 */
class Table {
  constructor(count, { seed = 99, fast = true } = {}) {
    this.queue = [];
    this.log = [];
    this.players = Math.max(1, count);
    const bus = (from, to, bytes) => {
      this.log.push({ from, to, bytes });
      if (to === from) return; // the host never loops a message back to its sender
      this.queue.push({ from, to, bytes });
    };
    this.peers = Array.from({ length: this.players }, (_, i) => new Peer(i, bus, seed + i * 7919));
    this.peers.forEach((p, i) => p.e.game_init(i, count, 7));
    if (fast) this.dealer.debug_set_fast(true);
    this.pump();
  }

  get dealer() {
    return this.peers[0].e;
  }

  view(i) {
    return this.peers[i].e;
  }

  pump() {
    let guard = 0;
    while (this.queue.length) {
      assert.ok(guard++ < 20000, 'message storm');
      const { from, to, bytes } = this.queue.shift();
      const targets = to === -1 ? this.peers.map((_, i) => i).filter((i) => i !== from) : [to];
      for (const t of targets) if (this.peers[t]) this.peers[t].deliver(from, bytes);
    }
  }

  tick(ms, step = 50) {
    for (let t = 0; t < ms; t += step) {
      for (const p of this.peers) {
        p.e.game_update(Math.min(step, ms - t));
        p.e.game_render();
      }
      this.pump();
    }
  }

  /** Rigs every seat's 6 cards (during the shuffle), then ends the shuffle. */
  rig(hands) {
    hands.forEach((h, seat) => {
      const ids = typeof h === 'string' ? cards(h) : h;
      this.peers[0].write(ids);
      this.dealer.debug_set_hand(seat, ids.length);
    });
    this.pump();
    this.dealer.debug_skip_shuffle();
    this.pump();
  }

  /** Raw intent from `seat`, as it arrives at the dealer. */
  send(seat, type, c) {
    const bytes = c === undefined ? new Uint8Array([type]) : new Uint8Array([type, c]);
    if (seat === 0) {
      // Seat 0 is the dealer: a raw message from itself is ignored (it uses the local bus).
      this.peers[0].deliver(0, bytes);
    } else {
      this.peers[0].deliver(seat, bytes);
    }
    this.pump();
  }

  /** Plays through the UI of `seat`: select, press the Đánh bài button. */
  play(seat, name) {
    const p = this.view(seat);
    assert.ok(p.debug_select(card(name)), `seat ${seat} holds ${name}`);
    p.debug_play_button();
    this.pump();
  }

  fold(seat, name) {
    const p = this.view(seat);
    assert.ok(p.debug_select(card(name)), `seat ${seat} holds ${name}`);
    p.debug_fold_button();
    this.pump();
  }

  /** Every MSG_STATE the dealer sent over the network. */
  states() {
    return this.log.filter((m) => m.from === 0 && m.bytes[0] === MSG.STATE);
  }
}

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ok  ${name}`);
  } catch (err) {
    console.error(`FAIL  ${name}`);
    throw err;
  }
}

const solo = new Table(1);
const e = solo.dealer;

function trang(list) {
  const ids = typeof list === 'string' ? cards(list) : list;
  solo.peers[0].write(ids);
  return { kind: e.debug_trang_kind(ids.length), score: e.debug_trang_score(ids.length) };
}

console.log('catte');

test('card order: 2 < 3 < ... < K < A', () => {
  for (let r = 0; r < 12; r++) {
    assert.ok(e.debug_rank(card(`${RANKS[r + 1]}h`)) > e.debug_rank(card(`${RANKS[r]}h`)));
  }
  assert.equal(e.debug_rank(card('As')), 12);
  assert.equal(e.debug_rank(card('2s')), 0);
});

test('beating needs the same suit and a higher card', () => {
  assert.ok(e.debug_beats(card('3s'), card('2s')));
  assert.ok(e.debug_beats(card('As'), card('Ks')));
  assert.ok(!e.debug_beats(card('Ks'), card('As')), 'lower card');
  assert.ok(!e.debug_beats(card('Ah'), card('2s')), 'other suit, even an Át');
  assert.ok(!e.debug_beats(card('7d'), card('7d')), 'equal card');
  assert.ok(e.debug_beats(card('2c'), NO), 'any card leads an empty trick');
});

test('Thắng Trắng: tứ quý, 6 lá đồng chất, 6 lá < 6', () => {
  assert.equal(trang('7s 7c 7d 7h Ks 2d').kind, TRANG.TU_QUY);
  assert.equal(trang('2h 5h 9h Jh Kh Ah').kind, TRANG.DONG_HOA);
  assert.equal(trang('2s 3c 4d 5h 2c 5s').kind, TRANG.NHO);
  assert.equal(trang('2s 3c 4d 5h 2c 6s').kind, TRANG.NONE, 'a 6 is not small');
  assert.equal(trang('2s 3s 4s 5s 6s 7c').kind, TRANG.NONE);
  // A hand can be both small and of one suit... and 4 small of a kind: highest kind wins.
  assert.equal(trang('2s 2c 2d 2h 3s 4s').kind, TRANG.TU_QUY);
});

test('Thắng Trắng priority and tie-breaks', () => {
  const quad = trang('3s 3c 3d 3h 9s 2d').score;
  const quadHigh = trang('Ks Kc Kd Kh 9s 2d').score;
  const flushHigh = trang('2h 5h 9h Jh Kh Ah').score;
  const flushLow = trang('2c 5c 9c Jc Kc Qc').score;
  const smallLow = trang('2s 2c 3d 3h 4s 2d').score;
  const smallHigh = trang('5s 5c 4d 4h 3s 5d').score;
  assert.ok(quad > flushHigh && flushHigh > smallLow, 'tứ quý > đồng chất > nhỏ');
  assert.ok(quadHigh > quad, 'higher tứ quý wins');
  assert.ok(flushHigh > flushLow, 'đồng chất: higher top card wins');
  assert.ok(smallLow > smallHigh, 'nhỏ: lower total wins');
});

test('Thắng Trắng after the deal: best kind wins, x2 from everyone', () => {
  const t = new Table(4);
  t.rig([
    '2h 5h 9h Jh Kh Ah', // đồng chất
    '7s 7c 7d 7h Ks 2d', // tứ quý: higher priority
    '2s 3c 4d 5c 3s 4c', // nhỏ
    '8s 9s 10c Jd Qs As',
  ]);
  for (const i of [0, 1, 2, 3]) {
    assert.equal(t.view(i).debug_phase(), PH.OVER);
    assert.equal(t.view(i).debug_winner(), 1);
    assert.equal(t.view(i).debug_win_kind(), WIN.TRANG);
    assert.equal(t.view(i).debug_trang(), TRANG.TU_QUY);
  }
  assert.deepEqual([0, 1, 2, 3].map((s) => t.view(2).debug_score(s)), [-20, 60, -20, -20]);
});

test('leader may not fold; plays must be same suit and higher; turn and ownership enforced', () => {
  const t = new Table(3);
  t.rig(['9s 2c 3c 4c 5d Kd', 'Js 6s 3h 9d 6c 7d', 'Qh 8h 10s 4d 6d Jc']);
  const d = t.dealer;
  assert.equal(d.debug_phase(), PH.PLAY);
  assert.equal(d.debug_round(), 1);
  assert.equal(d.debug_turn(), 0);
  // Leader tries to fold: refused by the UI and by the dealer.
  assert.ok(t.view(0).debug_select(card('2c')));
  t.view(0).debug_fold_button();
  t.pump();
  t.send(1, MSG.FOLD, card('3h')); // and not your turn
  assert.equal(d.debug_turn(), 0);
  assert.equal(d.debug_count(0), 6);
  t.play(0, '9s');
  assert.equal(t.view(2).debug_high_card(), card('9s'));
  assert.equal(t.view(2).debug_turn(), 1);
  // Seat 1: lower same suit, other suit, a card it does not own, wrong length: all refused.
  t.send(1, MSG.PLAY, card('6s'));
  t.send(1, MSG.PLAY, card('9d'));
  t.send(1, MSG.PLAY, card('As'));
  t.peers[0].deliver(1, new Uint8Array([MSG.PLAY, card('Js'), 0]));
  t.peers[0].deliver(1, new Uint8Array([MSG.PLAY]));
  t.send(2, MSG.PLAY, card('10s')); // out of turn
  assert.equal(d.debug_turn(), 1);
  assert.equal(d.debug_count(1), 6);
  assert.equal(d.debug_count(2), 6);
  t.play(1, 'Js');
  assert.equal(t.view(0).debug_high_seat(), 1);
  // Seat 2 folds a hidden card: allowed even though it could beat.
  t.fold(2, '10s');
  assert.equal(t.view(0).debug_flags(2) & FL.TON, 0);
  assert.equal(t.view(0).debug_round(), 2);
  assert.equal(t.view(0).debug_turn(), 1, 'Tồn winner leads the next round');
  assert.ok(t.view(0).debug_flags(1) & FL.TON);
  assert.equal(t.view(0).debug_up_hist(2, 0), FOLD_MARK);
  assert.equal(t.view(0).debug_up_hist(1, 0), card('Js'));
});

test('4 rounds of Đánh Tồn: only one seat has Tồn -> Thắng Tùng, Chết Tùng x2 + Át fine', () => {
  const t = new Table(4);
  t.rig(['As Ks Qs Js 3h 4h', '2s 3s 4s Ad 5c 6c', '2d 3d 4d 5d 7c 8c', '2c 3c 4c 9h 10h Jh']);
  const folds = [
    ['2s', '2d', '2c'],
    ['3s', '3d', '3c'],
    ['4s', '4d', '4c'],
    ['Ad', '5d', '9h'], // seat 1 throws its Át face down: still fined
  ];
  ['As', 'Ks', 'Qs', 'Js'].forEach((lead, r) => {
    assert.equal(t.view(1).debug_round(), r + 1);
    t.play(0, lead);
    for (let s = 1; s <= 3; s++) t.fold(s, folds[r][s - 1]);
  });
  for (const i of [0, 1, 2, 3]) {
    const v = t.view(i);
    assert.equal(v.debug_phase(), PH.OVER);
    assert.equal(v.debug_winner(), 0);
    assert.equal(v.debug_win_kind(), WIN.TUNG);
    for (const s of [1, 2, 3]) assert.ok(v.debug_flags(s) & FL.CHET, `seat ${s} Chết Tùng`);
  }
  assert.equal(t.view(2).debug_ace_pen(1), 1);
  assert.deepEqual([0, 1, 2, 3].map((s) => t.view(3).debug_delta(s)), [65, -25, -20, -20]);
});

/** Scenario with Chết Tùng for seat 3, Chưng in round 5 and the round-6 reveal. */
function chungGame(s1Last) {
  const t = new Table(4);
  const hands = ['Ah 2c 3c 4c 5d Qs', `2h 6c Ks 9d 3s ${s1Last}`, '8h 5c 6h Jd 10s 4s', '2d 3d 4d 7c 8c 9c'];
  t.rig(hands);
  t.log.length = 0; // states from before the rig carried the random deal
  const folded = [];
  const F = (s, c) => {
    folded.push(card(c));
    t.fold(s, c);
  };
  // R1: seat 0 leads Ah.
  t.play(0, 'Ah'); F(1, '2h'); F(2, '8h'); F(3, '2d');
  // R2: 2c, seat 1 beats with 6c.
  t.play(0, '2c'); t.play(1, '6c'); F(2, '5c'); F(3, '3d');
  assert.equal(t.view(0).debug_leader(), 1);
  // R3: seat 1 leads Ks.
  t.play(1, 'Ks'); F(2, '6h'); F(3, '4d'); F(0, '3c');
  // R4: seat 1 leads 9d, seat 2 beats with Jd.
  t.play(1, '9d'); t.play(2, 'Jd'); F(3, '7c'); F(0, '4c');
  return { t, hands, folded };
}

test('Chết Tùng after round 4, Chưng in round 5, Lật bài in round 6 (same suit higher wins)', () => {
  const { t, folded } = chungGame('7d');
  const v = t.view(1);
  assert.equal(v.debug_round(), 5);
  assert.ok(v.debug_flags(3) & FL.CHET, 'seat 3 has no Tồn');
  for (const s of [0, 1, 2]) assert.equal(v.debug_flags(s) & FL.CHET, 0);
  assert.equal(v.debug_turn(), 2, 'round-4 winner leads the Chưng');
  t.send(3, MSG.FOLD, card('8c')); // Chết Tùng seats sit out
  assert.equal(t.dealer.debug_count(3), 2);
  t.play(2, '10s');
  assert.equal(t.view(0).debug_turn(), 0, 'seat 3 is skipped');
  t.play(0, 'Qs');
  folded.push(card('3s'));
  t.fold(1, '3s');
  // Round 6: seat 0 (Chưng winner) turns 5d; seat 1 has 7d -> seat 1 wins.
  for (const i of [0, 1, 2, 3]) {
    const p = t.view(i);
    assert.equal(p.debug_phase(), PH.OVER);
    assert.equal(p.debug_round(), 6);
    assert.equal(p.debug_leader(), 0);
    assert.equal(p.debug_winner(), 1);
    assert.equal(p.debug_win_kind(), WIN.NORMAL);
    assert.equal(p.debug_reveal(0), card('5d'));
    assert.equal(p.debug_reveal(1), card('7d'));
    assert.equal(p.debug_reveal(2), card('4s'));
    assert.equal(p.debug_reveal(3), NO, 'Chết Tùng cards stay hidden');
  }
  assert.deepEqual([0, 1, 2, 3].map((s) => t.view(0).debug_delta(s)), [-10, 40, -10, -20]);
  assert.equal([0, 1, 2, 3].reduce((a, s) => a + t.view(2).debug_score(s), 0), 0);
});

test('Lật bài: nobody beats the leader\'s suit -> Chưng winner wins; next game led by the winner', () => {
  const { t } = chungGame('7h');
  t.play(2, '10s');
  t.play(0, 'Qs');
  t.fold(1, '3s');
  assert.equal(t.view(3).debug_winner(), 0);
  assert.deepEqual([0, 1, 2, 3].map((s) => t.view(3).debug_delta(s)), [40, -10, -10, -20]);
  // Rematch from a remote seat, through its UI (Space on the result screen).
  t.peers[2].key(16);
  t.pump();
  assert.equal(t.view(2).debug_phase(), PH.SHUFFLE);
  t.dealer.debug_skip_shuffle();
  t.pump();
  assert.equal(t.view(1).debug_turn(), 0, 'last winner leads');
});

test('hidden information: MSG_STATE carries only the receiver\'s hand, never a folded card', () => {
  const { t, hands, folded } = chungGame('7d');
  t.play(2, '10s');
  t.play(0, 'Qs');
  t.fold(1, '3s');
  const handSets = hands.map((h) => new Set(cards(h)));
  const states = t.states();
  assert.ok(states.length > 40);
  for (const { to, bytes } of states) {
    assert.ok(to >= 1 && to <= 3, 'seat 0 gets its state through the local bus, not the network');
    assert.equal(bytes.length, STATE_LEN);
    const myLen = bytes[OFF.MY_LEN];
    for (let i = 0; i < myLen; i++) {
      assert.ok(handSets[to].has(bytes[OFF.MY_HAND + i]), `state for ${to} holds only its own cards`);
    }
    for (let i = myLen; i < 6; i++) assert.equal(bytes[OFF.MY_HAND + i], 0);
    const shown = [
      bytes[OFF.HIGH_CARD],
      ...bytes.slice(OFF.TRICK, OFF.TRICK + 6),
      ...bytes.slice(OFF.REVEAL, OFF.REVEAL + 6),
      ...bytes.slice(OFF.UP_HIST, OFF.UP_HIST + 30),
      ...bytes.slice(OFF.TRANG_HAND, OFF.TRANG_HAND + 6),
    ];
    for (const c of folded) assert.ok(!shown.includes(c), `folded card ${c} leaked to seat ${to}`);
  }
  // Seat 3 died holding 8c 9c: never shown to anyone.
  for (const { bytes } of states) {
    const pub = [...bytes.slice(OFF.TRICK, OFF.TRICK + 6), ...bytes.slice(OFF.REVEAL, OFF.REVEAL + 6)];
    assert.ok(!pub.includes(card('8c')) && !pub.includes(card('9c')));
  }
});

test('seat 0 plays through the UI pointer (loopback); bots answer', () => {
  const t = new Table(1, { fast: false });
  t.tick(3000);
  const p = t.peers[0];
  assert.equal(p.e.debug_phase(), PH.PLAY);
  assert.equal(p.e.debug_seat_count(), 4);
  assert.equal(p.e.debug_turn(), 0);
  const first = p.hand()[2];
  p.click(p.e.debug_card_x(2), p.e.debug_card_y(2));
  p.click(p.e.debug_button_x(0), p.e.debug_button_y(0));
  assert.equal(p.e.debug_hand_len(), 5);
  assert.equal(p.e.debug_high_card(), first);
  assert.equal(p.e.debug_turn(), 1);
  t.tick(4500);
  assert.equal(p.e.debug_round(), 2, 'three bots acted, Tồn resolved');
  assert.equal(t.states().length, 0, 'solo play sends nothing over the network');
});

test('turn timeout: leader auto-leads its lowest card, a follower auto-folds', () => {
  const t = new Table(2, { fast: false });
  t.rig(['9s 2c 3c 4c 5d Kd', 'Js 6s 3h 9d 6c 7d']);
  assert.equal(t.view(1).debug_timer(), 20);
  t.tick(19000);
  assert.equal(t.dealer.debug_count(0), 6);
  t.tick(1100);
  assert.equal(t.dealer.debug_count(0), 5, 'leader timed out');
  assert.equal(t.view(1).debug_high_card(), card('2c'), 'lowest card led face up');
  t.tick(20100);
  assert.equal(t.view(0).debug_up_hist(1, 0), FOLD_MARK, 'follower folded');
  assert.equal(t.view(0).debug_count(1), 5);
});

test('late joiner repeats HELLO until the dealer answers', () => {
  const queue = [];
  const peers = [];
  const bus = (from, to, bytes) => {
    if (to !== from) queue.push({ from, to, bytes });
  };
  peers.push(new Peer(0, bus, 1));
  peers[0].e.game_init(0, 2, 7);
  peers.push(new Peer(1, bus, 2));
  queue.length = 0; // the first HELLO is lost before the dealer could read it
  peers[1].e.game_init(1, 2, 7);
  queue.length = 0;
  assert.ok(!peers[1].e.debug_has_state());
  for (let i = 0; i < 20; i++) {
    peers.forEach((p) => p.e.game_update(50));
    while (queue.length) {
      const { from, to, bytes } = queue.shift();
      peers[to].deliver(from, bytes);
    }
  }
  assert.ok(peers[1].e.debug_has_state());
  assert.equal(peers[1].e.debug_hand_len(), 6);
});

/** A peer acts from its own view only: lead the first card, beat when possible, else fold. */
function actFromView(t, seat, rng, useMouse) {
  const v = t.view(seat);
  const hand = t.peers[seat].hand();
  if (!hand.length) return;
  const high = v.debug_high_card();
  let idx = 0;
  let up = true;
  if (high !== NO) {
    const beaters = hand.map((c, i) => [c, i]).filter(([c]) => v.debug_beats(c, high));
    if (beaters.length && rng() < 0.6) idx = beaters[Math.floor(rng() * beaters.length)][1];
    else {
      idx = Math.floor(rng() * hand.length);
      up = false;
    }
  } else {
    idx = Math.floor(rng() * hand.length);
  }
  if (useMouse) {
    const p = t.peers[seat];
    p.click(v.debug_card_x(idx), v.debug_card_y(idx));
    p.click(v.debug_button_x(up ? 0 : 1), v.debug_button_y(up ? 0 : 1));
  } else {
    assert.ok(v.debug_select(hand[idx]));
    if (up) v.debug_play_button();
    else v.debug_fold_button();
  }
  t.pump();
}

function soak(count, games, seed) {
  const t = new Table(count, { seed, fast: false });
  let r = seed;
  const rng = () => ((r = (r * 1103515245 + 12345) >>> 0) / 4294967296);
  let finished = 0;
  let steps = 0;
  let lastGame = -1;
  const kinds = [0, 0, 0, 0];
  while (finished < games) {
    assert.ok(steps++ < 200000, 'soak stalled');
    t.tick(50);
    const d = t.view(0);
    const phase = d.debug_phase();
    if (phase === PH.OVER) {
      if (lastGame !== finished) {
        lastGame = finished;
        kinds[d.debug_win_kind()]++;
        const seats = d.debug_seat_count();
        let deltaSum = 0;
        let scoreSum = 0;
        for (let s = 0; s < seats; s++) {
          deltaSum += d.debug_delta(s);
          scoreSum += d.debug_score(s);
        }
        assert.equal(deltaSum, 0, 'deltas balance');
        assert.equal(scoreSum, 0, 'scores balance');
        for (let i = 1; i < t.players; i++) assert.equal(t.view(i).debug_score(1), d.debug_score(1));
      }
      if (rng() < 0.3) {
        // Somebody presses "Chơi ván mới".
        const who = Math.floor(rng() * t.players);
        const p = t.peers[who];
        p.click(p.e.debug_button_x(2), p.e.debug_button_y(2));
        t.pump();
        if (t.view(0).debug_phase() === PH.SHUFFLE) finished++;
      }
      continue;
    }
    if (phase !== PH.PLAY) continue;
    const turn = d.debug_turn();
    if (turn >= t.players) continue; // bot
    if (rng() < 0.02) continue; // sometimes let the timer run
    if (t.view(turn).debug_turn() !== turn) continue;
    actFromView(t, turn, rng, rng() < 0.5);
  }
  assert.ok(kinds[WIN.NORMAL] > 0, `games reached the round-6 reveal (${kinds})`);
  t.kinds = kinds;
  return t;
}

test('soak: solo vs 3 bots, 25 games through the UI, render every frame', () => {
  const t = soak(1, 25, 4242);
  console.log(`      win kinds [-, thường, tùng, trắng]: ${t.kinds}`);
  assert.ok(t.peers[0].sounds.length > 0);
});

for (const n of [2, 4, 5, 6]) {
  test(`soak: ${n} players over the P2P bus, 12 games`, () => {
    const t = soak(n, 12, 1000 + n);
    console.log(`      win kinds [-, thường, tùng, trắng]: ${t.kinds}`);
  });
}

console.log(`catte: ${passed} tests passed`);
