// Headless rule & multiplayer tests for tien-len-mien-nam/game.wasm.
// Run: node tien-len-mien-nam/test.mjs (from games/) after `node build.mjs`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const wasmModule = new WebAssembly.Module(fs.readFileSync(path.join(DIR, 'game.wasm')));

// Card id = rank * 4 + suit. Ranks: 0=3 .. 8=J, 9=Q, 10=K, 11=A, 12=2. Suits: 0=♠ 1=♣ 2=♦ 3=♥.
const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
const SUITS = { s: 0, c: 1, d: 2, h: 3 };
/** card('3s'), card('10h'), card('2d') */
const card = (name) => RANKS.indexOf(name.slice(0, -1)) * 4 + SUITS[name.slice(-1)];
const cards = (s) => s.split(' ').map(card);

const COMBO = { INVALID: 0, SINGLE: 1, PAIR: 2, TRIPLE: 3, STRAIGHT: 4, FOUR: 5, CONSEC_PAIRS: 6 };
const PH = { SHUFFLE: 0, PLAYING: 1, ROUND_OVER: 2 };
const TOI = { NONE: 0, SANH_RONG: 1, TU_QUY_2: 2, FIVE_PAIRS: 3, SIX_PAIRS: 4, TU_QUY_3: 5 };
const MSG = { HELLO: 1, PLAY: 2, PASS: 3, REMATCH: 4 };
const KEY = { SPACE: 16, PASS: 32, HINT: 64, CLEAR: 128 };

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

  key(mask) {
    this.e.game_input(mask);
    this.e.game_input(0);
  }
}

/**
 * `count` players wired like the real client: a message to your own index is dropped
 * (GameArena skips the local peer), `-1` goes to everyone else.
 */
class Table {
  constructor(count, seed = 99) {
    this.queue = [];
    this.players = Math.max(1, count);
    const bus = (from, to, bytes) => {
      if (to === from) return; // the host never loops a message back to its sender
      this.queue.push({ from, to, bytes });
    };
    this.peers = Array.from({ length: this.players }, (_, i) => new Peer(i, bus, seed + i * 7919));
    this.peers.forEach((p, i) => p.e.game_init(i, count, 7));
    this.pump();
  }

  get dealer() {
    return this.peers[0].e;
  }

  pump() {
    let guard = 0;
    while (this.queue.length) {
      assert.ok(guard++ < 10000, 'message storm');
      const { from, to, bytes } = this.queue.shift();
      const targets = to === -1 ? this.peers.map((_, i) => i).filter((i) => i !== from) : [to];
      for (const t of targets) this.peers[t].deliver(from, bytes);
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

  skipShuffle() {
    this.dealer.debug_skip_shuffle();
    this.pump();
  }

  /** Rigs seat hands (dealer side) and gives `lead` a free lead. */
  rig(hands, lead = 0, mustCard = -1) {
    hands.forEach((h, seat) => {
      const ids = typeof h === 'string' ? cards(h) : h;
      this.peers[0].write(ids);
      this.dealer.debug_set_hand(seat, ids.length);
    });
    this.dealer.debug_set_turn(lead, mustCard);
    this.pump();
  }

  /** Raw intent from `seat`, as it arrives at the dealer. */
  send(seat, type, list = []) {
    const bytes = type === MSG.PLAY ? new Uint8Array([type, list.length, ...list]) : new Uint8Array([type]);
    this.peers[0].deliver(seat, bytes);
    this.pump();
  }

  /** Plays through the UI of `seat`: select the cards, press the Đánh bài button. */
  play(seat, list) {
    const ids = typeof list === 'string' ? cards(list) : list;
    const p = this.peers[seat].e;
    for (const c of ids) assert.ok(p.debug_select(c), `seat ${seat} holds ${c}`);
    p.debug_play_button();
    this.pump();
  }

  pass(seat) {
    this.peers[seat].e.debug_pass_button();
    this.pump();
  }

  get turn() {
    return this.dealer.debug_turn();
  }
  get phase() {
    return this.dealer.debug_phase();
  }
  count(seat) {
    return this.dealer.debug_count(seat);
  }
  score(seat) {
    return this.dealer.debug_score(seat);
  }
}

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

// ---------- Pure rules ----------

const rules = new Table(2);
const ev = (s) => {
  const ids = typeof s === 'string' ? cards(s) : s;
  rules.peers[0].write(ids);
  return rules.dealer.debug_eval(ids.length);
};
const high = () => rules.dealer.debug_eval_high();
const len = () => rules.dealer.debug_eval_len();
/** Can play `next` on top of `prev`? */
const beats = (prev, next) => {
  const pt = ev(prev);
  const pl = len();
  const ph = high();
  const nt = ev(next);
  return rules.dealer.debug_can_beat(pt, pl, ph, nt, len(), high()) === 1;
};
const chop = (prev, next) => {
  const pt = ev(prev);
  const pl = len();
  const ph = high();
  const nt = ev(next);
  return { chop: rules.dealer.debug_is_chop(pt, pl, ph, nt, len()) === 1, points: rules.dealer.debug_chop_points(pt, pl, ph) };
};

test('card order: ranks 3 < 4 < … < A < 2, suits ♠ < ♣ < ♦ < ♥', () => {
  const order = [];
  for (const r of RANKS) for (const s of 'scdh') order.push(`${r}${s}`);
  for (let i = 1; i < order.length; i++) {
    assert.ok(beats(order[i - 1], order[i]), `${order[i]} beats ${order[i - 1]}`);
    assert.ok(!beats(order[i], order[i - 1]), `${order[i - 1]} does not beat ${order[i]}`);
  }
  assert.ok(beats('As', '2s'), '2 is the highest rank');
  assert.ok(!beats('2s', 'Ah'));
});

test('valid sets: single, pair, triple, straight, four, consecutive pairs', () => {
  assert.equal(ev('3s'), COMBO.SINGLE);
  assert.equal(ev('5s 5h'), COMBO.PAIR);
  assert.equal(ev('2s 2h'), COMBO.PAIR);
  assert.equal(ev('9s 9c 9d'), COMBO.TRIPLE);
  assert.equal(ev('3s 4d 5c'), COMBO.STRAIGHT);
  assert.equal(ev('Jh Qs Kd As'), COMBO.STRAIGHT);
  assert.equal(ev('3s 4s 5s 6s 7s 8s 9s 10s Js Qs Ks As'), COMBO.STRAIGHT, 'dragon straight 3→A');
  assert.equal(ev('7s 7c 7d 7h'), COMBO.FOUR);
  assert.equal(ev('3s 3c 4d 4h 5s 5c'), COMBO.CONSEC_PAIRS);
  assert.equal(ev('8s 8c 9d 9h 10s 10c Jd Jh'), COMBO.CONSEC_PAIRS);
  assert.equal(ev('Qs Qc Ks Kh As Ah'), COMBO.CONSEC_PAIRS, 'Q-K-A pairs');
  assert.equal(ev('5h 3s 4c'), COMBO.STRAIGHT, 'order of selection does not matter');
});

test('invalid sets: no 2 in straights or pairs runs, no gaps, no mixes', () => {
  assert.equal(ev('Ks As 2s'), COMBO.INVALID, 'K-A-2 is not a straight');
  assert.equal(ev('As 2s 3s'), COMBO.INVALID, 'straights do not wrap');
  assert.equal(ev('3s 4s'), COMBO.INVALID, 'two-card run');
  assert.equal(ev('3s 4s 6s'), COMBO.INVALID, 'gap');
  assert.equal(ev('3s 3c 4s'), COMBO.INVALID);
  assert.equal(ev('3s 3c 4s 4c'), COMBO.INVALID, 'only 2 pairs');
  assert.equal(ev('3s 3c 4s 4c 6s 6c'), COMBO.INVALID, 'pairs with a gap');
  assert.equal(ev('Ks Kc As Ac 2s 2c'), COMBO.INVALID, 'consecutive pairs cannot hold 2');
  assert.equal(ev('3s 3c 3d 4s 4c'), COMBO.INVALID, 'full house is not a set');
  assert.equal(ev('3s 3s'), COMBO.INVALID, 'duplicate card');
  assert.equal(ev('7s 7c 7d 7h 8s'), COMBO.INVALID);
});

test('beating: same type and size, compared by the highest card', () => {
  assert.ok(beats('5c 5d', '5s 5h'), 'pair with ♥ beats pair with ♦');
  assert.ok(!beats('5s 5h', '5c 5d'));
  assert.ok(beats('9s 9c 9d', '10s 10c 10d'));
  assert.ok(beats('3s 4s 5h', '3c 4c 5s') === false, '5♠ top < 5♥ top');
  assert.ok(beats('3s 4s 5s', '3c 4c 5h'));
  assert.ok(beats('3s 4s 5s', '4c 5c 6s'));
  assert.ok(!beats('3s 4s 5s', '4c 5c 6s 7s'), 'straights must have the same length');
  assert.ok(!beats('5s 5h', '6s'), 'different type');
  assert.ok(!beats('9s', '9c 9d'));
  assert.ok(beats('3s 3c 4s 4c 5s 5c', '3d 3h 4d 4h 5d 5h'), 'higher 3 đôi thông');
  assert.ok(beats('7s 7c 7d 7h', '8s 8c 8d 8h'), 'higher tứ quý');
});

test('chặt: 3 đôi thông chặt one heo, not đôi heo', () => {
  assert.ok(beats('2s', '3s 3c 4s 4c 5s 5c'));
  assert.ok(beats('2h', '3s 3c 4s 4c 5s 5c'));
  assert.ok(!beats('2s 2h', '3s 3c 4s 4c 5s 5c'));
  assert.ok(!beats('Ah', '3s 3c 4s 4c 5s 5c'), 'only heo can be chopped');
  assert.ok(!beats('9s 9c', '3s 3c 4s 4c 5s 5c'));
});

test('chặt: tứ quý chặt heo, đôi heo and 3 đôi thông', () => {
  assert.ok(beats('2h', '3s 3c 3d 3h'));
  assert.ok(beats('2d 2h', '3s 3c 3d 3h'));
  assert.ok(beats('Js Jc Qs Qc Ks Kc', '3s 3c 3d 3h'));
  assert.ok(!beats('Ah', '3s 3c 3d 3h'), 'tứ quý does not beat a plain single');
  assert.ok(!beats('9s 9c 9d', '3s 3c 3d 3h'));
  assert.ok(!beats('2s 2c 2d', '3s 3c 3d 3h'), 'sám heo cannot be chopped');
});

test('chặt: 4 đôi thông chặt heo, đôi heo, 3 đôi thông and tứ quý', () => {
  const four = '3s 3c 4s 4c 5s 5c 6s 6c';
  assert.ok(beats('2h', four));
  assert.ok(beats('2d 2h', four));
  assert.ok(beats('Js Jc Qs Qc Ks Kc', four));
  assert.ok(beats('As Ac Ad Ah', four));
  assert.ok(!beats(four, 'As Ac Ad Ah'), 'tứ quý cannot beat 4 đôi thông');
  assert.ok(!beats('Ah', four));
});

test('chặt points: heo đen 2, heo đỏ 4, đôi heo 6, hàng 4-8', () => {
  assert.deepEqual(chop('2s', '3s 3c 4s 4c 5s 5c'), { chop: true, points: 2 });
  assert.deepEqual(chop('2h', '3s 3c 3d 3h'), { chop: true, points: 4 });
  assert.deepEqual(chop('2s 2h', '3s 3c 3d 3h'), { chop: true, points: 6 });
  assert.deepEqual(chop('3s 3c 4s 4c 5s 5c', '9s 9c 9d 9h'), { chop: true, points: 4 });
  assert.deepEqual(chop('9s 9c 9d 9h', '3s 3c 4s 4c 5s 5c 6s 6c'), { chop: true, points: 6 });
  assert.equal(chop('9s', '10s').chop, false);
});

const toi = (s, firstRound = false) => {
  const ids = cards(s);
  rules.peers[0].write(ids);
  return rules.dealer.debug_toi_trang(ids.length, firstRound ? 1 : 0);
};

test('tới trắng: tứ quý heo, tứ quý 3 (ván đầu), sảnh rồng, 5 đôi thông, 6 đôi', () => {
  assert.equal(toi('2s 2c 2d 2h 3s 5c 7d 9h Js Kc Ad 4s 6s'), TOI.TU_QUY_2);
  assert.equal(toi('3s 3c 3d 3h 4s 5c 7d 9h Js Kc Ad 6s 8d', true), TOI.TU_QUY_3);
  assert.equal(toi('3s 3c 3d 3h 4s 5c 7d 9h Js Kc Ad 6s 8d', false), TOI.NONE, 'tứ quý 3 only in round 0');
  assert.equal(toi('3s 4c 5d 6h 7s 8c 9d 10h Js Qc Kd Ah 3c'), TOI.SANH_RONG);
  assert.equal(toi('3s 3c 4s 4c 5s 5c 6s 6c 7s 7c 9d Jh 2s'), TOI.FIVE_PAIRS);
  assert.equal(toi('3s 3c 5s 5c 7s 7c 9s 9c Js Jc Ks Kc 2h'), TOI.SIX_PAIRS);
  assert.equal(toi('3s 3c 5s 5c 7s 7c 9s 9c Js Jc Ks 2c 2h'), TOI.SIX_PAIRS, 'a pair of 2 counts');
  assert.equal(toi('3s 3c 5s 5c 7s 7c 9s 9c Js Jc Ks Ad 2h'), TOI.NONE, 'five pairs, not consecutive');
});

// ---------- Game flow over the network ----------

test('first game: the 3♠ holder leads and must play a set containing 3♠', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const t = new Table(4, seed);
    t.skipShuffle();
    if (t.phase !== PH.PLAYING) continue; // tới trắng ends the deal at once
    const lead = t.turn;
    const leader = t.peers[lead].e;
    assert.equal(leader.debug_my_card(0), card('3s'), `seed ${seed}: leader holds 3♠`);
    for (const p of t.peers) assert.equal(p.e.debug_must_card(), card('3s'));
    // Its highest single without 3♠ is refused; 3♠ is accepted.
    const other = leader.debug_my_card(leader.debug_hand_len() - 1);
    t.send(lead, MSG.PLAY, [other]);
    assert.equal(t.turn, lead, 'play without 3♠ refused');
    t.send(lead, MSG.PLAY, [card('3s')]);
    assert.notEqual(t.turn, lead, '3♠ accepted');
    assert.equal(t.peers[1].e.debug_must_card(), -1, 'requirement ends after the opening play');
  }
});

test('turn clock auto-plays the lowest legal opening card when a player times out', () => {
  const t = new Table(2);
  t.skipShuffle();
  t.rig(['3s 4c 9h', '5s 6d 7h 8s'], 0, card('3s'));
  assert.equal(t.dealer.debug_timer(), 30);
  t.peers[0].e.game_update(29000);
  assert.equal(t.dealer.debug_timer(), 1);
  t.peers[0].e.game_update(1000);
  t.pump();
  assert.equal(t.turn, 1, 'automatic move advances to the other player');
  assert.equal(t.count(0), 2, 'automatic move removes the required opening card');
  assert.equal(t.dealer.debug_table_len(), 1);
});

test('first game with 2 players: without 3♠ in play, the lowest card leads', () => {
  let undealt = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const t = new Table(2, seed * 31);
    t.skipShuffle();
    if (t.phase !== PH.PLAYING) continue;
    const lows = t.peers.map((p) => p.e.debug_my_card(0));
    const lowest = Math.min(...lows);
    assert.equal(t.peers[t.turn].e.debug_my_card(0), lowest, 'holder of the lowest card leads');
    assert.equal(t.dealer.debug_must_card(), lowest);
    if (lowest !== card('3s')) undealt++;
  }
  assert.ok(undealt > 0, 'some deals leave 3♠ out');
});

test('host (seat 0) can play through its own UI (no self-message)', () => {
  const t = new Table(2);
  t.skipShuffle();
  t.rig(['3s 4c 9h', '5s 6d 7h 8s'], 0, card('3s'));
  t.play(0, '4c');
  assert.equal(t.turn, 0, 'set without 3♠ refused locally');
  t.peers[0].key(KEY.CLEAR);
  t.peers[0].e.debug_click(0, 0); // empty felt: nothing happens
  t.play(0, '3s');
  assert.equal(t.count(0), 2, 'host play applied');
  assert.equal(t.turn, 1);
  assert.equal(t.peers[1].e.debug_table_len(), 1, 'peer sees the table');
});

test('peer plays through its UI (card click + button), the play crosses the network', () => {
  const t = new Table(2);
  t.skipShuffle();
  t.rig(['3s 4c 9h', '5s 6d 7h 8s'], 1);
  const p = t.peers[1].e;
  // Click the 2nd card (6♦) and the button.
  p.debug_click(p.debug_card_x(1), p.debug_card_y(1));
  p.debug_play_button();
  t.pump();
  assert.equal(t.count(1), 3);
  assert.equal(t.peers[0].e.debug_table_len(), 1);
  assert.equal(t.turn, 0);
  // Space bar plays the selection too.
  t.peers[0].e.debug_select(card('9h'));
  t.peers[0].key(KEY.SPACE);
  t.pump();
  assert.equal(t.count(0), 2);
});

test('illegal plays are refused: not your turn, not owned, too low, wrong type', () => {
  const t = new Table(3);
  t.skipShuffle();
  t.rig(['9s 9c Kh', '10s 10h 3c', '4s 5s 6s'], 0);
  t.send(1, MSG.PLAY, cards('10s')); // not seat 1's turn
  assert.equal(t.turn, 0);
  t.send(0, MSG.PLAY, cards('Ah')); // not in hand
  assert.equal(t.turn, 0);
  t.send(0, MSG.PLAY, cards('9s 9c'));
  assert.equal(t.turn, 1);
  t.send(1, MSG.PLAY, cards('3c')); // wrong type
  t.send(1, MSG.PLAY, cards('10s 3c')); // not a set
  assert.equal(t.turn, 1);
  t.play(1, '10s 10h');
  assert.equal(t.turn, 2);
});

test('pass: not allowed on a free lead; a passed player is out until the next vòng', () => {
  const t = new Table(3);
  t.skipShuffle();
  t.rig(['3s 8s Ks As', '4s 9s 2h', '5s 10s Qs'], 0);
  t.pass(0);
  assert.equal(t.turn, 0, 'cannot pass on an empty table');
  t.play(0, '3s');
  t.pass(1);
  assert.equal(t.dealer.debug_passed(1), 1);
  t.play(2, '5s');
  assert.equal(t.turn, 0, 'seat 1 is skipped after passing');
  t.play(0, '8s');
  assert.equal(t.turn, 2);
  t.pass(2);
  // Everyone else passed: new vòng, seat 0 leads freely, pass flags cleared.
  assert.equal(t.turn, 0);
  assert.equal(t.dealer.debug_table_len(), 0);
  assert.equal(t.dealer.debug_passed(1), 0);
  t.pass(0);
  assert.equal(t.turn, 0, 'still cannot pass the free lead');
  t.play(0, 'Ks');
  assert.equal(t.turn, 1, 'passed player plays again in the new vòng');
});

test('chặt heo on the table moves points from the heo owner to the chopper', () => {
  const t = new Table(4);
  t.skipShuffle();
  t.rig(['2h 9s', '3s 3c 4s 4c 5s 5c 7s', '6s 8c', '10s Jc'], 0);
  t.play(0, '2h');
  t.peers[1].sounds.length = 0;
  t.play(1, '3s 3c 4s 4c 5s 5c');
  assert.equal(t.score(1), 4);
  assert.equal(t.score(0), -4);
  assert.equal(t.peers[2].e.debug_score(1), 4, 'peers see the score');
  assert.ok(t.peers[1].sounds.includes(22), 'chop slash sound');
  t.pass(2);
  t.pass(3);
  t.pass(0);
  assert.equal(t.turn, 1);
  assert.equal(t.dealer.debug_table_len(), 0);
});

test('chặt chồng: tứ quý chặt đôi heo, then 4 đôi thông chặt the tứ quý', () => {
  const t = new Table(3);
  t.skipShuffle();
  t.rig(['2d 2h 9s', '7s 7c 7d 7h Kc', '3s 3c 4s 4c 5s 5c 6s 6c Qh'], 0);
  t.play(0, '2d 2h');
  t.play(1, '7s 7c 7d 7h');
  assert.equal(t.score(1), 6);
  assert.equal(t.score(0), -6);
  t.play(2, '3s 3c 4s 4c 5s 5c 6s 6c');
  assert.equal(t.score(2), 6);
  assert.equal(t.score(1), 0);
});

test('round end: winner collects remaining cards; next game the winner leads freely', () => {
  const t = new Table(2);
  t.skipShuffle();
  t.rig(['9s', '3s 4c 2h'], 0);
  t.play(0, '9s');
  assert.equal(t.phase, PH.ROUND_OVER);
  assert.equal(t.peers[1].e.debug_winner(), 0);
  // 3 cards left + thối heo đỏ (4).
  assert.equal(t.score(1), -7);
  assert.equal(t.score(0), 7);
  t.peers[1].key(KEY.SPACE); // a peer can ask for the next game
  t.pump();
  assert.equal(t.phase, PH.SHUFFLE);
  t.skipShuffle();
  if (t.phase === PH.PLAYING) {
    assert.equal(t.turn, 0, 'last winner leads');
    assert.equal(t.dealer.debug_must_card(), -1);
  }
});

test('tới trắng at the deal ends the round immediately', () => {
  const t = new Table(2);
  t.rig(['2s 2c 2d 2h 3s 5c 7d 9h Js Kc Ad 4s 6s', '3c 4c 5d 6h 7c 8d 9s 10h Jc Qd Kh Ah 3d']);
  t.skipShuffle();
  assert.equal(t.phase, PH.ROUND_OVER);
  assert.ok(t.score(0) > 0 || t.score(1) > 0);
});

test('tới trắng tứ quý 3: wins immediately on round 0, normal play from round 1', () => {
  const t = new Table(2);
  const four3s = '3s 3c 3d 3h 4s 5c 7d 9h Js Kc Ad 6s 8d';
  const normal = '2s 4c 5d 6h 7c 8d 9s 10h Jc Qd Kh Ah 2d';
  t.rig([four3s, normal], 0);
  t.skipShuffle();
  assert.equal(t.phase, PH.ROUND_OVER, 'tứ quý 3 triggers tới trắng in round 0');
  assert.equal(t.peers[0].e.debug_winner(), 0);
  assert.ok(t.score(0) > 0);

  t.send(0, MSG.REMATCH);
  t.rig([four3s, normal], 0);
  t.skipShuffle();
  assert.equal(t.phase, PH.PLAYING, 'tứ quý 3 does not trigger tới trắng in round 1');
});

test('shuffle & deal animation runs, then play starts on every peer', () => {
  const t = new Table(3, 5);
  assert.equal(t.peers[1].e.debug_phase(), PH.SHUFFLE);
  t.tick(1500);
  assert.equal(t.peers[2].e.debug_phase(), PH.SHUFFLE, 'still dealing');
  t.tick(1500);
  for (const p of t.peers) assert.notEqual(p.e.debug_phase(), PH.SHUFFLE);
  assert.ok(t.peers[0].sounds.includes(28), 'shuffle sound');
});

// ---------- Soak tests ----------

/** Lets every seat play the hint move (or pass) until a round ends. Returns moves made. */
function playRound(t, seats, maxMoves = 600) {
  let moves = 0;
  while (t.phase === PH.PLAYING && moves < maxMoves) {
    const seat = t.turn;
    if (seat < seats) {
      const p = t.peers[seat];
      const before = t.dealer.debug_count(seat);
      p.key(KEY.HINT);
      p.key(KEY.SPACE);
      t.pump();
      if (t.turn === seat && t.dealer.debug_count(seat) === before && t.phase === PH.PLAYING) {
        p.key(KEY.PASS);
        t.pump();
      }
      assert.ok(t.turn !== seat || t.phase !== PH.PLAYING, `seat ${seat} is stuck`);
    } else {
      t.tick(900, 100); // bot turn
    }
    moves++;
  }
  return moves;
}

test('soak: 4 players over the network finish 12 rounds, scores sum to 0', () => {
  const t = new Table(4, 2024);
  for (let r = 0; r < 12; r++) {
    t.skipShuffle();
    playRound(t, 4);
    assert.equal(t.phase, PH.ROUND_OVER, `round ${r} finished`);
    const sum = [0, 1, 2, 3].reduce((a, s) => a + t.score(s), 0);
    assert.equal(sum, 0, 'zero-sum scoring');
    t.send(0, MSG.REMATCH);
  }
});

test('soak: solo vs 3 bots, host plays through its UI', () => {
  const t = new Table(1, 77);
  for (let r = 0; r < 6; r++) {
    t.skipShuffle();
    playRound(t, 1);
    assert.equal(t.phase, PH.ROUND_OVER, `round ${r} finished`);
    t.peers[0].key(KEY.SPACE);
    t.pump();
  }
});

let failed = 0;
for (const { name, fn } of tests) {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL  ${name}\n      ${err.stack.split('\n').slice(0, 4).join('\n      ')}`);
  }
}
console.log(`${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
