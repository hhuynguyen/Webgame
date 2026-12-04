// Headless logic & multiplayer tests for tien-len-mien-nam/game.wasm
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const wasm = fs.readFileSync(path.join(DIR, 'game.wasm'));

const C = (rankIdx, suitIdx) => rankIdx * 4 + suitIdx;
// Ranks: 0=3..9=Q, 10=K, 11=A, 12=2 | Suits: 0=♠, 1=♣, 2=♦, 3=♥
const COMBO = { INVALID: 0, SINGLE: 1, PAIR: 2, TRIPLE: 3, STRAIGHT: 4, FOUR: 5, CONSEC_PAIRS: 6 };

async function createPeer(onSend = () => {}) {
  let memory;
  const sounds = [];
  const texts = [];
  const dec = new TextDecoder();
  let rngSeq = 1;
  const noop = () => {};
  const env = {
    clear: noop,
    fill_rect: noop,
    fill_round_rect: noop,
    stroke_round_rect: noop,
    fill_ellipse: noop,
    stroke_ellipse: noop,
    draw_text: (p, l) => texts.push(dec.decode(new Uint8Array(memory.buffer, p, l))),
    set_alpha: noop,
    set_glow: noop,
    set_text_align: noop,
    set_font: noop,
    set_text_max_width: noop,
    set_origin: noop,
    play_sound: (id) => sounds.push(id),
    rand_u32: () => (rngSeq = (rngSeq * 1664525 + 1013904223) >>> 0),
    net_send_reliable: (to, ptr, len) => onSend(to, new Uint8Array(memory.buffer, ptr, len).slice()),
    abort: (m, f, line) => {
      throw new Error(`wasm abort line ${line}`);
    },
  };
  const { instance } = await WebAssembly.instantiate(wasm, { env });
  const e = instance.exports;
  memory = e.memory;
  return {
    e,
    sounds,
    texts,
    deliver(from, bytes) {
      new Uint8Array(memory.buffer, e.net_buffer_ptr(), bytes.length).set(bytes);
      e.game_on_message(from, bytes.length);
    },
    evalCards(cards) {
      new Uint8Array(memory.buffer, e.net_buffer_ptr(), cards.length).set(cards);
      return e.debug_eval(cards.length);
    },
    setHand(seat, cards) {
      new Uint8Array(memory.buffer, e.net_buffer_ptr(), cards.length).set(cards);
      e.debug_set_hand(seat, cards.length);
    },
    tick(ms) {
      e.game_update(ms);
      e.game_render();
    },
  };
}

function check(label, fn) {
  try {
    fn();
    console.log('ok  ', label);
  } catch (err) {
    console.error('FAIL', label);
    throw err;
  }
}

// ---------- 1. Combo & Chặt rule tests ----------
{
  const p = await createPeer();
  p.e.game_init(0, 2, 42);

  check('single / pair / triple / straight evaluation', () => {
    assert.equal(p.evalCards([C(0, 0)]), COMBO.SINGLE);
    assert.equal(p.evalCards([C(5, 0), C(5, 3)]), COMBO.PAIR);
    assert.equal(p.evalCards([C(8, 0), C(8, 1), C(8, 2)]), COMBO.TRIPLE);
    assert.equal(p.evalCards([C(0, 0), C(1, 2), C(2, 1)]), COMBO.STRAIGHT);
    // 2 cannot appear in straight
    assert.equal(p.evalCards([C(10, 0), C(11, 1), C(12, 2)]), COMBO.INVALID);
  });

  check('Tứ Quý, 3 Đôi Thông, 4 Đôi Thông evaluation', () => {
    assert.equal(p.evalCards([C(7, 0), C(7, 1), C(7, 2), C(7, 3)]), COMBO.FOUR);
    assert.equal(
      p.evalCards([C(0, 0), C(0, 1), C(1, 0), C(1, 2), C(2, 1), C(2, 3)]),
      COMBO.CONSEC_PAIRS,
    );
    assert.equal(
      p.evalCards([C(0, 0), C(0, 1), C(1, 0), C(1, 2), C(2, 1), C(2, 3), C(3, 0), C(3, 2)]),
      COMBO.CONSEC_PAIRS,
    );
  });

  check('Chặt Heo, Đôi Heo, Tứ Quý, Đôi Thông rules', () => {
    const heoRed = C(12, 3);
    // 3 Đôi Thông beats single 2♥
    assert.equal(p.e.debug_can_beat(COMBO.SINGLE, 1, heoRed, COMBO.CONSEC_PAIRS, 6, C(2, 3)), 1);
    // 3 Đôi Thông does NOT beat Đôi Heo
    assert.equal(p.e.debug_can_beat(COMBO.PAIR, 2, heoRed, COMBO.CONSEC_PAIRS, 6, C(2, 3)), 0);
    // Tứ Quý beats Đôi Heo & 3 Đôi Thông
    assert.equal(p.e.debug_can_beat(COMBO.PAIR, 2, heoRed, COMBO.FOUR, 4, C(0, 3)), 1);
    assert.equal(p.e.debug_can_beat(COMBO.CONSEC_PAIRS, 6, C(8, 3), COMBO.FOUR, 4, C(0, 3)), 1);
    // 4 Đôi Thông beats Tứ Quý
    assert.equal(p.e.debug_can_beat(COMBO.FOUR, 4, C(11, 3), COMBO.CONSEC_PAIRS, 8, C(3, 3)), 1);
  });
}

// ---------- 2. 4-Player P2P Match + Chặt Heo ----------
{
  const inbox = [[], [], [], []];
  const peers = await Promise.all(
    [0, 1, 2, 3].map((idx) =>
      createPeer((to, bytes) => {
        if (to < 0) {
          for (let i = 0; i < 4; i++) if (i !== idx) inbox[i].push({ from: idx, bytes });
        } else {
          inbox[to].push({ from: idx, bytes });
        }
      }),
    ),
  );
  const flush = () => {
    let moved = true;
    while (moved) {
      moved = false;
      for (let i = 0; i < 4; i++) {
        for (const m of inbox[i].splice(0)) {
          peers[i].deliver(m.from, m.bytes);
          moved = true;
        }
      }
    }
  };

  peers.forEach((p, i) => p.e.game_init(i, 4, 99));
  flush();
  check('4P: all peers receive initial deal state & 13 cards', () => {
    peers.forEach((p) => {
      assert.equal(p.e.debug_has_state(), 1);
      assert.equal(p.e.debug_hand_len(), 13);
      assert.equal(p.e.debug_phase(), 0); // PH_SHUFFLE
    });
  });

  // Run shuffle animation to completion
  peers[0].tick(1700);
  flush();
  peers.forEach((p) => p.tick(100));

  // Force deterministic hands on dealer to test Chặt Heo (2♥ chopped by 3 Đôi Thông) & Round Win
  peers[0].setHand(0, [C(12, 3), C(9, 0)]); // 2♥, Q♠
  peers[0].setHand(1, [C(0, 0), C(0, 1), C(1, 0), C(1, 1), C(2, 0), C(2, 1), C(4, 0)]); // 3 Đôi Thông + 7♠
  peers[0].setHand(2, [C(5, 0), C(6, 0)]);
  peers[0].setHand(3, [C(7, 0), C(8, 0)]);
  peers[0].e.debug_set_turn(0, false);
  flush();

  check('4P: skip shuffle transitions to playing', () => {
    assert.equal(peers[0].e.debug_phase(), 1);
    assert.equal(peers[0].e.debug_turn(), 0);
  });

  // P0 plays 2♥ (single Heo)
  peers[0].deliver(0, new Uint8Array([2, 1, C(12, 3)]));
  flush();
  assert.equal(peers[1].e.debug_turn(), 1);

  // P1 chops with 3 Đôi Thông (3♠3♣ 4♠4♣ 5♠5♣) -> sent to dealer peers[0] from seat 1
  peers[1].sounds.length = 0;
  peers[0].deliver(1, new Uint8Array([2, 6, C(0, 0), C(0, 1), C(1, 0), C(1, 1), C(2, 0), C(2, 1)]));
  flush();
  check('4P: Chặt Heo Đỏ transfers +4 score & fires chop FX/sound', () => {
    assert.equal(peers[0].e.debug_score(1), 4);
    assert.equal(peers[0].e.debug_score(0), -4);
    assert.ok(peers[1].sounds.includes(22) || peers[1].sounds.includes(25));
  });

  // P2 & P3 pass, P0 passes -> table clears back to P1
  peers[0].deliver(2, new Uint8Array([3]));
  flush();
  peers[0].deliver(3, new Uint8Array([3]));
  flush();
  peers[0].deliver(0, new Uint8Array([3]));
  flush();
  check('4P: everyone passing clears table back to tableOwner (P1)', () => {
    assert.equal(peers[1].e.debug_turn(), 1);
    assert.equal(peers[1].e.debug_table_len(), 0);
  });

  // P1 plays last card 7♠ -> wins round!
  peers[0].deliver(1, new Uint8Array([2, 1, C(4, 0)]));
  flush();
  check('4P: P1 empties hand and wins round', () => {
    assert.equal(peers[0].e.debug_phase(), 2);
    assert.equal(peers[1].e.debug_phase(), 2);
    assert.ok(peers[0].e.debug_score(1) > 4);
  });
}

// ---------- 3. Solo vs 3 Bots soak ----------
{
  const solo = await createPeer();
  solo.e.game_init(0, 1, 777);
  solo.e.debug_skip_shuffle();
  for (let i = 0; i < 60; i++) solo.tick(50);
  check('Solo vs 3 Bots runs without traps', () => {
    assert.equal(solo.e.debug_has_state(), 1);
    assert.ok(solo.e.debug_phase() >= 1);
  });
}

console.log('all tien-len-mien-nam tests passed');
