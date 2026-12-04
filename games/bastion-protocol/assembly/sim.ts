// Deterministic lockstep simulation. Every peer runs the same ticks with the same commands,
// so this module must not read clocks, random numbers or anything peer-specific.
import {
  ARM_SHIELD, ASSIST_RATE, BOSS_ARMOR, BOSS_BOUNTY, BOSS_CORE3, BOSS_HP, BOSS_REGEN, BOSS_SH,
  MAP_HP, MAP_SPEED, BOSS_SPAWN_EVERY, BOSS_SPAWN_N, BOSS_SPEED, BUILD_TIME, BUILD_TIME_FIRST, DMG_CORROSIVE, DMG_PLASMA,
  DT, E_AIR, E_BOSS, E_MITE, E_SHARD, E_SPLITTER, ENEMY_ARMOR_TYPE, ENEMY_BOUNTY, ENEMY_CORE3, ENEMY_HP,
  ENEMY_SHIELD, ENEMY_SLOTS, ENEMY_SPEED, INTEREST_RATE, K_AOE, K_EMP_AOE, K_EMP_CHAIN, K_HUB, K_MULTI,
  K_PIERCE, K_RAMP, K_SINGLE, K_SPOOL, MAX_PLAYERS, SELL_DELAY_TICKS, SELL_RATE, SPAWN_GAP, T_EMP,
  T_KINETIC, T_MORTAR, T_PLASMA, TOWER_AUX, TOWER_COST, TOWER_DMG, TOWER_IV, TOWER_KIND, TOWER_MIN_RANGE,
  TOWER_RANGE, baseHP, bossIndex, bossScale, clearBonus, compShare, compType, coreHP, countScale,
  dmgMult, enemyArmorValue, firstWave, hpScale, interestCap, lastWave, slotOf, startGold, waveBounty,
  waveSlots,
} from "./data";
import { FX_BEAM, FX_BURST, FX_GOLD, FX_RING, FX_TRACE, fxAdd } from "./fx";
import { CELL_FREE, COLS, ROWS, ZONE_PUBLIC, cellAt, laneLength, lanePos, mapInit, posX, posY, zoneOwner } from "./map";

// ---------- Phases ----------
export const PH_IDLE: i32 = 0;
export const PH_BUILD: i32 = 1;
export const PH_WAVE: i32 = 2;
export const PH_VICTORY: i32 = 3;
export const PH_DEFEAT: i32 = 4;

// ---------- Commands ----------
export const CMD_BUILD: i32 = 1;   // a=type b=col c=row
export const CMD_UPGRADE: i32 = 2; // a=col b=row c=branch (1=A, 2=B; ignored below tier 3)
export const CMD_SELL: i32 = 3;    // a=col b=row
export const CMD_READY: i32 = 4;   // a=0/1
export const CMD_SPEED: i32 = 5;   // a=1/2 (host only)

// ---------- Global state ----------
export let players: i32 = 1;
export let chapter: i32 = 1;
export let wave: i32 = 0;
export let phase: i32 = PH_IDLE;
export let phaseTicks: i32 = 0;
export let tick: i32 = 0;
export let speed: i32 = 1;
export let core3: i32 = 0;
export let coreMax3: i32 = 0;
export let lastIncome: i32 = 0;
export let lastInterest: i32 = 0;
export const gold = new StaticArray<i32>(MAX_PLAYERS);
export const ready = new StaticArray<bool>(MAX_PLAYERS);
export const kills = new StaticArray<i32>(MAX_PLAYERS);
export const leaked = new StaticArray<i32>(MAX_PLAYERS);
/** Last result event: 0 none, 1 wave cleared, 2 boss spawned, 3 core hit. Consumed by the view. */
export let eventFlags: i32 = 0;

// ---------- Spawn schedule (one list, replayed on every active lane) ----------
const SCHED_CAP: i32 = 256;
const schedTick = new StaticArray<i32>(SCHED_CAP);
const schedType = new StaticArray<i32>(SCHED_CAP);
let schedCount: i32 = 0;
let schedIdx: i32 = 0;
let waveTick: i32 = 0;
const unitBounty = new StaticArray<i32>(8);

// ---------- Enemies (structure of arrays) ----------
export const E_CAP: i32 = 640;
export const eAlive = new StaticArray<bool>(E_CAP);
export const eType = new StaticArray<i32>(E_CAP);
export const eLane = new StaticArray<i32>(E_CAP);
export const eS = new StaticArray<f32>(E_CAP);
export const eX = new StaticArray<f32>(E_CAP);
export const eY = new StaticArray<f32>(E_CAP);
export const ePX = new StaticArray<f32>(E_CAP);
export const ePY = new StaticArray<f32>(E_CAP);
export const eHP = new StaticArray<f32>(E_CAP);
export const eMaxHP = new StaticArray<f32>(E_CAP);
export const eSh = new StaticArray<f32>(E_CAP);
export const eMaxSh = new StaticArray<f32>(E_CAP);
export const eArmorType = new StaticArray<i32>(E_CAP);
export const eArmor = new StaticArray<f32>(E_CAP);
export const eMelt = new StaticArray<f32>(E_CAP);
export const eSpeed = new StaticArray<f32>(E_CAP);
export const eSlow = new StaticArray<f32>(E_CAP);
export const eSlowT = new StaticArray<i32>(E_CAP);
export const eStun = new StaticArray<i32>(E_CAP);
const eStunImm = new StaticArray<i32>(E_CAP);
export const eRoot = new StaticArray<i32>(E_CAP);
export const eGround = new StaticArray<i32>(E_CAP);
export const eBlock = new StaticArray<i32>(E_CAP);
const eLastHit = new StaticArray<i32>(E_CAP);
const eBounty = new StaticArray<i32>(E_CAP);
const eCore3 = new StaticArray<i32>(E_CAP);
const eSplitHP = new StaticArray<f32>(E_CAP);
const eSpawnT = new StaticArray<i32>(E_CAP);
export const eBoss = new StaticArray<i32>(E_CAP); // boss index or -1
export let enemyCount: i32 = 0;
let eHigh: i32 = 0; // highest used index + 1

// ---------- Towers ----------
export const T_CAP: i32 = 320;
export const tAlive = new StaticArray<bool>(T_CAP);
export const tOwner = new StaticArray<i32>(T_CAP);
export const tType = new StaticArray<i32>(T_CAP);
export const tTier = new StaticArray<i32>(T_CAP);
export const tBranch = new StaticArray<i32>(T_CAP);
export const tCol = new StaticArray<i32>(T_CAP);
export const tRow = new StaticArray<i32>(T_CAP);
const tCd = new StaticArray<f32>(T_CAP);
export const tTarget = new StaticArray<i32>(T_CAP);
const tTargetSince = new StaticArray<i32>(T_CAP);
const tSpool = new StaticArray<f32>(T_CAP);
const tShots = new StaticArray<i32>(T_CAP);
export const tInvested = new StaticArray<i32>(T_CAP);
export const tHaste = new StaticArray<f32>(T_CAP);
export const tScrap = new StaticArray<i32>(T_CAP);
export const tAim = new StaticArray<f32>(T_CAP); // render: last aim angle
export const tFlash = new StaticArray<i32>(T_CAP); // render: tick of last shot
const towerAt = new StaticArray<i32>(COLS * ROWS); // tower id + 1
let tHigh: i32 = 0;

// ---------- Ground pools (mortar) ----------
const P_CAP: i32 = 64;
export const pT = new StaticArray<i32>(P_CAP);
export const pX = new StaticArray<f32>(P_CAP);
export const pY = new StaticArray<f32>(P_CAP);
export const pRad = new StaticArray<f32>(P_CAP);
const pDps = new StaticArray<f32>(P_CAP);
const pMelt = new StaticArray<f32>(P_CAP);

// Scratch buffers (no allocation after start).
const pick = new StaticArray<i32>(16);
const pickKey = new StaticArray<f32>(16);

// ---------- Helpers ----------
function slot(i: i32): i32 {
  return tType[i] * 5 + slotOf(tTier[i], tBranch[i]);
}
export function towerSlot(i: i32): i32 {
  return slot(i);
}
export function towerIdAt(c: i32, r: i32): i32 {
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return -1;
  return towerAt[r * COLS + c] - 1;
}
export function towerRange(i: i32): f32 {
  return TOWER_RANGE[slot(i)] * (tHaste[i] > 0 ? <f32>1.1 : <f32>1);
}
export function isAir(e: i32): bool {
  return eType[e] == E_AIR && eGround[e] <= 0;
}
function remaining(e: i32): f32 {
  return laneLength(eLane[e]) - eS[e];
}
function dist2(e: i32, x: f32, y: f32): f32 {
  const dx = eX[e] - x;
  const dy = eY[e] - y;
  return dx * dx + dy * dy;
}
export function nextUpgradeCost(i: i32, branch: i32): i32 {
  const t = tTier[i];
  if (t >= 3) return -1;
  if (t < 2) return TOWER_COST[tType[i] * 5 + t + 1];
  return TOWER_COST[tType[i] * 5 + (branch == 2 ? 4 : 3)];
}
export function canBuildAt(player: i32, c: i32, r: i32): bool {
  if (cellAt(c, r) != CELL_FREE || towerIdAt(c, r) >= 0) return false;
  const owner = zoneOwner(c, r, players);
  return owner == ZONE_PUBLIC || owner == player;
}
export function sellValue(i: i32): i32 {
  return <i32>Mathf.floor(<f32>tInvested[i] * SELL_RATE);
}

// ---------- Lifecycle ----------
export function simStart(playerCount: i32, ch: i32): void {
  players = max(1, min(MAX_PLAYERS, playerCount));
  chapter = ch;
  wave = firstWave(ch) - 1;
  phase = PH_BUILD;
  phaseTicks = ch == 1 ? BUILD_TIME_FIRST : BUILD_TIME_FIRST + 200;
  tick = 0;
  speed = 1;
  coreMax3 = coreHP(players) * 3;
  core3 = coreMax3;
  eventFlags = 0;
  lastIncome = 0;
  lastInterest = 0;
  for (let p = 0; p < MAX_PLAYERS; p++) {
    gold[p] = p < players ? startGold(ch, players) : 0;
    ready[p] = false;
    kills[p] = 0;
    leaked[p] = 0;
  }
  for (let i = 0; i < E_CAP; i++) eAlive[i] = false;
  for (let i = 0; i < T_CAP; i++) tAlive[i] = false;
  for (let i = 0; i < COLS * ROWS; i++) towerAt[i] = 0;
  for (let i = 0; i < P_CAP; i++) pT[i] = 0;
  enemyCount = 0;
  eHigh = 0;
  tHigh = 0;
  schedCount = 0;
  schedIdx = 0;
  mapInit(players, ch);
}

export function simStop(): void {
  phase = PH_IDLE;
}

// ---------- Commands ----------
export function applyCommand(player: i32, cmd: i32, a: i32, b: i32, c: i32): void {
  if (player < 0 || player >= players) return;
  if (phase != PH_BUILD && phase != PH_WAVE) return;
  switch (cmd) {
    case CMD_BUILD: build(player, a, b, c); break;
    case CMD_UPGRADE: upgrade(player, a, b, c); break;
    case CMD_SELL: sell(player, a, b); break;
    case CMD_READY: ready[player] = a != 0; break;
    case CMD_SPEED: if (player == 0) speed = a == 2 ? 2 : 1; break;
  }
}

function build(player: i32, type: i32, c: i32, r: i32): void {
  if (type < 0 || type > T_EMP || !canBuildAt(player, c, r)) return;
  const cost = TOWER_COST[type * 5];
  if (gold[player] < cost) return;
  let id = -1;
  for (let i = 0; i < T_CAP; i++) {
    if (!tAlive[i]) {
      id = i;
      break;
    }
  }
  if (id < 0) return;
  gold[player] -= cost;
  tAlive[id] = true;
  tOwner[id] = player;
  tType[id] = type;
  tTier[id] = 0;
  tBranch[id] = 0;
  tCol[id] = c;
  tRow[id] = r;
  tCd[id] = 0;
  tTarget[id] = -1;
  tTargetSince[id] = 0;
  tSpool[id] = 0;
  tShots[id] = 0;
  tInvested[id] = cost;
  tScrap[id] = 0;
  tAim[id] = 0;
  tFlash[id] = -100;
  towerAt[r * COLS + c] = id + 1;
  if (id + 1 > tHigh) tHigh = id + 1;
  recomputeHaste();
}

function upgrade(player: i32, c: i32, r: i32, branch: i32): void {
  const id = towerIdAt(c, r);
  if (id < 0 || tOwner[id] != player || tScrap[id] > 0 || tTier[id] >= 3) return;
  if (tTier[id] == 2 && branch != 1 && branch != 2) return;
  const cost = nextUpgradeCost(id, branch);
  if (cost < 0 || gold[player] < cost) return;
  gold[player] -= cost;
  tInvested[id] += cost;
  if (tTier[id] == 2) tBranch[id] = branch;
  tTier[id]++;
  tSpool[id] = 0;
  recomputeHaste();
}

function sell(player: i32, c: i32, r: i32): void {
  const id = towerIdAt(c, r);
  if (id < 0 || tOwner[id] != player || tScrap[id] > 0) return;
  tScrap[id] = SELL_DELAY_TICKS;
  recomputeHaste();
}

function recomputeHaste(): void {
  for (let i = 0; i < tHigh; i++) {
    if (!tAlive[i]) continue;
    tHaste[i] = 0;
    for (let h = 0; h < tHigh; h++) {
      if (h == i || !tAlive[h] || tScrap[h] > 0 || TOWER_KIND[slot(h)] != K_HUB) continue;
      const dx = <f32>(tCol[h] - tCol[i]);
      const dy = <f32>(tRow[h] - tRow[i]);
      const rr = TOWER_RANGE[slot(h)];
      if (dx * dx + dy * dy <= rr * rr) {
        tHaste[i] = TOWER_AUX[slot(h)];
        break;
      }
    }
  }
}

// ---------- Waves ----------
function buildSchedule(w: i32): void {
  const boss = bossIndex(w);
  const slots = waveSlots(w) * (boss >= 0 ? <f32>0.6 : <f32>1);
  const per = waveBounty(w) / waveSlots(w);
  const cnt = countScale(players);
  for (let k = 0; k < 8; k++) unitBounty[k] = max(1, <i32>Mathf.round(per * ENEMY_BOUNTY[k]));
  const groupN = pick; // reuse scratch: counts per comp index
  for (let k = 0; k < 6; k++) {
    const share = compShare(w, k);
    if (share <= 0) {
      groupN[k] = 0;
      continue;
    }
    const type = compType(k);
    const raw = Mathf.round(slots * <f32>share / 100 / ENEMY_SLOTS[type]);
    groupN[k] = max(1, <i32>Mathf.floor(raw * cnt));
  }
  schedCount = 0;
  schedIdx = 0;
  let t: f32 = 0;
  let any = true;
  while (any) {
    any = false;
    for (let k = 0; k < 6; k++) {
      for (let j = 0; j < 3 && groupN[k] > 0; j++) {
        any = true;
        groupN[k]--;
        const type = compType(k);
        if (type == E_MITE) {
          for (let m = 0; m < 5; m++) pushSched(t + <f32>m * 0.15, E_MITE);
        } else {
          pushSched(t, type);
        }
        t += SPAWN_GAP[type];
      }
    }
  }
  if (boss >= 0) pushSched(t + 2, E_BOSS);
}

function pushSched(t: f32, type: i32): void {
  if (schedCount >= SCHED_CAP) return;
  schedTick[schedCount] = <i32>Mathf.round(t * 20);
  schedType[schedCount] = type;
  schedCount++;
}

function startWave(): void {
  wave++;
  phase = PH_WAVE;
  waveTick = 0;
  for (let p = 0; p < MAX_PLAYERS; p++) ready[p] = false;
  buildSchedule(wave);
}

function endWave(): void {
  const cap = interestCap(wave);
  lastIncome = clearBonus(wave);
  lastInterest = 0;
  for (let p = 0; p < players; p++) {
    const interest = min(<i32>Mathf.floor(<f32>gold[p] * INTEREST_RATE), cap);
    if (p == 0) lastInterest = interest;
    gold[p] += clearBonus(wave) + interest;
  }
  eventFlags |= 1;
  if (wave >= lastWave(chapter)) {
    phase = PH_VICTORY;
  } else {
    phase = PH_BUILD;
    phaseTicks = BUILD_TIME;
  }
}

function allocEnemy(): i32 {
  for (let i = 0; i < E_CAP; i++) {
    if (!eAlive[i]) {
      if (i + 1 > eHigh) eHigh = i + 1;
      return i;
    }
  }
  return -1;
}

function spawn(type: i32, lane: i32, s: f32): i32 {
  const e = allocEnemy();
  if (e < 0) return -1;
  const base = baseHP(wave) * hpScale(players);
  eAlive[e] = true;
  eType[e] = type;
  eLane[e] = lane;
  eS[e] = max<f32>(0, s);
  eMelt[e] = 0;
  eSlow[e] = 0;
  eSlowT[e] = 0;
  eStun[e] = 0;
  eStunImm[e] = 0;
  eRoot[e] = 0;
  eGround[e] = 0;
  eBlock[e] = 0;
  eLastHit[e] = -1000;
  eSpawnT[e] = 0;
  eBoss[e] = -1;
  eSplitHP[e] = 0;
  if (type == E_BOSS) {
    const b = bossIndex(wave);
    const bb = baseHP(wave) * bossScale(players);
    eHP[e] = BOSS_HP[b] * bb * MAP_HP;
    eSh[e] = BOSS_SH[b] * bb * MAP_HP;
    eArmorType[e] = ENEMY_ARMOR_TYPE[E_BOSS];
    eArmor[e] = BOSS_ARMOR[b];
    eSpeed[e] = BOSS_SPEED[b] * MAP_SPEED;
    eCore3[e] = BOSS_CORE3[b];
    eBounty[e] = BOSS_BOUNTY[b];
    eBoss[e] = b;
    eventFlags |= 2;
  } else {
    eHP[e] = ENEMY_HP[type] * base * MAP_HP;
    eSh[e] = ENEMY_SHIELD[type] * base * MAP_HP;
    eArmorType[e] = ENEMY_ARMOR_TYPE[type];
    eArmor[e] = enemyArmorValue(type, wave);
    eSpeed[e] = ENEMY_SPEED[type] * MAP_SPEED;
    eCore3[e] = ENEMY_CORE3[type];
    eBounty[e] = unitBounty[type];
    if (type == E_SPLITTER) eSplitHP[e] = ENEMY_HP[E_SHARD] * base * MAP_HP;
  }
  eMaxHP[e] = eHP[e];
  eMaxSh[e] = eSh[e];
  lanePos(lane, eS[e]);
  eX[e] = posX;
  eY[e] = posY;
  ePX[e] = posX;
  ePY[e] = posY;
  enemyCount++;
  return e;
}

// ---------- Damage ----------
function dmgTo(e: i32, raw: f32, dtype: i32, pen: f32): void {
  eLastHit[e] = tick;
  let left = raw;
  if (eSh[e] > 0) {
    const m = dmgMult(dtype, ARM_SHIELD);
    const d = left * m;
    if (d <= eSh[e]) {
      eSh[e] -= d;
      return;
    }
    left -= eSh[e] / m;
    eSh[e] = 0;
  }
  const av = eArmor[e] * (1 - eMelt[e]) * (1 - pen);
  eHP[e] -= left * dmgMult(dtype, eArmorType[e]) * (1 - av / (av + 100));
}

function applySlow(e: i32, amount: f32): void {
  if (amount >= eSlow[e] || eSlowT[e] <= 0) {
    eSlow[e] = amount;
    eSlowT[e] = 30;
  }
}

function tryStun(e: i32, ticks: i32): void {
  if (eBoss[e] >= 0) {
    applySlow(e, 0.3);
    return;
  }
  if (eStunImm[e] > 0) return;
  eStun[e] = ticks;
  eStunImm[e] = ticks + 40;
}

// ---------- Tick ----------
export function simTick(): void {
  if (phase == PH_IDLE || phase == PH_VICTORY || phase == PH_DEFEAT) return;
  tick++;
  if (phase == PH_BUILD) {
    phaseTicks--;
    let allReady = true;
    for (let p = 0; p < players; p++) if (!ready[p]) allReady = false;
    if (allReady || phaseTicks <= 0) startWave();
  }
  if (phase == PH_WAVE) {
    while (schedIdx < schedCount && schedTick[schedIdx] <= waveTick) {
      for (let lane = 0; lane < players; lane++) spawn(schedType[schedIdx], lane, 0);
      schedIdx++;
    }
    waveTick++;
    moveEnemies();
    updatePools();
  }
  updateTowers();
  if (phase == PH_WAVE) {
    resolveEnemies();
    if (core3 <= 0) {
      core3 = 0;
      phase = PH_DEFEAT;
      return;
    }
    if (schedIdx >= schedCount && enemyCount == 0) endWave();
  }
}

function moveEnemies(): void {
  for (let e = 0; e < eHigh; e++) {
    if (!eAlive[e]) continue;
    ePX[e] = eX[e];
    ePY[e] = eY[e];
    if (eStunImm[e] > 0) eStunImm[e]--;
    if (eBlock[e] > 0) eBlock[e]--;
    if (eGround[e] > 0) eGround[e]--;
    // Shield regeneration.
    if (eMaxSh[e] > 0 && eSh[e] < eMaxSh[e] && eBlock[e] <= 0) {
      const isBoss = eBoss[e] >= 0;
      let rate: f32 = 0;
      if (tick - eLastHit[e] > 60) rate = isBoss ? <f32>0.03 : <f32>0.08;
      if (isBoss) rate += BOSS_REGEN[eBoss[e]];
      if (rate > 0) eSh[e] = min(eMaxSh[e], eSh[e] + eMaxSh[e] * rate * DT);
    }
    // Boss spawns.
    if (eBoss[e] >= 0 && BOSS_SPAWN_N[eBoss[e]] > 0) {
      eSpawnT[e]++;
      if (<f32>eSpawnT[e] >= BOSS_SPAWN_EVERY[eBoss[e]] * 20) {
        eSpawnT[e] = 0;
        const lane = eLane[e];
        const s = eS[e];
        for (let m = 0; m < BOSS_SPAWN_N[eBoss[e]]; m++) {
          const c = spawn(E_MITE, lane, s + 0.3 * <f32>m);
          if (c >= 0) eBounty[c] = 1;
        }
      }
    }
    if (eStun[e] > 0) {
      eStun[e]--;
      continue;
    }
    if (eRoot[e] > 0) {
      eRoot[e]--;
      continue;
    }
    let slow: f32 = 0;
    if (eSlowT[e] > 0) {
      slow = eSlow[e] * (eBoss[e] >= 0 ? <f32>0.5 : <f32>1);
      eSlowT[e]--;
    }
    const len: f32 = eType[e] == E_AIR ? 0.8 : 1;
    eS[e] += eSpeed[e] * (1 - slow) * DT / len;
    lanePos(eLane[e], eS[e]);
    eX[e] = posX;
    eY[e] = posY;
  }
}

function updatePools(): void {
  for (let p = 0; p < P_CAP; p++) {
    if (pT[p] <= 0) continue;
    pT[p]--;
    const r2 = pRad[p] * pRad[p];
    for (let e = 0; e < eHigh; e++) {
      if (!eAlive[e] || eHP[e] <= 0 || isAir(e) || dist2(e, pX[p], pY[p]) > r2) continue;
      dmgTo(e, pDps[p] * DT, DMG_CORROSIVE, 0);
      if (pMelt[p] > 0) eMelt[e] = min(eBoss[e] >= 0 ? <f32>0.3 : <f32>0.6, eMelt[e] + pMelt[p] * DT);
    }
  }
}

function addPool(x: f32, y: f32, rad: f32, ticks: i32, dps: f32, melt: f32): void {
  let best = 0;
  for (let p = 0; p < P_CAP; p++) {
    if (pT[p] <= 0) {
      best = p;
      break;
    }
    if (pT[p] < pT[best]) best = p;
  }
  pT[best] = ticks;
  pX[best] = x;
  pY[best] = y;
  pRad[best] = rad;
  pDps[best] = dps;
  pMelt[best] = melt;
}

function inRange(i: i32, e: i32, cx: f32, cy: f32, r2: f32, minR2: f32, groundOnly: bool): bool {
  if (!eAlive[e] || eHP[e] <= 0) return false;
  if (groundOnly && isAir(e)) return false;
  const d = dist2(e, cx, cy);
  return d <= r2 && d >= minR2;
}

function updateTowers(): void {
  for (let i = 0; i < tHigh; i++) {
    if (!tAlive[i]) continue;
    if (tScrap[i] > 0) {
      tScrap[i]--;
      if (tScrap[i] == 0) {
        gold[tOwner[i]] += sellValue(i);
        tAlive[i] = false;
        towerAt[tRow[i] * COLS + tCol[i]] = 0;
        recomputeHaste();
      }
      continue;
    }
    if (phase != PH_WAVE) continue;
    const sl = slot(i);
    const kind = TOWER_KIND[sl];
    if (kind == K_HUB) continue;
    tCd[i] -= 1 + tHaste[i];
    if (tCd[i] > 0) continue;
    const cx = <f32>tCol[i] + 0.5;
    const cy = <f32>tRow[i] + 0.5;
    const R = towerRange(i);
    const r2 = R * R;
    const minR = TOWER_MIN_RANGE[sl];
    const minR2 = minR * minR;
    const groundOnly = kind == K_AOE;
    const type = tType[i];
    const shieldFirst = type == T_PLASMA;

    // Target: closest to the core (shielded first for plasma; densest for mortar).
    let tg = -1;
    let best: f32 = 1e9;
    let bestDense = -1;
    for (let e = 0; e < eHigh; e++) {
      if (!inRange(i, e, cx, cy, r2, minR2, groundOnly)) continue;
      if (kind == K_AOE) {
        const rad = TOWER_AUX[sl];
        const rr = rad * rad;
        let n = 0;
        for (let o = 0; o < eHigh; o++) {
          if (eAlive[o] && eHP[o] > 0 && !isAir(o) && dist2(o, eX[e], eY[e]) <= rr) n++;
        }
        if (n > bestDense || (n == bestDense && remaining(e) < best)) {
          bestDense = n;
          best = remaining(e);
          tg = e;
        }
        continue;
      }
      let key = remaining(e);
      if (shieldFirst && eSh[e] > 0) key -= 10000;
      if (key < best) {
        best = key;
        tg = e;
      }
    }
    if (tg < 0) {
      tTarget[i] = -1;
      if (tCd[i] < 0) tCd[i] = 0;
      continue;
    }
    tCd[i] += TOWER_IV[sl] * 20;
    if (tCd[i] < 0) tCd[i] = 0;
    if (tTarget[i] != tg) {
      tTarget[i] = tg;
      tTargetSince[i] = tick;
      tSpool[i] = 0;
    }
    tShots[i]++;
    tAim[i] = Mathf.atan2(eY[tg] - cy, eX[tg] - cx);
    tFlash[i] = tick;
    const dmg = TOWER_DMG[sl];
    const dtype = type;

    if (kind == K_SINGLE) {
      dmgTo(tg, dmg, dtype, 0);
      if (type == T_PLASMA && tTier[i] >= 1) eBlock[tg] = 60;
      if (type == T_KINETIC && tTier[i] == 2 && tShots[i] % 4 == 0) tryStun(tg, 6);
      fxAdd(type == T_PLASMA ? FX_BEAM : FX_TRACE, cx, cy, eX[tg], eY[tg], 0, type == T_PLASMA ? 0xff4fd8 : 0xffc857, 90);
    } else if (kind == K_SPOOL) {
      dmgTo(tg, dmg * (1 + min<f32>(0.6, tSpool[i])), dtype, 0);
      tSpool[i] += 0.02;
      fxAdd(FX_TRACE, cx, cy, eX[tg], eY[tg], 0, 0xffe08a, 50);
    } else if (kind == K_RAMP) {
      const hadSh = eSh[tg] > 0;
      const maxSh = eMaxSh[tg];
      const onT = <f32>(tick - tTargetSince[i]) * DT;
      dmgTo(tg, dmg * (1 + min<f32>(0.5, 0.1 * onT)), dtype, 0);
      eBlock[tg] = 60;
      fxAdd(FX_BEAM, cx, cy, eX[tg], eY[tg], 1, 0xff4fd8, 70);
      if (tTier[i] == 3 && hadSh && eSh[tg] <= 0) {
        for (let o = 0; o < eHigh; o++) {
          if (o == tg || !eAlive[o] || eHP[o] <= 0 || dist2(o, eX[tg], eY[tg]) > 2.25) continue;
          dmgTo(o, maxSh * 0.5, DMG_PLASMA, 0);
        }
        fxAdd(FX_RING, eX[tg], eY[tg], 0, 0, 1.5, 0xff8af0, 400);
      }
    } else if (kind == K_MULTI) {
      let n = 0;
      for (let k = 0; k < 4; k++) {
        let bi = -1;
        let bk: f32 = 1e9;
        for (let e = 0; e < eHigh; e++) {
          if (!inRange(i, e, cx, cy, r2, 0, false)) continue;
          let used = false;
          for (let q = 0; q < n; q++) if (pick[q] == e) used = true;
          if (used) continue;
          let key = remaining(e);
          if (eSh[e] > 0) key -= 10000;
          if (key < bk) {
            bk = key;
            bi = e;
          }
        }
        if (bi < 0) break;
        pick[n++] = bi;
      }
      for (let q = 0; q < n; q++) {
        const e = pick[q];
        dmgTo(e, dmg, dtype, 0);
        eBlock[e] = 60;
        fxAdd(FX_BEAM, cx, cy, eX[e], eY[e], 0, 0xc77dff, 90);
      }
    } else if (kind == K_PIERCE) {
      // Line through the target; up to 4 enemies, -25% damage each.
      const dx = eX[tg] - cx;
      const dy = eY[tg] - cy;
      const len = Mathf.sqrt(dx * dx + dy * dy);
      const ux = len > 0 ? dx / len : 1;
      const uy = len > 0 ? dy / len : 0;
      let n = 0;
      for (let e = 0; e < eHigh && n < 16; e++) {
        if (!inRange(i, e, cx, cy, r2, 0, false)) continue;
        const ex = eX[e] - cx;
        const ey = eY[e] - cy;
        const proj = ex * ux + ey * uy;
        const perp = Mathf.abs(ex * uy - ey * ux);
        if (proj < 0 || perp > 0.5) continue;
        pick[n] = e;
        pickKey[n] = proj;
        n++;
      }
      // insertion sort by projection
      for (let a = 1; a < n; a++) {
        const v = pick[a];
        const k = pickKey[a];
        let b = a - 1;
        while (b >= 0 && pickKey[b] > k) {
          pick[b + 1] = pick[b];
          pickKey[b + 1] = pickKey[b];
          b--;
        }
        pick[b + 1] = v;
        pickKey[b + 1] = k;
      }
      let f: f32 = 1;
      for (let q = 0; q < min(n, 4); q++) {
        const e = pick[q];
        dmgTo(e, dmg * f, dtype, eArmorType[e] == 1 ? <f32>0.5 : <f32>0);
        f *= 0.75;
      }
      fxAdd(FX_BEAM, cx, cy, cx + ux * R, cy + uy * R, 2, 0x9fe8ff, 160);
    } else if (kind == K_AOE) {
      const rad = TOWER_AUX[sl];
      const rr = rad * rad;
      const tx = eX[tg];
      const ty = eY[tg];
      const ts = eS[tg];
      const tl = eLane[tg];
      const pull = tTier[i] == 3 && tBranch[i] == 2;
      for (let e = 0; e < eHigh; e++) {
        if (!eAlive[e] || eHP[e] <= 0 || isAir(e) || dist2(e, tx, ty) > rr) continue;
        dmgTo(e, dmg, dtype, 0);
        if (pull) {
          if (eBoss[e] >= 0) applySlow(e, 0.5);
          else {
            if (eLane[e] == tl) eS[e] = ts;
            eRoot[e] = 30;
          }
        }
      }
      if (tTier[i] == 2) addPool(tx, ty, rad, 40, 25, 0);
      else if (tTier[i] == 3 && tBranch[i] == 1) addPool(tx, ty, rad, 80, 40, 0.15);
      fxAdd(FX_RING, tx, ty, 0, 0, rad, pull ? 0x9b7bff : 0x7cff6b, 380);
      fxAdd(FX_TRACE, cx, cy, tx, ty, 1, 0x7cff6b, 120);
    } else if (kind == K_EMP_AOE) {
      const slowAmt = TOWER_AUX[sl];
      const stun = tTier[i] == 3;
      for (let e = 0; e < eHigh; e++) {
        if (!inRange(i, e, cx, cy, r2, 0, false)) continue;
        dmgTo(e, dmg, dtype, 0);
        applySlow(e, slowAmt);
        if (stun) {
          eGround[e] = 60;
          tryStun(e, 12);
        }
      }
      fxAdd(FX_RING, cx, cy, 0, 0, R, 0x4fc3ff, 450);
    } else if (kind == K_EMP_CHAIN) {
      const slowAmt = TOWER_AUX[sl];
      pick[0] = tg;
      let n = 1;
      for (let k = 0; k < 2; k++) {
        let bi = -1;
        let bd: f32 = 1e9;
        for (let e = 0; e < eHigh; e++) {
          if (!inRange(i, e, cx, cy, r2, 0, false)) continue;
          let used = false;
          for (let q = 0; q < n; q++) if (pick[q] == e) used = true;
          if (used) continue;
          const d = dist2(e, eX[tg], eY[tg]);
          if (d < bd) {
            bd = d;
            bi = e;
          }
        }
        if (bi < 0) break;
        pick[n++] = bi;
      }
      let lx = cx;
      let ly = cy;
      for (let q = 0; q < n; q++) {
        const e = pick[q];
        dmgTo(e, dmg, dtype, 0);
        applySlow(e, slowAmt);
        if (tTier[i] == 2) eGround[e] = 60;
        fxAdd(FX_BEAM, lx, ly, eX[e], eY[e], 3, 0x4fc3ff, 120);
        lx = eX[e];
        ly = eY[e];
      }
    }
  }
}

function resolveEnemies(): void {
  for (let e = 0; e < eHigh; e++) {
    if (!eAlive[e]) continue;
    if (eHP[e] <= 0) {
      const lane = eLane[e];
      const b = eBounty[e];
      for (let p = 0; p < players; p++) {
        gold[p] += p == lane ? b : <i32>Mathf.floor(<f32>b * ASSIST_RATE);
      }
      kills[lane]++;
      fxAdd(FX_BURST, eX[e], eY[e], 0, 0, eBoss[e] >= 0 ? 1.6 : 0.5, 0xffffff, 260);
      if (b >= 5) fxAdd(FX_GOLD, eX[e], eY[e], 0, 0, <f32>b, 0xffd54a, 700);
      const split = eType[e] == E_SPLITTER;
      const s = eS[e];
      const hp = eSplitHP[e];
      eAlive[e] = false;
      enemyCount--;
      if (split) {
        for (let m = 0; m < 2; m++) {
          const c = spawn(E_SHARD, lane, s - 0.3 * <f32>(m + 1));
          if (c >= 0) {
            eHP[c] = hp;
            eMaxHP[c] = hp;
          }
        }
      }
      continue;
    }
    if (eS[e] >= laneLength(eLane[e])) {
      core3 -= eCore3[e];
      leaked[eLane[e]] += 1;
      eAlive[e] = false;
      enemyCount--;
      eventFlags |= 4;
    }
  }
}

export function takeEvents(): i32 {
  const f = eventFlags;
  eventFlags = 0;
  return f;
}

// ---------- Checksum (desync detection) ----------
export function simHash(): i32 {
  let h: u32 = 2166136261;
  h = (h ^ <u32>wave) * 16777619;
  h = (h ^ <u32>phase) * 16777619;
  h = (h ^ <u32>core3) * 16777619;
  h = (h ^ <u32>tick) * 16777619;
  for (let p = 0; p < MAX_PLAYERS; p++) h = (h ^ <u32>gold[p]) * 16777619;
  for (let e = 0; e < eHigh; e++) {
    if (!eAlive[e]) continue;
    h = (h ^ <u32>e) * 16777619;
    h = (h ^ reinterpret<u32>(eHP[e])) * 16777619;
    h = (h ^ reinterpret<u32>(eS[e])) * 16777619;
  }
  for (let i = 0; i < tHigh; i++) {
    if (!tAlive[i]) continue;
    h = (h ^ <u32>(i * 7 + tTier[i])) * 16777619;
  }
  return <i32>h;
}

export function waveEnemiesLeft(): i32 {
  return enemyCount + (schedCount - schedIdx) * players;
}

/** Preview of the next wave: slot shares (by comp index) for the view. */
export function nextWaveNumber(): i32 {
  return phase == PH_BUILD ? wave + 1 : wave;
}

export function isMortar(i: i32): bool {
  return tType[i] == T_MORTAR;
}
