// Headless tests for bastion-protocol/game.wasm: determinism, chapter gating, lockstep over a
// message bus, and a scripted defender playing chapter 1 on the real map.
// Run: node bastion-protocol/test.mjs (from games/) after `node build.mjs`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const wasmModule = new WebAssembly.Module(fs.readFileSync(path.join(DIR, 'game.wasm')));

const PH = { IDLE: 0, BUILD: 1, WAVE: 2, VICTORY: 3, DEFEAT: 4 };
const CMD = { BUILD: 1, UPGRADE: 2, SELL: 3, READY: 4, SPEED: 5 };
const COST = [[100, 150, 350, 950, 900], [125, 200, 450, 1100, 1000], [175, 275, 550, 1200, 1250], [150, 250, 500, 1150, 1050]];

function instance(onMessage, onProgress) {
  const noop = () => {};
  let memory = null;
  const env = {
    clear: noop, fill_rect: noop, draw_image: noop, draw_image_rot: noop, fill_round_rect: noop, stroke_round_rect: noop, fill_ellipse: noop,
    stroke_ellipse: noop, draw_text: noop, set_alpha: noop, set_glow: noop, set_text_align: noop,
    set_font: noop, set_text_max_width: noop, set_origin: noop, play_sound: noop, rand_u32: () => 4,
    net_send_reliable: (to, ptr, len) => onMessage?.(to, new Uint8Array(memory.buffer, ptr, len).slice()),
    report_progress: (stage) => onProgress?.(stage),
    abort: () => { throw new Error('abort'); },
  };
  const inst = new WebAssembly.Instance(wasmModule, { env });
  memory = inst.exports.memory;
  return inst.exports;
}

// ---------- Map (mirror of assembly/map.ts) for the scripted bot ----------
const WP0 = [[0, 2], [10, 2], [10, 4], [2, 4], [2, 7], [11, 7], [11, 9], [24, 9]];
function laneCells(wp) {
  const cells = new Set();
  for (let i = 1; i < wp.length; i++) {
    let [c, r] = wp[i - 1];
    const [c1, r1] = wp[i];
    for (;;) {
      cells.add(`${c},${r}`);
      if (c === c1 && r === r1) break;
      c += Math.sign(c1 - c);
      r += Math.sign(r1 - r);
    }
  }
  return cells;
}
const PATH0 = laneCells(WP0);
function spotsByCoverage() {
  const spots = [];
  for (let r = 1; r < 18; r++) {
    for (let c = 0; c < 26; c++) {
      if (PATH0.has(`${c},${r}`) || (c >= 24 && r >= 8 && r <= 10)) continue;
      let score = 0;
      for (const key of PATH0) {
        const [pc, pr] = key.split(',').map(Number);
        if ((pc - c) ** 2 + (pr - r) ** 2 <= 9) score++;
      }
      if (score > 0) spots.push({ c, r, score });
    }
  }
  return spots.sort((a, b) => b.score - a.score);
}
const SPOTS = spotsByCoverage();

// ---------- 1. Determinism ----------
function scripted(g, seedOps) {
  g.debug_sim_start(1, 1);
  for (const [t, cmd, a, b, c] of seedOps) {
    while (g.debug_hash() !== null && t > ticks) { g.debug_tick(1); ticks++; }
    g.debug_cmd(0, cmd, a, b, c);
  }
}
let ticks = 0;
{
  const ops = [[0, CMD.BUILD, 0, 3, 3], [0, CMD.BUILD, 1, 5, 3], [5, CMD.READY, 1, 0, 0], [200, CMD.UPGRADE, 3, 3, 0]];
  const hashes = [];
  for (let k = 0; k < 2; k++) {
    const g = instance();
    ticks = 0;
    scripted(g, ops);
    g.debug_tick(3000);
    hashes.push(g.debug_hash());
  }
  assert.equal(hashes[0], hashes[1], 'same commands must give the same state');
  console.log('ok determinism', hashes[0] >>> 0);
}

// ---------- 2. Build rules ----------
{
  const g = instance();
  g.debug_sim_start(2, 1);
  assert.equal(g.debug_gold(0), 400);
  g.debug_cmd(0, CMD.BUILD, 0, 2, 2); // path cell
  assert.equal(g.debug_towers(), 0, 'cannot build on the path');
  g.debug_cmd(1, CMD.BUILD, 0, 3, 3); // player 2 in player 1 zone
  assert.equal(g.debug_towers(), 0, 'cannot build in a teammate zone');
  g.debug_cmd(0, CMD.BUILD, 0, 3, 3);
  assert.equal(g.debug_towers(), 1);
  assert.equal(g.debug_gold(0), 300);
  g.debug_cmd(1, CMD.BUILD, 0, 5, 9); // public row 9? (5,9) is free public
  assert.equal(g.debug_towers(), 2, 'public band is open to everyone');
  g.debug_cmd(1, CMD.UPGRADE, 3, 3, 0);
  assert.equal(g.debug_gold(1), 300, 'cannot upgrade a teammate tower');
  g.debug_cmd(0, CMD.SELL, 3, 3, 0);
  g.debug_tick(59);
  assert.equal(g.debug_gold(0), 300, 'refund waits for the scrap delay');
  g.debug_tick(1);
  assert.equal(g.debug_gold(0), 375, '75% refund after 3 s');
  console.log('ok build rules');
}

// ---------- 3. Wave flow, interest ----------
{
  const g = instance();
  g.debug_sim_start(1, 1);
  g.debug_cmd(0, CMD.READY, 1, 0, 0);
  g.debug_tick(1);
  assert.equal(g.debug_phase(), PH.WAVE);
  assert.equal(g.debug_wave(), 1);
  let guard = 0;
  while (g.debug_phase() === PH.WAVE && guard++ < 20000) g.debug_tick(1);
  assert.equal(g.debug_phase(), PH.BUILD);
  assert.ok(g.debug_core3() < 90, 'undefended wave leaks into the core');
  // 400 gold, no bounty: +45 clear bonus + min(40, 50) interest
  assert.equal(g.debug_gold(0), 400 + 45 + 40);
  console.log('ok wave flow + interest');
}

// ---------- 4. Menu gating + lockstep over a bus ----------
{
  const bus = [];
  const progressReports = [];
  const peers = [];
  for (let i = 0; i < 2; i++) {
    peers.push(instance((to, bytes) => bus.push({ from: i, to, bytes }), (s) => progressReports.push([i, s])));
  }
  peers.forEach((g, i) => {
    g.game_init(i, 2, 7);
    g.game_player_progress(0, 0);
    g.game_player_progress(1, 1);
  });
  const pump = () => {
    let n = 0;
    while (bus.length && n++ < 100000) {
      const m = bus.shift();
      peers.forEach((g, i) => {
        if (i === m.from || (m.to >= 0 && m.to !== i)) return;
        new Uint8Array(g.memory.buffer, g.net_buffer_ptr(), m.bytes.length).set(m.bytes);
        g.game_on_message(m.from, m.bytes.length);
      });
    }
  };
  for (let f = 0; f < 40; f++) {
    peers.forEach((g) => g.game_update(16));
    pump();
  }
  const host = peers[0];
  assert.equal(host.debug_unlocked(2), 0, 'chapter 2 locked while the host has not cleared chapter 1');
  host.debug_host_select(2);
  assert.equal(host.debug_selected_chapter(), 1);
  host.debug_host_start();
  pump();
  assert.equal(peers[1].debug_mode(), 1, 'client entered the game');
  peers[1].debug_local_cmd(CMD.BUILD, 0, 3, 12); // client builds in its own zone
  host.debug_local_cmd(CMD.BUILD, 1, 3, 3);
  pump();
  for (let f = 0; f < 600; f++) {
    peers.forEach((g) => g.game_update(16));
    pump();
  }
  assert.equal(host.debug_towers(), 2);
  assert.equal(peers[1].debug_towers(), 2);
  // let the client catch up fully, then compare state
  for (let f = 0; f < 30; f++) { peers[1].game_update(16); }
  console.log('  host wave', host.debug_wave(), 'client wave', peers[1].debug_wave());
  assert.equal(host.debug_gold(1), peers[1].debug_gold(1));
  console.log('ok lockstep 2P + gating');
}

// ---------- 5. Scripted defender, chapter 1 on the real map ----------
function playChapter(players, chapter, opts = {}) {
  const g = instance();
  g.debug_sim_start(players, chapter);
  const towers = []; // {c, r, type, tier}
  const mix = [0, 1, 0, 2, 0, 3, 1, 2, 0, 1];
  let spotIdx = 0;
  const log = [];
  for (let guard = 0; guard < 400000; guard++) {
    const ph = g.debug_phase();
    if (ph === PH.VICTORY || ph === PH.DEFEAT) break;
    if (ph === PH.BUILD) {
      const w = g.debug_wave() + 1;
      const cap = w <= 10 ? 50 : w <= 20 ? 100 : w <= 30 ? 200 : 400;
      const reserve = Math.min(cap * 10 * (opts.greed ?? 0.6), g.debug_gold(0) * 0.5);
      for (let step = 0; step < 50; step++) {
        const goldNow = g.debug_gold(0);
        // prefer upgrading the lowest-tier tower when there are enough towers
        const low = towers.filter((t) => t.tier < 3).sort((a, b) => a.tier - b.tier)[0];
        const wantNew = towers.length < 4 + Math.floor(w / 2) || !low;
        if (wantNew && spotIdx < SPOTS.length) {
          const type = mix[towers.length % mix.length];
          if (goldNow - COST[type][0] < reserve) break;
          const s = SPOTS[spotIdx++];
          g.debug_cmd(0, CMD.BUILD, type, s.c, s.r);
          towers.push({ c: s.c, r: s.r, type, tier: 0 });
        } else if (low) {
          const branch = low.tier === 2 ? (low.type === 2 ? 1 : (low.type === 3 ? 1 : 1)) : 0;
          const cost = low.tier < 2 ? COST[low.type][low.tier + 1] : COST[low.type][3];
          if (goldNow - cost < reserve) break;
          g.debug_cmd(0, CMD.UPGRADE, low.c, low.r, branch);
          low.tier++;
        } else break;
      }
      g.debug_cmd(0, CMD.READY, 1, 0, 0);
      for (let p = 1; p < players; p++) g.debug_cmd(p, CMD.READY, 1, 0, 0);
      g.debug_tick(1);
      continue;
    }
    const before = g.debug_wave();
    while (g.debug_phase() === PH.WAVE) g.debug_tick(20);
    log.push({ w: before, core: Math.ceil(g.debug_core3() / 3), gold: g.debug_gold(0), towers: towers.length });
  }
  return { result: g.debug_phase(), log };
}
// Only player 0 builds (on lane 0), so this runs solo; it proves chapter 1 is beatable.
for (const greed of [0.6, 0]) {
  const players = 1;
  const { result, log } = playChapter(players, 1, { greed });
  const last = log[log.length - 1];
  console.log(`  bot P${players} greed=${greed}: ${result === PH.VICTORY ? 'WIN' : 'LOSE'} at W${last.w}, core ${last.core}, gold ${last.gold}, towers ${last.towers}`);
  if (process.env.VERBOSE) for (const l of log) console.log('   ', JSON.stringify(l));
  assert.equal(result, PH.VICTORY, 'scripted solo defender clears chapter 1');
}
console.log('bastion-protocol: all tests passed');
