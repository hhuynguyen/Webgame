// Bastion Protocol balance sim: 1 lane (symmetric lanes for P>1), discrete time.
'use strict';
const DT = 0.05;
// ---------- damage matrix (GDD section 4) ----------
const DT_K = 0, DT_P = 1, DT_E = 2, DT_C = 3;
const AR_L = 0, AR_H = 1, AR_S = 2, AR_W = 3;
const MULT = [
  [1.0, 1.5, 0.5, 0.75],
  [1.0, 0.75, 2.0, 0.5],
  [1.5, 0.75, 1.25, 0.5],
  [0.75, 0.5, 0.25, 2.0],
];
// ---------- towers (proposed; ranges in tiles of 40px) ----------
// kind: single | pierce | spool | ramp | multi | aoe | emp_aoe | emp_chain | hub
const TOWERS = {
  K: { dt: DT_K, tiers: [
    { cost: 100, dmg: 25, iv: 1.0, R: 3.0, kind: 'single' },
    { cost: 150, dmg: 60, iv: 0.9, R: 3.25, kind: 'single' },
    { cost: 350, dmg: 130, iv: 0.7, R: 3.5, kind: 'single', stun4: 0.3 },
    { cost: 950, dmg: 1100, iv: 2.5, R: 5.0, kind: 'pierce', pierce: 4, falloff: 0.25, pen: 0.5, name: '4A' },
    { cost: 900, dmg: 40, iv: 0.1, R: 3.5, kind: 'spool', name: '4B' },
  ] },
  P: { dt: DT_P, tiers: [
    { cost: 125, dmg: 10, iv: 0.3, R: 2.75, kind: 'single', shieldFirst: true },
    { cost: 200, dmg: 24, iv: 0.25, R: 3.0, kind: 'single', shieldFirst: true, block: 3 },
    { cost: 450, dmg: 50, iv: 0.2, R: 3.25, kind: 'ramp', shieldFirst: true, block: 3 },
    { cost: 1100, dmg: 110, iv: 0.2, R: 3.75, kind: 'ramp', shieldFirst: true, block: 3, burst: 0.5, name: '4A' },
    { cost: 1000, dmg: 25, iv: 0.25, R: 3.25, kind: 'multi', beams: 4, shieldFirst: true, block: 3, name: '4B' },
  ] },
  C: { dt: DT_C, tiers: [
    { cost: 175, dmg: 60, iv: 2.5, R: 5.0, minR: 1.5, rad: 1.25, kind: 'aoe' },
    { cost: 275, dmg: 140, iv: 2.3, R: 5.25, minR: 1.5, rad: 1.5, kind: 'aoe' },
    { cost: 550, dmg: 320, iv: 2.0, R: 5.5, minR: 1.25, rad: 1.75, kind: 'aoe', pool: { t: 2, dps: 25 } },
    { cost: 1200, dmg: 700, iv: 1.8, R: 5.75, minR: 1.25, rad: 2.0, kind: 'aoe', pool: { t: 4, dps: 40, melt: 0.15 }, name: '4A' },
    { cost: 1250, dmg: 450, iv: 3.0, R: 5.5, minR: 1.25, rad: 2.5, kind: 'aoe', pull: 1.5, name: '4B' },
  ] },
  E: { dt: DT_E, tiers: [
    { cost: 150, dmg: 8, iv: 1.5, R: 2.5, kind: 'emp_aoe', slow: 0.25 },
    { cost: 250, dmg: 50, iv: 1.3, R: 2.75, kind: 'emp_chain', slow: 0.35, chain: 3 },
    { cost: 500, dmg: 130, iv: 1.1, R: 3.0, kind: 'emp_chain', slow: 0.45, chain: 3, ground: 3 },
    { cost: 1150, dmg: 120, iv: 2.5, R: 3.25, kind: 'emp_aoe', slow: 0.45, stun: 0.6, ground: 3, name: '4A' },
    { cost: 1050, dmg: 0, iv: 1, R: 3.0, kind: 'hub', haste: 0.30, name: '4B' },
  ] },
};
const COVER = 1.3; // path tiles covered per tile of range (bends) -- assumption
// ---------- enemies ----------
// hp/shield multipliers of BaseHP(W); armor grows with wave
const ARCH = {
  L:  { hp: 1.0, ar: AR_L, av: w => Math.floor(w / 4), spd: 1.6, w: 1, core: 1, b: 1 },
  H:  { hp: 2.6, ar: AR_H, av: w => Math.min(80, 30 + w), spd: 0.8, w: 2, core: 2, b: 2 },
  S:  { hp: 0.9, sh: 1.2, ar: AR_L, av: w => Math.floor(w / 4), spd: 1.1, w: 2, core: 1, b: 2 },
  M:  { hp: 0.22, ar: AR_W, av: () => 0, spd: 1.8, w: 0.4, core: 1 / 3, b: 0.4, pack: 5 }, // swarm mite (5 per pack)
  A:  { hp: 0.8, ar: AR_L, av: w => 5 + Math.floor(w / 5), spd: 1.4, w: 1, core: 1, b: 1.2, air: true },
  X:  { hp: 1.6, ar: AR_H, av: w => Math.min(60, 15 + Math.floor(w / 2)), spd: 1.0, w: 2, core: 2, b: 1.4, split: 2 },
  Xs: { hp: 0.55, ar: AR_L, av: () => 0, spd: 1.4, w: 0, core: 1, b: 0.3 },
};
const BOSS = {
  10: { name: 'Bulwark Prime', hp: 12, sh: 4, ar: AR_H, av: 50, spd: 0.5, core: 5, bounty: 150 },
  20: { name: 'Hive Mother', hp: 12, sh: 0, ar: AR_H, av: 60, spd: 0.5, core: 7, bounty: 300, spawn: { every: 8, n: 4 } },
  30: { name: 'Phase Titan', hp: 8, sh: 4, ar: AR_H, av: 70, spd: 0.55, core: 8, bounty: 500, regen: 0.02 },
  40: { name: 'Legion Overmind', hp: 7, sh: 3, ar: AR_H, av: 60, spd: 0.45, core: 10, bounty: 0, spawn: { every: 6, n: 5 } },
};
// wave composition: slot shares. keys L H S M(swarm packs) A X
const COMP = {
  1: { L: 1 }, 2: { L: 1 }, 3: { L: 1 }, 4: { L: .7, H: .3 }, 5: { H: .6, L: .4 },
  6: { M: .6, L: .4 }, 7: { L: .5, H: .5 }, 8: { S: .6, L: .4 }, 9: { L: .4, H: .2, M: .2, S: .2 }, 10: { L: .5, H: .5 },
  11: { H: .7, L: .3 }, 12: { A: .6, L: .4 }, 13: { M: .7, S: .3 }, 14: { S: .6, H: .4 }, 15: { X: .6, L: .4 },
  16: { L: .25, H: .25, S: .25, M: .25 }, 17: { A: .5, S: .5 }, 18: { H: .6, M: .4 }, 19: { X: .5, S: .5 }, 20: { M: .7, A: .3 },
  21: { S: .7, L: .3 }, 22: { M: .6, A: .4 }, 23: { H: .7, X: .3 }, 24: { A: .4, S: .3, H: .3 }, 25: { X: .6, M: .4 },
  26: { L: .15, H: .2, S: .2, M: .15, A: .15, X: .15 }, 27: { H: .8, S: .2 }, 28: { S: .5, A: .5 }, 29: { M: .5, X: .5 }, 30: { S: .6, H: .4 },
  31: { A: .6, H: .4 }, 32: { X: .4, S: .4, H: .2 }, 33: { M: .6, H: .4 }, 34: { S: .6, X: .4 }, 35: { L: .1, H: .2, S: .2, M: .2, A: .15, X: .15 },
  36: { H: .5, A: .5 }, 37: { S: .4, M: .3, X: .3 }, 38: { A: .4, H: .3, S: .3 }, 39: { H: .25, S: .25, M: .2, A: .15, X: .15 }, 40: { H: .3, S: .3, A: .2, X: .2 },
};
// ---------- curves (tuned) ----------
const CFG = {
  startGold: 400,
  baseHP: w => Math.round(60 + 2 * w * w + 0.03 * w * w * w),
  slots: w => Math.round(10 + 0.6 * w),
  waveBounty: w => 24 + 9 * w,          // per lane, solo, excluding boss bounty
  clearBonus: w => 40 + 5 * w,
  cap: w => (w <= 10 ? 50 : w <= 20 ? 100 : w <= 30 ? 200 : 400),
  escort: 0.6,                          // boss waves: slots fraction for escort
};
const SPACING = { L: 0.8, H: 1.4, S: 1.1, M: 1.2, A: 0.9, X: 1.5 };
const MITE_GAP = 0.15;
const PATH_PRIV = 36, PATH_TOT = 55;

function scaleF(mode, P) {
  if (mode === 'gdd') return { cnt: 1 + (P - 1) * 0.2, hp: 1 + (P - 1) * 0.3 };
  if (mode === 'prop15') return { cnt: 1 + (P - 1) * 0.1, hp: 1 + (P - 1) * 0.15 };
  if (mode === 'prop20') return { cnt: 1 + (P - 1) * 0.1, hp: 1 + (P - 1) * 0.2 };
  return { cnt: 1 + (P - 1) * 0.1, hp: 1 + (P - 1) * 0.1 }; // proposed
}

function buildWave(w, P, mode, hpMul = 1) {
  const sc = scaleF(mode, P);
  const base = CFG.baseHP(w) * sc.hp * hpMul * (CFG.hpScale || 1);
  const boss = BOSS[w];
  const slots = CFG.slots(w) * (boss ? CFG.escort : 1);
  const comp = COMP[w];
  const per = CFG.waveBounty(w) / CFG.slots(w); // gold per slot
  const spawns = []; let t = 0;
  const groups = [];
  for (const k of Object.keys(comp)) {
    const a = ARCH[k === 'M' ? 'M' : k];
    const slotW = k === 'M' ? 2 : a.w; // pack of 5 mites = 2 slots
    const n = Math.max(1, Math.floor(Math.round(slots * comp[k] / slotW) * sc.cnt));
    groups.push({ k, n });
  }
  // interleave groups round-robin in chunks of 3 for mixed pressure
  let left = true;
  while (left) {
    left = false;
    for (const g of groups) {
      for (let i = 0; i < 3 && g.n > 0; i++, g.n--) {
        left = true;
        if (g.k === 'M') {
          for (let m = 0; m < 5; m++) spawns.push({ t: t + m * MITE_GAP, e: mk('M', w, base, per) });
          t += SPACING.M;
        } else { spawns.push({ t, e: mk(g.k, w, base, per) }); t += SPACING[g.k]; }
      }
    }
  }
  if (boss) {
    const bb = CFG.baseHP(w) * (1 + (P - 1) * 0.05) * hpMul * (CFG.hpScale || 1);
    const b = { k: 'B', hp: boss.hp * bb, sh: boss.sh * bb, ar: boss.ar, av: boss.av, spd: boss.spd, core: boss.core,
      bounty: boss.bounty * (P > 1 ? 1 : 1), boss: true, spawn: boss.spawn, regen: boss.regen };
    b.maxsh = b.sh; b.maxhp = b.hp;
    spawns.push({ t: t + 2, e: b });
  }
  return { spawns, base, per };
}
function mk(k, w, base, per) {
  const a = ARCH[k];
  const e = { k, hp: a.hp * base, sh: (a.sh || 0) * base, ar: a.ar, av: a.av(w), spd: a.spd, core: a.core,
    bounty: Math.max(1, Math.round(per * a.b)), air: !!a.air };
  e.maxsh = e.sh; e.maxhp = e.hp;
  if (a.split) { e.split = a.split; e.splitHP = ARCH.Xs.hp * base; e.splitB = Math.max(1, Math.round(per * ARCH.Xs.b)); }
  return e;
}

// ---------- combat sim ----------
function dmgTo(e, raw, dtype, pen = 0) {
  e.lastHit = e.t;
  let left = raw;
  if (e.sh > 0) {
    const m = MULT[dtype][AR_S];
    const d = left * m;
    if (d <= e.sh) { e.sh -= d; return d; }
    const used = e.sh; e.sh = 0; left -= used / m;
    e.shBroke = true;
    return used + dmgTo(e, left, dtype, pen);
  }
  const av = e.av * (1 - (e.melt || 0)) * (1 - pen);
  const d = left * MULT[dtype][e.ar] * (1 - av / (av + 100));
  e.hp -= d; return d;
}

function simWave(towers, waveObj, P) {
  const spawnQ = waveObj.spawns.map(s => ({ t: s.t, e: { ...s.e } }));
  const en = []; const pools = [];
  let t = 0, si = 0, leakCore = 0, leakEHP = 0, bounty = 0, done = false;
  const tw = towers.map(x => ({ ...x, dt: TOWERS[x.type].dt, cd: 0, tgt: null, onT: 0, spool: 0, shots: 0 }));
  const hub = tw.find(x => x.def.kind === 'hub');
  for (const x of tw) x.haste = (hub && x !== hub && Math.abs(x.s - hub.s) <= hub.def.R * COVER) ? hub.def.haste : 0;
  while (!done && t < 400) {
    while (si < spawnQ.length && spawnQ[si].t <= t) {
      const e = spawnQ[si++].e; e.s = 0; e.t = t; e.lastHit = -9; e.stun = 0; e.slow = 0; e.slowT = 0; e.ground = 0; e.root = 0; e.stunImm = 0; e.block = 0; e.sinceSpawn = 0; en.push(e);
    }
    // movement
    for (const e of en) {
      e.t = t;
      if (e.stun > 0) { e.stun -= DT; continue; }
      if (e.root > 0) { e.root -= DT; continue; }
      e.stunImm -= DT; e.block -= DT; e.ground -= DT;
      const slow = e.slowT > 0 ? e.slow * (e.boss ? 0.5 : 1) : 0; e.slowT -= DT;
      const len = e.air ? 0.8 : 1;
      e.s += e.spd * (1 - slow) * DT / len;
      // shield regen
      if (e.maxsh > 0 && e.sh < e.maxsh && t - e.lastHit > 3 && e.block <= 0) e.sh = Math.min(e.maxsh, e.sh + e.maxsh * (e.boss ? 0.03 : 0.08) * DT);
      if (e.regen && e.sh < e.maxsh && e.block <= 0) e.sh = Math.min(e.maxsh, e.sh + e.maxsh * e.regen * DT);
      if (e.spawn) { e.sinceSpawn += DT; if (e.sinceSpawn >= e.spawn.every) { e.sinceSpawn = 0; for (let m = 0; m < e.spawn.n; m++) { const c = mk('M', 1, waveObj.base, waveObj.per); c.bounty = 1; c.s = e.s + 0.3 * m; c.t = t; c.lastHit = -9; c.stun = 0; c.slow = 0; c.slowT = 0; c.ground = 0; c.root = 0; c.stunImm = 0; c.block = 0; en.push(c); } } }
    }
    // pools
    for (const p of pools) {
      p.t -= DT;
      for (const e of en) if (e.hp > 0 && !isAir(e) && Math.abs(e.s - p.s) <= p.rad) {
        dmgTo(e, p.dps * DT, DT_C);
        if (p.melt) e.melt = Math.min(e.boss ? 0.3 : 0.6, (e.melt || 0) + p.melt * DT);
      }
    }
    for (let i = pools.length - 1; i >= 0; i--) if (pools[i].t <= 0) pools.splice(i, 1);
    // towers
    for (const x of tw) {
      const d = x.def; if (d.kind === 'hub') continue;
      x.cd -= DT * (1 + x.haste);
      const rng = d.R * COVER;
      const inR = en.filter(e => e.hp > 0 && e.s > 0 && Math.abs(e.s - x.s) <= rng && !(d.minR && Math.abs(e.s - x.s) < d.minR * COVER) && !(d.kind === 'aoe' && isAir(e)));
      if (x.tgt && (x.tgt.hp <= 0 || !inR.includes(x.tgt))) { x.tgt = null; x.onT = 0; x.spool = 0; }
      if (x.tgt) x.onT += DT;
      if (x.cd > 0 || inR.length === 0) continue;
      x.cd += d.iv; if (x.cd < 0) x.cd = 0;
      const first = arr => arr.reduce((a, b) => (b.s > a.s ? b : a));
      let tg;
      if (d.shieldFirst) { const sh = inR.filter(e => e.sh > 0); tg = sh.length ? first(sh) : first(inR); }
      else if (d.kind === 'aoe') { let best = -1; for (const e of inR) { const c = inR.filter(o => Math.abs(o.s - e.s) <= d.rad).length; if (c > best) { best = c; tg = e; } } }
      else tg = first(inR);
      if (d.kind !== 'emp_aoe' && d.kind !== 'aoe' && d.kind !== 'multi') { if (x.tgt !== tg) { x.tgt = tg; x.onT = 0; x.spool = 0; } }
      switch (d.kind) {
        case 'single': {
          const hadSh = tg.sh > 0; dmgTo(tg, d.dmg, x.dt);
          if (d.block) tg.block = d.block;
          x.shots++; if (d.stun4 && x.shots % 4 === 0 && !tg.boss && tg.stunImm <= 0) { tg.stun = d.stun4; tg.stunImm = 2 + d.stun4; }
          break; }
        case 'spool': { dmgTo(tg, d.dmg * (1 + Math.min(0.6, x.spool)), x.dt); x.spool += 0.02; break; }
        case 'ramp': {
          const hadSh = tg.sh > 0; const mx = tg.maxsh;
          dmgTo(tg, d.dmg * (1 + Math.min(0.5, 0.1 * x.onT)), x.dt); tg.block = d.block;
          if (d.burst && hadSh && tg.sh <= 0) for (const o of en) if (o !== tg && o.hp > 0 && Math.abs(o.s - tg.s) <= 1.5) dmgTo(o, mx * d.burst, DT_P);
          break; }
        case 'multi': {
          const sorted = inR.slice().sort((a, b) => ((b.sh > 0) - (a.sh > 0)) || (b.s - a.s));
          for (const e of sorted.slice(0, d.beams)) { dmgTo(e, d.dmg, x.dt); e.block = d.block; }
          break; }
        case 'pierce': {
          const line = inR.filter(e => e.s <= tg.s && tg.s - e.s <= 3).sort((a, b) => b.s - a.s).slice(0, d.pierce);
          line.forEach((e, i) => dmgTo(e, d.dmg * Math.pow(1 - (d.falloff || 0), i), x.dt, e.ar === AR_H ? d.pen : 0));
          break; }
        case 'aoe': {
          for (const e of inR) if (Math.abs(e.s - tg.s) <= d.rad) {
            dmgTo(e, d.dmg, x.dt);
            if (d.pull) { e.s = tg.s; if (e.boss) { e.slow = 0.5; e.slowT = d.pull; } else e.root = d.pull; }
          }
          if (d.pool) pools.push({ s: tg.s, rad: d.rad, t: d.pool.t, dps: d.pool.dps, melt: d.pool.melt });
          break; }
        case 'emp_aoe': {
          for (const e of inR) {
            dmgTo(e, d.dmg, x.dt);
            if (d.slow >= e.slow || e.slowT <= 0) { e.slow = d.slow; e.slowT = 1.5; }
            if (d.ground) e.ground = d.ground;
            if (d.stun && !e.boss && e.stunImm <= 0) { e.stun = d.stun; e.stunImm = 2 + d.stun; }
          }
          break; }
        case 'emp_chain': {
          const tgts = inR.slice().sort((a, b) => Math.abs(a.s - tg.s) - Math.abs(b.s - tg.s)).slice(0, d.chain);
          for (const e of tgts) { dmgTo(e, d.dmg, x.dt); if (d.slow >= e.slow || e.slowT <= 0) { e.slow = d.slow; e.slowT = 1.5; } if (d.ground) e.ground = d.ground; }
          break; }
      }
    }
    // deaths / leaks
    for (let i = en.length - 1; i >= 0; i--) {
      const e = en[i];
      if (e.hp <= 0) {
        bounty += e.bounty;
        if (e.split) for (let m = 0; m < e.split; m++) {
          const c = { k: 'Xs', hp: e.splitHP, maxhp: e.splitHP, sh: 0, maxsh: 0, ar: AR_L, av: 0, spd: ARCH.Xs.spd, core: 1, bounty: e.splitB, s: e.s - 0.3 * m, t, lastHit: -9, stun: 0, slow: 0, slowT: 0, ground: 0, root: 0, stunImm: 0, block: 0 };
          en.push(c);
        }
        en.splice(i, 1);
      } else if (e.s >= PATH_TOT) { leakCore += e.core; leakEHP += e.hp + e.sh; (globalThis.LEAKS ||= {})[e.k] = ((globalThis.LEAKS[e.k]) || 0) + 1; en.splice(i, 1); }
    }
    t += DT;
    if (si >= spawnQ.length && en.length === 0) done = true;
  }
  return { leakCore, leakEHP, bounty, time: t };
}
function isAir(e) { return e.air && e.ground <= 0; }

// ---------- player strategy ----------
function spots(P) {
  const s = []; for (let x = 4; x <= 34; x += 3) s.push(x);
  const sh = P === 1 ? [38, 41, 44, 47, 50, 53] : [39, 45, 51];
  return s.concat(sh);
}
// heuristic value of a tower def vs wave composition (effective dps)
function towerValue(type, def, waveObj) {
  if (def.kind === 'hub') return 0;
  const T = TOWERS[type]; let tot = 0, n = 0;
  for (const s of waveObj.spawns) {
    const e = s.e; const ehp = e.hp + e.sh; n += ehp;
    let m;
    if (e.sh > 0) { const fs = e.sh / ehp; m = fs * MULT[T.dt][AR_S] + (1 - fs) * MULT[T.dt][e.ar] * (1 - e.av / (e.av + 100)); }
    else m = MULT[T.dt][e.ar] * (1 - e.av / (e.av + 100));
    if (def.kind === 'aoe' && e.air) m = 0;
    let hits = 1;
    if (def.kind === 'aoe' || def.kind === 'emp_aoe') hits = e.k === 'M' ? 4 : 1.3;
    if (def.kind === 'emp_chain') hits = e.k === 'M' ? 3 : 1.5;
    if (def.kind === 'pierce') hits = 2;
    if (def.kind === 'multi') hits = 2.5;
    if (def.kind === 'ramp' || def.kind === 'spool') m *= (e.boss || e.k === 'H') ? 1.4 : 1.1;
    tot += ehp * m * hits;
  }
  const base = def.dmg / def.iv * (def.beams || 1);
  return base * tot / n * def.R;
}

function play(P, mode, strategy, opts = {}) {
  const margin = opts.margin ?? ({ bank: 1.15, safe: 1.4, spendall: 3.0 }[strategy] || 1.15);
  const sp = spots(P);
  let gold = opts.startGold ?? CFG.startGold, coreHP = 30 + (P - 1) * 15;
  const towers = []; // {type, tier, branch, s, def, invested}
  const log = [];
  const defOf = (type, tier, br) => TOWERS[type].tiers[tier < 3 ? tier : (br === 'A' ? 3 : 4)];
  for (let w = opts.startWave ?? 1; w <= (opts.endWave ?? 40); w++) {
    const wave = buildWave(w, P, mode);
    const test = buildWave(w, P, mode, margin);
    const threshold = CFG.cap(w) / 0.1;
        const used = new Set(towers.map(x => x.s));
    let spent = 0;
    const actions = () => {
      const acts = [];
      const free = sp.filter(s => !used.has(s));
      if (free.length) {
        // prefer spots near mid of the private path, then shared zone
        free.sort((a, b) => Math.abs(a - (opts.center ?? 20)) - Math.abs(b - (opts.center ?? 20)));
        for (const type of Object.keys(TOWERS)) { const d = TOWERS[type].tiers[0]; acts.push({ kind: 'build', type, s: free[0], cost: d.cost, gain: towerValue(type, d, test) }); }
      }
      for (const x of towers) {
        if (x.tier >= 3) continue;
        const cur = towerValue(x.type, x.def, test);
        const nexts = x.tier < 2 ? [[x.tier + 1, null]] : [[3, 'A'], [3, 'B']];
        for (const [nt, br] of nexts) {
          if (x.type === 'E' && br === 'B') continue; // hub handled by heuristic poorly; skip
          const d = defOf(x.type, nt, br);
          acts.push({ kind: 'up', x, nt, br, cost: d.cost, gain: towerValue(x.type, d, test) - cur });
        }
      }
      return acts.filter(a => a.cost <= gold).sort((a, b) => b.gain / b.cost - a.gain / a.cost);
    };
    const apply = a => {
      gold -= a.cost; spent += a.cost;
      if (a.kind === 'build') { const def = TOWERS[a.type].tiers[0]; towers.push({ type: a.type, tier: 0, br: null, s: a.s, def, invested: a.cost }); used.add(a.s); }
      else { a.x.tier = a.nt; a.x.br = a.br; a.x.def = defOf(a.x.type, a.nt, a.br); a.x.invested += a.cost; }
    };
    {
      let guard = 0;
      while (guard++ < 80) {
        const r = simWave(towers, test, P);
        if (r.leakCore === 0) break;
        const acts = actions(); if (!acts.length) break;
        // evaluate each candidate by real sim: leaked EHP reduction per gold
        let best = null, bestScore = -Infinity;
        for (const a of acts) {
          const snap = towers.map(x => ({ ...x })); const usedSnap = new Set(used); const g0 = gold, sp0 = spent;
          apply(a);
          const r2 = simWave(towers, test, P);
          const effCost = a.cost + (a.kind === 'build' ? (opts.spotTax ?? 80) * used.size : 0);
          const score = (r.leakEHP - r2.leakEHP + 1e-3 * a.gain) / effCost;
          towers.length = 0; towers.push(...snap); used.clear(); usedSnap.forEach(u => used.add(u)); gold = g0; spent = sp0;
          if (score > bestScore) { bestScore = score; best = a; }
        }
        // re-resolve upgrade target object after restore
        if (best.kind === 'up') best.x = towers.find(x => x.s === best.x.s);
        apply(best);
      }
    }
    const r = simWave(towers, wave, P);
    const assist = P > 1 ? Math.floor(r.bounty * 0.15) * (P - 1) : 0;
    coreHP -= r.leakCore * P; // symmetric lanes
    gold += r.bounty + assist;
    const interest = Math.min(Math.floor(gold * 0.1), CFG.cap(w));
    gold += CFG.clearBonus(w) + interest;
    const value = towers.reduce((s, x) => s + x.invested, 0);
    log.push({ build: towers.map(x => x.type + (x.tier + 1) + (x.br || '')).sort().join(' '), w, baseHP: Math.round(wave.base), spent, bounty: r.bounty + assist, interest, clear: CFG.clearBonus(w), gold, value, leak: r.leakCore * P, coreHP: Math.round(coreHP * 10) / 10, towers: towers.length });
    if (coreHP <= 0) { log.push({ dead: w }); break; }
  }
  return log;
}

module.exports = { play, buildWave, simWave, CFG, TOWERS, ARCH, BOSS, COMP, MULT, towerValue };

if (require.main === module) {
  const [mode = 'prop', strat = 'bank'] = process.argv.slice(2);
  for (const P of [1, 4]) {
    const log = play(P, mode, strat);
    const last = log[log.length - 1];
    console.log(`\n== P=${P} mode=${mode} strat=${strat} ==`);
    for (const l of log) {
      if (l.dead) { console.log('DEAD at wave', l.dead); continue; }
      if (l.w % 5 === 0 || l.leak > 0) console.log(`W${l.w} [${l.build}] hp=${l.baseHP} spent=${l.spent} bounty=${l.bounty} int=${l.interest} clr=${l.clear} gold=${l.gold} value=${l.value} towers=${l.towers} leak=${l.leak} core=${l.coreHP}`);
    }
  }
}
