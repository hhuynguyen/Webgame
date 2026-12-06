// Authoritative match simulation (runs only on seat 0). Fixed 30 Hz tick, no allocation.
import {
  WORLD_W, LANE_TOP, LANE_BOT, LANE_MID, FOUNTAIN_X, CORE_X, INNER_TOWER_X, OUTER_TOWER_X,
  TOWER_RANGE, TOWER_RADIUS, CORE_RADIUS, TICK_S, N_HEROES, TEAM_SIZE, N_TOWERS, MINION_CAP,
  PROJ_CAP, ZONE_CAP, RELIC_COUNT, AUG_PICKS, MAX_LEVEL, MATCH_LIMIT_S, COUNTDOWN_S,
  PH_LOBBY, PH_COUNTDOWN, PH_PLAY, PH_OVER, WIN_NONE, WIN_DRAW,
  IN_UP, IN_DOWN, IN_LEFT, IN_RIGHT, TK_HERO, TK_MINION, TK_TOWER, TK_CORE, NO_TARGET,
  slotTeam, xorshift, clampf,
} from "./shared";
import {
  hs, ab, HS_HP, HS_HPL, HS_POW, HS_POWL, HS_ARM, HS_ARML, HS_RANGE, HS_ATKCD, HS_SPEED, HS_RADIUS,
  HS_RANGED, HS_PSPEED, K_PROJ, K_DASH, K_ZONE, K_NOVA, K_SHIELD, K_HEAL, K_BUFF, F_PIERCE, F_EXECUTE,
  F_ALLIES, F_BLINK, AB_KIND, AB_CD, AB_DMG, AB_RATIO, AB_RANGE, AB_RADIUS, AB_AREA, AB_SPEED, AB_DELAY,
  AB_STUN, AB_SLOW, AB_SLOWT, AB_COUNT, AB_FLAGS, AB_VAL, AB_VAL2, AB_DUR, AUG_RARITY, AUG_BOT_SCORE,
  PICK_RARITY, PICK_LEVEL, REROLLS_PER_GAME, N_AUGS, A_POWER, A_ARMOR, A_SWIFT, A_QUICK, A_THICK, A_REGEN,
  A_CALM, A_VAMP, A_HASTE, A_THUNDER, A_SPELLSHIELD, A_EXECUTE, A_GLASS, A_THORNS, A_GUARDIAN, A_GIANT,
  A_FIRE, A_MULTI, A_ULT, A_ECHO, A_STORM,
} from "./data";

// ---------- Match state ----------
export let phase: i32 = PH_LOBBY;
export let winner: i32 = WIN_NONE;
export let matchTime: f32 = 0;
export let countdown: f32 = 0;
export let simTicks: u32 = 0;
export let waveNum: i32 = 0;
let waveT: f32 = 0;
let rng: u32 = 1;
let serial: i32 = 1;
export const teamKills: StaticArray<i32> = new StaticArray<i32>(2);
/** Set whenever data carried by MSG_META changes (kills, augments, offers, phase). */
export let metaDirty: bool = false;

export function clearMetaDirty(): void {
  metaDirty = false;
}
export function markMetaDirty(): void {
  metaDirty = true;
}

function rnd(): u32 {
  rng = xorshift(rng);
  return rng;
}
/** Uniform [0,1) from the match PRNG. */
export function rand01(): f32 {
  return <f32>(rnd() >> 8) / <f32>16777216.0;
}
/** Uniform integer [0,n). */
export function randInt(n: i32): i32 {
  if (n <= 1) return 0;
  return <i32>(rnd() % <u32>n);
}

// ---------- Heroes ----------
export const hType = new StaticArray<i32>(N_HEROES);
export const hX = new StaticArray<f32>(N_HEROES);
export const hY = new StaticArray<f32>(N_HEROES);
export const hFace = new StaticArray<f32>(N_HEROES);
export const hHp = new StaticArray<f32>(N_HEROES);
export const hMaxHp = new StaticArray<f32>(N_HEROES);
export const hShield = new StaticArray<f32>(N_HEROES);
export const hShieldT = new StaticArray<f32>(N_HEROES);
export const hLevel = new StaticArray<i32>(N_HEROES);
export const hXp = new StaticArray<f32>(N_HEROES);
export const hAlive = new StaticArray<i32>(N_HEROES);
export const hRespawn = new StaticArray<f32>(N_HEROES);
export const hAtkT = new StaticArray<f32>(N_HEROES);
export const hCd = new StaticArray<f32>(N_HEROES * 4);
export const hStunT = new StaticArray<f32>(N_HEROES);
export const hSlowT = new StaticArray<f32>(N_HEROES);
export const hSlowPct = new StaticArray<f32>(N_HEROES);
export const hBuffT = new StaticArray<f32>(N_HEROES);
export const hBuffAs = new StaticArray<f32>(N_HEROES);
export const hBuffMs = new StaticArray<f32>(N_HEROES);
export const hInvulnT = new StaticArray<f32>(N_HEROES);
export const hCastSeq = new StaticArray<i32>(N_HEROES);
export const hCastSlot = new StaticArray<i32>(N_HEROES);
export const hAtkSeq = new StaticArray<i32>(N_HEROES);
export const hKills = new StaticArray<i32>(N_HEROES);
export const hDeaths = new StaticArray<i32>(N_HEROES);
export const hStreak = new StaticArray<i32>(N_HEROES);
export const hAug = new StaticArray<i32>(N_HEROES * AUG_PICKS);
export const hAugN = new StaticArray<i32>(N_HEROES);
export const hAugBits = new StaticArray<i32>(N_HEROES);
export const hPower = new StaticArray<f32>(N_HEROES);
export const hArmor = new StaticArray<f32>(N_HEROES);
export const hMs = new StaticArray<f32>(N_HEROES);
export const hAsMul = new StaticArray<f32>(N_HEROES);
export const hCdr = new StaticArray<f32>(N_HEROES);
export const hUltCdr = new StaticArray<f32>(N_HEROES);
export const hLifesteal = new StaticArray<f32>(N_HEROES);
export const hRegen = new StaticArray<f32>(N_HEROES);
export const hRadius = new StaticArray<f32>(N_HEROES);
export const hGuardCd = new StaticArray<f32>(N_HEROES);
export const hAuraT = new StaticArray<f32>(N_HEROES);
export const hHitCount = new StaticArray<i32>(N_HEROES);
export const hEchoT = new StaticArray<f32>(N_HEROES);
export const hEchoX = new StaticArray<f32>(N_HEROES);
export const hEchoY = new StaticArray<f32>(N_HEROES);
export const hSpellShieldCd = new StaticArray<f32>(N_HEROES);
export const hLastHitBy = new StaticArray<i32>(N_HEROES);
export const hLastHitT = new StaticArray<f32>(N_HEROES);
export const hDmgFromT = new StaticArray<f32>(N_HEROES * N_HEROES);
export const hHurtT = new StaticArray<f32>(N_HEROES); // last time this hero took damage
export const hDashT = new StaticArray<f32>(N_HEROES);
export const hDashVX = new StaticArray<f32>(N_HEROES);
export const hDashVY = new StaticArray<f32>(N_HEROES);
export const hDashSlot = new StaticArray<i32>(N_HEROES);
export const hDashSerial = new StaticArray<i32>(N_HEROES);
export const hDashHeroMask = new StaticArray<i32>(N_HEROES);
// Inputs (from humans via net, or from bot.ts)
export const hMask = new StaticArray<i32>(N_HEROES);
export const hAimX = new StaticArray<f32>(N_HEROES);
export const hAimY = new StaticArray<f32>(N_HEROES);
export const hAimValid = new StaticArray<i32>(N_HEROES);
export const hCastReq = new StaticArray<i32>(N_HEROES);
export const hBot = new StaticArray<i32>(N_HEROES);
// Augment offers
export const hOfferOpen = new StaticArray<i32>(N_HEROES);
export const hOfferIds = new StaticArray<i32>(N_HEROES * 3);
export const hOfferPick = new StaticArray<i32>(N_HEROES);
export const hOfferT = new StaticArray<f32>(N_HEROES);
export const hRerolls = new StaticArray<i32>(N_HEROES);

// ---------- Minions ----------
export const mAlive = new StaticArray<i32>(MINION_CAP);
export const mTeam = new StaticArray<i32>(MINION_CAP);
export const mRanged = new StaticArray<i32>(MINION_CAP);
export const mX = new StaticArray<f32>(MINION_CAP);
export const mY = new StaticArray<f32>(MINION_CAP);
export const mLaneY = new StaticArray<f32>(MINION_CAP);
export const mHp = new StaticArray<f32>(MINION_CAP);
export const mMaxHp = new StaticArray<f32>(MINION_CAP);
export const mDmg = new StaticArray<f32>(MINION_CAP);
export const mAtkT = new StaticArray<f32>(MINION_CAP);
export const mAnimT = new StaticArray<f32>(MINION_CAP);
export const mTarget = new StaticArray<i32>(MINION_CAP);
export const mRetarget = new StaticArray<f32>(MINION_CAP);
export const mStunT = new StaticArray<f32>(MINION_CAP);
export const mSlowT = new StaticArray<f32>(MINION_CAP);
export const mHitSerial = new StaticArray<i32>(MINION_CAP);

// ---------- Structures ----------
export const tHp = new StaticArray<f32>(N_TOWERS);
export const tAtkT = new StaticArray<f32>(N_TOWERS);
export const tTarget = new StaticArray<i32>(N_TOWERS);
export const coreHp = new StaticArray<f32>(2);
export const TOWER_MAX_HP: f32 = 3000;
export const CORE_MAX_HP: f32 = 4000;

// ---------- Projectiles ----------
export const pAlive = new StaticArray<i32>(PROJ_CAP);
export const pTeam = new StaticArray<i32>(PROJ_CAP);
export const pOwner = new StaticArray<i32>(PROJ_CAP);
export const pX = new StaticArray<f32>(PROJ_CAP);
export const pY = new StaticArray<f32>(PROJ_CAP);
export const pVX = new StaticArray<f32>(PROJ_CAP);
export const pVY = new StaticArray<f32>(PROJ_CAP);
export const pSpeed = new StaticArray<f32>(PROJ_CAP);
export const pRange = new StaticArray<f32>(PROJ_CAP);
export const pDmg = new StaticArray<f32>(PROJ_CAP);
export const pRadius = new StaticArray<f32>(PROJ_CAP);
export const pArea = new StaticArray<f32>(PROJ_CAP);
export const pStun = new StaticArray<f32>(PROJ_CAP);
export const pSlow = new StaticArray<f32>(PROJ_CAP);
export const pSlowT = new StaticArray<f32>(PROJ_CAP);
export const pPierce = new StaticArray<i32>(PROJ_CAP);
export const pTarget = new StaticArray<i32>(PROJ_CAP); // homing target, NO_TARGET for skillshots
export const pAuto = new StaticArray<i32>(PROJ_CAP);   // 1 = basic attack (can hit structures)
export const pVis = new StaticArray<i32>(PROJ_CAP);
export const pSerial = new StaticArray<i32>(PROJ_CAP);
export const pHeroMask = new StaticArray<i32>(PROJ_CAP);

// ---------- Delayed zones ----------
export const zAlive = new StaticArray<i32>(ZONE_CAP);
export const zTeam = new StaticArray<i32>(ZONE_CAP);
export const zOwner = new StaticArray<i32>(ZONE_CAP);
export const zX = new StaticArray<f32>(ZONE_CAP);
export const zY = new StaticArray<f32>(ZONE_CAP);
export const zR = new StaticArray<f32>(ZONE_CAP);
export const zT = new StaticArray<f32>(ZONE_CAP);
export const zDelay = new StaticArray<f32>(ZONE_CAP);
export const zDmg = new StaticArray<f32>(ZONE_CAP);
export const zStun = new StaticArray<f32>(ZONE_CAP);
export const zSlow = new StaticArray<f32>(ZONE_CAP);
export const zSlowT = new StaticArray<f32>(ZONE_CAP);
export const zVis = new StaticArray<i32>(ZONE_CAP);

// ---------- Heal relics ----------
export const relicT = new StaticArray<f32>(RELIC_COUNT); // <= 0 means available
export const RELIC_X: StaticArray<f32> = [900, 900, 2300, 2300];
export const RELIC_Y: StaticArray<f32> = [150, 470, 150, 470];
const RELIC_RESPAWN: f32 = 40;

// ---------- Kill events (drained by net.ts) ----------
export const EV_CAP: i32 = 16;
export const evKiller = new StaticArray<i32>(EV_CAP);
export const evVictim = new StaticArray<i32>(EV_CAP);
export const evStreak = new StaticArray<i32>(EV_CAP);
export let evCount: i32 = 0;
export function clearEvents(): void {
  evCount = 0;
}

// ---------- Tuning ----------
const XP_PASSIVE: f32 = 4;
const XP_MELEE: f32 = 30;
const XP_RANGED: f32 = 24;
const XP_RADIUS: f32 = 900;
const ASSIST_WINDOW: f32 = 10;
const WAVE_INTERVAL: f32 = 30;
const FIRST_WAVE: f32 = 3;
const MINION_SPEED: f32 = 105;
const MINION_AGGRO: f32 = 330;
const MINION_RADIUS: f32 = 13;
const TOWER_HERO_DMG: f32 = 170;
const FOUNTAIN_HEAL: f32 = 0.12;
const FOUNTAIN_DPS: f32 = 700;
const BASE_REGEN: f32 = 0.004;

/** XP needed to go from level l to l + 1. */
export function xpNeed(level: i32): f32 {
  return <f32>100 + <f32>40 * <f32>level;
}

export function towerX(i: i32): f32 {
  const x: f32 = (i & 1) == 0 ? OUTER_TOWER_X : INNER_TOWER_X;
  return i < 2 ? x : WORLD_W - x;
}
export function towerTeam(i: i32): i32 {
  return i < 2 ? 0 : 1;
}
export function coreX(team: i32): f32 {
  return team == 0 ? CORE_X : WORLD_W - CORE_X;
}
export function fountainX(team: i32): f32 {
  return team == 0 ? <f32>80 : WORLD_W - <f32>80;
}
/** True when the structure can take damage (outer tower -> inner tower -> core). */
export function towerVulnerable(i: i32): bool {
  if ((i & 1) == 0) return true;
  return tHp[i - 1] <= 0;
}
export function coreVulnerable(team: i32): bool {
  return tHp[team * 2 + 1] <= 0;
}
export function inFountain(team: i32, x: f32): bool {
  return team == 0 ? x < FOUNTAIN_X : x > WORLD_W - FOUNTAIN_X;
}

function augHas(h: i32, a: i32): bool {
  return (hAugBits[h] & (1 << a)) != 0;
}

// ---------- Setup ----------
/** Starts a match: fixed hero types per slot, seed for the PRNG. */
export function simStart(types: StaticArray<i32>, seed: i32): void {
  rng = <u32>seed ^ 0x5bd1e995;
  if (rng == 0) rng = 1;
  for (let i = 0; i < 4; i++) rnd();
  phase = PH_COUNTDOWN;
  winner = WIN_NONE;
  matchTime = 0;
  countdown = COUNTDOWN_S;
  // simTicks keeps increasing across matches so peers can always drop stale snapshots
  waveNum = 0;
  waveT = FIRST_WAVE;
  serial = 1;
  teamKills[0] = 0;
  teamKills[1] = 0;
  evCount = 0;
  for (let h = 0; h < N_HEROES; h++) {
    hType[h] = clampTypes(types[h]);
    hLevel[h] = 1;
    hXp[h] = 0;
    hKills[h] = 0;
    hDeaths[h] = 0;
    hStreak[h] = 0;
    hAugN[h] = 0;
    hAugBits[h] = 0;
    for (let k = 0; k < AUG_PICKS; k++) hAug[h * AUG_PICKS + k] = -1;
    hOfferOpen[h] = 0;
    hOfferPick[h] = 0;
    hRerolls[h] = REROLLS_PER_GAME;
    hGuardCd[h] = 0;
    hMask[h] = 0;
    hCastReq[h] = 0;
    hAimValid[h] = 0;
    hCastSeq[h] = 0;
    hAtkSeq[h] = 0;
    hMaxHp[h] = 1;
    recalcStats(h);
    hHp[h] = hMaxHp[h];
    for (let j = 0; j < N_HEROES; j++) hDmgFromT[h * N_HEROES + j] = -100;
    spawnHero(h);
  }
  for (let m = 0; m < MINION_CAP; m++) mAlive[m] = 0;
  for (let p = 0; p < PROJ_CAP; p++) pAlive[p] = 0;
  for (let z = 0; z < ZONE_CAP; z++) zAlive[z] = 0;
  for (let t = 0; t < N_TOWERS; t++) {
    tHp[t] = TOWER_MAX_HP;
    tAtkT[t] = 0;
    tTarget[t] = NO_TARGET;
  }
  coreHp[0] = CORE_MAX_HP;
  coreHp[1] = CORE_MAX_HP;
  for (let r = 0; r < RELIC_COUNT; r++) relicT[r] = 0;
  metaDirty = true;
}

function clampTypes(t: i32): i32 {
  return t < 0 || t > 7 ? 0 : t;
}

/** Back to the lobby (no simulation). */
export function simToLobby(): void {
  phase = PH_LOBBY;
  winner = WIN_NONE;
  metaDirty = true;
}

function spawnHero(h: i32): void {
  const team = slotTeam(h);
  hAlive[h] = 1;
  hX[h] = fountainX(team);
  hY[h] = <f32>210 + <f32>(h % TEAM_SIZE) * <f32>50;
  hFace[h] = team == 0 ? <f32>0 : Mathf.PI;
  hHp[h] = hMaxHp[h];
  hShield[h] = 0;
  hShieldT[h] = 0;
  hAtkT[h] = 0;
  hStunT[h] = 0;
  hSlowT[h] = 0;
  hBuffT[h] = 0;
  hInvulnT[h] = 0;
  hDashT[h] = 0;
  hEchoT[h] = 0;
  hRespawn[h] = 0;
  hLastHitBy[h] = -1;
  for (let s = 0; s < 4; s++) hCd[h * 4 + s] = 0;
}

/** Recomputes derived stats from level and augments; keeps missing HP constant. */
export function recalcStats(h: i32): void {
  const t = hType[h];
  const lvl = <f32>(hLevel[h] - 1);
  let maxHp: f32 = hs(t, HS_HP) + hs(t, HS_HPL) * lvl;
  let pow: f32 = hs(t, HS_POW) + hs(t, HS_POWL) * lvl;
  let arm: f32 = hs(t, HS_ARM) + hs(t, HS_ARML) * lvl;
  let ms: f32 = hs(t, HS_SPEED);
  let asm: f32 = 1;
  let cdr: f32 = 0;
  let ult: f32 = 0;
  let ls: f32 = 0;
  let regen: f32 = BASE_REGEN;
  let rad: f32 = hs(t, HS_RADIUS);
  if (augHas(h, A_POWER)) pow *= 1.15;
  if (augHas(h, A_ARMOR)) arm += 25;
  if (augHas(h, A_SWIFT)) ms *= 1.12;
  if (augHas(h, A_QUICK)) asm += 0.25;
  if (augHas(h, A_THICK)) maxHp += 300;
  if (augHas(h, A_REGEN)) regen += 0.015;
  if (augHas(h, A_CALM)) cdr += 0.15;
  if (augHas(h, A_VAMP)) ls += 0.15;
  if (augHas(h, A_HASTE)) cdr += 0.3;
  if (augHas(h, A_GIANT)) {
    maxHp += 600;
    pow *= 1.15;
    rad *= 1.5;
  }
  if (augHas(h, A_GLASS)) {
    pow *= 1.4;
    maxHp *= 0.8;
  }
  if (augHas(h, A_ULT)) ult = 0.6;
  if (augHas(h, A_STORM)) {
    ms *= 1.3;
    asm += 0.4;
  }
  const oldMax = hMaxHp[h];
  hMaxHp[h] = maxHp;
  if (hAlive[h] != 0) hHp[h] = clampf(hHp[h] + (maxHp - oldMax), 1, maxHp);
  hPower[h] = pow;
  hArmor[h] = arm;
  hMs[h] = ms;
  hAsMul[h] = asm;
  hCdr[h] = cdr > 0.6 ? <f32>0.6 : cdr;
  hUltCdr[h] = ult;
  hLifesteal[h] = ls;
  hRegen[h] = regen;
  hRadius[h] = rad;
}

// ---------- Augment offers ----------
function openOffer(h: i32): void {
  const pick = hOfferPick[h];
  if (pick >= AUG_PICKS) return;
  rollOffer(h, PICK_RARITY[pick]);
  hOfferOpen[h] = 1;
  hOfferT[h] = 20;
  metaDirty = true;
}

function rollOffer(h: i32, rarity: i32): void {
  const prev0 = hOfferOpen[h] != 0 ? hOfferIds[h * 3] : -1;
  const prev1 = hOfferOpen[h] != 0 ? hOfferIds[h * 3 + 1] : -1;
  const prev2 = hOfferOpen[h] != 0 ? hOfferIds[h * 3 + 2] : -1;
  for (let k = 0; k < 3; k++) hOfferIds[h * 3 + k] = -1;
  for (let k = 0; k < 3; k++) {
    // count candidates: correct rarity, not owned, not already in this offer; prefer not in the previous offer
    for (let pass = 0; pass < 2; pass++) {
      let n = 0;
      for (let a = 0; a < N_AUGS; a++) if (augCandidate(h, a, rarity, pass == 0, prev0, prev1, prev2)) n++;
      if (n == 0) continue;
      let pickN = randInt(n);
      for (let a = 0; a < N_AUGS; a++) {
        if (!augCandidate(h, a, rarity, pass == 0, prev0, prev1, prev2)) continue;
        if (pickN == 0) {
          hOfferIds[h * 3 + k] = a;
          break;
        }
        pickN--;
      }
      break;
    }
  }
}

function augCandidate(h: i32, a: i32, rarity: i32, avoidPrev: bool, p0: i32, p1: i32, p2: i32): bool {
  if (AUG_RARITY[a] != rarity) return false;
  if (augHas(h, a)) return false;
  for (let k = 0; k < 3; k++) if (hOfferIds[h * 3 + k] == a) return false;
  if (avoidPrev && (a == p0 || a == p1 || a == p2)) return false;
  return true;
}

/** Answers the open offer: choice 0..2 picks a card, 3 rerolls. Returns true if accepted. */
export function augChoose(h: i32, choice: i32, pickIndex: i32): bool {
  if (h < 0 || h >= N_HEROES) return false;
  if (phase != PH_PLAY && phase != PH_COUNTDOWN) return false;
  if (hOfferOpen[h] == 0 || pickIndex != hOfferPick[h]) return false;
  if (choice == 3) {
    if (hRerolls[h] <= 0) return false;
    hRerolls[h]--;
    rollOffer(h, PICK_RARITY[hOfferPick[h]]);
    hOfferT[h] = 20;
    metaDirty = true;
    return true;
  }
  if (choice < 0 || choice > 2) return false;
  const a = hOfferIds[h * 3 + choice];
  if (a < 0) return false;
  giveAugment(h, a);
  hOfferOpen[h] = 0;
  hOfferPick[h]++;
  metaDirty = true;
  return true;
}

/** Best card for a bot (or on timeout). */
export function bestOfferChoice(h: i32): i32 {
  let best = 0;
  let bestScore = -1;
  for (let k = 0; k < 3; k++) {
    const a = hOfferIds[h * 3 + k];
    if (a < 0) continue;
    const s = AUG_BOT_SCORE[a] * 10 + randInt(8);
    if (s > bestScore) {
      bestScore = s;
      best = k;
    }
  }
  return best;
}

/** Grants an augment directly (also used by tests). */
export function giveAugment(h: i32, a: i32): void {
  if (a < 0 || a >= N_AUGS || augHas(h, a) || hAugN[h] >= AUG_PICKS) return;
  hAug[h * AUG_PICKS + hAugN[h]] = a;
  hAugN[h]++;
  hAugBits[h] |= 1 << a;
  recalcStats(h);
  metaDirty = true;
}

// ---------- XP ----------
export function addXp(h: i32, amount: f32): void {
  if (hLevel[h] >= MAX_LEVEL) return;
  hXp[h] += amount;
  while (hLevel[h] < MAX_LEVEL && hXp[h] >= xpNeed(hLevel[h])) {
    hXp[h] -= xpNeed(hLevel[h]);
    hLevel[h]++;
    recalcStats(h);
  }
  if (hLevel[h] >= MAX_LEVEL) hXp[h] = 0;
}

// ---------- Inputs ----------
export function setHeroInput(h: i32, mask: i32, aimX: f32, aimY: f32, aimValid: i32): void {
  hMask[h] = mask & 255;
  hAimX[h] = clampf(aimX, 0, WORLD_W);
  hAimY[h] = clampf(aimY, 0, 620);
  hAimValid[h] = aimValid != 0 ? 1 : 0;
}
export function requestCast(h: i32, slot: i32): void {
  if (slot < 0 || slot > 3) return;
  hCastReq[h] |= 1 << slot;
}

// ---------- Target helpers ----------
export let tgX: f32 = 0;
export let tgY: f32 = 0;
export let tgR: f32 = 0;

/** Resolves an encoded target; returns false if gone. */
export function targetPos(t: i32): bool {
  if (t < 0) return false;
  const kind = t >> 8;
  const i = t & 255;
  if (kind == TK_HERO) {
    if (i >= N_HEROES || hAlive[i] == 0) return false;
    tgX = hX[i];
    tgY = hY[i];
    tgR = hRadius[i];
    return true;
  }
  if (kind == TK_MINION) {
    if (i >= MINION_CAP || mAlive[i] == 0) return false;
    tgX = mX[i];
    tgY = mY[i];
    tgR = MINION_RADIUS;
    return true;
  }
  if (kind == TK_TOWER) {
    if (i >= N_TOWERS || tHp[i] <= 0) return false;
    tgX = towerX(i);
    tgY = LANE_MID;
    tgR = TOWER_RADIUS;
    return true;
  }
  if (kind == TK_CORE) {
    if (i > 1 || coreHp[i] <= 0) return false;
    tgX = coreX(i);
    tgY = LANE_MID;
    tgR = CORE_RADIUS;
    return true;
  }
  return false;
}

function d2(ax: f32, ay: f32, bx: f32, by: f32): f32 {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

/** Nearest enemy hero of `team` within `range` of (x,y), or -1. */
export function nearestEnemyHero(team: i32, x: f32, y: f32, range: f32): i32 {
  let best = -1;
  let bd: f32 = 1e9;
  for (let j = 0; j < N_HEROES; j++) {
    if (hAlive[j] == 0 || slotTeam(j) == team) continue;
    const edge = Mathf.sqrt(d2(x, y, hX[j], hY[j])) - hRadius[j];
    if (edge <= range && edge < bd) {
      bd = edge;
      best = j;
    }
  }
  return best;
}

/** Nearest enemy minion within range, or -1. */
export function nearestEnemyMinion(team: i32, x: f32, y: f32, range: f32): i32 {
  let best = -1;
  let bd: f32 = (range + MINION_RADIUS) * (range + MINION_RADIUS);
  for (let m = 0; m < MINION_CAP; m++) {
    if (mAlive[m] == 0 || mTeam[m] == team) continue;
    const dd = d2(x, y, mX[m], mY[m]);
    if (dd < bd) {
      bd = dd;
      best = m;
    }
  }
  return best;
}

/** Enemy structure (encoded) within range that can be damaged, or NO_TARGET. */
export function enemyStructureInRange(team: i32, x: f32, y: f32, range: f32): i32 {
  const et = 1 - team;
  for (let k = 0; k < 2; k++) {
    const i = et * 2 + k;
    if (tHp[i] > 0 && towerVulnerable(i)) {
      const rr = range + TOWER_RADIUS;
      if (d2(x, y, towerX(i), LANE_MID) <= rr * rr) return (TK_TOWER << 8) | i;
    }
  }
  if (coreHp[et] > 0 && coreVulnerable(et)) {
    const rr = range + CORE_RADIUS;
    if (d2(x, y, coreX(et), LANE_MID) <= rr * rr) return (TK_CORE << 8) | et;
  }
  return NO_TARGET;
}

// ---------- Damage ----------
/** Damage to a hero. src = attacking hero slot or -1. */
export function damageHero(t: i32, raw: f32, src: i32, canThorn: bool): void {
  if (hAlive[t] == 0 || hInvulnT[t] > 0 || raw <= 0) return;
  let d = raw;
  if (src >= 0 && augHas(src, A_EXECUTE) && hHp[t] < hMaxHp[t] * 0.4) d *= 1.35;
  d *= <f32>100 / (<f32>100 + hArmor[t]);
  const dealt = d;
  if (hShield[t] > 0) {
    const absorb = hShield[t] < d ? hShield[t] : d;
    hShield[t] -= absorb;
    d -= absorb;
  }
  hHurtT[t] = matchTime;
  if (src >= 0) {
    hLastHitBy[t] = src;
    hLastHitT[t] = matchTime;
    hDmgFromT[t * N_HEROES + src] = matchTime;
    if (hLifesteal[src] > 0 && hAlive[src] != 0) hHp[src] = Mathf.min(hMaxHp[src], hHp[src] + dealt * hLifesteal[src]);
    // tower aggro: hitting an enemy hero under the victim's tower draws fire
    const vt = slotTeam(t);
    for (let k = 0; k < 2; k++) {
      const i = vt * 2 + k;
      if (tHp[i] <= 0) continue;
      const rr = TOWER_RANGE + 20;
      if (d2(towerX(i), LANE_MID, hX[src], hY[src]) <= rr * rr && d2(towerX(i), LANE_MID, hX[t], hY[t]) <= rr * rr) {
        tTarget[i] = (TK_HERO << 8) | src;
      }
    }
    // minion aggro
    for (let m = 0; m < MINION_CAP; m++) {
      if (mAlive[m] == 0 || mTeam[m] != vt) continue;
      if (d2(mX[m], mY[m], hX[src], hY[src]) < <f32>(400 * 400)) mTarget[m] = (TK_HERO << 8) | src;
    }
  }
  if (hHp[t] - d <= 0) {
    if (augHas(t, A_GUARDIAN) && hGuardCd[t] <= 0) {
      hHp[t] = Mathf.min(hMaxHp[t], <f32>1 + hMaxHp[t] * 0.35);
      hInvulnT[t] = 2;
      hGuardCd[t] = 90;
      return;
    }
    hHp[t] = 0;
    killHero(t, src);
    return;
  }
  hHp[t] -= d;
  if (canThorn && src >= 0 && augHas(t, A_THORNS)) damageHero(src, dealt * 0.25, t, false);
}

function killHero(t: i32, src: i32): void {
  hAlive[t] = 0;
  hDeaths[t]++;
  hStreak[t] = 0;
  hRespawn[t] = <f32>4 + <f32>hLevel[t] * <f32>0.9;
  hShield[t] = 0;
  hDashT[t] = 0;
  let killer = src;
  if (killer < 0 && hLastHitBy[t] >= 0 && matchTime - hLastHitT[t] <= ASSIST_WINDOW) killer = hLastHitBy[t];
  if (killer >= 0 && slotTeam(killer) == slotTeam(t)) killer = -1;
  const enemyTeam = 1 - slotTeam(t);
  teamKills[enemyTeam]++;
  const bounty: f32 = <f32>80 + <f32>20 * <f32>hLevel[t];
  if (killer >= 0) {
    hKills[killer]++;
    hStreak[killer]++;
    addXp(killer, bounty);
  }
  for (let j = 0; j < N_HEROES; j++) {
    if (j == killer || slotTeam(j) != enemyTeam) continue;
    if (matchTime - hDmgFromT[t * N_HEROES + j] <= ASSIST_WINDOW) addXp(j, bounty * 0.6);
  }
  if (evCount < EV_CAP) {
    evKiller[evCount] = killer;
    evVictim[evCount] = t;
    evStreak[evCount] = killer >= 0 ? hStreak[killer] : 0;
    evCount++;
  }
  metaDirty = true;
}

export function damageMinion(m: i32, raw: f32, srcTeam: i32): void {
  if (mAlive[m] == 0 || raw <= 0) return;
  mHp[m] -= raw;
  if (mHp[m] > 0) return;
  mAlive[m] = 0;
  const xp: f32 = mRanged[m] != 0 ? XP_RANGED : XP_MELEE;
  for (let j = 0; j < N_HEROES; j++) {
    if (hAlive[j] == 0 || slotTeam(j) == mTeam[m]) continue;
    if (d2(hX[j], hY[j], mX[m], mY[m]) <= XP_RADIUS * XP_RADIUS) addXp(j, xp);
  }
  if (srcTeam < 0) return;
}

export function damageStructure(t: i32, rawIn: f32): void {
  const raw = rawIn * structureDamageMul();
  const kind = t >> 8;
  const i = t & 255;
  if (kind == TK_TOWER) {
    if (i >= N_TOWERS || tHp[i] <= 0 || !towerVulnerable(i)) return;
    tHp[i] -= raw;
    if (tHp[i] <= 0) {
      tHp[i] = 0;
      metaDirty = true;
    }
  } else if (kind == TK_CORE) {
    if (i > 1 || coreHp[i] <= 0 || !coreVulnerable(i)) return;
    coreHp[i] -= raw;
    if (coreHp[i] <= 0) coreHp[i] = 0;
  }
}

/** Late-game escalation: structures take x1 until 7:00, then +1x every 3.5 minutes. */
export function structureDamageMul(): f32 {
  const t = matchTime - <f32>420;
  return t > 0 ? <f32>1 + t / <f32>210 : <f32>1;
}

/** Generic hit on an encoded target from a hero/minion/tower. */
function hitTarget(t: i32, dmg: f32, srcHero: i32, srcTeam: i32): void {
  const kind = t >> 8;
  const i = t & 255;
  if (kind == TK_HERO) damageHero(i, dmg, srcHero, true);
  else if (kind == TK_MINION) damageMinion(i, dmg, srcTeam);
  else damageStructure(t, dmg);
}

function slowHero(t: i32, pct: f32, dur: f32): void {
  if (pct <= 0 || dur <= 0 || hAlive[t] == 0 || hInvulnT[t] > 0) return;
  if (pct >= hSlowPct[t] || hSlowT[t] <= 0) hSlowPct[t] = pct;
  if (dur > hSlowT[t]) hSlowT[t] = dur;
}
function stunHero(t: i32, dur: f32): void {
  if (dur <= 0 || hAlive[t] == 0 || hInvulnT[t] > 0) return;
  if (dur > hStunT[t]) hStunT[t] = dur;
  hDashT[t] = 0;
}

/** Ability damage to every enemy (heroes + minions) in a circle. */
function areaHit(team: i32, src: i32, x: f32, y: f32, r: f32, dmg: f32, stun: f32, slow: f32, slowT: f32, execute: bool): i32 {
  let hits = 0;
  for (let j = 0; j < N_HEROES; j++) {
    if (hAlive[j] == 0 || slotTeam(j) == team) continue;
    const rr = r + hRadius[j];
    if (d2(x, y, hX[j], hY[j]) > rr * rr) continue;
    let d = dmg;
    if (execute && hHp[j] < hMaxHp[j] * 0.4) d *= 2;
    stunHero(j, stun);
    slowHero(j, slow, slowT);
    damageHero(j, d, src, true);
    hits++;
  }
  for (let m = 0; m < MINION_CAP; m++) {
    if (mAlive[m] == 0 || mTeam[m] == team) continue;
    const rr = r + MINION_RADIUS;
    if (d2(x, y, mX[m], mY[m]) > rr * rr) continue;
    if (stun > 0) mStunT[m] = stun;
    if (slow > 0) mSlowT[m] = slowT;
    damageMinion(m, dmg, team);
    hits++;
  }
  return hits;
}

// ---------- Projectiles / zones ----------
function allocProj(): i32 {
  for (let p = 0; p < PROJ_CAP; p++) if (pAlive[p] == 0) return p;
  return -1;
}

/** Homing projectile (basic attacks, towers, ranged minions). */
function spawnHoming(team: i32, owner: i32, x: f32, y: f32, target: i32, speed: f32, dmg: f32, vis: i32): void {
  const p = allocProj();
  if (p < 0) {
    // pool full: resolve instantly so damage is never lost
    hitTarget(target, dmg, owner, team);
    return;
  }
  pAlive[p] = 1;
  pTeam[p] = team;
  pOwner[p] = owner;
  pX[p] = x;
  pY[p] = y;
  pVX[p] = 0;
  pVY[p] = 0;
  pSpeed[p] = speed;
  pRange[p] = 3000;
  pDmg[p] = dmg;
  pRadius[p] = 8;
  pArea[p] = 0;
  pStun[p] = 0;
  pSlow[p] = 0;
  pSlowT[p] = 0;
  pPierce[p] = 0;
  pTarget[p] = target;
  pAuto[p] = 1;
  pVis[p] = vis;
  pSerial[p] = serial++;
  pHeroMask[p] = 0;
}

function spawnSkillshot(h: i32, slot: i32, angle: f32, dmg: f32): void {
  const p = allocProj();
  if (p < 0) return;
  const t = hType[h];
  const sp = ab(t, slot, AB_SPEED);
  pAlive[p] = 1;
  pTeam[p] = slotTeam(h);
  pOwner[p] = h;
  pX[p] = hX[h];
  pY[p] = hY[h];
  pVX[p] = Mathf.cos(angle) * sp;
  pVY[p] = Mathf.sin(angle) * sp;
  pSpeed[p] = sp;
  pRange[p] = ab(t, slot, AB_RANGE);
  pDmg[p] = dmg;
  pRadius[p] = ab(t, slot, AB_RADIUS);
  pArea[p] = ab(t, slot, AB_AREA);
  pStun[p] = ab(t, slot, AB_STUN);
  pSlow[p] = ab(t, slot, AB_SLOW);
  pSlowT[p] = ab(t, slot, AB_SLOWT);
  pPierce[p] = (<i32>ab(t, slot, AB_FLAGS) & F_PIERCE) != 0 ? 1 : 0;
  pTarget[p] = NO_TARGET;
  pAuto[p] = 0;
  pVis[p] = 11 + t * 4 + slot;
  pSerial[p] = serial++;
  pHeroMask[p] = 0;
}

function projExplode(p: i32): void {
  if (pArea[p] > 0) areaHit(pTeam[p], pOwner[p], pX[p], pY[p], pArea[p], pDmg[p], pStun[p], pSlow[p], pSlowT[p], false);
  pAlive[p] = 0;
}

function updateProjectiles(): void {
  for (let p = 0; p < PROJ_CAP; p++) {
    if (pAlive[p] == 0) continue;
    if (pTarget[p] != NO_TARGET) {
      if (!targetPos(pTarget[p])) {
        pAlive[p] = 0;
        continue;
      }
      const dx = tgX - pX[p];
      const dy = tgY - pY[p];
      const dist = Mathf.sqrt(dx * dx + dy * dy);
      const step = pSpeed[p] * TICK_S;
      if (dist <= step + tgR * 0.5) {
        const owner = pOwner[p];
        const tgt = pTarget[p];
        pAlive[p] = 0;
        hitTarget(tgt, pDmg[p], owner, pTeam[p]);
        if (owner >= 0 && pAuto[p] != 0) onBasicHit(owner, tgt);
        continue;
      }
      pX[p] += dx / dist * step;
      pY[p] += dy / dist * step;
      continue;
    }
    // skillshot
    const sx = pVX[p] * TICK_S;
    const sy = pVY[p] * TICK_S;
    pX[p] += sx;
    pY[p] += sy;
    pRange[p] -= pSpeed[p] * TICK_S;
    const team = pTeam[p];
    let hit = false;
    for (let j = 0; j < N_HEROES && !hit; j++) {
      if (hAlive[j] == 0 || slotTeam(j) == team || (pHeroMask[p] & (1 << j)) != 0) continue;
      const rr = pRadius[p] + hRadius[j];
      if (d2(pX[p], pY[p], hX[j], hY[j]) > rr * rr) continue;
      pHeroMask[p] |= 1 << j;
      if (pArea[p] > 0) {
        projExplode(p);
        hit = true;
        break;
      }
      stunHero(j, pStun[p]);
      slowHero(j, pSlow[p], pSlowT[p]);
      damageHero(j, pDmg[p], pOwner[p], true);
      if (pPierce[p] == 0) {
        pAlive[p] = 0;
        hit = true;
      }
    }
    if (hit || pAlive[p] == 0) continue;
    for (let m = 0; m < MINION_CAP; m++) {
      if (mAlive[m] == 0 || mTeam[m] == team || mHitSerial[m] == pSerial[p]) continue;
      const rr = pRadius[p] + MINION_RADIUS;
      if (d2(pX[p], pY[p], mX[m], mY[m]) > rr * rr) continue;
      mHitSerial[m] = pSerial[p];
      if (pArea[p] > 0) {
        projExplode(p);
        hit = true;
        break;
      }
      if (pSlow[p] > 0) mSlowT[m] = pSlowT[p];
      if (pStun[p] > 0) mStunT[m] = pStun[p];
      damageMinion(m, pDmg[p], team);
      if (pPierce[p] == 0) {
        pAlive[p] = 0;
        hit = true;
        break;
      }
    }
    if (hit || pAlive[p] == 0) continue;
    if (pRange[p] <= 0 || pX[p] < 0 || pX[p] > WORLD_W || pY[p] < 0 || pY[p] > 620) {
      if (pArea[p] > 0) projExplode(p);
      else pAlive[p] = 0;
    }
  }
}

function spawnZone(h: i32, slot: i32, x: f32, y: f32, dmg: f32): void {
  for (let z = 0; z < ZONE_CAP; z++) {
    if (zAlive[z] != 0) continue;
    const t = hType[h];
    zAlive[z] = 1;
    zTeam[z] = slotTeam(h);
    zOwner[z] = h;
    zX[z] = x;
    zY[z] = y;
    zR[z] = ab(t, slot, AB_RADIUS);
    zDelay[z] = Mathf.max(<f32>0.05, ab(t, slot, AB_DELAY));
    zT[z] = 0;
    zDmg[z] = dmg;
    zStun[z] = ab(t, slot, AB_STUN);
    zSlow[z] = ab(t, slot, AB_SLOW);
    zSlowT[z] = ab(t, slot, AB_SLOWT);
    zVis[z] = 11 + t * 4 + slot;
    return;
  }
}

function updateZones(): void {
  for (let z = 0; z < ZONE_CAP; z++) {
    if (zAlive[z] == 0) continue;
    zT[z] += TICK_S;
    if (zT[z] < zDelay[z]) continue;
    areaHit(zTeam[z], zOwner[z], zX[z], zY[z], zR[z], zDmg[z], zStun[z], zSlow[z], zSlowT[z], false);
    zAlive[z] = 0;
  }
}

// ---------- Hero actions ----------
/** Point a hero aims at for `slot` (mouse, auto-target, or facing). */
export let aimOutX: f32 = 0;
export let aimOutY: f32 = 0;
function resolveAim(h: i32, range: f32): void {
  if (hAimValid[h] != 0) {
    aimOutX = hAimX[h];
    aimOutY = hAimY[h];
    return;
  }
  const r = range > 0 ? range : <f32>500;
  const e = nearestEnemyHero(slotTeam(h), hX[h], hY[h], r + 120);
  if (e >= 0) {
    aimOutX = hX[e];
    aimOutY = hY[e];
    return;
  }
  aimOutX = hX[h] + Mathf.cos(hFace[h]) * r;
  aimOutY = hY[h] + Mathf.sin(hFace[h]) * r;
}

function abilityDamage(h: i32, slot: i32): f32 {
  const t = hType[h];
  return ab(t, slot, AB_DMG) + ab(t, slot, AB_RATIO) * hPower[h];
}

/** Casts `slot` toward (ax, ay). Cooldown handled by caller. */
function castAt(h: i32, slot: i32, ax: f32, ay: f32): void {
  const t = hType[h];
  const kind = <i32>ab(t, slot, AB_KIND);
  const team = slotTeam(h);
  const range = ab(t, slot, AB_RANGE);
  let dx = ax - hX[h];
  let dy = ay - hY[h];
  let dist = Mathf.sqrt(dx * dx + dy * dy);
  if (dist < 1) {
    dx = Mathf.cos(hFace[h]);
    dy = Mathf.sin(hFace[h]);
    dist = 1;
  }
  const ang = Mathf.atan2(dy, dx);
  if (kind == K_PROJ || kind == K_DASH || kind == K_ZONE) hFace[h] = ang;
  const flags = <i32>ab(t, slot, AB_FLAGS);
  if (kind == K_PROJ) {
    let count = <i32>ab(t, slot, AB_COUNT);
    if (augHas(h, A_MULTI)) count += 2;
    const dmg = abilityDamage(h, slot);
    const spread: f32 = 0.16;
    const start = ang - spread * <f32>(count - 1) * 0.5;
    for (let k = 0; k < count; k++) spawnSkillshot(h, slot, start + spread * <f32>k, dmg);
  } else if (kind == K_DASH) {
    const len = Mathf.min(range, dist);
    const nx = dx / dist;
    const ny = dy / dist;
    if ((flags & F_BLINK) != 0) {
      hX[h] = clampf(hX[h] + nx * len, 20, WORLD_W - 20);
      hY[h] = clampf(hY[h] + ny * len, LANE_TOP, LANE_BOT);
      pushOutOfStructures(h);
    } else {
      const sp = ab(t, slot, AB_SPEED);
      hDashT[h] = len / sp;
      hDashVX[h] = nx * sp;
      hDashVY[h] = ny * sp;
      hDashSlot[h] = slot;
      hDashSerial[h] = serial++;
      hDashHeroMask[h] = 0;
    }
  } else if (kind == K_ZONE) {
    const len = Mathf.min(range, dist);
    const zx = clampf(hX[h] + dx / dist * len, 0, WORLD_W);
    const zy = clampf(hY[h] + dy / dist * len, LANE_TOP - 30, LANE_BOT + 30);
    spawnZone(h, slot, zx, zy, abilityDamage(h, slot));
  } else if (kind == K_NOVA) {
    areaHit(team, h, hX[h], hY[h], ab(t, slot, AB_RADIUS), abilityDamage(h, slot), ab(t, slot, AB_STUN),
      ab(t, slot, AB_SLOW), ab(t, slot, AB_SLOWT), (flags & F_EXECUTE) != 0);
  } else if (kind == K_SHIELD) {
    const amt = ab(t, slot, AB_VAL) + ab(t, slot, AB_RATIO) * hPower[h];
    const dur = ab(t, slot, AB_DUR);
    const rad = ab(t, slot, AB_RADIUS);
    for (let j = 0; j < N_HEROES; j++) {
      if (hAlive[j] == 0 || slotTeam(j) != team) continue;
      if (j != h) {
        if ((flags & F_ALLIES) == 0) continue;
        if (d2(hX[h], hY[h], hX[j], hY[j]) > rad * rad) continue;
      }
      giveShield(j, amt, dur);
    }
  } else if (kind == K_HEAL) {
    const amt = ab(t, slot, AB_VAL) + ab(t, slot, AB_RATIO) * hPower[h];
    const rad = ab(t, slot, AB_RADIUS);
    const ms = ab(t, slot, AB_VAL2);
    const dur = ab(t, slot, AB_DUR);
    for (let j = 0; j < N_HEROES; j++) {
      if (hAlive[j] == 0 || slotTeam(j) != team) continue;
      if (j != h && d2(hX[h], hY[h], hX[j], hY[j]) > rad * rad) continue;
      hHp[j] = Mathf.min(hMaxHp[j], hHp[j] + amt);
      if (ms > 0) {
        hBuffT[j] = Mathf.max(hBuffT[j], dur);
        hBuffMs[j] = ms;
        hBuffAs[j] = 0;
      }
    }
  } else if (kind == K_BUFF) {
    hBuffT[h] = ab(t, slot, AB_DUR);
    hBuffAs[h] = ab(t, slot, AB_VAL);
    hBuffMs[h] = ab(t, slot, AB_VAL2);
  }
  hCastSeq[h] = (hCastSeq[h] + 1) & 255;
  hCastSlot[h] = slot;
  if (augHas(h, A_SPELLSHIELD) && hSpellShieldCd[h] <= 0) {
    giveShield(h, <f32>60 + hPower[h] * 0.4, 2.5);
    hSpellShieldCd[h] = 4;
  }
}

function giveShield(h: i32, amt: f32, dur: f32): void {
  hShield[h] = Mathf.max(hShield[h], amt);
  hShieldT[h] = Mathf.max(hShieldT[h], dur);
}

/** Tries to cast; returns true on success. */
export function tryCast(h: i32, slot: i32): bool {
  if (hAlive[h] == 0 || hStunT[h] > 0 || hDashT[h] > 0) return false;
  if (hCd[h * 4 + slot] > 0) return false;
  if (hOfferOpen[h] != 0 && hBot[h] == 0) return false;
  const t = hType[h];
  resolveAim(h, ab(t, slot, AB_RANGE));
  castAt(h, slot, aimOutX, aimOutY);
  let cd = ab(t, slot, AB_CD) * (<f32>1 - hCdr[h]);
  if (slot == 3) cd *= <f32>1 - hUltCdr[h];
  hCd[h * 4 + slot] = cd;
  if (slot == 0 && augHas(h, A_ECHO)) {
    hEchoT[h] = 0.5;
    hEchoX[h] = aimOutX;
    hEchoY[h] = aimOutY;
  }
  return true;
}

function onBasicHit(h: i32, target: i32): void {
  if (!augHas(h, A_THUNDER)) return;
  hHitCount[h]++;
  if (hHitCount[h] % 3 != 0) return;
  if (!targetPos(target)) return;
  const team = slotTeam(h);
  const dmg: f32 = <f32>40 + hPower[h] * 0.6;
  const cx = tgX;
  const cy = tgY;
  let n = 0;
  for (let j = 0; j < N_HEROES && n < 3; j++) {
    if (hAlive[j] == 0 || slotTeam(j) == team) continue;
    if (d2(cx, cy, hX[j], hY[j]) > <f32>(240 * 240)) continue;
    damageHero(j, dmg, h, true);
    n++;
  }
  for (let m = 0; m < MINION_CAP && n < 3; m++) {
    if (mAlive[m] == 0 || mTeam[m] == team) continue;
    if (d2(cx, cy, mX[m], mY[m]) > <f32>(240 * 240)) continue;
    damageMinion(m, dmg, team);
    n++;
  }
}

function pushOutOfStructures(h: i32): void {
  for (let i = 0; i < N_TOWERS; i++) {
    if (tHp[i] <= 0) continue;
    pushOut(h, towerX(i), LANE_MID, TOWER_RADIUS + hRadius[h]);
  }
  for (let c = 0; c < 2; c++) {
    if (coreHp[c] <= 0) continue;
    pushOut(h, coreX(c), LANE_MID, CORE_RADIUS + hRadius[h]);
  }
}
function pushOut(h: i32, cx: f32, cy: f32, r: f32): void {
  const dx = hX[h] - cx;
  const dy = hY[h] - cy;
  const dd = dx * dx + dy * dy;
  if (dd >= r * r) return;
  const dist = Mathf.sqrt(dd);
  if (dist < 0.01) {
    hY[h] = cy + r;
    return;
  }
  hX[h] = cx + dx / dist * r;
  hY[h] = cy + dy / dist * r;
}

function updateHero(h: i32): void {
  const team = slotTeam(h);
  if (hAlive[h] == 0) {
    hRespawn[h] -= TICK_S;
    if (hRespawn[h] <= 0 && phase == PH_PLAY) spawnHero(h);
    return;
  }
  // timers
  hShieldT[h] -= TICK_S;
  if (hShieldT[h] <= 0) hShield[h] = 0;
  if (hStunT[h] > 0) hStunT[h] -= TICK_S;
  if (hSlowT[h] > 0) hSlowT[h] -= TICK_S;
  if (hBuffT[h] > 0) hBuffT[h] -= TICK_S;
  if (hInvulnT[h] > 0) hInvulnT[h] -= TICK_S;
  if (hGuardCd[h] > 0) hGuardCd[h] -= TICK_S;
  if (hSpellShieldCd[h] > 0) hSpellShieldCd[h] -= TICK_S;
  for (let s = 0; s < 4; s++) if (hCd[h * 4 + s] > 0) hCd[h * 4 + s] -= TICK_S;
  hAtkT[h] -= TICK_S;
  hHp[h] = Mathf.min(hMaxHp[h], hHp[h] + hMaxHp[h] * hRegen[h] * TICK_S);
  if (phase == PH_PLAY) addXp(h, XP_PASSIVE * TICK_S);

  // augment offers
  if (phase == PH_PLAY && hOfferOpen[h] == 0 && hOfferPick[h] < AUG_PICKS && hLevel[h] >= PICK_LEVEL[hOfferPick[h]]) openOffer(h);
  if (hOfferOpen[h] != 0) {
    hOfferT[h] -= TICK_S;
    if (hOfferT[h] <= 0) augChoose(h, bestOfferChoice(h), hOfferPick[h]);
  }

  // fountain
  if (inFountain(team, hX[h])) hHp[h] = Mathf.min(hMaxHp[h], hHp[h] + hMaxHp[h] * FOUNTAIN_HEAL * TICK_S);
  if (inFountain(1 - team, hX[h])) {
    // the enemy fountain ignores invulnerability and armor
    hInvulnT[h] = 0;
    damageHero(h, FOUNTAIN_DPS * TICK_S * (<f32>1 + hArmor[h] / <f32>100), -1, false);
    if (hAlive[h] == 0) return;
  }

  // relics
  for (let r = 0; r < RELIC_COUNT; r++) {
    if (relicT[r] > 0) continue;
    if (d2(hX[h], hY[h], RELIC_X[r], RELIC_Y[r]) > (hRadius[h] + 22) * (hRadius[h] + 22)) continue;
    hHp[h] = Mathf.min(hMaxHp[h], hHp[h] + hMaxHp[h] * 0.25);
    relicT[r] = RELIC_RESPAWN;
  }

  // fire aura
  if (augHas(h, A_FIRE)) {
    hAuraT[h] -= TICK_S;
    if (hAuraT[h] <= 0) {
      hAuraT[h] = 0.5;
      areaHit(team, h, hX[h], hY[h], 180, (<f32>30 + hPower[h] * 0.16) * 0.5, 0, 0, 0, false);
      if (hAlive[h] == 0) return;
    }
  }

  if (hStunT[h] > 0) {
    hCastReq[h] = 0;
    return;
  }

  // dash in progress
  if (hDashT[h] > 0) {
    updateDash(h);
    return;
  }

  // movement
  const mask = (hOfferOpen[h] != 0 && hBot[h] == 0) ? 0 : hMask[h];
  let mx: f32 = 0;
  let my: f32 = 0;
  if ((mask & IN_LEFT) != 0) mx -= 1;
  if ((mask & IN_RIGHT) != 0) mx += 1;
  if ((mask & IN_UP) != 0) my -= 1;
  if ((mask & IN_DOWN) != 0) my += 1;
  if (mx != 0 || my != 0) {
    const len = Mathf.sqrt(mx * mx + my * my);
    let sp = hMs[h];
    if (hBuffT[h] > 0) sp *= <f32>1 + hBuffMs[h];
    if (hSlowT[h] > 0) sp *= <f32>1 - hSlowPct[h];
    hX[h] = clampf(hX[h] + mx / len * sp * TICK_S, 20, WORLD_W - 20);
    hY[h] = clampf(hY[h] + my / len * sp * TICK_S, LANE_TOP, LANE_BOT);
    hFace[h] = Mathf.atan2(my, mx);
    pushOutOfStructures(h);
  }

  // casts: press counters or held keys
  const req = hCastReq[h];
  hCastReq[h] = 0;
  if (hOfferOpen[h] == 0 || hBot[h] != 0) {
    for (let s = 0; s < 4; s++) {
      const held = (mask & (16 << s)) != 0;
      if (((req >> s) & 1) != 0 || held) tryCast(h, s);
    }
  }
  if (hEchoT[h] > 0) {
    hEchoT[h] -= TICK_S;
    if (hEchoT[h] <= 0) castAt(h, 0, hEchoX[h], hEchoY[h]);
  }

  // basic attack
  if (hAtkT[h] <= 0) basicAttack(h);
}

function basicAttack(h: i32): void {
  const t = hType[h];
  const team = slotTeam(h);
  const range = hs(t, HS_RANGE) + hRadius[h];
  let target = NO_TARGET;
  const e = nearestEnemyHero(team, hX[h], hY[h], range);
  if (e >= 0) target = (TK_HERO << 8) | e;
  else {
    const m = nearestEnemyMinion(team, hX[h], hY[h], range);
    if (m >= 0) target = (TK_MINION << 8) | m;
    else target = enemyStructureInRange(team, hX[h], hY[h], range);
  }
  if (target == NO_TARGET) return;
  targetPos(target);
  hFace[h] = Mathf.atan2(tgY - hY[h], tgX - hX[h]);
  let asMul = hAsMul[h];
  if (hBuffT[h] > 0) asMul += hBuffAs[h];
  hAtkT[h] = hs(t, HS_ATKCD) / asMul;
  hAtkSeq[h] = (hAtkSeq[h] + 1) & 255;
  const dmg = hPower[h];
  if (hs(t, HS_RANGED) > 0) {
    spawnHoming(team, h, hX[h], hY[h], target, hs(t, HS_PSPEED), dmg, 3 + t);
  } else {
    hitTarget(target, dmg, h, team);
    onBasicHit(h, target);
  }
}

function updateDash(h: i32): void {
  const team = slotTeam(h);
  const t = hType[h];
  const slot = hDashSlot[h];
  hX[h] = clampf(hX[h] + hDashVX[h] * TICK_S, 20, WORLD_W - 20);
  hY[h] = clampf(hY[h] + hDashVY[h] * TICK_S, LANE_TOP, LANE_BOT);
  hDashT[h] -= TICK_S;
  const area = ab(t, slot, AB_AREA);
  const dmg = abilityDamage(h, slot);
  if (area <= 0 && dmg > 0) {
    const r = ab(t, slot, AB_RADIUS);
    for (let j = 0; j < N_HEROES; j++) {
      if (hAlive[j] == 0 || slotTeam(j) == team || (hDashHeroMask[h] & (1 << j)) != 0) continue;
      const rr = r + hRadius[j];
      if (d2(hX[h], hY[h], hX[j], hY[j]) > rr * rr) continue;
      hDashHeroMask[h] |= 1 << j;
      stunHero(j, ab(t, slot, AB_STUN));
      damageHero(j, dmg, h, true);
      if (hAlive[h] == 0) return;
    }
    for (let m = 0; m < MINION_CAP; m++) {
      if (mAlive[m] == 0 || mTeam[m] == team || mHitSerial[m] == hDashSerial[h]) continue;
      const rr = r + MINION_RADIUS;
      if (d2(hX[h], hY[h], mX[m], mY[m]) > rr * rr) continue;
      mHitSerial[m] = hDashSerial[h];
      damageMinion(m, dmg, team);
    }
  }
  if (hDashT[h] <= 0) {
    hDashT[h] = 0;
    pushOutOfStructures(h);
    if (area > 0) areaHit(team, h, hX[h], hY[h], area, dmg, ab(t, slot, AB_STUN), 0, 0, false);
  }
}

// ---------- Minions ----------
function spawnWave(): void {
  waveNum++;
  const scale: f32 = <f32>1 + <f32>0.07 * <f32>(waveNum - 1);
  const dscale: f32 = <f32>1 + <f32>0.05 * <f32>(waveNum - 1);
  for (let team = 0; team < 2; team++) {
    const dir: f32 = team == 0 ? <f32>1 : <f32>-1;
    const cx = coreX(team);
    for (let k = 0; k < 5; k++) {
      const ranged = k >= 3;
      const ly: f32 = ranged ? (k == 3 ? <f32>280 : <f32>340) : <f32>250 + <f32>(k * 60);
      const x: f32 = cx + dir * (ranged ? <f32>40 : <f32>100);
      spawnMinion(team, ranged, x, ly, scale, dscale);
    }
  }
}

function spawnMinion(team: i32, ranged: bool, x: f32, y: f32, scale: f32, dscale: f32): void {
  for (let m = 0; m < MINION_CAP; m++) {
    if (mAlive[m] != 0) continue;
    mAlive[m] = 1;
    mTeam[m] = team;
    mRanged[m] = ranged ? 1 : 0;
    mX[m] = x;
    mY[m] = y;
    mLaneY[m] = y;
    mMaxHp[m] = (ranged ? <f32>290 : <f32>430) * scale;
    mHp[m] = mMaxHp[m];
    mDmg[m] = (ranged ? <f32>26 : <f32>19) * dscale;
    mAtkT[m] = 0.5;
    mAnimT[m] = 0;
    mTarget[m] = NO_TARGET;
    mRetarget[m] = 0;
    mStunT[m] = 0;
    mSlowT[m] = 0;
    mHitSerial[m] = 0;
    return;
  }
}

function minionAcquire(m: i32): i32 {
  const team = mTeam[m];
  let best = NO_TARGET;
  let bd: f32 = MINION_AGGRO * MINION_AGGRO;
  for (let o = 0; o < MINION_CAP; o++) {
    if (mAlive[o] == 0 || mTeam[o] == team) continue;
    const dd = d2(mX[m], mY[m], mX[o], mY[o]);
    if (dd < bd) {
      bd = dd;
      best = (TK_MINION << 8) | o;
    }
  }
  if (best != NO_TARGET) return best;
  for (let j = 0; j < N_HEROES; j++) {
    if (hAlive[j] == 0 || slotTeam(j) == team || inFountain(slotTeam(j), hX[j])) continue;
    const dd = d2(mX[m], mY[m], hX[j], hY[j]);
    if (dd < bd) {
      bd = dd;
      best = (TK_HERO << 8) | j;
    }
  }
  if (best != NO_TARGET) return best;
  return enemyStructureInRange(team, mX[m], mY[m], MINION_AGGRO);
}

function updateMinions(): void {
  for (let m = 0; m < MINION_CAP; m++) {
    if (mAlive[m] == 0) continue;
    if (mAnimT[m] > 0) mAnimT[m] -= TICK_S;
    mAtkT[m] -= TICK_S;
    if (mStunT[m] > 0) {
      mStunT[m] -= TICK_S;
      continue;
    }
    let sp = MINION_SPEED;
    if (mSlowT[m] > 0) {
      mSlowT[m] -= TICK_S;
      sp *= 0.6;
    }
    mRetarget[m] -= TICK_S;
    if (mTarget[m] != NO_TARGET) {
      if (!targetPos(mTarget[m])) mTarget[m] = NO_TARGET;
      else if (d2(mX[m], mY[m], tgX, tgY) > (MINION_AGGRO + 120) * (MINION_AGGRO + 120)) mTarget[m] = NO_TARGET;
      else if ((mTarget[m] >> 8) == TK_HERO && inFountain(1 - mTeam[m], tgX)) mTarget[m] = NO_TARGET;
    }
    if (mTarget[m] == NO_TARGET || mRetarget[m] <= 0) {
      mRetarget[m] = 0.5;
      // keep hero aggro (set by damageHero) until it expires
      if (mTarget[m] == NO_TARGET || (mTarget[m] >> 8) != TK_HERO) mTarget[m] = minionAcquire(m);
    }
    const dir: f32 = mTeam[m] == 0 ? <f32>1 : <f32>-1;
    if (mTarget[m] != NO_TARGET && targetPos(mTarget[m])) {
      const range: f32 = (mRanged[m] != 0 ? <f32>300 : <f32>48) + tgR + MINION_RADIUS;
      const dx = tgX - mX[m];
      const dy = tgY - mY[m];
      const dist = Mathf.sqrt(dx * dx + dy * dy);
      if (dist > range) {
        mX[m] += dx / dist * sp * TICK_S;
        mY[m] += dy / dist * sp * TICK_S;
      } else if (mAtkT[m] <= 0) {
        mAtkT[m] = mRanged[m] != 0 ? <f32>1.4 : <f32>1.15;
        mAnimT[m] = 0.2;
        if (mRanged[m] != 0) spawnHoming(mTeam[m], -1, mX[m], mY[m], mTarget[m], 650, mDmg[m], 1 + mTeam[m]);
        else hitTarget(mTarget[m], mDmg[m], -1, mTeam[m]);
      }
    } else {
      mX[m] += dir * sp * TICK_S;
      mY[m] += (mLaneY[m] - mY[m]) * 0.05;
    }
    // separation
    for (let o = m + 1; o < MINION_CAP; o++) {
      if (mAlive[o] == 0) continue;
      const dx = mX[o] - mX[m];
      const dy = mY[o] - mY[m];
      const dd = dx * dx + dy * dy;
      const minD: f32 = MINION_RADIUS * 2;
      if (dd >= minD * minD || dd < 0.0001) continue;
      const dist = Mathf.sqrt(dd);
      const push = (minD - dist) * 0.5;
      mX[m] -= dx / dist * push;
      mY[m] -= dy / dist * push;
      mX[o] += dx / dist * push;
      mY[o] += dy / dist * push;
    }
    mX[m] = clampf(mX[m], 0, WORLD_W);
    mY[m] = clampf(mY[m], LANE_TOP, LANE_BOT);
  }
}

// ---------- Towers ----------
function updateTowers(): void {
  for (let i = 0; i < N_TOWERS; i++) {
    if (tHp[i] <= 0) continue;
    const team = towerTeam(i);
    const x = towerX(i);
    tAtkT[i] -= TICK_S;
    const rr = TOWER_RANGE;
    if (tTarget[i] != NO_TARGET) {
      if (!targetPos(tTarget[i]) || d2(x, LANE_MID, tgX, tgY) > (rr + tgR) * (rr + tgR)) tTarget[i] = NO_TARGET;
    }
    if (tTarget[i] == NO_TARGET) {
      const m = nearestEnemyMinion(team, x, LANE_MID, rr);
      if (m >= 0) tTarget[i] = (TK_MINION << 8) | m;
      else {
        const e = nearestEnemyHero(team, x, LANE_MID, rr);
        if (e >= 0) tTarget[i] = (TK_HERO << 8) | e;
      }
    }
    if (tTarget[i] != NO_TARGET && tAtkT[i] <= 0) {
      tAtkT[i] = 1.0;
      const kind = tTarget[i] >> 8;
      let dmg: f32 = TOWER_HERO_DMG + matchTime * 0.1;
      if (kind == TK_MINION) dmg = mMaxHp[tTarget[i] & 255] * 0.45;
      spawnHoming(team, -1, x, LANE_MID - 50, tTarget[i], 900, dmg, 0);
    }
  }
}

// ---------- Tick ----------
/** One fixed simulation step. */
export function simTick(): void {
  if (phase == PH_LOBBY || phase == PH_OVER) return;
  simTicks++;
  if (phase == PH_COUNTDOWN) {
    countdown -= TICK_S;
    if (countdown <= 0) {
      countdown = 0;
      phase = PH_PLAY;
      metaDirty = true;
    }
    return;
  }
  matchTime += TICK_S;
  waveT -= TICK_S;
  if (waveT <= 0) {
    waveT = WAVE_INTERVAL;
    spawnWave();
  }
  for (let r = 0; r < RELIC_COUNT; r++) if (relicT[r] > 0) relicT[r] -= TICK_S;
  for (let h = 0; h < N_HEROES; h++) updateHero(h);
  updateMinions();
  updateTowers();
  updateProjectiles();
  updateZones();
  checkEnd();
}

function checkEnd(): void {
  let w = WIN_NONE;
  if (coreHp[1] <= 0) w = 0;
  else if (coreHp[0] <= 0) w = 1;
  else if (matchTime >= MATCH_LIMIT_S) {
    const c0 = coreHp[0];
    const c1 = coreHp[1];
    const t0 = (tHp[0] > 0 ? 1 : 0) + (tHp[1] > 0 ? 1 : 0);
    const t1 = (tHp[2] > 0 ? 1 : 0) + (tHp[3] > 0 ? 1 : 0);
    if (c0 != c1) w = c0 > c1 ? 0 : 1;
    else if (t0 != t1) w = t0 > t1 ? 0 : 1;
    else if (teamKills[0] != teamKills[1]) w = teamKills[0] > teamKills[1] ? 0 : 1;
    else w = WIN_DRAW;
  }
  if (w == WIN_NONE) return;
  winner = w;
  phase = PH_OVER;
  for (let h = 0; h < N_HEROES; h++) hOfferOpen[h] = 0;
  metaDirty = true;
}

/** Forces an end (tests and "surrender"-like debug). */
export function forceCoreHp(team: i32, hp: f32): void {
  coreHp[team] = hp;
  if (hp <= 0) {
    tHp[team * 2] = 0;
    tHp[team * 2 + 1] = 0;
  }
  checkEnd();
}

/** Allied minion farthest toward the enemy (x), or own tower line if none. */
export function frontLine(team: i32): f32 {
  let best: f32 = team == 0 ? <f32>-1 : <f32>99999;
  for (let m = 0; m < MINION_CAP; m++) {
    if (mAlive[m] == 0 || mTeam[m] != team) continue;
    if (team == 0 ? mX[m] > best : mX[m] < best) best = mX[m];
  }
  if (best < 0 || best > 99000) {
    // no minions: hold at the frontmost living allied tower
    const o = team * 2;
    const x = tHp[o] > 0 ? towerX(o) : (tHp[o + 1] > 0 ? towerX(o + 1) : coreX(team));
    return x + (team == 0 ? <f32>120 : <f32>-120);
  }
  return best;
}

/** Number of allied minions within `r` of (x,y). */
export function alliedMinionsNear(team: i32, x: f32, y: f32, r: f32): i32 {
  let n = 0;
  for (let m = 0; m < MINION_CAP; m++) {
    if (mAlive[m] == 0 || mTeam[m] != team) continue;
    if (d2(x, y, mX[m], mY[m]) <= r * r) n++;
  }
  return n;
}

export function minionCount(): i32 {
  let n = 0;
  for (let m = 0; m < MINION_CAP; m++) if (mAlive[m] != 0) n++;
  return n;
}

export function distSq(ax: f32, ay: f32, bx: f32, by: f32): f32 {
  return d2(ax, ay, bx, by);
}
