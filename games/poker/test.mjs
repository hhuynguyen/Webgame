// Headless Texas Hold'em ranking, equity, privacy and betting tests.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const wasmModule = new WebAssembly.Module(fs.readFileSync(path.join(DIR, 'game.wasm')));
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const SUITS = { s: 0, c: 1, d: 2, h: 3 };
const card = (name) => RANKS.indexOf(name.slice(0, -1)) * 4 + SUITS[name.slice(-1)];
const hand = (names) => names.split(' ').map(card);
const PH = { PREFLOP: 1, FLOP: 2, TURN: 3, RIVER: 4, SHOWDOWN: 5, TOURNAMENT_OVER: 6 };
const ACT = { FOLD: 0, CALL: 1, RAISE: 2, ALL_IN: 3 };
const MSG = { ACTION: 2, NEXT_HAND: 3, STATE: 10 };
const NO_CARD = 255;

class Peer {
  constructor(index, bus, seed) {
    this.index = index;
    let rng = seed >>> 0 || 1;
    const noop = () => {};
    const env = {
      clear: noop, fill_rect: noop, fill_round_rect: noop, stroke_round_rect: noop,
      fill_ellipse: noop, stroke_ellipse: noop, draw_text: noop,
      set_alpha: noop, set_glow: noop, set_text_align: noop, set_font: noop,
      set_text_max_width: noop, play_sound: noop,
      rand_u32: () => {
        rng ^= rng << 13;
        rng >>>= 0;
        rng ^= rng >>> 17;
        rng ^= rng << 5;
        rng >>>= 0;
        return rng | 0;
      },
      net_send_reliable: (to, ptr, len) => bus(index, to, new Uint8Array(this.e.memory.buffer, ptr, len).slice()),
      abort: (_message, _file, line) => { throw new Error(`wasm abort at ${line}`); },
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
}

class Table {
  constructor(count, seed = 41) {
    this.queue = [];
    this.players = count;
    const bus = (from, to, bytes) => {
      if (to === from) return;
      this.queue.push({ from, to, bytes });
    };
    this.peers = Array.from({ length: count }, (_, i) => new Peer(i, bus, seed + i * 7919));
    this.peers.forEach((p, i) => p.e.game_init(i, count, seed + i));
    this.pump();
  }

  get dealer() { return this.peers[0].e; }

  pump() {
    let guard = 0;
    while (this.queue.length) {
      assert.ok(guard++ < 1000, 'message loop');
      const { from, to, bytes } = this.queue.shift();
      if (to === -1) {
        for (let i = 0; i < this.players; i++) if (i !== from) this.peers[i].deliver(from, bytes);
      } else {
        this.peers[to]?.deliver(from, bytes);
      }
    }
  }

  act(seat, action, amount = 0) {
    const bytes = Uint8Array.from([MSG.ACTION, action, amount & 255, (amount >> 8) & 255]);
    this.peers[0].write(bytes);
    this.dealer.game_on_message(seat, bytes.length);
    this.pump();
  }

  nextHand() {
    const bytes = Uint8Array.from([MSG.NEXT_HAND]);
    this.peers[0].write(bytes);
    this.dealer.game_on_message(0, bytes.length);
    this.pump();
  }

  setStack(seat, amount) {
    this.dealer.debug_set_stack(seat, amount);
    this.pump();
  }

  checkThroughShowdown(limit = 20) {
    let steps = 0;
    while (this.dealer.debug_phase() >= PH.PREFLOP && this.dealer.debug_phase() <= PH.RIVER && steps++ < limit) {
      const seat = this.dealer.debug_turn();
      assert.ok(seat >= 0 && seat < this.players, `valid action seat during phase ${this.dealer.debug_phase()}`);
      this.act(seat, ACT.CALL);
    }
    assert.ok(steps < limit, 'hand reaches showdown');
    assert.equal(this.dealer.debug_phase(), PH.SHOWDOWN);
  }
}

function category(names) {
  return score(names) >>> 24;
}

function score(names) {
  const cards = hand(names);
  const peer = new Peer(0, () => {}, 1);
  peer.write(cards);
  return peer.e.debug_eval(cards.length);
}

const categories = [
  ['high card', 'As Kd 9c 6h 2s', 0],
  ['one pair', 'As Ah Kc Qd 8s', 1],
  ['two pair', 'As Ah Ks Kh 2d', 2],
  ['three of a kind', '7s 7h 7d Qc Js', 3],
  ['straight', '9s 10h Jd Qc Ks', 4],
  ['flush', 'As Ks 9s 6s 2s', 5],
  ['full house', 'Qs Qh Qd 7c 7h', 6],
  ['four of a kind', '9s 9h 9d 9c As', 7],
  ['straight flush', '5h 6h 7h 8h 9h', 8],
  ['royal flush', '10s Js Qs Ks As', 8],
];
for (const [name, cards, expected] of categories) {
  assert.equal(category(cards), expected, `${name} category`);
}
assert.ok(score('As Ah Kc Qd 8s') > score('Ks Kh Ac Qd 8s'), 'pair rank breaks ties');
assert.equal(category('As 2h 3d 4c 5s'), 4, 'wheel straight is recognized');
console.log('ok hand ranks: all nine categories, kicker ordering and wheel');

{
  const peer = new Peer(0, () => {}, 8);
  assert.equal(peer.e.debug_required_equity(100, 25), 20, 'call equity uses the current pot plus the call');
  assert.equal(peer.e.debug_required_equity(80, 40), 34, 'required equity rounds up');
  assert.equal(peer.e.debug_should_fold_bot(23, 100, 25, 500), 1, 'bot folds below pot odds plus safety margin');
  assert.equal(peer.e.debug_should_fold_bot(24, 100, 25, 500), 0, 'bot continues at the safety threshold');
  assert.equal(peer.e.debug_should_reraise_bot(68, 100, 25, 500, 100, 75, 20), 1,
    'strong equity re-raises when the stack can make a legal raise');
  assert.equal(peer.e.debug_should_reraise_bot(90, 100, 25, 30, 100, 75, 20), 0,
    'short stacks do not attempt an illegal re-raise');
  assert.equal(peer.e.debug_should_value_bet(68, 1, 1), 1, 'late position lowers the value-bet threshold');
  assert.equal(peer.e.debug_should_value_bet(68, 4, 0), 0, 'more opponents raise the value-bet threshold');
  console.log('ok bot strategy: pot odds, risk margin, raise legality and table pressure');
}

{
  const peer = new Peer(0, () => {}, 2);
  const board = hand('2c 4d 6h 8s 10c');
  peer.write(board);
  assert.equal(peer.e.debug_equity(card('As'), card('Ah'), 5, 0, 7), 100, 'no opponents is a guaranteed win');
  const first = peer.e.debug_equity(card('As'), card('Ah'), 3, 3, 123);
  const second = peer.e.debug_equity(card('As'), card('Ah'), 3, 3, 123);
  assert.equal(first, second, 'equity sampling is deterministic');
  assert.ok(first >= 0 && first <= 100, `equity is a percentage: ${first}`);
  console.log(`ok Monte Carlo equity: deterministic ${first}% sample`);
}

{
  const table = new Table(2);
  assert.equal(table.dealer.debug_phase(), PH.PREFLOP);
  assert.notEqual(table.peers[0].e.debug_view_hole(0, 0), NO_CARD, 'player sees own hole card');
  assert.equal(table.peers[0].e.debug_view_hole(1, 0), NO_CARD, 'dealer view hides opponent hole card');
  assert.equal(table.peers[1].e.debug_view_hole(0, 0), NO_CARD, 'remote state hides other hole card');
  assert.notEqual(table.peers[1].e.debug_view_hole(1, 0), NO_CARD, 'remote player sees own hole card');

  table.checkThroughShowdown();
  assert.notEqual(table.peers[1].e.debug_view_hole(0, 0), NO_CARD, 'live opponent cards are revealed at showdown');
  const chips = [0, 1].reduce((sum, seat) => sum + table.dealer.debug_stack(seat), 0);
  assert.equal(chips, 2000, 'showdown distributes the pot without creating or losing chips');
  table.nextHand();
  assert.equal(table.dealer.debug_phase(), PH.PREFLOP, 'host can deal the next hand');
  console.log('ok heads-up hand: blinds, four betting streets, showdown, chip conservation and hole-card privacy');
}

{
  const table = new Table(2, 73);
  assert.equal(table.dealer.debug_timer(), 30);
  table.peers[0].e.game_update(29000);
  table.pump();
  assert.equal(table.dealer.debug_timer(), 1);
  assert.equal(table.peers[1].e.debug_view_phase(), PH.PREFLOP, 'timer updates reach the other player');
  table.peers[0].e.game_update(1000);
  table.pump();
  assert.equal(table.dealer.debug_phase(), PH.SHOWDOWN, 'unanswered bet is folded automatically');
  assert.equal(table.dealer.debug_stack(1), 1010);
  console.log('ok 30-second Poker timer broadcasts and folds instead of risking a call');
}

{
  const table = new Table(2, 99);
  table.act(0, ACT.FOLD);
  assert.equal(table.dealer.debug_phase(), PH.SHOWDOWN);
  assert.equal(table.dealer.debug_stack(1), 1010, 'fold winner collects both blinds');
  table.nextHand();
  assert.equal(table.dealer.debug_phase(), PH.PREFLOP);
  console.log('ok folding awards the pot and rotates into a new hand');
}

{
  const table = new Table(2, 101);
  table.checkThroughShowdown();
  table.setStack(0, 0);
  table.nextHand();
  assert.equal(table.dealer.debug_phase(), PH.TOURNAMENT_OVER);
  assert.equal(table.peers[0].e.game_should_exit(), 0, 'bust notice remains visible briefly');
  table.peers[0].e.game_update(2500);
  assert.equal(table.peers[0].e.game_should_exit(), 1, 'busted player is sent back to the hub');
  console.log('ok eliminated Poker player returns to the Game Hub after the notice');
}

{
  const table = new Table(3, 123);
  table.setStack(0, 50);
  table.setStack(1, 1000);
  table.setStack(2, 1000);
  table.act(0, ACT.ALL_IN);
  table.act(1, ACT.CALL);
  table.act(2, ACT.CALL);
  assert.equal(table.dealer.debug_phase(), PH.FLOP);
  assert.equal(table.dealer.debug_turn(), 1, 'small blind acts first postflop');
  table.act(1, ACT.RAISE, 100);
  table.act(2, ACT.CALL);
  while (table.dealer.debug_phase() >= PH.FLOP && table.dealer.debug_phase() <= PH.RIVER) {
    const seat = table.dealer.debug_turn();
    table.act(seat, ACT.CALL);
  }
  assert.equal(table.dealer.debug_phase(), PH.SHOWDOWN);
  const chips = [0, 1, 2].reduce((sum, seat) => sum + table.dealer.debug_stack(seat), 0);
  assert.equal(chips, 2080, 'main pot and side pot are awarded without losing chips');
  console.log('ok all-in side pot, street order and chip conservation');
}

{
  const table = new Table(1, 456);
  let guard = 0;
  while (table.dealer.debug_phase() >= PH.PREFLOP && table.dealer.debug_phase() <= PH.RIVER && guard++ < 200) {
    if (table.dealer.debug_turn() === 0) table.act(0, ACT.CALL);
    else {
      table.dealer.game_update(720);
      table.pump();
    }
  }
  assert.ok(guard < 200, 'solo bots complete the hand');
  assert.ok([PH.SHOWDOWN, PH.TOURNAMENT_OVER].includes(table.dealer.debug_phase()));
  table.peers.forEach((p) => p.e.game_render());
  console.log('ok solo table: bots act and Wasm renderer runs');
}
