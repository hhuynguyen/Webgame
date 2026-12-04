// Headless tests for Audition Rhythm: charts, input, timing windows, scoring, P2P sync, full-song smoke.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const wasmModule = new WebAssembly.Module(fs.readFileSync(path.join(DIR, 'game.wasm')));
const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'game.json'), 'utf8'));

const PH = { LOBBY: 0, PLAY: 1, RESULT: 2 };
const J = { NONE: 0, PERFECT: 1, GREAT: 2, COOL: 3, BAD: 4, MISS: 5 };
const KEY = { SPACE: 16, SHIFT: 32 };
const MSG = { STATE: 1, HELLO: 10, START: 11, LOBBY: 12, FINAL: 13 };
const PKT_LEN = 24;

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ok - ${name}`);
}

class Peer {
  constructor(index, count, seed, bus) {
    this.index = index;
    this.count = count;
    this.calls = { draw_image: 0, draw_image_rot: 0, draw_text: 0, play_sound: 0 };
    this.sounds = [];
    const env = {};
    for (const imp of WebAssembly.Module.imports(wasmModule)) {
      if (imp.kind === 'function') env[imp.name] = () => 0;
    }
    const mem = () => new Uint8Array(this.e.memory.buffer);
    env.abort = (_m, _f, line, col) => { throw new Error(`wasm abort at ${line}:${col}`); };
    env.draw_image = () => { this.calls.draw_image++; };
    env.draw_image_rot = () => { this.calls.draw_image_rot++; };
    env.draw_text = () => { this.calls.draw_text++; };
    env.play_sound = (id, param) => { this.calls.play_sound++; this.sounds.push([id, param]); };
    env.net_send = (ptr, len) => {
      assert.ok(len <= 1200, 'unreliable packet too large');
      bus?.(index, -1, mem().slice(ptr, ptr + len), false);
    };
    env.net_send_reliable = (to, ptr, len) => {
      assert.ok(len <= 16384, 'reliable message too large');
      bus?.(index, to, mem().slice(ptr, ptr + len), true);
    };
    this.e = new WebAssembly.Instance(wasmModule, { env }).exports;
    this.e.game_init(index, count, seed);
  }

  write(bytes) {
    const cap = this.e.net_buffer_size();
    new Uint8Array(this.e.memory.buffer, this.e.net_buffer_ptr(), Math.min(cap, bytes.length)).set(bytes.subarray(0, cap));
  }

  deliver(from, bytes, reliable) {
    this.write(bytes);
    if (reliable) this.e.game_on_message(from, bytes.length);
    else this.e.game_on_packet(from, bytes.length);
  }

  tap(mask) {
    this.e.game_input(mask);
    this.e.game_input(0);
  }

  // Type the whole sequence of measure m correctly.
  typeMeasure(m) {
    const len = this.e.debug_chart_len(m);
    for (let i = 0; i < len; i++) this.tap(1 << this.e.debug_expected_key(m, i));
    assert.equal(this.e.debug_input_pos(), len);
  }

  setName(name) {
    const bytes = new TextEncoder().encode(name);
    this.write(bytes);
    this.e.game_player_name(this.index, bytes.length);
  }
}

class Room {
  constructor(count, seed = 777) {
    this.queue = [];
    this.count = count;
    this.joined = new Array(count).fill(true);
    const bus = (from, to, bytes, reliable) => {
      if (to === from) return; // host drops self-addressed messages
      this.queue.push({ from, to, bytes, reliable });
    };
    this.peers = Array.from({ length: count }, (_, i) => new Peer(i, count, seed, bus));
  }

  pump() {
    let guard = 0;
    while (this.queue.length) {
      assert.ok(guard++ < 5000, 'message storm');
      const { from, to, bytes, reliable } = this.queue.shift();
      for (let i = 0; i < this.count; i++) {
        if (i === from || !this.joined[i]) continue;
        if (to !== -1 && to !== i) continue;
        this.peers[i].deliver(from, bytes, reliable);
      }
    }
  }

  step(dt = 16) {
    for (let i = 0; i < this.count; i++) if (this.joined[i]) this.peers[i].e.game_update(dt);
    this.pump();
  }
}

function solo(seed = 99) {
  return new Peer(0, 1, seed, null);
}

// JS reference for scoring.
const BASE = [0, 1000, 700, 400, 100, 0];
function refScore(judge, level, chain, finish) {
  let p = Math.trunc(BASE[judge] * (4 + Math.min(level, 9)) / 4);
  if (judge === J.PERFECT && chain > 1) p = Math.trunc(p * (10 + Math.min(chain - 1, 10)) / 10);
  if (finish && (judge === J.PERFECT || judge === J.GREAT)) p *= 3;
  return p;
}

console.log('audition');

test('manifest matches ABI v1 requirements', () => {
  assert.equal(manifest.abi, 1);
  assert.equal(manifest.id, 'audition');
  assert.equal(manifest.maxPlayers, 6);
  assert.deepEqual(manifest.canvas, { width: 1280, height: 720 });
  assert.ok(manifest.assets.length <= 64);
  for (const file of [manifest.thumbnail, ...manifest.assets]) {
    const full = path.join(DIR, file);
    assert.ok(fs.existsSync(full), `missing asset ${file}`);
    if (file.endsWith('.svg')) {
      const head = fs.readFileSync(full, 'utf8').slice(0, 300);
      assert.match(head, /<svg[^>]*\swidth="\d+"/, `${file} needs width`);
      assert.match(head, /<svg[^>]*\sheight="\d+"/, `${file} needs height`);
    }
  }
  const exports = WebAssembly.Module.exports(wasmModule).map((e) => e.name);
  for (const name of ['memory', 'game_init', 'game_input', 'game_update', 'game_render', 'game_on_packet',
    'net_buffer_ptr', 'net_buffer_size', 'game_pointer', 'game_on_message', 'game_player_name']) {
    assert.ok(exports.includes(name), `missing export ${name}`);
  }
  const allowed = new Set(['clear', 'fill_rect', 'fill_round_rect', 'stroke_round_rect', 'fill_ellipse',
    'stroke_ellipse', 'draw_text', 'draw_image', 'draw_image_rot', 'set_alpha', 'set_glow', 'set_text_align',
    'set_font', 'set_text_max_width', 'set_origin', 'play_sound', 'net_send', 'net_send_reliable', 'now_ms',
    'rand_u32', 'log', 'abort']);
  for (const imp of WebAssembly.Module.imports(wasmModule)) {
    assert.equal(imp.module, 'env');
    assert.ok(allowed.has(imp.name), `unexpected import ${imp.name}`);
  }
});

test('chart is deterministic per seed/round/song and differs otherwise', () => {
  const a = solo(1).e;
  const b = solo(2).e;
  const dump = (e) => {
    const out = [];
    for (let m = 0; m < e.debug_measures(); m++) {
      for (let i = 0; i < e.debug_chart_len(m); i++) out.push(e.debug_chart_dir(m, i) * 2 + e.debug_chart_rev(m, i));
    }
    return out.join(',');
  };
  a.debug_gen_chart(12345, 1, 1);
  b.debug_gen_chart(12345, 1, 1);
  assert.equal(dump(a), dump(b));
  const base = dump(a);
  b.debug_gen_chart(12346, 1, 1);
  assert.notEqual(dump(b), base);
  b.debug_gen_chart(12345, 2, 1);
  assert.notEqual(dump(b), base);
  b.debug_gen_chart(12345, 1, 2);
  assert.notEqual(dump(b), base);
});

test('levels ramp Lv1 -> Lv9 then Finish Move with reversed arrows', () => {
  const e = solo(5).e;
  e.debug_gen_chart(5, 1, 1);
  const finish = e.debug_finish_measure();
  assert.equal(e.debug_chart_level(0), 0, 'countdown bar has no arrows');
  assert.equal(e.debug_chart_len(0), 0);
  let prev = 0;
  const seen = new Set();
  for (let m = 1; m < finish; m++) {
    const lv = e.debug_chart_level(m);
    assert.ok(lv >= prev && lv >= 1 && lv <= 9, `level at ${m} = ${lv}`);
    assert.equal(e.debug_chart_len(m), Math.min(lv + 2, 10));
    prev = lv;
    seen.add(lv);
  }
  assert.deepEqual([...seen].sort((x, y) => x - y), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(e.debug_chart_level(finish), 10);
  assert.equal(e.debug_chart_len(finish), 8);
  let rev = 0;
  for (let i = 0; i < 8; i++) {
    rev += e.debug_chart_rev(finish, i);
    const expect = e.debug_chart_rev(finish, i) ? e.debug_chart_dir(finish, i) ^ 1 : e.debug_chart_dir(finish, i);
    assert.equal(e.debug_expected_key(finish, i), expect, 'red arrow is pressed in the opposite direction');
  }
  assert.ok(rev >= 1, 'finish move has red arrows');
  assert.equal(e.debug_chart_len(e.debug_measures() - 1), 0, 'outro bar has no arrows');
  for (let m = 1; m <= 5; m++) for (let i = 0; i < e.debug_chart_len(m); i++) assert.equal(e.debug_chart_rev(m, i), 0);
});

test('timing windows Perfect / Great / Cool / Bad / Miss', () => {
  const e = solo().e;
  const cases = [[0, J.PERFECT], [45, J.PERFECT], [-45, J.PERFECT], [46, J.GREAT], [-90, J.GREAT],
    [91, J.COOL], [-140, J.COOL], [141, J.BAD], [200, J.BAD], [-200, J.BAD], [201, J.MISS], [-500, J.MISS]];
  for (const [ms, judge] of cases) assert.equal(e.debug_judge_for_offset(ms), judge, `offset ${ms}`);
  for (const judge of [1, 2, 3, 4, 5]) {
    for (const level of [1, 5, 9, 10]) {
      for (const chain of [0, 1, 2, 5, 20]) {
        for (const finish of [0, 1]) {
          assert.equal(e.debug_score_for(judge, level, chain, finish), refScore(judge, level, chain, !!finish));
        }
      }
    }
  }
});

test('arrow input: correct keys advance, wrong key resets, Space scores Perfect xN', () => {
  const p = solo(31);
  const e = p.e;
  p.tap(KEY.SPACE); // lobby: start
  assert.equal(e.debug_phase(), PH.PLAY);
  assert.equal(e.debug_round(), 1);
  assert.ok(e.debug_song_ms() < 0, 'song starts with lead-in');
  assert.equal(e.debug_active(), 1);

  // Wrong key resets the sequence.
  const first = e.debug_expected_key(1, 0);
  p.tap(1 << first);
  assert.equal(e.debug_input_pos(), 1);
  const wrong = e.debug_expected_key(1, 1) ^ 1;
  p.tap(1 << wrong);
  assert.equal(e.debug_input_pos(), 0, 'wrong arrow resets');

  // Holding a key does not repeat (edge trigger).
  e.game_input(1 << first);
  e.game_input(1 << first);
  e.game_input(1 << first);
  assert.equal(e.debug_input_pos(), 1);
  e.game_input(0);

  let expected = 0;
  // Measure 1: Perfect (a wrong key first resets the half-typed sequence).
  p.tap(1 << (e.debug_expected_key(1, 1) ^ 1));
  assert.equal(e.debug_input_pos(), 0);
  p.typeMeasure(1);
  e.debug_set_time(e.debug_target_ms(1) + 10);
  p.tap(KEY.SPACE);
  expected += refScore(J.PERFECT, 1, 1, false);
  assert.equal(e.debug_last_judge(0), J.PERFECT);
  assert.equal(e.debug_score(0), expected);
  assert.equal(e.debug_combo(0), 1);
  assert.equal(e.debug_chain(0), 1);
  assert.equal(e.debug_active(), 2);

  // Measure 2: Great (breaks Perfect chain, keeps combo).
  p.typeMeasure(2);
  e.debug_set_time(e.debug_target_ms(2) - 70);
  p.tap(KEY.SPACE);
  expected += refScore(J.GREAT, e.debug_chart_level(2), 0, false);
  assert.equal(e.debug_last_judge(0), J.GREAT);
  assert.equal(e.debug_combo(0), 2);
  assert.equal(e.debug_chain(0), 0);

  // Measures 3..5: Perfect x1, x2, x3 multiplier.
  for (let m = 3, chain = 1; m <= 5; m++, chain++) {
    p.typeMeasure(m);
    e.debug_set_time(e.debug_target_ms(m) - 20);
    p.tap(KEY.SPACE);
    expected += refScore(J.PERFECT, e.debug_chart_level(m), chain, false);
    assert.equal(e.debug_chain(0), chain);
  }
  assert.equal(e.debug_score(0), expected);
  assert.equal(e.debug_combo(0), 5);

  // Measure 6: Space with an incomplete sequence = Miss, combo resets.
  p.tap(1 << e.debug_expected_key(6, 0));
  e.debug_set_time(e.debug_target_ms(6));
  p.tap(KEY.SPACE);
  assert.equal(e.debug_last_judge(0), J.MISS);
  assert.equal(e.debug_combo(0), 0);
  assert.equal(e.debug_score(0), expected);

  // Measure 7: Bad timing.
  p.typeMeasure(7);
  e.debug_set_time(e.debug_target_ms(7) + 170);
  p.tap(KEY.SPACE);
  assert.equal(e.debug_last_judge(0), J.BAD);
  expected += refScore(J.BAD, e.debug_chart_level(7), 0, false);

  // Measure 8: way too early press is ignored, slightly early beyond Bad is Miss.
  p.typeMeasure(8);
  e.debug_set_time(e.debug_target_ms(8) - e.debug_cycle_ms() * 0.6);
  p.tap(KEY.SPACE);
  assert.equal(e.debug_active(), 8, 'early double-tap ignored');
  e.debug_set_time(e.debug_target_ms(8) - 260);
  p.tap(KEY.SPACE);
  assert.equal(e.debug_last_judge(0), J.MISS);

  // Measure 9: no Space at all -> auto Miss once the Bad window passes.
  p.typeMeasure(9);
  e.debug_set_time(e.debug_target_ms(9) + 150);
  e.game_update(60);
  assert.equal(e.debug_active(), 10);
  assert.equal(e.debug_last_judge(0), J.MISS);
  assert.equal(e.debug_count(J.MISS), 3);
  assert.equal(e.debug_count(J.PERFECT), 4);
  assert.equal(e.debug_score(0), expected);
});

test('perfect run through Lv9 and Finish Move with x3 bonus', () => {
  const p = solo(77);
  const e = p.e;
  e.debug_host_start();
  const finish = e.debug_finish_measure();
  let expected = 0;
  let chain = 0;
  const levels = [];
  for (let m = 1; m <= finish; m++) {
    assert.equal(e.debug_active(), m);
    levels.push(e.debug_active_level());
    p.typeMeasure(m);
    e.debug_set_time(e.debug_target_ms(m));
    p.tap(KEY.SPACE);
    chain++;
    expected += refScore(J.PERFECT, e.debug_chart_level(m), chain, m === finish);
    assert.equal(e.debug_last_judge(0), J.PERFECT);
  }
  assert.equal(levels[0], 1);
  assert.equal(levels[levels.length - 2], 9);
  assert.equal(levels[levels.length - 1], 10);
  assert.equal(e.debug_score(0), expected);
  assert.equal(e.debug_chain(0), finish);
  assert.equal(e.debug_max_combo(0), finish);
  assert.equal(e.debug_active(), -1, 'no sequence after Finish Move');
  assert.ok(p.sounds.some(([id]) => id === 10), 'finish fanfare played');
});

test('groove is synthesized with play_sound in sync with the beat', () => {
  const p = solo(3);
  p.e.debug_host_start();
  p.sounds.length = 0;
  const beatMs = p.e.debug_cycle_ms() / 4;
  // Run through the countdown bar and one bar of music.
  let t = 0;
  const target = beatMs * 8 + 1000;
  while (t < target) {
    p.e.game_update(10);
    t += 10;
  }
  const ticks = p.sounds.filter(([id]) => id === 13).length;
  const go = p.sounds.filter(([id]) => id === 14).length;
  const kicks = p.sounds.filter(([id]) => id === 2).length;
  const snares = p.sounds.filter(([id]) => id === 24).length;
  assert.equal(ticks, 3, 'countdown ticks');
  assert.equal(go, 1);
  assert.ok(kicks >= 2 && snares >= 2, `kick/snare pattern (${kicks}/${snares})`);
});

test('P2P: seat 0 starts, peers share chart and see each other’s score/combo', () => {
  const room = new Room(3, 4242);
  const [h, a, b] = room.peers;
  room.step();
  room.step();
  h.setName('Host');
  a.setName('Alice');
  // Only seat 0 can start; a client Space in the lobby does nothing.
  a.tap(KEY.SPACE);
  room.pump();
  assert.equal(a.e.debug_phase(), PH.LOBBY);
  h.tap(1 << 3); // right: change song (broadcast LOBBY)
  room.pump();
  assert.equal(a.e.debug_song(), 2);
  h.tap(KEY.SPACE);
  room.pump();
  for (const p of room.peers) {
    assert.equal(p.e.debug_phase(), PH.PLAY);
    assert.equal(p.e.debug_round(), 1);
    assert.equal(p.e.debug_song(), 2);
    assert.equal(p.e.debug_bots(), 0);
    assert.equal(p.e.debug_slots(), 3);
  }
  for (let m = 1; m < h.e.debug_measures(); m++) {
    for (let i = 0; i < h.e.debug_chart_len(m); i++) {
      assert.equal(a.e.debug_chart_dir(m, i), h.e.debug_chart_dir(m, i));
      assert.equal(b.e.debug_expected_key(m, i), h.e.debug_expected_key(m, i));
    }
  }
  a.typeMeasure(1);
  a.e.debug_set_time(a.e.debug_target_ms(1));
  a.tap(KEY.SPACE);
  room.step(16);
  assert.equal(h.e.debug_score(1), a.e.debug_score(1));
  assert.equal(b.e.debug_score(1), a.e.debug_score(1));
  assert.equal(h.e.debug_last_judge(1), J.PERFECT);
  assert.equal(b.e.debug_combo(1), 1);
  assert.equal(h.e.debug_net_rejected(), 0);
});

test('P2P: malformed, spoofed or stale packets are rejected without trapping', () => {
  const room = new Room(2, 9);
  const [h, a] = room.peers;
  h.e.debug_host_start();
  room.pump();
  a.typeMeasure(1);
  a.e.debug_set_time(a.e.debug_target_ms(1));
  a.tap(KEY.SPACE);
  room.step();
  const score = h.e.debug_score(1);
  assert.ok(score > 0);
  const good = new Uint8Array(PKT_LEN);
  good[0] = MSG.STATE;
  good[1] = 1;
  new DataView(good.buffer).setInt32(8, 123456, true);
  const before = h.e.debug_net_rejected();
  const junk = [
    [5, good, false], // index outside room
    [-1, good, false],
    [0, good, false], // own index
    [1, new Uint8Array(0), false],
    [1, good.slice(0, 3), false], // truncated
    [1, Uint8Array.from([99, 1, 2, 3]), true], // unknown type
    [1, Uint8Array.from([MSG.START, 0, 5, 0, 0, 0, 0, 0]), true], // START from non-host
  ];
  const stale = good.slice();
  stale[1] = 7; // wrong round
  junk.push([1, stale, false]);
  const negative = good.slice();
  new DataView(negative.buffer).setInt32(8, -5, true);
  junk.push([1, negative, false]);
  for (const [from, bytes, reliable] of junk) h.deliver(from, bytes, reliable);
  // Claims a length larger than the inbox.
  h.e.game_on_packet(1, 100000);
  h.e.game_on_message(1, -3);
  // Random fuzz.
  let s = 1;
  for (let n = 0; n < 500; n++) {
    const len = 1 + (n % 40);
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) { s = (s * 1103515245 + 12345) >>> 0; bytes[i] = s >>> 24; }
    a.deliver(0, bytes, n % 2 === 0);
    h.deliver(1, bytes, n % 3 === 0);
  }
  h.e.game_update(16);
  h.e.game_render();
  a.e.game_render();
  assert.ok(h.e.debug_net_rejected() >= before + junk.length + 2);
  assert.equal(h.e.debug_phase(), PH.PLAY);
});

test('P2P: late joiner handshakes with HELLO and joins the running song', () => {
  const room = new Room(3, 55);
  room.joined[2] = false; // seat 2 has not loaded yet: its messages are lost
  const [h, , late] = room.peers;
  h.e.debug_host_start();
  room.pump();
  for (let i = 0; i < 120; i++) room.step(16);
  assert.equal(late.e.debug_phase(), PH.LOBBY);
  room.joined[2] = true;
  for (let i = 0; i < 80; i++) room.step(16);
  assert.equal(late.e.debug_phase(), PH.PLAY);
  assert.equal(late.e.debug_round(), h.e.debug_round());
  assert.ok(Math.abs(late.e.debug_song_ms() - h.e.debug_song_ms()) < 100, 'clock in sync');
});

test('smoke: solo with bots plays a whole song to results, then rematch and lobby', () => {
  const p = solo(2024);
  const e = p.e;
  e.game_pointer(0, 0, 0);
  // Pick 3 bots and 140 BPM via the keyboard.
  p.tap(1); // up -> 3 bots
  p.tap(8); // right -> song 2
  assert.equal(e.debug_bots(), 3);
  e.game_render();
  p.tap(KEY.SPACE);
  assert.equal(e.debug_phase(), PH.PLAY);
  assert.equal(e.debug_slots(), 4);
  let frames = 0;
  while (e.debug_phase() === PH.PLAY) {
    // Auto-play: type the sequence and hit near the target.
    const m = e.debug_active();
    if (m >= 0 && e.debug_input_pos() < e.debug_chart_len(m)) p.tap(1 << e.debug_expected_key(m, e.debug_input_pos()));
    if (m >= 0 && Math.abs(e.debug_song_ms() - e.debug_target_ms(m)) < 12) p.tap(KEY.SPACE);
    e.game_update(16.6);
    e.game_render();
    assert.ok(frames++ < 20000, 'song never ended');
  }
  assert.equal(e.debug_phase(), PH.RESULT);
  for (let s = 0; s < 4; s++) assert.equal(e.debug_finished(s), 1);
  for (let s = 1; s < 4; s++) assert.ok(e.debug_score(s) > 0, `bot ${s} scored`);
  assert.ok(e.debug_count(J.PERFECT) + e.debug_count(J.GREAT) >= 20, 'auto-play mostly hits');
  assert.ok(p.calls.draw_image_rot > 0 && p.calls.draw_image > 0 && p.calls.draw_text > 0);
  // Space right at result time is guarded.
  p.tap(KEY.SPACE);
  assert.equal(e.debug_phase(), PH.RESULT);
  for (let i = 0; i < 90; i++) { e.game_update(16); e.game_render(); }
  p.tap(KEY.SPACE);
  assert.equal(e.debug_phase(), PH.PLAY);
  assert.equal(e.debug_round(), 2);
  assert.equal(e.debug_score(0), 0);
  // Back to results quickly and click "Đổi bài" to the lobby.
  e.debug_set_time(e.debug_cycle_ms() * e.debug_measures() - 1);
  e.game_update(16);
  assert.equal(e.debug_phase(), PH.RESULT);
  e.debug_set_result_ms(5000);
  e.game_pointer(760, 630, 1);
  e.game_pointer(760, 630, 0);
  assert.equal(e.debug_phase(), PH.LOBBY);
  e.game_render();
});

test('smoke: 6-player room runs to results, FINAL syncs, rematch restarts everyone', () => {
  const room = new Room(6, 31337);
  const [h] = room.peers;
  for (let i = 0; i < 4; i++) room.step(16);
  h.tap(KEY.SPACE);
  room.pump();
  let frames = 0;
  while (room.peers.some((p) => p.e.debug_phase() === PH.PLAY)) {
    room.peers.forEach((p, i) => {
      const e = p.e;
      const m = e.debug_active();
      if (m >= 0 && i % 2 === 0 && e.debug_input_pos() < e.debug_chart_len(m)) p.tap(1 << e.debug_expected_key(m, e.debug_input_pos()));
      if (m >= 0 && Math.abs(e.debug_song_ms() - e.debug_target_ms(m)) < 12) p.tap(KEY.SPACE);
    });
    room.step(16.6);
    if (frames % 3 === 0) room.peers.forEach((p) => p.e.game_render());
    assert.ok(frames++ < 20000, 'song never ended');
  }
  room.pump();
  for (const p of room.peers) {
    assert.equal(p.e.debug_phase(), PH.RESULT);
    for (let s = 0; s < 6; s++) {
      assert.equal(p.e.debug_finished(s), 1, `peer ${p.index} sees ${s} finished`);
      assert.equal(p.e.debug_score(s), room.peers[s].e.debug_score(s), 'final scores agree');
    }
  }
  assert.ok(h.e.debug_score(0) > h.e.debug_score(1), 'typing players outscore idle ones');
  // Client cannot rematch, host can.
  for (const p of room.peers) p.e.debug_set_result_ms(5000);
  room.peers[3].tap(KEY.SPACE);
  room.pump();
  assert.equal(room.peers[3].e.debug_phase(), PH.RESULT);
  h.tap(KEY.SPACE);
  room.pump();
  for (const p of room.peers) {
    assert.equal(p.e.debug_phase(), PH.PLAY);
    assert.equal(p.e.debug_round(), 2);
    assert.equal(p.e.debug_score(0), 0);
  }
  for (let i = 0; i < 30; i++) room.step(16);
  room.peers.forEach((p) => p.e.game_render());
});

console.log(`audition: ${passed} tests passed`);
