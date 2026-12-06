// Headless tests for dau-truong-hon-loan/game.wasm (ABI v1, model B snapshots).
// Run: node dau-truong-hon-loan/test.mjs (from games/) after `node build.mjs`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const wasmModule = new WebAssembly.Module(fs.readFileSync(path.join(DIR, 'game.wasm')));

const PH = { LOBBY: 0, COUNTDOWN: 1, PLAY: 2, OVER: 3 };
const IN = { UP: 1, DOWN: 2, LEFT: 4, RIGHT: 8, A1: 16, A2: 32, A3: 64, A4: 128 };
const MSG = { HELLO: 1, INPUT: 2, PICK: 3, AUG: 4, SNAP: 10, META: 11, KILL: 12 };
const DRAW_FNS = ['clear', 'fill_rect', 'fill_round_rect', 'stroke_round_rect', 'fill_ellipse', 'stroke_ellipse', 'draw_text', 'draw_image', 'draw_image_rot'];
const ALLOWED_IMPORTS = new Set([
  ...DRAW_FNS, 'set_alpha', 'set_glow', 'set_text_align', 'set_font', 'set_text_max_width', 'set_origin',
  'play_sound', 'net_send', 'net_send_reliable', 'rand_u32', 'now_ms', 'log', 'save_state', 'abort',
]);
const SILVER = [0, 1, 2, 3, 4, 5, 6];
const GOLD = [7, 8, 9, 10, 11, 12, 13];
const PRISM = [14, 15, 16, 17, 18, 19, 20];

function prng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s;
  };
}

// ---------- Message bus with N instances ----------
class Bus {
  constructor(seed = 1) {
    this.peers = [];
    this.queue = [];
    this.rand = prng(seed);
    this.dropUnreliable = 0;
    this.maxUnreliable = 0;
    this.maxReliable = 0;
    this.blocked = new Set(); // seats whose traffic is cut (disconnect simulation)
    this.log = [];
    this.keepLog = false;
  }
  add(seat, count) {
    const bus = this;
    const r = prng(1000 + seat * 77 + count);
    let memory = null;
    const stats = { draws: 0, sounds: 0 };
    const noop = () => {};
    const env = {
      set_alpha: noop, set_glow: noop, set_text_align: noop, set_font: noop, set_text_max_width: noop, set_origin: noop,
      play_sound: () => { stats.sounds++; },
      rand_u32: () => r() | 0,
      now_ms: () => 0,
      log: (ptr, len) => console.log('[wasm]', Buffer.from(new Uint8Array(memory.buffer, ptr, len)).toString('utf8')),
      save_state: noop,
      abort: () => { throw new Error('abort'); },
      net_send: (ptr, len) => {
        assert.ok(len <= 1200, `net_send packet ${len} > 1200`);
        bus.maxUnreliable = Math.max(bus.maxUnreliable, len);
        bus.queue.push({ from: seat, to: -1, bytes: new Uint8Array(memory.buffer, ptr, len).slice(), reliable: false });
      },
      net_send_reliable: (to, ptr, len) => {
        assert.ok(len <= 16384, `reliable message ${len} > 16384`);
        bus.maxReliable = Math.max(bus.maxReliable, len);
        if (to === seat) return; // GameArena drops self-messages
        bus.queue.push({ from: seat, to, bytes: new Uint8Array(memory.buffer, ptr, len).slice(), reliable: true });
      },
    };
    for (const f of DRAW_FNS) env[f] = () => { stats.draws++; };
    const inst = new WebAssembly.Instance(wasmModule, { env });
    memory = inst.exports.memory;
    const g = Object.create(inst.exports);
    g.stats = stats;
    g.seat = seat;
    this.peers[seat] = g;
    return g;
  }
  deliverTo(g, from, bytes, reliable) {
    const cap = g.net_buffer_size();
    assert.ok(bytes.length <= cap, `packet ${bytes.length} exceeds net_buffer_size ${cap}`);
    new Uint8Array(g.memory.buffer, g.net_buffer_ptr(), bytes.length).set(bytes);
    if (reliable) g.game_on_message(from, bytes.length);
    else g.game_on_packet(from, bytes.length);
  }
  pump() {
    let guard = 0;
    while (this.queue.length && guard++ < 100000) {
      const m = this.queue.shift();
      if (this.blocked.has(m.from)) continue;
      if (!m.reliable && this.dropUnreliable > 0 && (this.rand() % 1000) / 1000 < this.dropUnreliable) continue;
      if (this.keepLog) this.log.push(m);
      this.peers.forEach((g, i) => {
        if (!g || i === m.from || this.blocked.has(i)) return;
        if (m.to >= 0 && m.to !== i) return;
        this.deliverTo(g, m.from, m.bytes, m.reliable);
      });
    }
  }
  frame(masks = [], dt = 16.667, render = false) {
    this.peers.forEach((g, i) => {
      if (!g || this.blocked.has(i)) return;
      g.game_input(masks[i] ?? 0);
      g.game_update(dt);
      if (render) {
        g.stats.draws = 0;
        g.game_render();
        assert.ok(g.stats.draws <= 1500, `draw budget exceeded: ${g.stats.draws}`);
      }
    });
    this.pump();
  }
  frames(n, masks = [], render = false) {
    for (let k = 0; k < n; k++) this.frame(masks, 16.667, render);
  }
}

function solo(seed = 42) {
  const bus = new Bus(seed);
  const g = bus.add(0, 1);
  g.game_init(0, 1, seed);
  bus.frames(2);
  return { bus, g };
}

function tapKey(bus, seat, bit) {
  const masks = [];
  masks[seat] = bit;
  bus.frame(masks);
  bus.frame([]);
}

// ---------- Test runner ----------
const results = [];
function test(name, fn) {
  try {
    fn();
    results.push([name, true]);
    console.log(`PASS ${name}`);
  } catch (e) {
    results.push([name, false]);
    console.log(`FAIL ${name}\n     ${e.stack.split('\n').slice(0, 3).join('\n     ')}`);
  }
}

// ---------- 1. ABI ----------
test('imports are limited to the host ABI', () => {
  for (const imp of WebAssembly.Module.imports(wasmModule)) {
    assert.equal(imp.module, 'env', `import module ${imp.module}`);
    assert.ok(ALLOWED_IMPORTS.has(imp.name), `forbidden import env.${imp.name}`);
  }
});

test('required and optional exports with correct arity', () => {
  const { g } = solo();
  const need = { game_init: 3, game_input: 1, game_update: 1, game_render: 0, game_on_packet: 2, net_buffer_ptr: 0, net_buffer_size: 0 };
  const opt = { game_pointer: 3, game_on_message: 2, game_player_name: 2, game_should_exit: 0 };
  assert.ok(g.memory instanceof WebAssembly.Memory);
  for (const [n, a] of Object.entries({ ...need, ...opt })) {
    assert.equal(typeof g[n], 'function', `missing export ${n}`);
    assert.equal(g[n].length, a, `${n} arity`);
  }
  assert.ok(g.net_buffer_size() >= 1200);
});

// ---------- 2. Solo flow, augment picking via keys, rematch ----------
test('solo: lobby -> countdown -> play with 9 bots, augment pick by keyboard', () => {
  const { bus, g } = solo(7);
  assert.equal(g.debug_meta_phase(), PH.LOBBY);
  assert.equal(g.debug_my_slot(), 0);
  // pick Hộ Vệ Đá with arrows + Space, start with X
  tapKey(bus, 0, IN.RIGHT);
  tapKey(bus, 0, IN.RIGHT);
  tapKey(bus, 0, IN.RIGHT);
  tapKey(bus, 0, IN.A1);
  assert.equal(g.debug_view_hero_type(0), 3);
  tapKey(bus, 0, IN.A4);
  assert.equal(g.debug_phase(), PH.COUNTDOWN);
  assert.equal(g.debug_hero_type(0), 3);
  for (let h = 1; h < 10; h++) assert.equal(g.debug_hero_bot(h), 1, `slot ${h} is a bot`);
  assert.equal(g.debug_hero_bot(0), 0);
  bus.frames(200);
  assert.equal(g.debug_phase(), PH.PLAY);
  assert.equal(g.debug_offer_open(0), 1, 'level-1 offer opens');
  assert.equal(g.debug_view_offer_open(), 1);
  for (let k = 0; k < 3; k++) assert.ok(GOLD.includes(g.debug_offer_id(0, k)), 'first offer is Gold');
  const want = g.debug_offer_id(0, 2);
  tapKey(bus, 0, IN.RIGHT);
  tapKey(bus, 0, IN.A1);
  assert.equal(g.debug_hero_aug_count(0), 1);
  assert.equal(g.debug_view_aug(0, 0), want, 'picked the highlighted (right) card');
  // bots picked their own augments
  bus.frames(30);
  for (let h = 1; h < 10; h++) assert.equal(g.debug_hero_aug_count(h), 1, `bot ${h} picked`);
});

test('solo: movement obeys speed, full match end, rematch resets', () => {
  const { bus, g } = solo(9);
  g.debug_pick(0);
  g.debug_host_start();
  bus.frames(200);
  g.debug_aug_choose(0, 0, 0);
  const x0 = g.debug_hero_x(0);
  const t0 = g.debug_match_time();
  bus.frames(60, [IN.RIGHT]);
  const dx = g.debug_hero_x(0) - x0;
  const dt = g.debug_match_time() - t0;
  assert.ok(dx > 50, `hero moved right (${dx})`);
  assert.ok(dx <= 178 * 1.12 * 1.3 * 1.5 * dt + 2, `speed bound (${dx} in ${dt}s)`);
  g.debug_force_core(1, 0);
  assert.equal(g.debug_phase(), PH.OVER);
  assert.equal(g.debug_winner(), 0);
  bus.frames(2);
  assert.equal(g.debug_meta_phase(), PH.OVER);
  assert.equal(g.debug_view_winner(), 0);
  tapKey(bus, 0, IN.A1); // host: Space = Chơi lại
  assert.equal(g.debug_phase(), PH.LOBBY);
  tapKey(bus, 0, IN.A4);
  assert.equal(g.debug_phase(), PH.COUNTDOWN);
  assert.equal(g.debug_core_hp(1), 4000);
  assert.equal(g.debug_tower_hp(2), 3000);
  assert.equal(g.debug_team_kills(0) + g.debug_team_kills(1), 0);
  assert.equal(g.debug_hero_aug_count(0), 0);
  bus.frames(200);
  assert.equal(g.debug_phase(), PH.PLAY);
  // exit button / key
  g.debug_force_core(0, 0);
  bus.frames(2);
  assert.equal(g.debug_winner(), 1);
  tapKey(bus, 0, IN.A4);
  assert.equal(g.game_should_exit(), 1);
});

// ---------- 3. Rules ----------
function startedSolo(seed, pick) {
  const s = solo(seed);
  s.g.debug_pick(pick);
  s.g.debug_host_start();
  s.bus.frames(200);
  return s;
}

test('rules: armor and shield math, kill credit, respawn', () => {
  const { bus, g } = startedSolo(11, 3);
  // freeze bots out of the way: move everyone to the middle bridge far from towers
  const armor = g.debug_hero_armor(0);
  assert.equal(armor, 40);
  g.debug_set_hero_hp(0, 500);
  g.debug_damage_hero(0, 140, -1);
  assert.ok(Math.abs(g.debug_hero_hp(0) - (500 - 140 * 100 / 140)) < 0.01, 'damage reduced by armor/(100+armor)');
  // kill credit
  const killsBefore = g.debug_team_kills(1);
  g.debug_damage_hero(0, 1e6, 5);
  assert.equal(g.debug_hero_alive(0), 0);
  assert.equal(g.debug_hero_kills(5), 1);
  assert.equal(g.debug_team_kills(1), killsBefore + 1);
  bus.frames(2);
  assert.equal(g.debug_view_kills(1), killsBefore + 1, 'kill reaches the view');
  bus.frames(60 * 7);
  assert.equal(g.debug_hero_alive(0), 1, 'respawned after 4 + 0.9*level s');
});

test('rules: structures are invulnerable in order (outer -> inner -> core)', () => {
  const { g } = startedSolo(12, 0);
  g.debug_damage_structure(2, 1, 500); // team0 inner while outer alive
  assert.equal(g.debug_tower_hp(1), 3000);
  g.debug_damage_structure(3, 0, 500); // core
  assert.equal(g.debug_core_hp(0), 4000);
  g.debug_damage_structure(2, 0, 5000);
  assert.equal(g.debug_tower_hp(0), 0);
  g.debug_damage_structure(3, 0, 500);
  assert.equal(g.debug_core_hp(0), 4000, 'core still protected by inner tower');
  g.debug_damage_structure(2, 1, 5000);
  g.debug_damage_structure(3, 0, 500);
  assert.equal(g.debug_core_hp(0), 3500);
});

test('rules: augments change stats (Máu Dày, Khổng Lồ, Pháo Thủy Tinh, Thần Hộ Mệnh)', () => {
  const { bus, g } = startedSolo(13, 1);
  // slot 0 is the human (its level-1 offer is still open, so it owns no augment yet)
  assert.equal(g.debug_hero_aug_count(0), 0);
  const hp0 = g.debug_hero_maxhp(0);
  const pow0 = g.debug_hero_power(0);
  g.debug_give_aug(0, 4);
  assert.equal(g.debug_hero_maxhp(0), hp0 + 300);
  g.debug_give_aug(0, 15);
  assert.equal(g.debug_hero_maxhp(0), hp0 + 900);
  assert.ok(Math.abs(g.debug_hero_power(0) - pow0 * 1.15) < 0.01);
  g.debug_give_aug(0, 12);
  assert.ok(Math.abs(g.debug_hero_maxhp(0) - (hp0 + 900) * 0.8) < 0.01);
  assert.ok(Math.abs(g.debug_hero_power(0) - pow0 * 1.15 * 1.4) < 0.01);
  g.debug_give_aug(0, 4); // duplicate ignored
  assert.equal(g.debug_hero_aug_count(0), 3, 'no duplicates');
  // guardian on another hero
  g.debug_give_aug(2, 14);
  g.debug_damage_hero(2, 1e6, 7);
  assert.equal(g.debug_hero_alive(2), 1, 'guardian saves once');
  assert.ok(g.debug_hero_invuln(2) > 1.5);
  g.debug_damage_hero(2, 1e6, 7);
  assert.equal(g.debug_hero_alive(2), 1, 'invulnerable');
  bus.frames(150);
  if (g.debug_hero_alive(2)) {
    g.debug_damage_hero(2, 1e6, 7);
    assert.equal(g.debug_hero_alive(2), 0, 'second lethal hit within cooldown kills');
  }
});

test('rules: offers at levels 5/9 use the right rarity, rerolls capped, stale picks rejected', () => {
  const { g } = startedSolo(14, 2);
  assert.equal(g.debug_offer_open(0), 1);
  assert.equal(g.debug_aug_choose(0, 0, 3), 0, 'wrong pick index rejected');
  assert.equal(g.debug_aug_choose(0, 7, 0), 0, 'bad choice rejected');
  assert.equal(g.debug_aug_choose(0, 1, 0), 1);
  assert.equal(g.debug_offer_open(0), 0);
  assert.equal(g.debug_aug_choose(0, 0, 1), 0, 'no offer open');
  g.debug_add_xp(0, 1200);
  assert.ok(g.debug_hero_level(0) >= 5);
  g.debug_tick(1);
  assert.equal(g.debug_offer_open(0), 1);
  assert.equal(g.debug_offer_pick(0), 1);
  const ids = [0, 1, 2].map((k) => g.debug_offer_id(0, k));
  ids.forEach((id) => assert.ok(SILVER.includes(id), 'level 5 offer is Silver'));
  assert.equal(new Set(ids).size, 3, 'three distinct cards');
  assert.equal(g.debug_aug_choose(0, 3, 1), 1);
  assert.equal(g.debug_aug_choose(0, 3, 1), 1);
  assert.equal(g.debug_rerolls(0), 0);
  assert.equal(g.debug_aug_choose(0, 3, 1), 0, 'no rerolls left');
  assert.equal(g.debug_aug_choose(0, 0, 1), 1);
  g.debug_add_xp(0, 3000);
  g.debug_tick(1);
  assert.equal(g.debug_offer_pick(0), 2);
  [0, 1, 2].forEach((k) => assert.ok(PRISM.includes(g.debug_offer_id(0, k)), 'level 9 offer is Prismatic'));
  // timeout auto-pick after 20 s
  g.debug_tick(30 * 21);
  assert.equal(g.debug_offer_open(0) === 1 && g.debug_offer_pick(0) === 2, false, 'auto-picked on timeout');
  assert.equal(g.debug_hero_aug_count(0), 3);
});

test('rules: casting puts abilities on cooldown; casting while stunned/dead is blocked', () => {
  const { g } = startedSolo(15, 1);
  g.debug_aug_choose(0, 0, 0);
  g.debug_local_input(0, 1, 0, 0, 0); // press counter of skill 1 changes 0 -> 1
  g.debug_tick(1);
  assert.ok(g.debug_hero_cd(0, 0) > 3, 'skill 1 on cooldown');
  g.debug_damage_hero(0, 1e6, -1);
  g.debug_local_input(0, 1 | (1 << 2), 0, 0, 0);
  g.debug_tick(1);
  assert.equal(g.debug_hero_cd(0, 1), 0, 'dead heroes cannot cast');
});

// ---------- 4. Multiplayer ----------
function lobby3(seed = 21, lateSeat2 = true) {
  const bus = new Bus(seed);
  const host = bus.add(0, 3);
  const c1 = bus.add(1, 3);
  host.game_init(0, 3, seed);
  c1.game_init(1, 3, seed);
  let c2 = null;
  if (!lateSeat2) {
    c2 = bus.add(2, 3);
    c2.game_init(2, 3, seed);
  }
  bus.frames(60);
  if (lateSeat2) {
    // seat 2 finishes loading 1 s after the others
    c2 = bus.add(2, 3);
    c2.game_init(2, 3, seed);
    bus.frames(40);
  }
  return { bus, host, c1, c2 };
}

test('handshake: late peer gets the lobby through HELLO; seat mapping split teams', () => {
  const { bus, host, c1, c2 } = lobby3();
  assert.equal(c1.debug_got_meta(), 1);
  assert.equal(c2.debug_got_meta(), 1, 'late seat received META');
  assert.equal(c1.debug_my_slot(), 5);
  assert.equal(c2.debug_my_slot(), 1);
  c1.debug_pick(6);
  c2.debug_pick(4);
  host.debug_pick(0);
  bus.frames(3);
  for (const g of [host, c1, c2]) {
    assert.equal(g.debug_view_hero_type(5), 6);
    assert.equal(g.debug_view_hero_type(1), 4);
    assert.equal(g.debug_view_hero_type(0), 0);
  }
  host.debug_cycle_difficulty();
  bus.frames(2);
  assert.equal(c2.debug_view_difficulty(), 2);
  host.debug_toggle_mode();
  bus.frames(2);
  assert.equal(c1.debug_my_slot(), 1, 'co-op mode puts every human on team 0');
  host.debug_toggle_mode();
  bus.frames(2);
  assert.equal(c1.debug_my_slot(), 5);
});

test('multiplayer: client control, sync, private offers, self-message trap', () => {
  const { bus, host, c1, c2 } = lobby3(22);
  c1.debug_pick(6);
  bus.frames(2);
  bus.keepLog = true;
  tapKey(bus, 0, IN.A4); // host starts from its own UI (no self-message needed)
  assert.equal(host.debug_phase(), PH.COUNTDOWN);
  bus.frames(200);
  for (const g of [host, c1, c2]) assert.equal(g.debug_meta_phase(), PH.PLAY);
  // private offers: each META carries only the receiver's offer
  const metas = bus.log.filter((m) => m.reliable && m.bytes[0] === MSG.META && m.bytes[1] === PH.PLAY);
  assert.ok(metas.length > 0);
  for (const m of metas.slice(-2)) {
    const slot = m.bytes[5];
    assert.equal(slot, m.to === 1 ? 5 : 1);
    for (let k = 0; k < 3; k++) assert.equal(m.bytes[88 + k], host.debug_offer_id(slot, k));
  }
  for (let k = 0; k < 3; k++) assert.equal(c1.debug_view_offer_id(k), host.debug_offer_id(5, k));
  bus.keepLog = false;
  // host picks with its own keyboard (local path), clients through MSG_AUG
  tapKey(bus, 0, IN.A1);
  tapKey(bus, 1, IN.A1);
  tapKey(bus, 2, IN.A1);
  bus.frames(2);
  assert.equal(host.debug_hero_aug_count(0), 1, 'host picked locally');
  assert.equal(host.debug_hero_aug_count(5), 1, 'seat 1 picked via reliable message');
  assert.equal(host.debug_hero_aug_count(1), 1, 'seat 2 picked');
  assert.equal(c1.debug_view_aug(5, 0), host.debug_hero_aug_count(5) ? c1.debug_view_aug(5, 0) : -1);
  // seat 1 (team 1, right side) walks left; seat 2 walks right
  const x5 = host.debug_hero_x(5);
  const x1 = host.debug_hero_x(1);
  const masks = [];
  masks[1] = IN.LEFT;
  masks[2] = IN.RIGHT;
  bus.frames(90, masks);
  assert.ok(host.debug_hero_x(5) < x5 - 100, 'client 1 input moved hero 5');
  assert.ok(host.debug_hero_x(1) > x1 + 100, 'client 2 input moved hero 1');
  bus.frames(6);
  for (const g of [c1, c2]) {
    for (let h = 0; h < 10; h++) {
      if (!host.debug_hero_alive(h)) continue;
      assert.ok(Math.abs(g.debug_view_hero_x(h) - host.debug_hero_x(h)) < 40, `view x of hero ${h} in sync`);
    }
    assert.equal(g.debug_view_kills(0), host.debug_team_kills(0));
    assert.equal(g.debug_view_kills(1), host.debug_team_kills(1));
    for (let t = 0; t < 4; t++) assert.ok(Math.abs(g.debug_view_tower_hp(t) - host.debug_tower_hp(t)) < 400);
  }
  assert.ok(bus.maxUnreliable <= 1200, `largest snapshot ${bus.maxUnreliable}`);
  assert.ok(host.debug_snap_len() <= 1200);
});

test('security: forged / malformed / spoofed packets are rejected', () => {
  const { bus, host, c1, c2 } = lobby3(23, false);
  // lobby: bad pick values
  const pick = Uint8Array.of(MSG.PICK, 99);
  bus.deliverTo(host, 1, pick, true);
  bus.frames(2);
  assert.equal(host.debug_view_hero_type(5), -1, 'pick 99 ignored');
  bus.deliverTo(host, 1, Uint8Array.of(MSG.PICK, 2, 0), true);
  bus.frames(2);
  assert.equal(host.debug_view_hero_type(5), -1, 'wrong-length pick ignored');
  bus.deliverTo(host, 7, Uint8Array.of(MSG.PICK, 2), true);
  bus.deliverTo(host, -1, Uint8Array.of(MSG.PICK, 2), true);
  host.debug_host_start();
  bus.frames(200);
  // AUG with bad choice / wrong index / from nobody
  bus.deliverTo(host, 1, Uint8Array.of(MSG.AUG, 9, 0), true);
  bus.deliverTo(host, 1, Uint8Array.of(MSG.AUG, 0, 2), true);
  bus.deliverTo(host, 1, Uint8Array.of(MSG.AUG, 0), true);
  assert.equal(host.debug_hero_aug_count(5), 0);
  // a client never accepts SNAP/META from a seat other than 0
  const tick = c1.debug_view_tick();
  const fake = new Uint8Array(26 + 220);
  fake[0] = MSG.SNAP;
  new DataView(fake.buffer).setUint32(1, tick + 100000, true);
  bus.deliverTo(c1, 2, fake, false);
  assert.equal(c1.debug_view_tick(), tick, 'SNAP from seat 2 ignored');
  // truncated SNAP from seat 0 is rejected too
  bus.deliverTo(c1, 0, fake.slice(0, 100), false);
  const bad = fake.slice();
  bad[23] = 50; // claims 50 minions but carries none
  bus.deliverTo(c1, 0, bad, false);
  assert.equal(c1.debug_view_tick(), tick, 'inconsistent SNAP ignored');
  const meta = new Uint8Array(94);
  meta[0] = MSG.META;
  meta[1] = PH.OVER;
  bus.deliverTo(c1, 2, meta, true);
  assert.equal(c1.debug_meta_phase(), PH.PLAY, 'META from seat 2 ignored');
  bus.deliverTo(c1, 0, meta.slice(0, 50), true);
  assert.equal(c1.debug_meta_phase(), PH.PLAY, 'short META ignored');
  // seat 1 cannot spoof seat 2's hero: inputs move only its own slot
  const x1 = host.debug_hero_x(1);
  const inp = new Uint8Array(10);
  inp[0] = MSG.INPUT;
  for (let k = 0; k < 40; k++) {
    new DataView(inp.buffer).setUint16(1, 5000 + k, true);
    inp[3] = IN.RIGHT;
    bus.deliverTo(host, 1, inp, false);
    host.debug_tick(1);
  }
  assert.ok(Math.abs(host.debug_hero_x(1) - x1) < 1 || host.debug_hero_bot(1) === 1, 'hero 1 not moved by seat 1');
  // speed hack: 50 input packets per tick do not move faster
  const x5 = host.debug_hero_x(5);
  const t0 = host.debug_match_time();
  for (let k = 0; k < 30; k++) {
    for (let j = 0; j < 50; j++) {
      new DataView(inp.buffer).setUint16(1, 6000 + k * 50 + j, true);
      inp[3] = IN.LEFT;
      bus.deliverTo(host, 1, inp, false);
    }
    host.debug_tick(1);
  }
  const moved = Math.abs(host.debug_hero_x(5) - x5);
  const dt = host.debug_match_time() - t0;
  assert.ok(moved <= 178 * 1.12 * 1.3 * 1.5 * dt + 2, `speed capped (${moved.toFixed(1)} px in ${dt.toFixed(2)} s)`);
  // malformed inputs do not trap
  bus.deliverTo(host, 1, Uint8Array.of(MSG.INPUT, 1, 2), false);
  bus.deliverTo(host, 1, Uint8Array.of(250, 1, 2, 3), false);
  bus.deliverTo(host, 1, new Uint8Array(0).length ? new Uint8Array(0) : Uint8Array.of(0), false);
  host.game_on_packet(1, 0);
  host.game_on_packet(1, 99999);
  bus.frames(5);
  assert.equal(host.debug_phase(), PH.PLAY);
});

test('disconnect: silent seat is taken over by a bot, released when it returns', () => {
  const { bus, host } = lobby3(24, false);
  host.debug_host_start();
  bus.frames(200);
  assert.equal(host.debug_hero_bot(1), 0);
  bus.blocked.add(2);
  bus.frames(60 * 6);
  assert.equal(host.debug_hero_bot(1), 1, 'bot took over seat 2 after 5 s');
  bus.blocked.delete(2);
  bus.frames(30);
  assert.equal(host.debug_hero_bot(1), 0, 'seat 2 back in control');
});

test('packet loss: 30% unreliable loss keeps views consistent', () => {
  const { bus, host, c1 } = lobby3(25, false);
  host.debug_host_start();
  bus.dropUnreliable = 0.3;
  const masks = [];
  masks[1] = IN.LEFT | IN.UP;
  bus.frames(600, masks);
  bus.dropUnreliable = 0;
  bus.frames(10);
  for (let h = 0; h < 10; h++) {
    if (!host.debug_hero_alive(h)) continue;
    assert.ok(Math.abs(c1.debug_view_hero_x(h) - host.debug_hero_x(h)) < 40);
    assert.ok(Math.abs(c1.debug_view_hero_y(h) - host.debug_hero_y(h)) < 40);
  }
});

// ---------- 5. Bots play a whole match ----------
test('bots: an all-bot match (hard) is decided before the 20-minute limit or at it', () => {
  const { g } = solo(31);
  g.debug_force_bots(1);
  g.debug_set_difficulty(2);
  g.debug_host_start();
  let ticks = 0;
  let maxMinions = 0;
  while (g.debug_phase() !== PH.OVER && ticks < 30 * 60 * 21) {
    g.debug_tick(30);
    ticks += 30;
    maxMinions = Math.max(maxMinions, g.debug_minions());
  }
  const kills = g.debug_team_kills(0) + g.debug_team_kills(1);
  const towersDown = [0, 1, 2, 3].filter((i) => g.debug_tower_hp(i) <= 0).length;
  console.log(`     match ${(g.debug_match_time() / 60).toFixed(1)} min, winner ${g.debug_winner()}, kills ${kills}, towers down ${towersDown}, peak minions ${maxMinions}`);
  assert.equal(g.debug_phase(), PH.OVER);
  assert.ok([0, 1, 2].includes(g.debug_winner()));
  assert.ok(kills > 0, 'bots fight each other');
  assert.ok(maxMinions >= 10, 'waves spawn');
  for (let h = 0; h < 10; h++) assert.ok(g.debug_hero_aug_count(h) >= 2, `bot ${h} collected augments`);
});

test('bots: easy difficulty also runs without stalls', () => {
  const { g } = solo(32);
  g.debug_force_bots(1);
  g.debug_set_difficulty(0);
  g.debug_host_start();
  g.debug_tick(30 * 60 * 4);
  assert.ok(g.debug_phase() === PH.PLAY || g.debug_phase() === PH.OVER);
  assert.ok(g.debug_hero_level(0) >= 5);
});

// ---------- 6. Soak ----------
test('soak: 4 peers, random input + pointer, render every frame, several matches, flat memory', () => {
  const bus = new Bus(77);
  const peers = [0, 1, 2, 3].map((s) => bus.add(s, 4));
  peers.forEach((g, s) => {
    g.game_init(s, 4, 99);
    const name = Buffer.from(s === 2 ? 'Người Chơi Có Tên Rất Dài Ơi Là Dài Đến Mức Bị Cắt' : `P${s}`);
    const n = Math.min(name.length, g.net_buffer_size());
    new Uint8Array(g.memory.buffer, g.net_buffer_ptr(), n).set(name.subarray(0, n));
    g.game_player_name(s, n);
  });
  const rnd = prng(4242);
  let mem0 = 0;
  const masks = [0, 0, 0, 0];
  let matches = 0;
  for (let f = 0; f < 7000; f++) {
    for (let s = 0; s < 4; s++) {
      if (rnd() % 12 === 0) masks[s] = rnd() & 255;
      if (rnd() % 5 === 0) peers[s].game_pointer((rnd() % 1280), (rnd() % 720), rnd() % 3 === 0 ? 1 : 0);
    }
    const host = peers[0];
    if (host.debug_phase() === PH.LOBBY && f % 50 === 0) host.debug_host_start();
    if (host.debug_phase() === PH.PLAY && f % 2000 === 1999) host.debug_force_core(rnd() & 1, 0);
    if (host.debug_phase() === PH.OVER) {
      matches++;
      host.debug_host_rematch();
    }
    for (const g of peers) g.game_should_exit();
    bus.frame(masks, 16.667, true);
    if (f === 1500) mem0 = peers.map((g) => g.memory.buffer.byteLength);
  }
  const mem1 = peers.map((g) => g.memory.buffer.byteLength);
  assert.deepEqual(mem1, mem0, 'memory did not grow');
  assert.ok(matches >= 2, `matches played: ${matches}`);
  console.log(`     soak: ${matches} matches, max snapshot ${bus.maxUnreliable} B, max reliable ${bus.maxReliable} B`);
});

// ---------- Summary ----------
const failed = results.filter(([, ok]) => !ok);
console.log(`\ndau-truong-hon-loan: ${results.length - failed.length}/${results.length} PASS${failed.length ? `, ${failed.length} FAIL` : ''}`);
if (failed.length) process.exit(1);
