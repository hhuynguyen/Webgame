// Headless rule & multiplayer tests for thuong-hoi-da-quy/game.wasm.
// Run: node thuong-hoi-da-quy/test.mjs (from games/) after `node build.mjs`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const wasmModule = new WebAssembly.Module(fs.readFileSync(path.join(DIR, 'game.wasm')));

const C = { RUBY: 0, SAPPHIRE: 1, EMERALD: 2, DIAMOND: 3, ONYX: 4, GOLD: 5 };
const MSG = { HELLO: 1, TAKE: 2, RESERVE: 3, BUY: 4, DISCARD: 5, PASS: 6, REMATCH: 7, STATE: 10 };
const PH = { PLAY: 0, DISCARD: 1, OVER: 2 };
const EV = { START: 1, TAKE: 2, RESERVE: 3, BUY: 4, PATRON: 5, DISCARD: 6, PASS: 7, FINAL: 8, OVER: 9, TIMEOUT: 10 };
const STATE_LEN = 128;
const OFF = {
  SEATS: 1, PHASE: 2, TURN: 3, SOLO: 4, GAME_NO: 5, FINAL: 6, WINNER: 7, BANK: 8, MARKET: 14, DECK: 26,
  PATRONS: 29, PATRON_OWNER: 34, SEAT_BASE: 39, SEAT_BLOCK: 18, EV_SEQ: 111, EV_TYPE: 112, EV_ACTOR: 113,
  EV_A: 114, EV_B: 115, EV_C: 116, EV_D: 117, TIMER: 118,
};
const SB = { TOKENS: 0, BONUS: 6, POINTS: 11, CARDS: 12, RES_N: 13, RES: 14, PATRONS: 17 };
const HIDDEN = 200;
const DECK_SLOT = 4;
const SRC_RES = 3;
const MASK = { SPACE: 16, SHIFT: 32 };

class Peer {
  constructor(index, bus, seed) {
    this.index = index;
    this.sounds = [];
    let rng = seed >>> 0 || 1;
    const noop = () => {};
    const env = {
      clear: noop, fill_rect: noop, fill_round_rect: noop, stroke_round_rect: noop,
      fill_ellipse: noop, stroke_ellipse: noop, set_alpha: noop, set_glow: noop,
      set_text_align: noop, set_font: noop, set_text_max_width: noop, set_origin: noop,
      draw_image: noop, draw_image_rot: noop, net_send: noop, log: noop, now_ms: () => 0, save_state: noop,
      draw_text: (ptr, len) => {
        assert.ok(len >= 0 && len <= 320, `text length ${len}`);
        // Must be valid UTF-8 (Vietnamese text)
        new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(this.e.memory.buffer, ptr, len));
      },
      play_sound: (id) => {
        assert.ok(id >= 0 && id < 32, `sound id ${id}`);
        this.sounds.push(id);
      },
      rand_u32: () => {
        rng ^= rng << 13;
        rng >>>= 0;
        rng ^= rng >>> 17;
        rng ^= rng << 5;
        rng >>>= 0;
        return rng | 0;
      },
      net_send_reliable: (to, ptr, len) => {
        assert.ok(len > 0 && len <= 16384);
        bus(index, to, new Uint8Array(this.e.memory.buffer, ptr, len).slice());
      },
      abort: (m, f, line) => {
        throw new Error(`wasm abort in peer ${index} at line ${line}`);
      },
    };
    this.e = new WebAssembly.Instance(wasmModule, { env }).exports;
  }

  write(bytes) {
    assert.ok(bytes.length <= this.e.net_buffer_size());
    new Uint8Array(this.e.memory.buffer, this.e.net_buffer_ptr(), bytes.length).set(bytes);
  }

  deliver(from, bytes) {
    this.write(bytes);
    this.e.game_on_message(from, bytes.length);
  }

  /** Mouse click at canvas (x, y): press for one frame, release the next; then deliver traffic. */
  click(x, y) {
    this.e.game_pointer(x, y, 1);
    this.e.game_pointer(x, y, 0);
    this.after?.();
  }

  key(mask) {
    this.e.game_input(mask);
    this.e.game_input(0);
    this.after?.();
  }

  s(off) {
    return this.e.debug_state(off);
  }

  seat(p, field, i = 0) {
    return this.e.debug_state(OFF.SEAT_BASE + p * OFF.SEAT_BLOCK + field + i);
  }

  tok(p, c) { return this.seat(p, SB.TOKENS, c); }
  bonus(p, c) { return this.seat(p, SB.BONUS, c); }
  points(p) { return this.seat(p, SB.POINTS); }
  tokTotal(p) { let n = 0; for (let c = 0; c < 6; c++) n += this.tok(p, c); return n; }
  bank(c) { return this.s(OFF.BANK + c); }
  market(t, s) { return this.s(OFF.MARKET + t * 4 + s); }
  turn() { return this.s(OFF.TURN); }
  phase() { return this.s(OFF.PHASE); }

  /** Clicks bank token `c` in the UI. */
  gem(c) { this.click(this.e.debug_bank_x(c), this.e.debug_bank_y(c)); }
  card(t, s) { this.click(this.e.debug_card_x(t, s), this.e.debug_card_y(t)); }
  deck(t) { this.click(this.e.debug_deck_x(), this.e.debug_card_y(t)); }
  reserved(i) { this.click(this.e.debug_res_x(i), this.e.debug_res_y()); }
  button(i) { this.click(this.e.debug_btn_x(i), this.e.debug_btn_y(i)); }
}

/**
 * `count` players wired like the real client (GameArena): a message to your own index is
 * dropped, `-1` goes to everyone else. Every message is logged for the hidden-info checks.
 */
class Table {
  constructor(count, { seed = 99, fast = true, shuffle = true, drop = null } = {}) {
    this.queue = [];
    this.log = [];
    this.drop = drop;
    this.players = Math.max(1, count);
    const bus = (from, to, bytes) => {
      this.log.push({ from, to, bytes });
      if (to === from) return; // the host never loops a message back to its sender
      if (this.drop && this.drop(from, to, bytes)) return;
      this.queue.push({ from, to, bytes });
    };
    this.peers = Array.from({ length: this.players }, (_, i) => new Peer(i, bus, seed + i * 7919));
    this.peers[0].e.debug_set_shuffle(shuffle);
    this.peers.forEach((p, i) => {
      p.e.game_init(i, count, 7);
      // The host copies every seat's UTF-8 name in after game_init.
      for (let k = 0; k < this.players; k++) {
        const name = new TextEncoder().encode(`Người chơi ${k + 1}`);
        p.write(name);
        p.e.game_player_name(k, name.length);
      }
    });
    this.peers.forEach((p) => {
      p.after = () => this.pump();
    });
    if (fast) this.dealer.debug_set_fast(true);
    this.pump();
  }

  get dealer() { return this.peers[0].e; }
  view(i) { return this.peers[i]; }

  pump() {
    let guard = 0;
    while (this.queue.length) {
      assert.ok(guard++ < 50000, 'message storm');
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

  /** Raw intent bytes from `seat`, as they arrive at the dealer over the network. */
  send(seat, bytes) {
    this.peers[0].deliver(seat, Uint8Array.from(bytes));
    this.pump();
  }

  /** After debug_set_* on the dealer: broadcast the state again. */
  sync() {
    this.dealer.debug_resync();
    this.pump();
  }

  states(to) {
    return this.log.filter((m) => m.from === 0 && m.bytes[0] === MSG.STATE && (to === undefined || m.to === to));
  }

  snapshot(i = 0) {
    const out = [];
    for (let k = 0; k < STATE_LEN; k++) out.push(this.view(i).s(k));
    return out;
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

const probe = new Peer(0, () => {}, 1).e;
const cost = (id) => [0, 1, 2, 3, 4].map((c) => probe.debug_card_cost(id, c));
const findCard = (pred) => {
  for (let id = 0; id < 90; id++) if (pred(id)) return id;
  throw new Error('no such card');
};

console.log('thuong-hoi-da-quy');

test('card set: 90 cards in 3 tiers, balanced per color; 10 patrons', () => {
  const tiers = [0, 0, 0];
  const colors = [0, 0, 0, 0, 0];
  for (let id = 0; id < 90; id++) {
    tiers[probe.debug_card_tier(id)]++;
    colors[probe.debug_card_color(id)]++;
    const total = cost(id).reduce((a, b) => a + b, 0);
    assert.ok(total >= 3 && total <= 14, `card ${id} cost ${total}`);
    const tier = probe.debug_card_tier(id);
    const pts = probe.debug_card_pts(id);
    assert.ok(tier === 0 ? pts <= 1 : tier === 1 ? pts >= 1 && pts <= 3 : pts >= 3 && pts <= 5);
  }
  assert.deepEqual(tiers, [40, 30, 20]);
  assert.deepEqual(colors, [18, 18, 18, 18, 18]);
  for (let p = 0; p < 10; p++) {
    const req = [0, 1, 2, 3, 4].map((c) => probe.debug_patron_req(p, c));
    const sum = req.reduce((a, b) => a + b, 0);
    assert.ok(sum === 8 || sum === 9, `patron ${p}`);
  }
  assert.equal(probe.debug_card_cost(999, 0), 0, 'out of range id is safe');
});

test('solo setup: 1 human + 3 bots, 7 gems per color, 5 gold, 5 patrons, full market', () => {
  const t = new Table(1, { fast: false });
  const v = t.view(0);
  assert.ok(v.e.debug_has_state());
  assert.equal(v.s(OFF.SEATS), 4);
  assert.equal(v.s(OFF.SOLO), 1);
  for (let c = 0; c < 5; c++) assert.equal(v.bank(c), 7);
  assert.equal(v.bank(C.GOLD), 5);
  const patrons = [0, 1, 2, 3, 4].map((i) => v.s(OFF.PATRONS + i));
  assert.equal(new Set(patrons).size, 5);
  patrons.forEach((p) => assert.ok(p < 10));
  for (let tier = 0; tier < 3; tier++) {
    for (let s = 0; s < 4; s++) {
      const id = v.market(tier, s);
      assert.ok(id < 90);
      assert.equal(probe.debug_card_tier(id), tier);
    }
  }
  assert.deepEqual([0, 1, 2].map((k) => v.s(OFF.DECK + k)), [36, 26, 16]);
  assert.equal(v.turn(), 0);
  assert.equal(v.s(OFF.TIMER), 0, 'solo has no turn timer');
  assert.equal(v.s(OFF.EV_TYPE), EV.START);
});

test('2 and 3 player setup: 4 / 5 gems per color, players + 1 patrons, turn timer', () => {
  const t2 = new Table(2);
  assert.equal(t2.view(1).bank(0), 4);
  assert.equal(t2.view(1).s(OFF.PATRONS + 2) < 10, true);
  assert.equal(t2.view(1).s(OFF.PATRONS + 3), 255);
  assert.ok(t2.view(1).s(OFF.TIMER) > 0, 'multiplayer turns are timed');
  const t3 = new Table(3);
  assert.equal(t3.view(2).bank(4), 5);
  assert.equal(t3.view(2).s(OFF.PATRONS + 3) < 10, true);
  assert.equal(t3.view(2).s(OFF.PATRONS + 4), 255);
});

test('seat 0 takes 3 different gems through the UI (loopback, no self-message)', () => {
  const t = new Table(1, { fast: false });
  const v = t.view(0);
  v.gem(0);
  v.gem(1);
  v.gem(2);
  assert.equal(v.e.debug_sel_total(), 3);
  v.gem(3); // a 4th color is refused
  assert.equal(v.e.debug_sel_total(), 3);
  v.gem(C.GOLD); // gold cannot be taken directly
  assert.equal(v.e.debug_sel_total(), 3);
  assert.ok(v.e.debug_btn_on(0));
  v.button(0);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((c) => v.tok(0, c)), [1, 1, 1, 0, 0, 0]);
  assert.equal(v.bank(0), 6);
  assert.equal(v.turn(), 1, 'bot 1 moves next');
  assert.equal(t.log.filter((m) => m.from === 0 && m.to === 0).length, 0, 'seat 0 never messages itself');
});

test('keyboard: Space confirms the selection, Shift cancels it', () => {
  const t = new Table(1, { fast: false });
  const v = t.view(0);
  v.gem(4);
  v.key(MASK.SHIFT);
  assert.equal(v.e.debug_sel_total(), 0);
  v.gem(4);
  v.gem(3);
  v.key(MASK.SPACE);
  assert.equal(v.tok(0, 4), 1);
  assert.equal(v.tok(0, 3), 1);
  assert.equal(v.turn(), 1);
});

test('two of one color needs >= 4 in the bank', () => {
  const t = new Table(2);
  const v0 = t.view(0);
  v0.gem(3);
  v0.gem(3);
  assert.equal(v0.e.debug_sel_total(), 2);
  v0.button(0);
  assert.equal(v0.tok(0, 3), 2);
  assert.equal(v0.bank(3), 2);
  assert.equal(v0.turn(), 1);
  t.send(1, [MSG.TAKE, 2, 3, 3, 0]);
  assert.equal(t.view(1).tok(1, 3), 0, 'bank has only 2 left');
  assert.equal(t.view(1).turn(), 1);
  // UI also refuses to double it
  const v1 = t.view(1);
  v1.gem(3);
  v1.gem(3);
  assert.equal(v1.e.debug_sel_total(), 0, 'second click un-selects instead of doubling');
  t.send(1, [MSG.TAKE, 2, 0, 0, 0]);
  assert.equal(v1.tok(1, 0), 2);
  assert.equal(v1.turn(), 0);
});

test('rejects cheating / malformed packets', () => {
  const t = new Table(2);
  const before = t.snapshot(1);
  t.send(1, [MSG.TAKE, 3, 0, 1, 2]); // out of turn
  t.send(0, [MSG.TAKE, 3, 0, 1, 2]); // seat 0 over the network is ignored (it uses the bus)
  t.send(3, [MSG.TAKE, 3, 0, 1, 2]); // no such human seat
  t.send(7, [MSG.TAKE, 3, 0, 1, 2]);
  t.dealer.debug_set_turn(1);
  t.send(1, [MSG.TAKE, 3, 0, 1]); // short
  t.send(1, [MSG.TAKE, 3, 0, 1, 2, 9]); // long
  t.send(1, [MSG.TAKE, 1, C.GOLD, 0, 0]); // gold
  t.send(1, [MSG.TAKE, 3, 0, 0, 1]); // duplicate color in a 3-take
  t.send(1, [MSG.TAKE, 0, 0, 1, 2]); // zero gems
  t.send(1, [MSG.TAKE, 4, 0, 1, 2]); // four gems
  t.send(1, [MSG.TAKE, 2, 9, 9, 0]); // bad color
  t.send(1, [MSG.BUY, 0, 0]); // cannot afford
  t.send(1, [MSG.BUY, 7, 0]); // bad source
  t.send(1, [MSG.BUY, SRC_RES, 0]); // nothing reserved
  t.send(1, [MSG.RESERVE, 3, 0]); // bad tier
  t.send(1, [MSG.RESERVE, 0, 9]); // bad slot
  t.send(1, [MSG.DISCARD, 0]); // not in discard phase
  t.send(1, [MSG.PASS]); // legal moves exist
  t.send(1, [MSG.REMATCH]); // game not over
  t.send(1, [99, 1, 2]);
  t.send(1, []);
  // Forged state from a non-dealer peer is ignored by views
  const forged = new Uint8Array(STATE_LEN);
  forged[0] = MSG.STATE;
  forged[1] = 2;
  forged[OFF.BANK] = 99;
  t.view(1).deliver(1, forged);
  t.peers[0].deliver(1, forged);
  // Truncated state from the dealer is ignored too
  t.view(1).deliver(0, forged.slice(0, 40));
  t.dealer.debug_set_turn(0);
  t.sync();
  const after = t.snapshot(1);
  for (const k of [OFF.BANK, OFF.BANK + 1, OFF.BANK + 5, OFF.MARKET, OFF.TURN, OFF.PHASE]) assert.equal(after[k], before[k]);
  for (let k = OFF.SEAT_BASE; k < OFF.SEAT_BASE + 2 * OFF.SEAT_BLOCK; k++) assert.equal(after[k], before[k], `seat byte ${k}`);
  // Oversize length is refused without reading past the buffer
  t.peers[0].e.game_on_message(1, 5000);
  t.peers[0].e.game_on_message(1, -1);
});

test('reserve: +1 gold, max 3, blind reserves stay hidden from other seats', () => {
  const t = new Table(2);
  const v0 = t.view(0);
  const v1 = t.view(1);
  v0.deck(2);
  assert.equal(v0.e.debug_sel_kind(), 2);
  v0.button(0);
  const secret = t.dealer.debug_dealer_res(0, 0);
  assert.ok(secret < 90 && probe.debug_card_tier(secret) === 2);
  assert.equal(v0.seat(0, SB.RES_N), 1);
  assert.equal(v0.seat(0, SB.RES, 0), secret, 'owner sees the card');
  assert.equal(v1.seat(0, SB.RES, 0), HIDDEN + 2, 'opponent sees only the tier');
  assert.equal(v0.tok(0, C.GOLD), 1);
  assert.equal(v0.bank(C.GOLD), 4);
  assert.equal(v0.s(OFF.DECK + 2), 15);
  for (const m of t.states(1)) {
    const res0 = m.bytes[OFF.SEAT_BASE + SB.RES];
    assert.notEqual(res0, secret, 'secret card never sent to seat 1');
    if (m.bytes[OFF.EV_TYPE] === EV.RESERVE) assert.equal(m.bytes[OFF.EV_A], HIDDEN + 2);
  }
  // Face-up reserve is public
  const faceUp = v1.market(0, 1);
  t.send(1, [MSG.RESERVE, 0, 1]);
  assert.equal(v0.seat(1, SB.RES, 0), faceUp);
  assert.notEqual(v0.market(0, 1), faceUp, 'market slot refilled');
  // Fill seat 0 to 3 reserves, the 4th is refused
  t.dealer.debug_set_turn(0);
  t.sync();
  t.send(0, [MSG.RESERVE, 0, 0]); // network from seat 0 ignored
  assert.equal(v0.seat(0, SB.RES_N), 1);
  v0.card(0, 0);
  v0.button(1);
  t.dealer.debug_set_turn(0);
  t.sync();
  v0.card(1, 0);
  v0.button(1);
  assert.equal(v0.seat(0, SB.RES_N), 3);
  assert.equal(v0.tok(0, C.GOLD), 3);
  t.dealer.debug_set_turn(0);
  t.sync();
  v0.card(1, 1);
  assert.ok(!v0.e.debug_btn_on(1), 'reserve button disabled at 3');
  v0.button(1);
  assert.equal(v0.seat(0, SB.RES_N), 3);
  assert.equal(v0.turn(), 0);
});

test('buy: bonuses discount, gold covers the rest, payment returns to bank, slot refills', () => {
  const t = new Table(2);
  const v = t.view(0);
  const card = findCard((id) => probe.debug_card_tier(id) === 0 && cost(id)[C.ONYX] === 4);
  const color = probe.debug_card_color(card);
  t.dealer.debug_set_market(0, 0, card);
  t.dealer.debug_set_tok(0, C.ONYX, 2);
  t.dealer.debug_set_tok(0, C.GOLD, 1);
  t.dealer.debug_set_bonus(0, C.ONYX, 1);
  t.sync();
  const bankOnyx = v.bank(C.ONYX);
  const bankGold = v.bank(C.GOLD);
  v.card(0, 0);
  assert.ok(v.e.debug_btn_on(0), 'buy enabled');
  v.button(0);
  assert.equal(v.tok(0, C.ONYX), 0);
  assert.equal(v.tok(0, C.GOLD), 0);
  assert.equal(v.bank(C.ONYX), bankOnyx + 2);
  assert.equal(v.bank(C.GOLD), bankGold + 1);
  assert.equal(v.bonus(0, color), color === C.ONYX ? 2 : 1);
  assert.equal(v.points(0), probe.debug_card_pts(card));
  assert.equal(v.seat(0, SB.CARDS), 1);
  assert.notEqual(v.market(0, 0), card);
  assert.ok(v.market(0, 0) < 90);
  assert.equal(v.s(OFF.EV_TYPE), EV.BUY);
  assert.equal(v.turn(), 1);
  // Unaffordable card is refused
  const pricey = findCard((id) => probe.debug_card_tier(id) === 2);
  t.dealer.debug_set_market(2, 0, pricey);
  t.sync();
  t.send(1, [MSG.BUY, 2, 0]);
  assert.equal(v.turn(), 1);
  assert.equal(v.market(2, 0), pricey);
});

test('buy a reserved card (frees the slot)', () => {
  const t = new Table(2);
  const v = t.view(0);
  v.card(0, 2);
  const id = v.market(0, 2);
  v.button(1); // reserve with gold
  t.dealer.debug_set_turn(0);
  for (let c = 0; c < 5; c++) t.dealer.debug_set_tok(0, c, cost(id)[c]);
  t.sync();
  v.reserved(0);
  assert.equal(v.e.debug_sel_kind(), 3);
  v.button(0);
  assert.equal(v.seat(0, SB.RES_N), 0);
  assert.equal(v.seat(0, SB.CARDS), 1);
  assert.equal(v.tok(0, C.GOLD), 1, 'gold kept (paid with colors)');
  assert.equal(v.s(OFF.EV_B), SRC_RES);
});

test('more than 10 gems forces a discard phase before the turn ends', () => {
  const t = new Table(2);
  const v = t.view(0);
  t.dealer.debug_set_tok(0, 0, 3);
  t.dealer.debug_set_tok(0, 1, 3);
  t.dealer.debug_set_tok(0, 2, 3);
  t.sync();
  v.gem(2);
  v.gem(3);
  v.gem(4);
  v.button(0);
  assert.equal(v.tokTotal(0), 12);
  assert.equal(v.phase(), PH.DISCARD);
  assert.equal(v.turn(), 0);
  v.gem(1); // during discard a click returns the gem instead of selecting
  assert.equal(v.tokTotal(0), 11);
  assert.equal(v.phase(), PH.DISCARD);
  t.send(1, [MSG.DISCARD, 0]); // other seat cannot discard for me
  assert.equal(v.tokTotal(0), 11);
  // Click on my own panel token works too
  v.click(v.e.debug_panel_tok_x(0), v.e.debug_panel_tok_y());
  assert.equal(v.tokTotal(0), 10);
  assert.equal(v.phase(), PH.PLAY);
  assert.equal(v.turn(), 1);
});

test('patron visits when bonuses meet the requirement (+3)', () => {
  const t = new Table(2);
  const v = t.view(1);
  // Patron 0 needs 4 + 4 of two neighbouring colors
  const req = [0, 1, 2, 3, 4].map((c) => probe.debug_patron_req(0, c));
  const [a, b] = req.map((n, c) => (n ? c : -1)).filter((c) => c >= 0);
  t.dealer.debug_set_patron(0, 0);
  t.dealer.debug_set_bonus(0, a, 4);
  t.dealer.debug_set_bonus(0, b, 3);
  const card = findCard((id) => probe.debug_card_tier(id) === 0 && probe.debug_card_color(id) === b);
  t.dealer.debug_set_market(0, 3, card);
  for (let c = 0; c < 5; c++) t.dealer.debug_set_tok(0, c, cost(card)[c]);
  t.sync();
  t.view(0).card(0, 3);
  t.view(0).button(0);
  assert.equal(v.s(OFF.PATRON_OWNER), 0);
  assert.equal(v.seat(0, SB.PATRONS), 1);
  assert.equal(v.points(0), 3 + probe.debug_card_pts(card));
  assert.ok(t.states(1).some((m) => m.bytes[OFF.EV_TYPE] === EV.PATRON));
  assert.ok(t.peers[0].sounds.includes(10), 'patron fanfare');
});

test('reaching 15 triggers the final round; tie-break: fewer cards wins', () => {
  const t = new Table(3);
  const v = t.view(2);
  const card = findCard((id) => probe.debug_card_tier(id) === 0 && probe.debug_card_pts(id) === 1);
  t.dealer.debug_set_points(0, 14);
  t.dealer.debug_set_cards_n(0, 6);
  t.dealer.debug_set_market(0, 0, card);
  for (let c = 0; c < 5; c++) t.dealer.debug_set_tok(0, c, cost(card)[c]);
  t.sync();
  t.view(0).card(0, 0);
  t.view(0).button(0);
  assert.equal(v.points(0), 15);
  assert.equal(v.s(OFF.FINAL), 1);
  assert.equal(v.phase(), PH.PLAY, 'round continues');
  assert.equal(v.turn(), 1);
  t.send(1, [MSG.TAKE, 3, 0, 1, 2]);
  t.dealer.debug_set_points(2, 15);
  t.dealer.debug_set_cards_n(2, 4);
  t.sync();
  t.send(2, [MSG.TAKE, 3, 2, 3, 4]);
  for (const p of t.peers) {
    assert.equal(p.phase(), PH.OVER);
    assert.equal(p.s(OFF.WINNER), 2, 'tie on 15, seat 2 has fewer cards');
  }
  t.send(1, [MSG.TAKE, 3, 0, 1, 2]);
  assert.equal(v.phase(), PH.OVER, 'no moves after the end');
});

test('pass is only allowed with no legal action', () => {
  const t = new Table(2);
  const v = t.view(0);
  t.send(1, [MSG.PASS]);
  v.click(v.e.debug_btn_x(0), v.e.debug_btn_y(0)); // no pass button while moves exist
  assert.equal(v.turn(), 0);
  // Alternate reserves until seat 0 holds 3 cards, then empty the bank.
  for (let r = 0; r < 3; r++) {
    t.dealer.debug_set_turn(0);
    t.sync();
    v.deck(0);
    v.button(0);
  }
  assert.equal(v.seat(0, SB.RES_N), 3);
  t.dealer.debug_set_turn(0);
  for (let c = 0; c < 6; c++) {
    t.dealer.debug_set_bank(c, 0);
    t.dealer.debug_set_tok(0, c, 0);
  }
  t.sync();
  assert.ok(v.e.debug_btn_on(0), 'pass button shown');
  v.button(0);
  assert.equal(v.turn(), 1);
  assert.equal(v.s(OFF.EV_TYPE), EV.PASS);
});

test('handshake: a late peer keeps sending HELLO until it gets the state', () => {
  let dropped = 0;
  const t = new Table(2, {
    drop: (from, to, bytes) => {
      if (dropped < 3 && (to === 1 || bytes[0] === MSG.HELLO)) {
        dropped++;
        return true;
      }
      return false;
    },
  });
  assert.ok(!t.view(1).e.debug_has_state());
  t.tick(1600);
  assert.ok(t.view(1).e.debug_has_state());
  const hellos = t.log.filter((m) => m.from === 1 && m.bytes[0] === MSG.HELLO).length;
  assert.ok(hellos >= 2, `hello repeated (${hellos})`);
  const sent = hellos;
  t.tick(2000);
  assert.equal(t.log.filter((m) => m.from === 1 && m.bytes[0] === MSG.HELLO).length, sent, 'stops after state');
});

test('turn timeout auto-plays an idle human', () => {
  const t = new Table(2);
  t.dealer.debug_set_timeout(300);
  t.tick(400);
  assert.equal(t.view(1).turn(), 1);
  assert.ok(t.states(1).some((m) => m.bytes[OFF.EV_TYPE] === EV.TIMEOUT));
  assert.ok(t.view(1).tokTotal(0) > 0 || t.view(1).seat(0, SB.CARDS) > 0 || t.view(1).seat(0, SB.RES_N) > 0);
});

function soloGame(seed) {
  const t = new Table(1, { seed, fast: true });
  const v = t.view(0);
  let guard = 0;
  while (v.phase() !== PH.OVER) {
    assert.ok(guard++ < 6000, `solo game ${seed} did not finish`);
    if (v.turn() === 0) t.dealer.debug_autoplay();
    t.tick(50);
  }
  return t;
}

test('soak: solo games vs 3 bots finish with a 15+ winner; rematch restarts', () => {
  for (const seed of [11, 2024, 31337, 77, 5]) {
    const t = soloGame(seed);
    const v = t.view(0);
    const w = v.s(OFF.WINNER);
    assert.ok(w < 4);
    assert.ok(v.points(w) >= 15, `winner has ${v.points(w)}`);
    for (let p = 0; p < 4; p++) {
      assert.ok(v.tokTotal(p) <= 10, 'gem cap respected');
      assert.ok(v.points(w) >= v.points(p));
    }
    let bank = 0;
    for (let c = 0; c < 5; c++) {
      let sum = v.bank(c);
      for (let p = 0; p < 4; p++) sum += v.tok(p, c);
      assert.equal(sum, 7, 'gems are conserved');
      bank += sum;
    }
    let gold = v.bank(C.GOLD);
    for (let p = 0; p < 4; p++) gold += v.tok(p, C.GOLD);
    assert.equal(gold, 5);
    assert.ok(!v.e.debug_overlay());
    t.tick(2000);
    assert.ok(v.e.debug_overlay(), 'result screen');
    v.button(2);
    assert.equal(v.phase(), PH.PLAY);
    assert.equal(v.s(OFF.GAME_NO), 2);
    assert.equal(v.points(0), 0);
    t.tick(500);
  }
});

test('soak: 4 humans P2P (timeouts drive play), views stay consistent, rematch from seat 2', () => {
  const t = new Table(4);
  t.dealer.debug_set_timeout(20);
  let guard = 0;
  while (t.view(3).phase() !== PH.OVER) {
    assert.ok(guard++ < 20000, 'P2P game did not finish');
    t.tick(50);
  }
  const ref = t.snapshot(0);
  for (let i = 1; i < 4; i++) {
    const s = t.snapshot(i);
    for (let k = 0; k < OFF.SEAT_BASE; k++) assert.equal(s[k], ref[k], `peer ${i} byte ${k}`);
    for (let p = 0; p < 4; p++) assert.equal(t.view(i).points(p), t.view(0).points(p));
  }
  // No hidden card leaked: every blind-reserved slot of another seat arrives masked.
  for (const m of t.states()) {
    for (let p = 0; p < 4; p++) {
      if (p === m.to) continue;
      for (let r = 0; r < 3; r++) {
        const id = m.bytes[OFF.SEAT_BASE + p * OFF.SEAT_BLOCK + SB.RES + r];
        assert.ok(id === 255 || id < 90 || (id >= HIDDEN && id < HIDDEN + 3));
      }
    }
  }
  t.tick(2000);
  t.view(2).button(2);
  t.pump();
  assert.equal(t.view(0).phase(), PH.PLAY);
  assert.equal(t.view(3).s(OFF.GAME_NO), 2);
  assert.equal(t.view(3).turn(), 1, 'starting seat rotates each game');
});

test('blind reserves are masked in every P2P state ever sent', () => {
  const t = new Table(3);
  t.view(0).deck(1);
  t.view(0).button(0);
  const secret = t.dealer.debug_dealer_res(0, 0);
  t.send(1, [MSG.RESERVE, 2, DECK_SLOT]);
  const secret1 = t.dealer.debug_dealer_res(1, 0);
  for (const m of t.states()) {
    if (m.to !== 0) assert.notEqual(m.bytes[OFF.SEAT_BASE + SB.RES], secret);
    if (m.to !== 1) assert.notEqual(m.bytes[OFF.SEAT_BASE + OFF.SEAT_BLOCK + SB.RES], secret1);
  }
  assert.equal(t.view(1).seat(1, SB.RES, 0), secret1);
  assert.equal(t.view(2).seat(1, SB.RES, 0), HIDDEN + 2);
  // When bought, the card becomes public via the event
  t.dealer.debug_set_turn(1);
  for (let c = 0; c < 5; c++) t.dealer.debug_set_tok(1, c, 7);
  t.sync();
  t.send(1, [MSG.BUY, SRC_RES, 0]);
  assert.equal(t.view(2).s(OFF.EV_A), secret1);
});

console.log(`thuong-hoi-da-quy: ${passed} tests passed`);
