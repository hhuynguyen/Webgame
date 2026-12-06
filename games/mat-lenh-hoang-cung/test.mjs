// Headless tests for Mật Lệnh Hoàng Cung: N game instances wired by an in-memory reliable bus
// that drops self-messages, like GameArena. Run from games/: node mat-lenh-hoang-cung/test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const wasmModule = new WebAssembly.Module(fs.readFileSync(path.join(DIR, 'game.wasm')));

// Mirrors assembly/shared.ts.
const PH = { LOBBY: 0, ROLES: 1, PROPOSE: 2, VOTE: 3, VOTE_REVEAL: 4, MISSION: 5, MISSION_REVEAL: 6, OVER: 7 };
const MSG = { HELLO: 1, PING: 2, PROPOSE: 3, VOTE: 4, SEAL: 5, CHECK: 6, MARK: 7, START: 8, REMATCH: 9, STATE: 20 };
const ROLE = { LOYAL: 0, TRAITOR: 1, CENSOR: 2 };
const RES = { NONE: 0, PASS: 1, FAIL: 2, CHAOS: 3 };
const S = {
  PHASE: 3, SEATS: 4, YOU: 5, ROUND: 6, LOYAL_WINS: 7, TRAITOR_WINS: 8, MY_ROLE: 14, TRAITORS: 15,
  CHECK_TARGET: 16, CHECK_RESULT: 17, APPROVE: 19, CENSOR: 29, STATE_LEN: 56,
};
const BTN = { EASY: 1, HARD: 2, START: 3, SUBMIT: 4, APPROVE: 5, REJECT: 6, SEAL_LOYAL: 7, SEAL_TRAITOR: 8, CHECK: 9, MARK: 10, REMATCH: 11, EXIT: 12 };
const TEAM_TABLE = { 5: [2, 3, 2, 3, 3], 6: [2, 3, 4, 3, 4], 7: [3, 4, 4, 5, 5], 8: [3, 4, 4, 5, 5] };
const TRAITORS = { 5: 2, 6: 2, 7: 3, 8: 3 };
const KEY = { UP: 1, DOWN: 2, LEFT: 4, RIGHT: 8, A1: 16, A2: 32, A3: 64, A4: 128 };

const ALLOWED_IMPORTS = new Set([
  'clear', 'fill_rect', 'fill_round_rect', 'stroke_round_rect', 'fill_ellipse', 'stroke_ellipse',
  'draw_text', 'draw_image', 'draw_image_rot', 'set_alpha', 'set_glow', 'set_text_align', 'set_font',
  'set_text_max_width', 'set_origin', 'play_sound', 'net_send', 'net_send_reliable', 'rand_u32',
  'now_ms', 'log', 'save_state', 'abort',
]);
const REQUIRED_EXPORTS = {
  game_init: 3, game_input: 1, game_update: 1, game_render: 0, game_on_packet: 2,
  net_buffer_ptr: 0, net_buffer_size: 0,
  game_pointer: 3, game_on_message: 2, game_player_name: 2, game_should_exit: 0,
};

const bits = (m) => { let c = 0; while (m) { c += m & 1; m >>>= 1; } return c; };

function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s;
  };
}

class Table {
  constructor(count, { seed = 4242, offline = [], names = true } = {}) {
    this.count = count;
    this.offline = new Set(offline);
    this.queue = [];
    this.sounds = [];
    this.draws = 0;
    this.received = Array.from({ length: count }, () => []); // MSG_STATE packets per seat
    const rand = makeRng(seed);
    this.games = [];
    for (let i = 0; i < count; i++) {
      let memory = null;
      const draw = () => { this.draws++; };
      const noop = () => {};
      const env = {
        clear: draw, fill_rect: draw, fill_round_rect: draw, stroke_round_rect: draw,
        fill_ellipse: draw, stroke_ellipse: draw, draw_image: draw, draw_image_rot: draw,
        draw_text: draw, set_alpha: noop, set_glow: noop, set_text_align: noop, set_font: noop,
        set_text_max_width: noop, set_origin: noop,
        play_sound: (id) => this.sounds.push([i, id]),
        rand_u32: () => rand() | 0,
        now_ms: () => 0,
        log: noop,
        save_state: noop,
        net_send: (ptr, len) => {
          const bytes = new Uint8Array(memory.buffer, ptr, len).slice();
          this.queue.push({ from: i, to: -1, bytes, reliable: false });
        },
        net_send_reliable: (to, ptr, len) => {
          assert.ok(len <= 16384, 'reliable packet too large');
          const bytes = new Uint8Array(memory.buffer, ptr, len).slice();
          this.queue.push({ from: i, to, bytes, reliable: true });
        },
        abort: (_m, _f, line, col) => { throw new Error(`wasm abort in seat ${i} at ${line}:${col}`); },
      };
      const inst = new WebAssembly.Instance(wasmModule, { env });
      memory = inst.exports.memory;
      this.games.push(inst.exports);
    }
    this.games.forEach((g, i) => {
      g.game_init(i, count, seed);
      if (names) {
        for (let p = 0; p < count; p++) {
          const enc = new TextEncoder().encode(`Quan ${p + 1}`);
          new Uint8Array(g.memory.buffer, g.net_buffer_ptr(), enc.length).set(enc);
          g.game_player_name(p, enc.length);
        }
      }
    });
    this.pump();
  }

  get dealer() { return this.games[0]; }
  get phase() { return this.dealer.debug_phase(); }

  deliver(to, from, bytes) {
    if (to === from) return; // GameArena drops self-messages
    if (this.offline.has(to) || this.offline.has(from)) return;
    const g = this.games[to];
    assert.ok(bytes.length <= g.net_buffer_size(), 'packet larger than net buffer');
    if (bytes[0] === MSG.STATE) this.received[to].push(bytes);
    new Uint8Array(g.memory.buffer, g.net_buffer_ptr(), bytes.length).set(bytes);
    g.game_on_message(from, bytes.length);
  }

  pump() {
    let guard = 0;
    while (this.queue.length) {
      assert.ok(guard++ < 20000, 'message storm');
      const { from, to, bytes } = this.queue.shift();
      const targets = to === -1 ? [...this.games.keys()] : [to];
      for (const t of targets) this.deliver(t, from, bytes);
    }
  }

  tick(ms, step = 50) {
    for (let t = 0; t < ms; t += step) {
      this.games.forEach((g, i) => { if (!this.offline.has(i)) g.game_update(Math.min(step, ms - t)); });
      this.pump();
    }
  }

  /** Raw action from seat `from` with the dealer's current phase id. */
  act(from, type, arg, idOverride) {
    const id = idOverride ?? this.dealer.debug_phase_id();
    this.deliver(0, from, new Uint8Array([type, id & 0xff, (id >> 8) & 0xff, arg]));
    this.pump();
  }

  /** Seat 0 acts through its own UI (exercises the self-message path). */
  press0(btn) {
    this.dealer.debug_view_press(btn);
    this.pump();
  }

  start(diff = 1) {
    this.tick(600);
    if (diff === 0) this.press0(BTN.EASY);
    this.press0(BTN.START);
    assert.equal(this.phase, PH.ROLES, 'match started from seat 0 UI');
  }

  toPropose() {
    let guard = 0;
    while (this.phase === PH.ROLES) { this.tick(100); assert.ok(guard++ < 100); }
    assert.equal(this.phase, PH.PROPOSE);
  }

  propose(mask) {
    const c = this.dealer.debug_chancellor();
    if (c === 0) {
      this.dealer.debug_view_set_sel(mask);
      this.press0(BTN.SUBMIT);
    } else this.act(c, MSG.PROPOSE, mask);
    assert.equal(this.phase, PH.VOTE, 'proposal accepted');
  }

  voteAll(approve) {
    for (let s = 0; s < this.count; s++) {
      if (this.phase !== PH.VOTE) break;
      if (s === 0) this.press0(approve ? BTN.APPROVE : BTN.REJECT);
      else this.act(s, MSG.VOTE, approve ? 1 : 0);
    }
  }

  sealAll(sabotageSeats = []) {
    const team = this.dealer.debug_team();
    for (let s = 0; s < this.count; s++) {
      if (!((team >> s) & 1) || this.phase !== PH.MISSION) continue;
      const sab = sabotageSeats.includes(s);
      if (s === 0) this.press0(sab ? BTN.SEAL_TRAITOR : BTN.SEAL_LOYAL);
      else this.act(s, MSG.SEAL, sab ? 1 : 0);
    }
  }

  waitPhase(ph, maxMs = 120000) {
    let t = 0;
    while (this.phase !== ph) { this.tick(100); t += 100; assert.ok(t < maxMs, `timed out waiting for phase ${ph}, at ${this.phase}`); }
  }

  /** One full edict: propose `mask`, all approve, given saboteurs. */
  edict(mask, saboteurs = []) {
    this.propose(mask);
    this.voteAll(true);
    assert.equal(this.phase, PH.VOTE_REVEAL);
    this.waitPhase(PH.MISSION);
    this.sealAll(saboteurs);
    assert.equal(this.phase, PH.MISSION_REVEAL);
    let guard = 0;
    while (this.phase === PH.MISSION_REVEAL) { this.tick(100); assert.ok(guard++ < 100); }
  }

  /** Team of the right size from `pool` (seat list), chancellor-agnostic. */
  pick(pool) {
    const need = this.dealer.debug_team_size();
    let m = 0;
    for (const s of pool.slice(0, need)) m |= 1 << s;
    assert.equal(bits(m), need, 'pool large enough');
    return m;
  }

  viewByte(seat, off) { return this.games[seat].debug_view_byte(off); }
}

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

// ---------- ABI ----------
test('imports are only allowed host functions', () => {
  for (const imp of WebAssembly.Module.imports(wasmModule)) {
    assert.equal(imp.module, 'env');
    assert.ok(ALLOWED_IMPORTS.has(imp.name), `unexpected import ${imp.name}`);
  }
});

test('required and optional exports exist with the right arity', () => {
  const t = new Table(1);
  const exp = t.dealer;
  assert.ok(exp.memory instanceof WebAssembly.Memory);
  for (const [name, arity] of Object.entries(REQUIRED_EXPORTS)) {
    assert.equal(typeof exp[name], 'function', `missing export ${name}`);
    assert.equal(exp[name].length, arity, `arity of ${name}`);
  }
  assert.ok(exp.net_buffer_size() >= S.STATE_LEN);
  for (const name of Object.keys(exp)) {
    if (name.startsWith('debug_')) assert.ok(typeof exp[name] === 'function');
  }
});

// ---------- Rules ----------
test('role and team tables for 5-8 seats; bots fill a small table', () => {
  for (const seats of [5, 6, 7, 8]) {
    const t = new Table(seats, { seed: 100 + seats });
    t.start();
    assert.equal(t.dealer.debug_seats(), seats);
    let traitors = 0; let censors = 0;
    for (let s = 0; s < seats; s++) {
      const r = t.dealer.debug_role(s);
      if (r === ROLE.TRAITOR) traitors++;
      if (r === ROLE.CENSOR) { censors++; assert.equal(t.dealer.debug_censor(), s); }
    }
    assert.equal(traitors, TRAITORS[seats], `traitors at ${seats}`);
    assert.equal(censors, 1);
    assert.equal(t.dealer.debug_team_size(), TEAM_TABLE[seats][0]);
  }
  const small = new Table(3);
  small.start();
  assert.equal(small.dealer.debug_seats(), 5, '3 humans + 2 bots');
});

function rigged(count = 5, seed = 9) {
  const t = new Table(count, { seed });
  t.start();
  t.dealer.debug_set_roles(0b11000, 1); // seats 3,4 traitors; seat 1 censor
  t.pump();
  t.toPropose();
  t.dealer.debug_set_chancellor(0);
  t.pump();
  return t;
}

test('loyal side wins with three passed edicts (seat 0 acts via its own UI)', () => {
  const t = rigged();
  for (let r = 0; r < 3; r++) {
    t.dealer.debug_set_chancellor(0); t.pump();
    t.edict(t.pick([0, 1, 2]));
    assert.equal(t.dealer.debug_hist_res(r), RES.PASS);
  }
  assert.equal(t.phase, PH.OVER);
  assert.equal(t.dealer.debug_winner(), 1);
  assert.equal(t.dealer.debug_wins(0), 3);
  for (let s = 0; s < 5; s++) assert.equal(t.viewByte(s, S.PHASE), PH.OVER, `view ${s} sees the end`);
});

test('traitor side wins with three sabotaged edicts; one sabotage is enough', () => {
  const t = rigged();
  for (let r = 0; r < 3; r++) {
    t.dealer.debug_set_chancellor(0); t.pump();
    t.edict(t.pick([3, 0, 1]), [3]);
    assert.equal(t.dealer.debug_hist_res(r), RES.FAIL);
  }
  assert.equal(t.dealer.debug_winner(), 2);
  assert.equal(t.dealer.debug_wins(1), 3);
});

test('three rejections in a row cause court chaos (traitor edict) and the chancellor rotates', () => {
  const t = rigged();
  for (let k = 0; k < 3; k++) {
    const c = t.dealer.debug_chancellor();
    t.propose(t.pick([c, (c + 1) % 5, (c + 2) % 5]));
    t.voteAll(false);
    assert.equal(t.phase, PH.VOTE_REVEAL);
    t.tick(2600);
    if (k < 2) {
      assert.equal(t.dealer.debug_rejects(), k + 1);
      assert.equal(t.dealer.debug_chancellor(), (c + 1) % 5, 'chancellor rotates after a rejection');
    }
  }
  assert.equal(t.dealer.debug_hist_res(0), RES.CHAOS);
  assert.equal(t.dealer.debug_wins(1), 1);
  assert.equal(t.dealer.debug_rejects(), 0);
  assert.equal(t.dealer.debug_round(), 1);
});

test('a tied vote fails (needs a strict majority) and an approval resets the reject track', () => {
  const t = rigged(6, 12);
  t.dealer.debug_set_roles(0b110000, 1); t.pump();
  t.propose(t.pick([0, 1, 2]));
  for (let s = 0; s < 6; s++) {
    if (s === 0) t.press0(BTN.APPROVE); else t.act(s, MSG.VOTE, s < 3 ? 1 : 0);
  }
  t.tick(2600);
  assert.equal(t.dealer.debug_rejects(), 1, '3 of 6 is not a majority');
  t.propose(t.pick([t.dealer.debug_chancellor(), 0, 1, 2]));
  t.voteAll(true);
  t.tick(2600);
  assert.equal(t.phase, PH.MISSION);
  assert.equal(t.dealer.debug_rejects(), 0);
});

test('five edicts at most: traitors win if loyalists never reach three', () => {
  const t = rigged();
  const results = [[], [3], [], [4], [3]];
  for (const sab of results) {
    if (t.phase === PH.OVER) break;
    t.dealer.debug_set_chancellor(0); t.pump();
    t.edict(t.pick(sab.length ? [sab[0], 0, 1] : [0, 1, 2]), sab);
  }
  assert.equal(t.phase, PH.OVER);
  assert.equal(t.dealer.debug_winner(), 2);
  assert.equal(t.dealer.debug_round(), 5);
});

// ---------- Anti-cheat ----------
test('rejects forged, out-of-turn, wrong-size, stale and malformed actions', () => {
  const t = rigged();
  const id = t.dealer.debug_phase_id();
  t.act(2, MSG.PROPOSE, 0b00011); // not the chancellor
  assert.equal(t.phase, PH.PROPOSE);
  t.dealer.debug_set_chancellor(2); t.pump();
  t.act(2, MSG.PROPOSE, 0b00111); // 3 seats, need 2
  assert.equal(t.phase, PH.PROPOSE);
  t.act(2, MSG.PROPOSE, 0b1100000); // seats outside the table
  assert.equal(t.phase, PH.PROPOSE);
  t.act(2, MSG.PROPOSE, 0b00110, (id + 7) & 0xffff); // stale phase id
  assert.equal(t.phase, PH.PROPOSE);
  t.deliver(0, 2, new Uint8Array([MSG.PROPOSE, id & 0xff, id >> 8])); // short packet
  t.deliver(0, 2, new Uint8Array([MSG.PROPOSE, id & 0xff, id >> 8, 6, 0])); // long packet
  t.deliver(0, 2, new Uint8Array([99, 1, 2, 3])); // unknown type
  t.games[0].game_on_message(9, 4); // seat outside the room
  t.games[0].game_on_message(-1, 4);
  assert.equal(t.phase, PH.PROPOSE);
  t.deliver(0, 3, new Uint8Array([MSG.START, 0])); // only seat 0 may start
  t.deliver(0, 3, new Uint8Array([MSG.REMATCH]));
  assert.equal(t.phase, PH.PROPOSE);
  t.act(2, MSG.PROPOSE, 0b00110);
  assert.equal(t.phase, PH.VOTE);
  t.act(1, MSG.VOTE, 1);
  t.act(1, MSG.VOTE, 0); // double vote ignored
  t.act(2, MSG.VOTE, 7); // bad value
  assert.equal(t.dealer.debug_voted(), 0b00010);
  t.act(3, MSG.SEAL, 1); // wrong phase
  for (const s of [0, 2, 3, 4]) s === 0 ? t.press0(BTN.APPROVE) : t.act(s, MSG.VOTE, 1);
  t.waitPhase(PH.MISSION);
  t.act(3, MSG.SEAL, 1); // traitor not on team {1,2}
  assert.equal(t.dealer.debug_sealed(), 0);
  t.act(1, MSG.SEAL, 1); // loyal censor may not sabotage
  t.act(2, MSG.SEAL, 1); // loyal may not sabotage
  assert.equal(t.dealer.debug_sealed(), 0, 'loyal sabotage refused');
  t.act(2, MSG.SEAL, 0);
  t.act(2, MSG.SEAL, 0); // double seal ignored
  assert.equal(t.dealer.debug_sealed(), 0b00100);
});

test('censor check: only the censor, only once, only from the second edict', () => {
  const t = rigged();
  t.act(1, MSG.CHECK, 3);
  assert.equal(t.dealer.debug_check_target(), 255, 'not before edict 2');
  t.edict(t.pick([0, 1, 2]));
  t.act(2, MSG.CHECK, 3); // not the censor
  assert.equal(t.dealer.debug_check_target(), 255);
  t.act(1, MSG.CHECK, 1); // self
  assert.equal(t.dealer.debug_check_target(), 255);
  t.act(1, MSG.CHECK, 3);
  assert.equal(t.dealer.debug_check_target(), 3);
  t.act(1, MSG.CHECK, 4); // only once
  assert.equal(t.dealer.debug_check_target(), 3);
  assert.equal(t.viewByte(1, S.CHECK_RESULT), 1, 'censor learns seat 3 is a traitor');
  for (const s of [0, 2, 3, 4]) assert.equal(t.viewByte(s, S.CHECK_RESULT), 255, `seat ${s} does not learn the check`);
});

test('suspicion marks are public, cannot target self, and can be cleared', () => {
  const t = rigged();
  t.deliver(0, 2, new Uint8Array([MSG.MARK, 4])); t.pump();
  assert.equal(t.dealer.debug_mark(2), 4);
  for (let s = 0; s < 5; s++) assert.equal(t.viewByte(s, 45 + 2), 4);
  t.deliver(0, 2, new Uint8Array([MSG.MARK, 2])); t.pump();
  assert.equal(t.dealer.debug_mark(2), 4, 'self mark refused');
  t.deliver(0, 2, new Uint8Array([MSG.MARK, 255])); t.pump();
  assert.equal(t.dealer.debug_mark(2), 255);
  // Seat 0 marks with the keyboard: cursor to seat 3, Z.
  t.dealer.debug_view_set_cursor(3);
  t.dealer.game_input(KEY.A3); t.dealer.game_input(0); t.pump();
  assert.equal(t.dealer.debug_mark(0), 3);
});

test('keyboard input on a client seat votes and seals', () => {
  const t = rigged();
  t.propose(t.pick([0, 1]));
  t.games[1].game_input(KEY.A1); t.games[1].game_input(0); t.pump(); // Space = approve
  assert.equal(t.dealer.debug_voted() & 2, 2);
  t.games[2].game_input(KEY.A2); t.games[2].game_input(0); t.pump(); // Shift = reject
  assert.equal(t.dealer.debug_voted() & 4, 4);
});

test('spoofed state from a non-dealer seat is ignored by clients', () => {
  const t = rigged();
  const fake = new Uint8Array(S.STATE_LEN);
  fake[0] = MSG.STATE; fake[S.PHASE] = PH.OVER; fake[S.SEATS] = 5; fake[S.YOU] = 1;
  t.deliver(1, 2, fake);
  assert.equal(t.viewByte(1, S.PHASE), PH.PROPOSE);
  const wrongSeat = new Uint8Array(S.STATE_LEN); wrongSeat[0] = MSG.STATE; wrongSeat[S.SEATS] = 5; wrongSeat[S.YOU] = 3; wrongSeat[S.PHASE] = PH.OVER;
  t.deliver(1, 0, wrongSeat); // addressed to another seat
  assert.equal(t.viewByte(1, S.PHASE), PH.PROPOSE);
  t.deliver(1, 0, new Uint8Array([MSG.STATE, 1, 2])); // short
  assert.equal(t.viewByte(1, S.PHASE), PH.PROPOSE);
});

// ---------- Hidden information ----------
test('each seat only ever receives its own secrets', () => {
  const t = new Table(6, { seed: 77 });
  t.start();
  t.dealer.debug_all_bots(1);
  t.waitPhase(PH.OVER, 900000);
  const roles = [...Array(6).keys()].map((s) => t.dealer.debug_role(s));
  for (let s = 1; s < 6; s++) {
    assert.ok(t.received[s].length > 10, `seat ${s} got states`);
    for (const p of t.received[s]) {
      assert.equal(p.length, S.STATE_LEN);
      assert.equal(p[S.YOU], s, 'addressed to its seat');
      const over = p[S.PHASE] === PH.OVER;
      const inMatch = p[S.PHASE] !== PH.LOBBY;
      if (inMatch) assert.equal(p[S.MY_ROLE], roles[s]);
      if (!over && roles[s] !== ROLE.TRAITOR) assert.equal(p[S.TRAITORS], 0, 'loyal seats never see traitors');
      if (!over && roles[s] !== ROLE.CENSOR) {
        assert.equal(p[S.CHECK_RESULT], 255);
        assert.equal(p[S.CENSOR], 255);
      }
      if (p[S.PHASE] === PH.VOTE) assert.equal(p[S.APPROVE], 0, 'ballots secret until reveal');
    }
  }
  const last = t.received[1].at(-1);
  assert.equal(last[S.PHASE], PH.OVER);
  assert.ok(last[S.TRAITORS] !== 0, 'roles revealed at the end');
});

// ---------- Sync / handshake / disconnect ----------
test('views stay in sync with the dealer across a bot-played match', () => {
  const t = new Table(4, { seed: 5 });
  t.start(0);
  t.dealer.debug_all_bots(1);
  for (let i = 0; i < 40 && t.phase !== PH.OVER; i++) {
    t.tick(1500);
    for (let s = 0; s < 4; s++) {
      assert.equal(t.viewByte(s, S.PHASE), t.phase, `seat ${s} phase`);
      assert.equal(t.viewByte(s, S.ROUND), t.dealer.debug_round());
      assert.equal(t.viewByte(s, S.LOYAL_WINS), t.dealer.debug_wins(0));
      assert.equal(t.viewByte(s, S.TRAITOR_WINS), t.dealer.debug_wins(1));
    }
  }
});

test('late peer: bot holds its seat until HELLO, then it gets the full state', () => {
  const t = new Table(3, { offline: [2] });
  t.start();
  assert.equal(t.dealer.debug_bots() & 4, 4, 'unheard seat played by a bot');
  assert.equal(t.games[2].debug_view_got_state(), 0);
  t.offline.delete(2);
  t.tick(700); // its HELLO goes out within 500 ms
  assert.equal(t.games[2].debug_view_got_state(), 1);
  assert.equal(t.dealer.debug_bots() & 4, 0, 'seat handed back to the human');
  assert.equal(t.viewByte(2, S.PHASE), t.phase);
  assert.equal(t.viewByte(2, S.MY_ROLE), t.dealer.debug_role(2));
});

test('silent seat is taken over by a bot after ~5 s and the match keeps going', () => {
  const t = new Table(3, { seed: 31 });
  t.start();
  t.toPropose();
  t.offline.add(1);
  t.tick(6000);
  assert.equal(t.dealer.debug_bots() & 2, 2);
  t.offline.add(2);
  t.waitPhase(PH.OVER, 900000);
  assert.ok(t.dealer.debug_winner() > 0);
});

// ---------- Solo / rematch / exit ----------
test('solo: one human plus four bots plays a whole match, then rematch and exit', () => {
  const t = new Table(1, { seed: 2024 });
  t.start();
  assert.equal(t.dealer.debug_seats(), 5);
  t.waitPhase(PH.OVER, 1200000); // seat 0 idle: timers take default actions
  assert.ok(t.dealer.debug_winner() === 1 || t.dealer.debug_winner() === 2);
  t.press0(BTN.REMATCH);
  assert.equal(t.phase, PH.ROLES);
  assert.equal(t.dealer.debug_match(), 1);
  assert.equal(t.dealer.debug_round(), 0);
  assert.equal(t.dealer.game_should_exit(), 0);
  t.press0(BTN.EXIT);
  assert.equal(t.dealer.game_should_exit(), 1);
});

test('start button works with a real pointer click (press edge only)', () => {
  const t = new Table(2);
  t.tick(600);
  const g = t.dealer;
  g.game_pointer(640, 557, 1); g.game_pointer(640, 557, 1); // held: one click only
  t.pump();
  assert.equal(t.phase, PH.ROLES);
  g.game_pointer(640, 557, 0);
});

test('easy and hard bot tables both finish matches; hard loyal bots catch traitors sometimes', () => {
  const winsByDiff = [0, 0];
  for (const diff of [0, 1]) {
    for (let k = 0; k < 12; k++) {
      const t = new Table(1, { seed: 900 + k, names: false });
      t.start(diff);
      t.dealer.debug_all_bots(1);
      t.waitPhase(PH.OVER, 1200000);
      if (t.dealer.debug_winner() === 1) winsByDiff[diff]++;
    }
  }
  console.log(`    loyal wins: easy ${winsByDiff[0]}/12, hard ${winsByDiff[1]}/12`);
  assert.ok(winsByDiff[1] >= 1, 'hard loyal bots catch traitors sometimes');
});

// ---------- Soak ----------
test('soak: several matches with random input, render every frame, memory stable', () => {
  const t = new Table(5, { seed: 99 });
  const rnd = makeRng(1234);
  t.start();
  t.dealer.debug_all_bots(1);
  let mem0 = null;
  let matches = 0;
  let frames = 0;
  while (matches < 4) {
    for (let i = 0; i < t.count; i++) {
      const g = t.games[i];
      const r = rnd();
      g.game_input(r & 0xff & (i === 0 ? 0b1001100 : 0xff));
      g.game_pointer((r >>> 8) % 1280, (r >>> 18) % 720, (r >>> 30) & 1);
      g.game_update(16 + (r % 20));
      g.game_render();
    }
    t.pump();
    frames++;
    if (t.phase === PH.OVER) {
      matches++;
      if (mem0 === null) mem0 = t.games.map((g) => g.memory.buffer.byteLength);
      t.press0(BTN.REMATCH);
      t.dealer.debug_all_bots(1);
    }
    assert.ok(frames < 200000, 'soak stalled');
  }
  assert.ok(frames > 3000, `ran ${frames} frames`);
  t.games.forEach((g, i) => assert.equal(g.memory.buffer.byteLength, mem0[i], `seat ${i} memory stable`));
  assert.ok(t.draws / (frames * t.count) < 1500, 'draw budget per frame');
});

// ---------- Run ----------
let failed = 0;
for (const { name, fn } of tests) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}\n     ${e.stack.split('\n').slice(0, 3).join('\n     ')}`);
  }
}
console.log(`\nmat-lenh-hoang-cung: ${tests.length - failed}/${tests.length} passed`);
if (failed) process.exit(1);
