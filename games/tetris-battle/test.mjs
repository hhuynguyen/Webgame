// Headless logic tests for tetris-battle/game.wasm: node tetris-battle/test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const wasm = fs.readFileSync(path.join(DIR, 'game.wasm'));

const P = { I: 0, O: 1, T: 2, S: 3, Z: 4, J: 5, L: 6 };
const KEY = { UP: 1, DOWN: 2, DROP: 16, HOLD: 32 };
const STAT_NAMES = ['score', 'lines', 'attack', 'sent', 'combo', 'b2b', 'pending', 'phase', 'dead', 'evSpin', 'evLines', 'round', 'result', 'pieces', 'y'];

async function createGame(onSend = () => {}) {
  let memory;
  const sounds = [];
  const noop = () => {};
  const env = {
    clear: noop, fill_rect: noop, draw_text: noop, set_alpha: noop, set_glow: noop,
    set_text_align: noop, set_font: noop, log: noop, now_ms: () => 0,
    play_sound: (id) => sounds.push(id),
    net_send: (ptr, len) => onSend(new Uint8Array(memory.buffer, ptr, len).slice()),
    abort: () => { throw new Error('wasm abort'); },
  };
  const { instance } = await WebAssembly.instantiate(wasm, { env });
  const e = instance.exports;
  memory = e.memory;

  const game = {
    e,
    sounds,
    stats() {
      const view = new Int32Array(memory.buffer, e.debug_stats(), STAT_NAMES.length);
      return Object.fromEntries(STAT_NAMES.map((n, i) => [n, view[i]]));
    },
    /** rows: strings of 10 chars ('#' filled), aligned to the bottom of the 24-row board. */
    setRows(rows) {
      const board = new Uint8Array(memory.buffer, e.debug_board_ptr(), 240);
      board.fill(0);
      rows.forEach((row, i) => {
        const y = 24 - rows.length + i;
        for (let x = 0; x < 10; x++) board[y * 10 + x] = row[x] === '#' ? 8 : 0;
      });
    },
    garbageRows() {
      const board = new Uint8Array(memory.buffer, e.debug_board_ptr(), 240);
      let n = 0;
      for (let y = 0; y < 24; y++) if (board.slice(y * 10, y * 10 + 10).filter((v) => v === 8).length === 9) n++;
      return n;
    },
    deliver(bytes, from) {
      new Uint8Array(memory.buffer, e.net_buffer_ptr(), bytes.length).set(bytes);
      e.game_on_packet(from, bytes.length);
    },
    tick(ms, mask = 0) {
      e.game_input(mask);
      e.game_update(ms);
      e.game_render();
    },
    press(mask) {
      game.tick(16, mask);
      game.tick(16, 0);
    },
  };
  return game;
}

const TETRIS_SETUP = ['.........#', '.#########', '.#########', '.#########', '.#########'];
const TSD_SETUP = ['...#......', '###...####', '####.#####'];

function check(label, fn) {
  try {
    fn();
    console.log('ok  ', label);
  } catch (err) {
    console.error('FAIL', label);
    throw err;
  }
}

// ---------- Solo ----------
{
  const g = await createGame();
  g.e.game_init(0, 1, 123);
  g.tick(2500);
  check('countdown ends in playing phase', () => assert.equal(g.stats().phase, 1));

  g.setRows(TETRIS_SETUP);
  g.e.debug_set_piece(P.I, 1, -2, 20);
  g.press(KEY.DROP);
  let s = g.stats();
  check('tetris: 4 lines, 4 attack, b2b armed', () => {
    assert.equal(s.lines, 4);
    assert.equal(s.attack, 4);
    assert.equal(s.b2b, 1);
    assert.equal(s.evLines, 4);
  });

  g.setRows(TSD_SETUP);
  g.e.debug_set_piece(P.T, 1, 3, 21);
  g.press(KEY.UP);
  g.press(KEY.DROP);
  s = g.stats();
  check('T-spin double after tetris: 4 + B2B 1 + combo 1 = 6', () => {
    assert.equal(s.evSpin, 2);
    assert.equal(s.evLines, 2);
    assert.equal(s.attack, 4 + 6);
    assert.equal(s.b2b, 2);
    assert.equal(s.combo, 2);
  });
  check('spin sound played', () => assert.ok(g.sounds.includes(7)));

  g.setRows(['#.........']);
  g.e.debug_set_piece(P.O, 0, 3, 10);
  g.press(KEY.DROP);
  check('non-clearing piece resets combo, keeps B2B', () => {
    assert.equal(g.stats().combo, 0);
    assert.equal(g.stats().b2b, 2);
  });
}

{
  const g = await createGame();
  g.e.game_init(0, 1, 5);
  g.tick(2500);
  g.setRows(['###.......', '...#######', '.#########']);
  g.e.debug_set_piece(P.L, 1, 0, 21);
  g.press(KEY.UP);
  g.press(KEY.DROP);
  const s = g.stats();
  check('L-spin double counts as mini: 2 attack', () => {
    assert.equal(s.evSpin, 1);
    assert.equal(s.evLines, 2);
    assert.equal(s.attack, 2);
  });
}

{
  const g = await createGame();
  g.e.game_init(0, 1, 9);
  g.tick(2500);
  g.setRows(['....######', '....######']);
  g.e.debug_set_piece(P.I, 0, 0, 21);
  g.press(KEY.DROP);
  g.setRows(['....######']);
  g.e.debug_set_piece(P.I, 0, 0, 22);
  g.press(KEY.DROP);
  check('perfect clear sends +10', () => assert.ok(g.stats().attack >= 10, JSON.stringify(g.stats())));
}

{
  const g = await createGame();
  g.e.game_init(0, 1, 3);
  g.tick(2500);
  g.setRows([]);
  g.e.debug_set_piece(P.T, 0, 3, 4);
  g.tick(16, KEY.DOWN);
  check('soft drop tap moves exactly one row', () => assert.equal(g.stats().y, 5));
  for (let i = 0; i < 6; i++) g.tick(16, KEY.DOWN); // ~112 ms held
  check('holding Down waits before repeating', () => assert.equal(g.stats().y, 5));
  for (let i = 0; i < 25; i++) g.tick(16, KEY.DOWN); // +400 ms
  const y = g.stats().y;
  check(`holding Down descends steadily (row ${y}), not instantly`, () => {
    assert.ok(y >= 10 && y <= 14, `y=${y}`);
    assert.equal(g.stats().pieces, 0);
  });
}

// ---------- Versus over a simulated network ----------
{
  const queues = { a: [], b: [] };
  const a = await createGame((bytes) => queues.b.push(bytes));
  const b = await createGame((bytes) => queues.a.push(bytes));
  const flush = () => {
    for (const bytes of queues.a.splice(0)) a.deliver(bytes, 1);
    for (const bytes of queues.b.splice(0)) b.deliver(bytes, 0);
  };
  a.e.game_init(0, 2, 77);
  b.e.game_init(1, 2, 77);
  a.tick(2500);
  b.tick(2500);
  flush();

  a.setRows(TETRIS_SETUP);
  a.e.debug_set_piece(P.I, 1, -2, 20);
  a.press(KEY.DROP);
  flush();
  check('attack crosses the network as pending garbage', () => {
    assert.equal(a.stats().sent, 4);
    assert.equal(b.stats().pending, 4);
  });

  // Duplicate / reordered packets must not double the garbage.
  a.tick(60);
  const dupe = queues.b[0];
  flush();
  if (dupe) b.deliver(dupe, 0);
  check('duplicate packets are ignored', () => assert.equal(b.stats().pending, 4));

  b.setRows(['#.........']);
  b.e.debug_set_piece(P.O, 0, 3, 10);
  b.press(KEY.DROP);
  check('garbage rises after a non-clearing lock', () => {
    assert.equal(b.stats().pending, 0);
    assert.equal(b.garbageRows(), 4);
  });

  // Cancel: B gets 4 pending, then clears a tetris to cancel it.
  a.setRows(TETRIS_SETUP);
  a.e.debug_set_piece(P.I, 1, -2, 20);
  a.press(KEY.DROP);
  flush();
  b.setRows(TETRIS_SETUP);
  b.e.debug_set_piece(P.I, 1, -2, 20);
  b.press(KEY.DROP);
  flush();
  check('tetris (4) cancels 4 of 6 incoming (tetris + B2B + combo), sends nothing', () => {
    assert.equal(b.stats().pending, 2);
    assert.equal(b.stats().sent, 0);
  });

  // B tops out.
  b.setRows(Array(20).fill('#########.'));
  b.e.debug_set_piece(P.O, 0, 3, 2);
  b.press(KEY.DROP);
  flush();
  check('top out ends the match: B loses, A wins', () => {
    assert.equal(b.stats().result, 2);
    assert.equal(a.stats().result, 1);
    assert.equal(a.stats().phase, 2);
  });

  a.tick(700);
  b.tick(700);
  a.press(KEY.DROP);
  flush();
  check('one-sided rematch request waits', () => assert.equal(a.stats().phase, 2));
  b.press(KEY.DROP);
  flush();
  flush();
  check('both request rematch: round 1 starts on both', () => {
    assert.equal(a.stats().round, 1);
    assert.equal(b.stats().round, 1);
    assert.equal(a.stats().phase, 0);
    assert.equal(b.stats().phase, 0);
    assert.equal(b.stats().pending, 0);
  });
}

// ---------- 4-player battle ----------
{
  const queues = [[], [], [], []];
  const peers = await Promise.all(
    [0, 1, 2, 3].map((idx) =>
      createGame((bytes) => {
        for (let t = 0; t < 4; t++) if (t !== idx) queues[t].push({ from: idx, bytes });
      }),
    ),
  );
  const flushAll = () => {
    let moved = true;
    while (moved) {
      moved = false;
      for (let i = 0; i < 4; i++) {
        for (const msg of queues[i].splice(0)) {
          peers[i].deliver(msg.bytes, msg.from);
          moved = true;
        }
      }
    }
  };

  peers.forEach((p, i) => p.e.game_init(i, 4, 88));
  peers.forEach((p) => p.tick(2500));
  flushAll();

  peers[0].setRows(TETRIS_SETUP);
  peers[0].e.debug_set_piece(P.I, 1, -2, 20);
  peers[0].press(KEY.DROP);
  flushAll();
  check('4P: P0 tetris sends 4 pending garbage to P1, P2 and P3', () => {
    assert.equal(peers[0].stats().sent, 4);
    assert.equal(peers[1].stats().pending, 4);
    assert.equal(peers[2].stats().pending, 4);
    assert.equal(peers[3].stats().pending, 4);
  });

  // P1 tops out -> P1 loses, others keep playing.
  peers[1].setRows(Array(20).fill('#########.'));
  peers[1].e.debug_set_piece(P.O, 0, 3, 2);
  peers[1].press(KEY.DROP);
  flushAll();
  check('4P: first KO only eliminates P1', () => {
    assert.equal(peers[1].stats().result, 2);
    assert.equal(peers[1].stats().phase, 2);
    assert.equal(peers[0].stats().phase, 1);
    assert.equal(peers[2].stats().phase, 1);
    assert.equal(peers[3].stats().phase, 1);
  });

  // P2 and P3 top out -> P0 wins as last player standing.
  for (const idx of [2, 3]) {
    peers[idx].setRows(Array(20).fill('#########.'));
    peers[idx].e.debug_set_piece(P.O, 0, 3, 2);
    peers[idx].press(KEY.DROP);
  }
  flushAll();
  check('4P: last player standing wins', () => {
    assert.equal(peers[0].stats().phase, 2);
    assert.equal(peers[0].stats().result, 1);
    assert.equal(peers[2].stats().result, 2);
    assert.equal(peers[3].stats().result, 2);
  });

  // All 4 must request rematch before round 1 begins.
  peers.forEach((p) => p.tick(700));
  peers[0].press(KEY.DROP);
  peers[1].press(KEY.DROP);
  peers[2].press(KEY.DROP);
  flushAll();
  check('4P: partial rematch waits for 4th player', () => {
    assert.equal(peers[0].stats().phase, 2);
    assert.equal(peers[0].stats().round, 0);
  });
  peers[3].press(KEY.DROP);
  flushAll();
  check('4P: all 4 request rematch -> round 1 starts on all peers', () => {
    peers.forEach((p) => {
      assert.equal(p.stats().round, 1);
      assert.equal(p.stats().phase, 0);
      assert.equal(p.stats().pending, 0);
    });
  });
}

// ---------- Soak: random inputs never trap ----------
{
  const g = await createGame();
  g.e.game_init(0, 1, 42);
  let seed = 1;
  const rand = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32;
  let placed = 0;
  let prev = 0;
  for (let i = 0; i < 20000; i++) {
    g.tick(16, Math.floor(rand() * 256));
    const { pieces } = g.stats();
    if (pieces > prev) placed += pieces - prev;
    prev = pieces;
  }
  const rounds = g.stats().round;
  check(`20000 random frames: ${placed} pieces over ${rounds + 1} rounds, no trap`, () => {
    assert.ok(placed > 100);
    assert.ok(rounds > 0);
  });
}

console.log('all tetris-battle tests passed');
