// Headless rule tests: N game instances wired together by an in-memory reliable bus.
// Run: node quyen-luc-ngam/test.mjs (from games/) after `node build.mjs`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const wasmModule = new WebAssembly.Module(fs.readFileSync(path.join(DIR, 'game.wasm')));

// Mirrors assembly/shared.ts.
const R = { DUKE: 1, ASSASSIN: 2, CAPTAIN: 3, AMBASSADOR: 4, CONTESSA: 5, INQUISITOR: 6 };
const A = { INCOME: 1, FOREIGN_AID: 2, COUP: 3, TAX: 4, ASSASSINATE: 5, STEAL: 6, EXCHANGE: 7, EXAMINE: 8 };
const PH = {
  LOBBY: 0, ACTION: 1, CHALLENGE: 2, BLOCK: 3, BLOCK_CHALLENGE: 4, REVEAL: 5, LOSE: 6,
  EXCHANGE: 7, EXAMINE_SHOW: 8, EXAMINE_DECIDE: 9, OVER: 10, PROVE: 11,
};
const MSG = { HELLO: 1, ACTION: 2, CHALLENGE: 3, PASS: 4, BLOCK: 5, LOSE: 6, EXCHANGE: 7, SHOW: 8, DECIDE: 9, START: 10, PROVE: 11, VARIANT: 12 };

class Table {
  constructor(count, seed = 12345, offline = []) {
    this.count = count;
    // Players that have not loaded the game yet: messages to and from them are lost.
    this.offline = new Set(offline);
    this.queue = [];
    this.sounds = [];
    let rng = seed >>> 0 || 1;
    const rand = () => {
      rng ^= rng << 13;
      rng >>>= 0;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      rng >>>= 0;
      return rng | 0;
    };
    this.games = [];
    for (let i = 0; i < count; i++) {
      let memory = null;
      const noop = () => {};
      const env = {
        clear: noop, fill_rect: noop, fill_round_rect: noop, stroke_round_rect: noop,
        fill_ellipse: noop, stroke_ellipse: noop, draw_image: noop, draw_image_rot: noop,
        draw_text: noop, set_alpha: noop, set_glow: noop, set_text_align: noop, set_font: noop,
        set_text_max_width: noop, set_origin: noop,
        play_sound: (id) => this.sounds.push([i, id]),
        rand_u32: rand,
        net_send_reliable: (to, ptr, len) => {
          const bytes = new Uint8Array(memory.buffer, ptr, len).slice();
          if (i === 0) this.queue.push({ from: 0, to, bytes });
          else this.queue.push({ from: i, to: 0, bytes });
        },
        abort: () => {
          throw new Error(`abort in player ${i}`);
        },
      };
      const instance = new WebAssembly.Instance(wasmModule, { env });
      memory = instance.exports.memory;
      this.games.push(instance.exports);
    }
    this.games.forEach((g, i) => g.game_init(i, count, 7));
    this.pump();
  }

  get dealer() {
    return this.games[0];
  }

  deliver(to, from, bytes) {
    if (this.offline.has(to) || this.offline.has(from)) return;
    const g = this.games[to];
    new Uint8Array(g.memory.buffer, g.net_buffer_ptr(), bytes.length).set(bytes);
    g.game_on_message(from, bytes.length);
  }

  pump() {
    let guard = 0;
    while (this.queue.length) {
      assert.ok(guard++ < 10000, 'message storm');
      const { from, to, bytes } = this.queue.shift();
      const targets = to === -1 ? [...this.games.keys()].filter((k) => k !== from) : [to];
      for (const t of targets) this.deliver(t, from, bytes);
    }
  }

  tick(ms, step = 50) {
    for (let t = 0; t < ms; t += step) {
      for (const g of this.games) g.game_update(Math.min(step, ms - t));
      this.pump();
    }
  }

  send(from, type, a = 0, b = 0) {
    const seq = this.dealer.debug_seq();
    const bytes = new Uint8Array([type, seq & 0xff, seq >> 8, a, b]);
    this.deliver(0, from, bytes);
    this.pump();
  }

  start(variant = 0) {
    this.tick(100); // HELLOs go out on the first update
    this.send(0, MSG.START, variant);
    assert.equal(this.phase, PH.ACTION, 'game started');
  }

  get phase() {
    return this.dealer.debug_phase();
  }
  get turn() {
    return this.dealer.debug_turn();
  }
  coins(p) {
    return this.dealer.debug_coins(p);
  }
  hidden(p) {
    return [0, 1].filter((c) => !this.dealer.debug_revealed(p, c)).length;
  }
  /** Rig the table: give `p` the turn with a known hand and coin count. */
  rig(p, hand, coins) {
    this.dealer.debug_set_hand(p, hand[0], hand[1]);
    if (coins !== undefined) this.dealer.debug_set_coins(p, coins);
  }
  setTurn(p) {
    this.dealer.debug_set_turn(p);
    this.pump();
  }
  passAll(except = []) {
    for (let p = 0; p < this.count; p++) {
      if (!except.includes(p) && this.dealer.debug_alive(p)) this.send(p, MSG.PASS);
    }
  }
  /**
   * Plays out a challenge: the dramatic pause, the claimant turning `card` over (or the
   * timeout default when omitted), then the result pause.
   */
  reveal(card) {
    assert.equal(this.phase, PH.REVEAL);
    this.tick(1400);
    if (this.phase === PH.PROVE) {
      if (card === undefined) this.tick(20100, 500);
      else this.send(this.dealer.debug_claimant(), MSG.PROVE, card);
    }
    assert.equal(this.phase, PH.REVEAL, 'result pause');
    this.tick(2400);
  }
  lose(p, card) {
    assert.equal(this.phase, PH.LOSE, 'expected a lose prompt');
    assert.equal(this.dealer.debug_loser(), p, 'wrong loser');
    if (this.hidden(p) === 1) this.tick(1100);
    else this.send(p, MSG.LOSE, card);
  }
  roleCounts() {
    const counts = new Map();
    const add = (r) => counts.set(r, (counts.get(r) ?? 0) + 1);
    for (let i = 0; i < this.dealer.debug_deck(); i++) add(this.dealer.debug_deck_role(i));
    for (let p = 0; p < this.count; p++) for (const c of [0, 1]) add(this.dealer.debug_role(p, c));
    return counts;
  }
}

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('lobby waits for every player, then deals', () => {
  const t = new Table(3);
  t.send(0, MSG.START, 0); // nobody else has said hello yet
  assert.equal(t.phase, PH.LOBBY);
  t.start();
  assert.equal(t.dealer.debug_deck(), 15 - 6);
  for (let p = 0; p < 3; p++) {
    assert.equal(t.coins(p), 2);
    assert.equal(t.hidden(p), 2);
  }
  const counts = t.roleCounts();
  for (const role of [R.DUKE, R.ASSASSIN, R.CAPTAIN, R.AMBASSADOR, R.CONTESSA]) assert.equal(counts.get(role), 3);
});

test('views only see their own hidden cards', () => {
  const t = new Table(3);
  t.start();
  for (let viewer = 0; viewer < 3; viewer++) {
    const g = t.games[viewer];
    assert.equal(g.debug_view_phase(), PH.ACTION);
    for (let p = 0; p < 3; p++) {
      for (const c of [0, 1]) {
        const seen = g.debug_view_role(p, c);
        if (p === viewer) assert.equal(seen, t.dealer.debug_role(p, c));
        else assert.equal(seen, 0, `player ${viewer} must not see ${p}'s card`);
      }
    }
  }
});

test('two players: the starting player gets one coin', () => {
  const t = new Table(2);
  t.start();
  const first = t.turn;
  assert.equal(t.coins(first), 1);
  assert.equal(t.coins(1 - first), 2);
});

test('income and turn order', () => {
  const t = new Table(3);
  t.start();
  t.setTurn(1);
  t.send(1, MSG.ACTION, A.INCOME, 255);
  assert.equal(t.coins(1), 3);
  assert.equal(t.turn, 2);
  t.send(2, MSG.ACTION, A.INCOME, 255);
  assert.equal(t.turn, 0);
});

test('only the current player may act; stale seq is ignored', () => {
  const t = new Table(3);
  t.start();
  t.setTurn(1);
  t.send(2, MSG.ACTION, A.INCOME, 255);
  assert.equal(t.coins(2), 2);
  const stale = t.dealer.debug_seq() - 1;
  t.deliver(0, 1, new Uint8Array([MSG.ACTION, stale & 0xff, stale >> 8, A.INCOME, 255]));
  assert.equal(t.coins(1), 2);
});

test('tax unchallenged gives 3', () => {
  const t = new Table(3);
  t.start();
  t.setTurn(0);
  t.send(0, MSG.ACTION, A.TAX, 255);
  assert.equal(t.phase, PH.CHALLENGE);
  t.passAll([0]);
  assert.equal(t.coins(0), 5);
  assert.equal(t.turn, 1);
});

test('failed challenge: truthful Duke, challenger loses, card is replaced', () => {
  const t = new Table(3);
  t.start();
  t.rig(0, [R.CONTESSA, R.DUKE]);
  t.setTurn(0);
  const deck = t.dealer.debug_deck();
  t.send(0, MSG.ACTION, A.TAX, 255);
  t.send(2, MSG.CHALLENGE);
  t.tick(1400);
  assert.equal(t.phase, PH.PROVE, 'claimant chooses the card to turn over');
  t.send(1, MSG.PROVE, 1);
  assert.equal(t.phase, PH.PROVE, 'only the claimant may answer');
  t.send(0, MSG.PROVE, 1);
  t.tick(2400);
  assert.equal(t.dealer.debug_deck(), deck, 'proven card went back and a new one was drawn');
  t.lose(2, 1);
  assert.ok(t.dealer.debug_revealed(2, 1));
  assert.equal(t.coins(0), 5, 'tax still resolves');
  assert.equal(t.turn, 1);
  assert.ok(t.sounds.some(([, id]) => id === 27), 'truth sting played');
});

test('caught bluffing: actor loses and the action fails', () => {
  const t = new Table(3);
  t.start();
  t.rig(0, [R.CAPTAIN, R.CONTESSA]);
  t.setTurn(0);
  t.send(0, MSG.ACTION, A.TAX, 255);
  t.send(1, MSG.CHALLENGE);
  t.reveal(1);
  assert.ok(t.dealer.debug_revealed(0, 1), 'the card turned over is the one lost');
  assert.equal(t.hidden(0), 1);
  assert.equal(t.coins(0), 2);
  assert.equal(t.hidden(1), 2);
  assert.equal(t.turn, 1);
});

test('assassination blocked by Contessa: coins stay spent', () => {
  const t = new Table(3);
  t.start();
  t.rig(0, [R.ASSASSIN, R.DUKE], 3);
  t.rig(1, [R.CONTESSA, R.DUKE]);
  t.setTurn(0);
  t.send(0, MSG.ACTION, A.ASSASSINATE, 1);
  assert.equal(t.coins(0), 0);
  t.passAll([0]);
  assert.equal(t.phase, PH.BLOCK);
  t.send(1, MSG.BLOCK, R.CONTESSA);
  assert.equal(t.phase, PH.BLOCK_CHALLENGE);
  t.passAll([1]);
  assert.equal(t.hidden(1), 2);
  assert.equal(t.coins(0), 0);
  assert.equal(t.turn, 1);
});

test('bluffed Contessa called: target loses both cards', () => {
  const t = new Table(3);
  t.start();
  t.rig(0, [R.ASSASSIN, R.DUKE], 3);
  t.rig(1, [R.CAPTAIN, R.DUKE]);
  t.setTurn(0);
  t.send(0, MSG.ACTION, A.ASSASSINATE, 1);
  t.passAll([0]);
  t.send(1, MSG.BLOCK, R.CONTESSA);
  t.send(0, MSG.CHALLENGE);
  t.reveal(0); // the bluff costs the card turned over
  t.lose(1, 1); // the assassination (auto: last card)
  assert.equal(!!t.dealer.debug_alive(1), false);
  assert.equal(t.turn, 2);
});

test('assassin caught bluffing gets the 3 coins back', () => {
  const t = new Table(3);
  t.start();
  t.rig(0, [R.DUKE, R.DUKE], 4);
  t.setTurn(0);
  t.send(0, MSG.ACTION, A.ASSASSINATE, 2);
  assert.equal(t.coins(0), 1);
  t.send(2, MSG.CHALLENGE);
  t.reveal(0);
  assert.equal(t.coins(0), 4);
  assert.equal(t.hidden(0), 1);
  assert.equal(t.hidden(2), 2);
});

test('challenged truthful assassin: target challenger can lose both cards', () => {
  const t = new Table(3);
  t.start();
  t.rig(0, [R.ASSASSIN, R.DUKE], 3);
  t.rig(1, [R.CAPTAIN, R.DUKE]);
  t.setTurn(0);
  t.send(0, MSG.ACTION, A.ASSASSINATE, 1);
  t.send(1, MSG.CHALLENGE);
  t.reveal();
  t.lose(1, 0);
  assert.equal(t.phase, PH.BLOCK, 'target may still block with a Contessa');
  t.send(1, MSG.PASS);
  t.lose(1, 1);
  assert.equal(!!t.dealer.debug_alive(1), false);
});

test('steal takes at most 2; Captain block challenged truthfully', () => {
  const t = new Table(3);
  t.start();
  t.rig(0, [R.CAPTAIN, R.DUKE]);
  t.rig(1, [R.DUKE, R.DUKE], 1);
  t.setTurn(0);
  t.send(0, MSG.ACTION, A.STEAL, 1);
  t.passAll([0]);
  t.send(1, MSG.PASS);
  assert.equal(t.coins(0), 3);
  assert.equal(t.coins(1), 0);

  t.rig(2, [R.CAPTAIN, R.DUKE], 4);
  t.setTurn(0);
  t.send(0, MSG.ACTION, A.STEAL, 2);
  t.passAll([0]);
  t.send(2, MSG.BLOCK, R.CAPTAIN);
  t.send(0, MSG.CHALLENGE);
  t.reveal();
  t.lose(0, 1);
  assert.equal(t.coins(2), 4, 'block held');
  assert.equal(t.coins(0), 3);
});

test('turning over the wrong card loses even with the role in hand', () => {
  const t = new Table(3);
  t.start();
  t.rig(0, [R.DUKE, R.CAPTAIN]);
  t.setTurn(0);
  t.send(0, MSG.ACTION, A.TAX, 255);
  t.send(2, MSG.CHALLENGE);
  t.reveal(1);
  assert.ok(t.dealer.debug_revealed(0, 1));
  assert.equal(t.hidden(2), 2, 'challenger was right about the card shown');
  assert.equal(t.coins(0), 2, 'tax cancelled');
});

test('prove timeout turns over the claimed role when held', () => {
  const t = new Table(3);
  t.start();
  t.rig(0, [R.CAPTAIN, R.DUKE]);
  t.setTurn(0);
  t.send(0, MSG.ACTION, A.TAX, 255);
  t.send(1, MSG.CHALLENGE);
  t.reveal();
  assert.equal(t.hidden(0), 2);
  t.lose(1, 0);
  assert.equal(t.coins(0), 5);
});

test('coins are capped at 10', () => {
  const t = new Table(3);
  t.start();
  t.rig(0, [R.DUKE, R.CAPTAIN], 8);
  t.setTurn(0);
  t.send(0, MSG.ACTION, A.TAX, 255);
  t.passAll([0]);
  assert.equal(t.coins(0), 10, 'tax at 8 stops at 10');
  t.rig(1, [R.CAPTAIN, R.DUKE], 9);
  t.rig(2, [R.DUKE, R.DUKE], 5);
  t.setTurn(1);
  t.send(1, MSG.ACTION, A.STEAL, 2);
  t.passAll([1]);
  t.send(2, MSG.PASS);
  assert.equal(t.coins(1), 10);
  assert.equal(t.coins(2), 4, 'only what fits is stolen');
});

test('wrong blocking roles are rejected', () => {
  const t = new Table(3);
  t.start();
  t.setTurn(0);
  t.send(0, MSG.ACTION, A.STEAL, 1);
  t.passAll([0]);
  t.send(1, MSG.BLOCK, R.DUKE);
  assert.equal(t.phase, PH.BLOCK);
  t.send(1, MSG.BLOCK, R.AMBASSADOR);
  assert.equal(t.phase, PH.BLOCK_CHALLENGE);
});

test('foreign aid: anyone may block with a Duke', () => {
  const t = new Table(4);
  t.start();
  t.setTurn(0);
  t.send(0, MSG.ACTION, A.FOREIGN_AID, 255);
  assert.equal(t.phase, PH.BLOCK, 'foreign aid cannot be challenged');
  t.send(3, MSG.BLOCK, R.DUKE);
  t.passAll([3]);
  assert.equal(t.coins(0), 2);
  t.send(1, MSG.ACTION, A.FOREIGN_AID, 255);
  t.passAll([1]);
  assert.equal(t.coins(1), 4);
});

test('coup costs 7, cannot be blocked, and is forced at 10 coins', () => {
  const t = new Table(3);
  t.start();
  t.rig(0, [R.DUKE, R.DUKE], 10);
  t.setTurn(0);
  t.send(0, MSG.ACTION, A.INCOME, 255);
  assert.equal(t.coins(0), 10, 'income refused at 10 coins');
  t.send(0, MSG.ACTION, A.COUP, 2);
  assert.equal(t.coins(0), 3);
  t.lose(2, 0);
  assert.equal(t.hidden(2), 1);
  assert.equal(t.turn, 1);
});

test('ambassador exchange keeps hand size and conserves the deck', () => {
  const t = new Table(3);
  t.start();
  t.setTurn(0);
  const before = t.roleCounts();
  t.send(0, MSG.ACTION, A.EXCHANGE, 255);
  t.passAll([0]);
  assert.equal(t.phase, PH.EXCHANGE);
  const pool = [0, 1, 2, 3].map((i) => t.games[0].debug_view_pool(i));
  assert.ok(pool.every((r) => r > 0), 'actor sees 4 cards');
  assert.equal(t.games[1].debug_view_pool(0), 0, 'others do not');
  t.send(0, MSG.EXCHANGE, 0b0101);
  assert.equal(t.phase, PH.ACTION);
  assert.equal(t.dealer.debug_role(0, 0), pool[0]);
  assert.equal(t.dealer.debug_role(0, 1), pool[2]);
  assert.deepEqual(t.roleCounts(), before);
});

test('deck choice in the lobby is synced to every player, late joiners included', () => {
  const t = new Table(3, 12345, [2]);
  t.tick(100);
  for (const g of t.games.slice(0, 2)) assert.equal(g.debug_view_next_variant(), 0);
  t.games[0].debug_set_variant(1);
  t.pump();
  assert.equal(t.games[0].debug_view_next_variant(), 1, 'dealer sees its choice');
  assert.equal(t.games[1].debug_view_next_variant(), 1, 'peer sees the dealer choice');
  // A non-dealer cannot change the deck.
  t.send(1, MSG.VARIANT, 0);
  assert.equal(t.games[1].debug_view_next_variant(), 1);
  // Player 2 loads late: its HELLO answer carries the current deck.
  t.offline.clear();
  t.tick(1100);
  assert.equal(t.games[2].debug_view_next_variant(), 1, 'late joiner sees the deck');
  t.games[0].debug_set_variant(0);
  t.pump();
  assert.ok(t.games.every((g) => g.debug_view_next_variant() === 0), 'toggle back reaches everyone');
  t.games[0].debug_set_variant(1);
  t.pump();
  // The dealer's start button uses the synced choice.
  t.games[0].debug_start();
  t.pump();
  assert.equal(t.phase, PH.ACTION);
  assert.equal(t.roleCounts().get(R.INQUISITOR), 3);
});

test('inquisitor variant: exchange draws 1, examine can force a swap', () => {
  const t = new Table(3);
  t.start(1);
  const counts = t.roleCounts();
  assert.equal(counts.get(R.INQUISITOR), 3);
  assert.equal(counts.get(R.AMBASSADOR), undefined);
  t.setTurn(0);
  t.send(0, MSG.ACTION, A.EXCHANGE, 255);
  t.passAll([0]);
  assert.equal(t.games[0].debug_view_pool(3), 0, 'only one card drawn');
  t.send(0, MSG.EXCHANGE, 0b011);

  t.rig(2, [R.CAPTAIN, R.DUKE]);
  t.setTurn(1);
  t.send(1, MSG.ACTION, A.EXAMINE, 2);
  t.passAll([1]);
  assert.equal(t.phase, PH.EXAMINE_SHOW);
  t.send(2, MSG.SHOW, 0);
  assert.equal(t.phase, PH.EXAMINE_DECIDE);
  assert.equal(t.games[1].debug_view_shown(), R.CAPTAIN);
  assert.equal(t.games[0].debug_view_shown(), 0, 'bystanders do not see it');
  t.send(1, MSG.DECIDE, 1);
  assert.equal(t.turn, 2);
  assert.ok(t.dealer.debug_role(2, 0) > 0, "forced swap drew a real card");
});

test('steal can be blocked by the Inquisitor in that variant', () => {
  const t = new Table(3);
  t.start(1);
  t.setTurn(0);
  t.send(0, MSG.ACTION, A.STEAL, 1);
  t.passAll([0]);
  t.send(1, MSG.BLOCK, R.AMBASSADOR);
  assert.equal(t.phase, PH.BLOCK);
  t.send(1, MSG.BLOCK, R.INQUISITOR);
  assert.equal(t.phase, PH.BLOCK_CHALLENGE);
});

test('timeouts: idle turn takes income, silent windows pass', () => {
  const t = new Table(3);
  t.start();
  t.setTurn(1);
  t.tick(31000, 500);
  assert.equal(t.coins(1), 3);
  assert.equal(t.turn, 2);
  t.send(2, MSG.ACTION, A.TAX, 255);
  t.tick(12500, 500);
  assert.equal(t.coins(2), 5);
});

test('last player standing wins', () => {
  const t = new Table(2);
  t.start();
  t.rig(0, [R.DUKE, R.DUKE], 7);
  t.setTurn(0);
  t.send(0, MSG.ACTION, A.COUP, 1);
  t.lose(1, 0);
  t.dealer.debug_set_coins(0, 7);
  t.setTurn(0);
  t.send(0, MSG.ACTION, A.COUP, 1);
  t.lose(1, 1);
  assert.equal(t.phase, PH.OVER);
  assert.equal(t.dealer.debug_winner(), 0);
  // Everyone sees all hands at the end.
  assert.equal(t.games[1].debug_view_role(0, 0), R.DUKE);
  t.send(0, MSG.START, 0);
  assert.equal(t.phase, PH.ACTION, 'rematch');
});

test('soak: random play always ends with one winner and conserves cards', () => {
  let rng = 99;
  const rand = (n) => {
    rng = (rng * 1103515245 + 12345) >>> 0;
    return (rng >>> 8) % n;
  };
  for (let game = 0; game < 40; game++) {
    const n = 2 + (game % 5);
    const t = new Table(n, 1000 + game);
    t.start(game % 2);
    let steps = 0;
    while (t.phase !== PH.OVER) {
      assert.ok(steps++ < 4000, `game ${game} did not finish`);
      const ph = t.phase;
      const turn = t.turn;
      if (ph === PH.ACTION) {
        const coins = t.coins(turn);
        let act = 1 + rand(game % 2 ? 8 : 7);
        if (coins >= 10) act = A.COUP;
        if ((act === A.COUP && coins < 7) || (act === A.ASSASSINATE && coins < 3)) act = A.INCOME;
        let target = rand(n);
        while (target === turn || !t.dealer.debug_alive(target)) target = (target + 1) % n;
        t.send(turn, MSG.ACTION, act, target);
      } else if (ph === PH.CHALLENGE || ph === PH.BLOCK_CHALLENGE) {
        const p = rand(n);
        if (rand(4) === 0) t.send(p, MSG.CHALLENGE);
        else t.passAll();
      } else if (ph === PH.BLOCK) {
        const roles = [R.DUKE, R.CONTESSA, R.CAPTAIN, R.AMBASSADOR, R.INQUISITOR];
        if (rand(3) === 0) for (let p = 0; p < n; p++) t.send(p, MSG.BLOCK, roles[rand(5)]);
        else t.passAll();
      } else if (ph === PH.PROVE) {
        t.send(t.dealer.debug_claimant(), MSG.PROVE, rand(2));
        if (t.phase === PH.PROVE) t.tick(20500, 500);
      } else if (ph === PH.LOSE) {
        const p = t.dealer.debug_loser();
        t.send(p, MSG.LOSE, rand(2));
        if (t.phase === PH.LOSE) t.tick(1100, 100);
      } else if (ph === PH.EXCHANGE) {
        const keep = t.hidden(turn);
        const size = keep + (game % 2 ? 1 : 2);
        const mask = keep === 2 ? (size === 4 ? 0b1010 : 0b110) : (size === 3 ? 0b100 : 0b10);
        t.send(turn, MSG.EXCHANGE, mask);
      } else if (ph === PH.EXAMINE_SHOW || ph === PH.EXAMINE_DECIDE) {
        t.tick(20500, 500);
      } else {
        t.tick(500, 100);
      }
      // While exchanging, the drawn cards sit in the actor's private pool.
      const counts = t.phase === PH.EXCHANGE ? new Map() : t.roleCounts();
      let total = t.phase === PH.EXCHANGE ? 15 : 0;
      for (const v of counts.values()) {
        assert.equal(v, 3, 'three copies of each role');
        total += v;
      }
      assert.equal(total, 15);
      for (let p = 0; p < n; p++) assert.ok(t.coins(p) >= 0 && t.coins(p) <= 10);
    }
    const w = t.dealer.debug_winner();
    assert.ok(t.dealer.debug_alive(w));
    for (let p = 0; p < n; p++) if (p !== w) assert.equal(!!t.dealer.debug_alive(p), false);
  }
});

let failed = 0;
for (const { name, fn } of tests) {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL  ${name}\n      ${err.stack.split('\n').slice(0, 3).join('\n      ')}`);
  }
}
console.log(`${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
