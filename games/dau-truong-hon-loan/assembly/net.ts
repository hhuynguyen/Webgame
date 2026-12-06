// Networking (model B: seat 0 authoritative snapshots), lobby control, snapshot/meta codecs and derived FX.
import {
  N_HEROES, TEAM_SIZE, MAX_SEATS, MINION_CAP, PROJ_CAP, ZONE_CAP, N_TOWERS, AUG_PICKS, TICK_MS, MAX_STEPS,
  PH_LOBBY, PH_COUNTDOWN, PH_PLAY, PH_OVER, WIN_NONE, TEAMMODE_SPLIT, TEAMMODE_COOP, DISCONNECT_MS,
  MSG_HELLO, MSG_INPUT, INPUT_LEN, MSG_PICK, MSG_AUG, MSG_SNAP, SNAP_HEADER, SNAP_HERO, SNAP_ENT,
  SNAP_MAX_PROJ, SNAP_MAX_ZONES, MSG_META, META_LEN, MSG_KILL, KILL_LEN, NET_CAP, N_HERO_TYPES, slotTeam, xorshift,
} from "./shared";
import { netSend, netSendReliable, randU32, playSound, SND_SLASH, SND_FLIP, SND_TURN, SND_BOOM, SND_SHIELD, SND_PERFECT,
  SND_READY, SND_HIT, SND_STREAK, SND_RUMBLE, SND_BIGCLEAR, SND_COIN, SND_SHATTER, SND_COMBO, SND_CHALLENGE, SND_SHUFFLE,
  SND_GO, SND_TICK, SND_WIN, SND_LOSE, SND_DANGER } from "./host";
import { HERO_COLOR, ab, AB_KIND, K_PROJ, K_DASH, K_ZONE, K_NOVA, K_SHIELD, K_HEAL, K_BUFF } from "./data";
import * as S from "./sim";
import { botTick, botReset, setDifficulty, difficulty } from "./bot";
import * as V from "./vstate";
import { burst, ring, floatNum, shake } from "./fx";

export let localSeat: i32 = 0;
export let seatCount: i32 = 1;
export let isHost: bool = true;
let baseSeed: u32 = 1;
let clock: f32 = 0; // local ms since init

// ---------- Host lobby state ----------
export let teamMode: i32 = TEAMMODE_SPLIT;
export let matchSeq: i32 = 0;
export const seatPick = new StaticArray<i32>(MAX_SEATS);
const seatHeard = new StaticArray<f32>(MAX_SEATS);
const seatSeen = new StaticArray<i32>(MAX_SEATS);
const seatSeq = new StaticArray<i32>(MAX_SEATS);
const seatPresses = new StaticArray<i32>(MAX_SEATS);
const slotSeatArr = new StaticArray<i32>(N_HEROES);
let acc: f32 = 0;
let forceAllBots: bool = false;
/** Test hook: every hero (including humans) is driven by the bot AI. */
export function setForceAllBots(on: bool): void {
  forceAllBots = on;
}

// ---------- Client state ----------
let helloT: f32 = 0;
let inputT: f32 = 0;
let inputSeq: i32 = 0;
let sentMask: i32 = -1;
let sentPresses: i32 = -1;
let sentAimX: i32 = 0;
let sentAimY: i32 = 0;
let lastSnapClock: f32 = 0;
let lastMatchSeqSeen: i32 = -1;

// local input (set by ui every frame)
let locMask: i32 = 0;
let locPresses: i32 = 0;
let locAimValid: i32 = 0;
let locAimX: f32 = 0;
let locAimY: f32 = 0;

const OUT: usize = memory.data(2048);
const SNAP: usize = memory.data(2048);
let snapLen: i32 = 0;

/** Hero slot a seat plays in the current team mode (-1 if none). */
export function slotOfSeat(seat: i32): i32 {
  if (seat < 0 || seat >= seatCount) return -1;
  if (teamMode == TEAMMODE_COOP) return seat;
  return (seat & 1) * TEAM_SIZE + (seat >> 1);
}

function rebuildSlotMap(): void {
  for (let i = 0; i < N_HEROES; i++) slotSeatArr[i] = -1;
  for (let s = 0; s < seatCount; s++) {
    const sl = slotOfSeat(s);
    if (sl >= 0) slotSeatArr[sl] = s;
  }
}

export function netInit(local: i32, count: i32, seed: i32): void {
  seatCount = count < 1 ? 1 : (count > MAX_SEATS ? MAX_SEATS : count);
  localSeat = local < 0 || local >= seatCount ? 0 : local;
  isHost = localSeat == 0;
  baseSeed = <u32>seed;
  if (baseSeed == 0) baseSeed = 0x1234567;
  clock = 0;
  acc = 0;
  teamMode = TEAMMODE_SPLIT;
  matchSeq = 0;
  helloT = 0;
  inputT = 0;
  inputSeq = 0;
  sentMask = -1;
  sentPresses = -1;
  lastMatchSeqSeen = -1;
  for (let s = 0; s < MAX_SEATS; s++) {
    seatPick[s] = -1;
    seatHeard[s] = -100000;
    seatSeen[s] = s == 0 ? 1 : 0;
    seatSeq[s] = -1;
    seatPresses[s] = -1;
  }
  seatHeard[0] = 0;
  rebuildSlotMap();
  S.simToLobby();
  setDifficulty(1);
  V.resetView();
  if (isHost) {
    // a solo player gets a free random pick so Start works immediately
    seatPick[0] = -1;
    S.markMetaDirty();
    flushMeta();
  }
}

// ---------- Byte helpers ----------
function w8(buf: usize, off: i32, v: i32): void {
  store<u8>(buf + <usize>off, <u8>v);
}
function w16(buf: usize, off: i32, v: i32): void {
  store<u16>(buf + <usize>off, <u16>v);
}
function wi16(buf: usize, off: i32, v: f32): void {
  let n = <i32>Mathf.round(v);
  n = n < -32768 ? -32768 : (n > 32767 ? 32767 : n);
  store<i16>(buf + <usize>off, <i16>n);
}
function r8(buf: usize, off: i32): i32 {
  return <i32>load<u8>(buf + <usize>off);
}
function r16(buf: usize, off: i32): i32 {
  return <i32>load<u16>(buf + <usize>off);
}
function ri16(buf: usize, off: i32): f32 {
  return <f32>load<i16>(buf + <usize>off);
}
function clamp255(v: f32): i32 {
  const n = <i32>v;
  return n < 0 ? 0 : (n > 255 ? 255 : n);
}
function clamp16(v: f32): i32 {
  const n = <i32>v;
  return n < 0 ? 0 : (n > 65535 ? 65535 : n);
}

// ---------- Visual palette shared by render & derived FX ----------
export const TEAM_COLOR: StaticArray<i32> = [0x4aa3ff, 0xff5a5a];
/** Color of a projectile / zone visual id. */
export function visColor(v: i32): i32 {
  if (v == 0) return 0xffe08a;
  if (v == 1) return TEAM_COLOR[0];
  if (v == 2) return TEAM_COLOR[1];
  if (v >= 3 && v < 11) return HERO_COLOR[v - 3];
  if (v >= 11 && v < 11 + 32) {
    const hero = (v - 11) >> 2;
    if (hero == 6) return 0x9fe8ff;
    return HERO_COLOR[hero];
  }
  return 0xffffff;
}

// ---------- Lobby actions ----------
/** Seat picks a hero type (local seat). */
export function localPick(hero: i32): void {
  if (hero < 0 || hero >= N_HERO_TYPES) return;
  if (isHost) {
    hostPick(0, hero);
    return;
  }
  w8(OUT, 0, MSG_PICK);
  w8(OUT, 1, hero);
  netSendReliable(0, OUT, 2);
}

function hostPick(seat: i32, hero: i32): void {
  if (S.phase != PH_LOBBY) return;
  if (hero < 0 || hero >= N_HERO_TYPES) return;
  seatPick[seat] = hero;
  S.markMetaDirty();
}

export function hostCycleDifficulty(): void {
  if (!isHost || S.phase != PH_LOBBY) return;
  setDifficulty((difficulty + 1) % 3);
  S.markMetaDirty();
}

export function hostToggleTeamMode(): void {
  if (!isHost || S.phase != PH_LOBBY) return;
  teamMode = teamMode == TEAMMODE_SPLIT ? TEAMMODE_COOP : TEAMMODE_SPLIT;
  rebuildSlotMap();
  S.markMetaDirty();
}

const startTypes = new StaticArray<i32>(N_HEROES);

/** Seat 0 starts a match from the lobby. */
export function hostStart(): void {
  if (!isHost || S.phase != PH_LOBBY) return;
  rebuildSlotMap();
  let r: u32 = xorshift(baseSeed ^ <u32>(matchSeq * 0x9e3779b1) ^ <u32>randU32());
  for (let i = 0; i < N_HEROES; i++) startTypes[i] = -1;
  for (let s = 0; s < seatCount; s++) {
    const sl = slotOfSeat(s);
    if (sl < 0) continue;
    let pick = seatPick[s];
    if (pick < 0) {
      r = xorshift(r);
      pick = <i32>(r % <u32>N_HERO_TYPES);
    }
    startTypes[sl] = pick;
  }
  for (let i = 0; i < N_HEROES; i++) {
    if (startTypes[i] >= 0) continue;
    // bots: prefer a hero nobody on this team uses yet
    for (let tries = 0; tries < 16; tries++) {
      r = xorshift(r);
      const cand = <i32>(r % <u32>N_HERO_TYPES);
      let used = false;
      const team = slotTeam(i);
      for (let j = 0; j < N_HEROES; j++) if (slotTeam(j) == team && startTypes[j] == cand) used = true;
      startTypes[i] = cand;
      if (!used) break;
    }
  }
  const seed = <i32>(baseSeed ^ <u32>(matchSeq * 0x2545f491) ^ (r & 0xffff));
  S.simStart(startTypes, seed);
  for (let i = 0; i < N_HEROES; i++) S.hBot[i] = slotSeatArr[i] < 0 ? 1 : 0;
  for (let s = 0; s < MAX_SEATS; s++) seatPresses[s] = -1;
  botReset();
  acc = 0;
  matchSeq = (matchSeq + 1) & 255;
  S.markMetaDirty();
  flushMeta();
}

/** Seat 0 returns everyone to the lobby after a match. */
export function hostRematch(): void {
  if (!isHost || S.phase != PH_OVER) return;
  S.simToLobby();
  flushMeta();
}

/** Local seat answers its augment offer (0..2 pick, 3 reroll). */
export function localAug(choice: i32): void {
  if (!V.offerOpen) return;
  if (isHost) {
    const sl = slotOfSeat(0);
    if (sl >= 0) S.augChoose(sl, choice, V.offerPick);
    flushMeta();
    return;
  }
  w8(OUT, 0, MSG_AUG);
  w8(OUT, 1, choice);
  w8(OUT, 2, V.offerPick);
  netSendReliable(0, OUT, 3);
}

/** Per-frame local input (gameplay mask, press counters, aim). */
export function setLocalInput(mask: i32, presses: i32, aimValid: i32, aimX: f32, aimY: f32): void {
  locMask = mask & 255;
  locPresses = presses & 255;
  locAimValid = aimValid;
  locAimX = aimX;
  locAimY = aimY;
  if (isHost) hostApplyInput(0, locMask, locPresses, locAimValid, locAimX, locAimY);
}

function hostApplyInput(seat: i32, mask: i32, presses: i32, aimValid: i32, ax: f32, ay: f32): void {
  if (S.phase != PH_PLAY && S.phase != PH_COUNTDOWN) {
    seatPresses[seat] = presses;
    return;
  }
  const sl = slotOfSeat(seat);
  if (sl < 0) return;
  S.setHeroInput(sl, mask, ax, ay, aimValid);
  const last = seatPresses[seat];
  if (last >= 0 && S.phase == PH_PLAY) {
    for (let k = 0; k < 4; k++) {
      if (((presses >> (k * 2)) & 3) != ((last >> (k * 2)) & 3)) S.requestCast(sl, k);
    }
  }
  seatPresses[seat] = presses;
}

// ---------- Update ----------
export function netUpdate(dt: f32): void {
  clock += dt;
  V.advanceLerp(dt);
  if (isHost) hostUpdate(dt);
  else clientUpdate(dt);
}

function hostUpdate(dt: f32): void {
  if (S.phase == PH_COUNTDOWN || S.phase == PH_PLAY) {
    acc += dt;
    let steps = 0;
    while (acc >= TICK_MS && steps < MAX_STEPS) {
      acc -= TICK_MS;
      steps++;
      hostStep();
      if (S.phase == PH_OVER) break;
    }
    if (steps >= MAX_STEPS) acc = 0;
  }
  flushMeta();
}

/** One authoritative step: bot flags, bots, simulation, snapshot, events. */
export function hostStep(): void {
  for (let i = 0; i < N_HEROES; i++) {
    const seat = slotSeatArr[i];
    if (seat < 0) {
      S.hBot[i] = 1;
      continue;
    }
    const lost = forceAllBots || (seat != 0 && clock - seatHeard[seat] > DISCONNECT_MS);
    const wasBot = S.hBot[i];
    S.hBot[i] = lost ? 1 : 0;
    if (wasBot != 0 && !lost) S.setHeroInput(i, 0, S.hX[i], S.hY[i], 0);
  }
  botTick();
  S.simTick();
  encodeSnap();
  applySnap(SNAP, snapLen, true);
  if ((S.simTicks & 1) == 0 || S.phase == PH_OVER) netSend(SNAP, snapLen);
  for (let e = 0; e < S.evCount; e++) {
    w8(OUT, 0, MSG_KILL);
    w8(OUT, 1, S.evKiller[e] < 0 ? 255 : S.evKiller[e]);
    w8(OUT, 2, S.evVictim[e]);
    w8(OUT, 3, S.evStreak[e] > 255 ? 255 : S.evStreak[e]);
    if (seatCount > 1) netSendReliable(-1, OUT, KILL_LEN);
    applyKill(OUT, KILL_LEN);
  }
  S.clearEvents();
}

function clientUpdate(dt: f32): void {
  if (!V.gotMeta) {
    helloT -= dt;
    if (helloT <= 0) {
      helloT = 500;
      w8(OUT, 0, MSG_HELLO);
      netSendReliable(0, OUT, 1);
    }
  }
  inputT -= dt;
  const ax = <i32>locAimX;
  const ay = <i32>locAimY;
  const changed = locMask != sentMask || locPresses != sentPresses || (locAimValid != 0 && (ax != sentAimX || ay != sentAimY));
  if (changed || inputT <= 0) {
    inputT = 100;
    sentMask = locMask;
    sentPresses = locPresses;
    sentAimX = ax;
    sentAimY = ay;
    inputSeq = (inputSeq + 1) & 0xffff;
    w8(OUT, 0, MSG_INPUT);
    w16(OUT, 1, inputSeq);
    w8(OUT, 3, locMask);
    w8(OUT, 4, locPresses);
    w8(OUT, 5, locAimValid != 0 ? 1 : 0);
    wi16(OUT, 6, locAimX);
    wi16(OUT, 8, locAimY);
    netSend(OUT, INPUT_LEN);
  }
}

// ---------- Inbound ----------
/** Handles a reliable message or unreliable packet already copied to `ptr`. */
export function netMessage(from: i32, ptr: usize, len: i32): void {
  if (len < 1 || len > NET_CAP) return;
  if (from < 0 || from >= seatCount || from == localSeat) return;
  const type = r8(ptr, 0);
  if (isHost) {
    seatHeard[from] = clock;
    if (seatSeen[from] == 0) {
      seatSeen[from] = 1;
      S.markMetaDirty();
    }
    if (type == MSG_HELLO) {
      sendMetaTo(from);
    } else if (type == MSG_INPUT) {
      if (len != INPUT_LEN) return;
      const seq = r16(ptr, 1);
      if (seatSeq[from] >= 0) {
        const diff = <i16>(seq - seatSeq[from]);
        if (diff <= 0) return;
      }
      seatSeq[from] = seq;
      hostApplyInput(from, r8(ptr, 3), r8(ptr, 4), r8(ptr, 5) & 1, ri16(ptr, 6), ri16(ptr, 8));
    } else if (type == MSG_PICK) {
      if (len != 2) return;
      hostPick(from, r8(ptr, 1));
    } else if (type == MSG_AUG) {
      if (len != 3) return;
      const choice = r8(ptr, 1);
      if (choice > 3) return;
      const sl = slotOfSeat(from);
      if (sl < 0) return;
      S.augChoose(sl, choice, r8(ptr, 2));
    }
    return;
  }
  // clients only accept authoritative packets from seat 0
  if (from != 0) return;
  if (type == MSG_SNAP) {
    applySnap(ptr, len, false);
  } else if (type == MSG_META) {
    if (len != META_LEN) return;
    applyMeta(ptr);
  } else if (type == MSG_KILL) {
    if (len != KILL_LEN) return;
    applyKill(ptr, len);
  }
}

// ---------- Snapshot codec ----------
function encodeSnap(): void {
  const b = SNAP;
  w8(b, 0, MSG_SNAP);
  store<u32>(b + 1, S.simTicks);
  w8(b, 5, S.phase);
  const clk: f32 = S.phase == PH_COUNTDOWN ? S.countdown : S.matchTime;
  w16(b, 6, clamp16(clk * 10));
  w8(b, 8, S.teamKills[0] > 255 ? 255 : S.teamKills[0]);
  w8(b, 9, S.teamKills[1] > 255 ? 255 : S.teamKills[1]);
  for (let i = 0; i < N_TOWERS; i++) w16(b, 10 + i * 2, clamp16(Mathf.ceil(S.tHp[i])));
  w16(b, 18, clamp16(Mathf.ceil(S.coreHp[0])));
  w16(b, 20, clamp16(Mathf.ceil(S.coreHp[1])));
  let relics = 0;
  for (let r = 0; r < 4; r++) if (S.relicT[r] <= 0) relics |= 1 << r;
  w8(b, 22, relics);
  let o = SNAP_HEADER;
  for (let h = 0; h < N_HEROES; h++) {
    wi16(b, o, S.hX[h]);
    wi16(b, o + 2, S.hY[h]);
    w16(b, o + 4, clamp16(Mathf.ceil(S.hHp[h])));
    w16(b, o + 6, clamp16(S.hMaxHp[h]));
    w16(b, o + 8, clamp16(S.hShield[h]));
    w8(b, o + 10, S.hLevel[h]);
    let f = 0;
    if (S.hAlive[h] != 0) f |= 1;
    if (S.hStunT[h] > 0) f |= 2;
    if (S.hSlowT[h] > 0) f |= 4;
    if (S.hInvulnT[h] > 0) f |= 8;
    if (S.hBuffT[h] > 0) f |= 16;
    if (S.hBot[h] != 0) f |= 32;
    if ((S.hAugBits[h] & (1 << 15)) != 0) f |= 64;
    if ((S.hAugBits[h] & (1 << 16)) != 0) f |= 128;
    w8(b, o + 11, f);
    w8(b, o + 12, clamp255(Mathf.ceil(S.hRespawn[h] * 4)));
    let ang = S.hFace[h];
    while (ang < 0) ang += Mathf.PI * 2;
    w8(b, o + 13, <i32>(ang / (Mathf.PI * 2) * 256) & 255);
    for (let s = 0; s < 4; s++) w8(b, o + 14 + s, clamp255(Mathf.ceil(S.hCd[h * 4 + s] * 4)));
    w8(b, o + 18, S.hCastSeq[h]);
    w8(b, o + 19, S.hCastSlot[h]);
    w8(b, o + 20, clamp255(S.hXp[h] / S.xpNeed(S.hLevel[h]) * 255));
    w8(b, o + 21, S.hAtkSeq[h]);
    o += SNAP_HERO;
  }
  let nm = 0;
  for (let m = 0; m < MINION_CAP; m++) {
    if (S.mAlive[m] == 0) continue;
    w8(b, o, m);
    wi16(b, o + 1, S.mX[m]);
    wi16(b, o + 3, S.mY[m]);
    w8(b, o + 5, clamp255(Mathf.ceil(S.mHp[m] / S.mMaxHp[m] * 255)));
    let bits = S.mTeam[m] & 1;
    if (S.mRanged[m] != 0) bits |= 2;
    if (S.mAnimT[m] > 0) bits |= 4;
    w8(b, o + 6, bits);
    o += SNAP_ENT;
    nm++;
  }
  let np = 0;
  for (let p = 0; p < PROJ_CAP && np < SNAP_MAX_PROJ; p++) {
    if (S.pAlive[p] == 0) continue;
    w8(b, o, p);
    wi16(b, o + 1, S.pX[p]);
    wi16(b, o + 3, S.pY[p]);
    w8(b, o + 5, S.pVis[p]);
    w8(b, o + 6, S.pTeam[p]);
    o += SNAP_ENT;
    np++;
  }
  let nz = 0;
  for (let z = 0; z < ZONE_CAP && nz < SNAP_MAX_ZONES; z++) {
    if (S.zAlive[z] == 0) continue;
    wi16(b, o, S.zX[z]);
    wi16(b, o + 2, S.zY[z]);
    w8(b, o + 4, clamp255(S.zR[z] / 4));
    w8(b, o + 5, clamp255(S.zT[z] / S.zDelay[z] * 255));
    w8(b, o + 6, S.zVis[z]);
    o += SNAP_ENT;
    nz++;
  }
  w8(b, 23, nm);
  w8(b, 24, np);
  w8(b, 25, nz);
  snapLen = o;
}

// previous zones for detonation detection
const oldZX = new StaticArray<f32>(SNAP_MAX_ZONES);
const oldZY = new StaticArray<f32>(SNAP_MAX_ZONES);
const oldZR = new StaticArray<f32>(SNAP_MAX_ZONES);
const oldZVis = new StaticArray<i32>(SNAP_MAX_ZONES);
const seenM = new StaticArray<i32>(MINION_CAP);
const seenP = new StaticArray<i32>(PROJ_CAP);

function nearLocal(x: f32, y: f32, r: f32): bool {
  const me = V.mySlot;
  if (me < 0) return true;
  const dx = V.vhX1[me] - x;
  const dy = V.vhY1[me] - y;
  return dx * dx + dy * dy < r * r;
}

/** Decodes a snapshot into view state (and derives effects). Returns false if rejected. */
export function applySnap(b: usize, len: i32, local: bool): bool {
  if (len < SNAP_HEADER + N_HEROES * SNAP_HERO) return false;
  const nm = r8(b, 23);
  const np = r8(b, 24);
  const nz = r8(b, 25);
  if (nm > MINION_CAP || np > SNAP_MAX_PROJ || nz > SNAP_MAX_ZONES) return false;
  if (len != SNAP_HEADER + N_HEROES * SNAP_HERO + (nm + np + nz) * SNAP_ENT) return false;
  const tick = load<u32>(b + 1);
  if (V.vHaveSnap && tick <= V.vTick) return false;
  const phase = r8(b, 5);
  if (phase > PH_OVER) return false;
  const fresh = !V.vHaveSnap;
  V.onSnapArrived(local ? TICK_MS : clock - lastSnapClock);
  lastSnapClock = clock;
  const prevPhase = V.vPhase;
  const prevClock = V.vClock;
  V.setSnapHeader(tick, phase, <f32>r16(b, 6) / 10, r8(b, 22));
  // countdown ticks / go
  if (phase == PH_COUNTDOWN) {
    const before = <i32>Mathf.ceil(prevClock);
    const now = <i32>Mathf.ceil(V.vClock);
    if (prevPhase != PH_COUNTDOWN || now != before) playSound(SND_TICK, now, 200);
  } else if (phase == PH_PLAY && prevPhase == PH_COUNTDOWN) {
    playSound(SND_GO, 0, 500);
  }
  const relBefore = V.vRelics;
  V.vKills[0] = r8(b, 8);
  V.vKills[1] = r8(b, 9);
  for (let i = 0; i < N_TOWERS; i++) {
    const hp = <f32>r16(b, 10 + i * 2);
    if (!fresh && V.vTowerHp[i] > 0 && hp <= 0) {
      const x: f32 = i < 2 ? (i == 0 ? <f32>1150 : <f32>640) : (i == 2 ? <f32>2050 : <f32>2560);
      burst(x, 280, 0xffd27a, 50, 380, 7);
      ring(x, 310, 160, 0xffffff);
      shake(12);
      playSound(SND_RUMBLE, 0, 300);
      playSound(SND_BIGCLEAR, 4, 300);
    }
    V.vTowerHp[i] = hp;
  }
  for (let c = 0; c < 2; c++) {
    const hp = <f32>r16(b, 18 + c * 2);
    if (!fresh && V.vCoreHp[c] > 0 && hp <= 0) {
      const x: f32 = c == 0 ? <f32>300 : <f32>2900;
      burst(x, 300, 0xffffff, 80, 500, 9);
      ring(x, 310, 260, TEAM_COLOR[c]);
      shake(20);
      playSound(SND_BOOM, 0, 100);
    }
    V.vCoreHp[c] = hp;
  }
  // relics consumed
  for (let r = 0; r < 4; r++) {
    if ((relBefore & (1 << r)) != 0 && (V.vRelics & (1 << r)) == 0 && !fresh) {
      const rx: f32 = r < 2 ? <f32>900 : <f32>2300;
      const ry: f32 = (r & 1) == 0 ? <f32>150 : <f32>470;
      burst(rx, ry, 0x7dffa0, 16, 160, 4);
      if (nearLocal(rx, ry, 300)) playSound(SND_COIN, 1, 200);
    }
  }
  let o = SNAP_HEADER;
  for (let h = 0; h < N_HEROES; h++) {
    const x = ri16(b, o);
    const y = ri16(b, o + 2);
    const hp = <f32>r16(b, o + 4);
    const flags = r8(b, o + 11);
    const wasAlive = (V.vhFlags[h] & 1) != 0;
    const alive = (flags & 1) != 0;
    const jump = Mathf.abs(x - V.vhX1[h]) + Mathf.abs(y - V.vhY1[h]) > 320;
    if (fresh || !wasAlive || jump) {
      V.vhX0[h] = x;
      V.vhY0[h] = y;
    } else {
      V.vhX0[h] = V.vhX1[h];
      V.vhY0[h] = V.vhY1[h];
    }
    V.vhX1[h] = x;
    V.vhY1[h] = y;
    if (!fresh && alive && wasAlive) {
      const diff = hp - V.vhHp[h];
      if (diff <= -1) {
        const mine = h == V.mySlot;
        floatNum(x, y - 34, <i32>diff, mine ? 0xff6060 : 0xffffff);
        burst(x, y, 0xffffff, 3, 120, 3);
        if (mine) playSound(SND_HIT, 1, 160);
      } else if (diff >= 30) {
        floatNum(x, y - 34, <i32>diff, 0x6dff8a);
      }
    }
    if (!fresh && wasAlive && !alive) {
      burst(x, y, HERO_COLOR[clampType(V.heroOfSlot[h])], 36, 300, 6);
      ring(x, y, 70, 0xffffff);
    }
    V.vhHp[h] = hp;
    V.vhMaxHp[h] = <f32>r16(b, o + 6);
    V.vhShield[h] = <f32>r16(b, o + 8);
    const lvl = r8(b, o + 10);
    if (!fresh && lvl > V.vhLevel[h] && V.vhLevel[h] > 0) {
      ring(x, y, 50, 0xfff3a0);
      burst(x, y, 0xfff3a0, 12, 140, 4);
      if (h == V.mySlot) playSound(SND_STREAK, lvl, 300);
    }
    V.vhLevel[h] = lvl;
    V.vhFlags[h] = flags;
    V.vhRespawn[h] = <f32>r8(b, o + 12) / 4;
    V.vhFace[h] = <f32>r8(b, o + 13) / 256 * Mathf.PI * 2;
    for (let s = 0; s < 4; s++) V.vhCd[h * 4 + s] = <f32>r8(b, o + 14 + s) / 4;
    const cs = r8(b, o + 18);
    const slot = r8(b, o + 19) & 3;
    if (!fresh && cs != V.vhCastSeq[h]) castFx(h, slot, x, y);
    V.vhCastSeq[h] = cs;
    V.vhCastSlot[h] = slot;
    V.vhXp[h] = <f32>r8(b, o + 20) / 255;
    const as = r8(b, o + 21);
    if (as != V.vhAtkSeq[h]) V.vhAtkAnim[h] = 160;
    V.vhAtkSeq[h] = as;
    o += SNAP_HERO;
  }
  for (let m = 0; m < MINION_CAP; m++) seenM[m] = 0;
  for (let k = 0; k < nm; k++) {
    const m = r8(b, o);
    o += SNAP_ENT;
    if (m >= MINION_CAP) continue;
    const x = ri16(b, o - SNAP_ENT + 1);
    const y = ri16(b, o - SNAP_ENT + 3);
    seenM[m] = 1;
    if (V.vmAlive[m] == 0) {
      V.vmX0[m] = x;
      V.vmY0[m] = y;
    } else {
      V.vmX0[m] = V.vmX1[m];
      V.vmY0[m] = V.vmY1[m];
    }
    V.vmX1[m] = x;
    V.vmY1[m] = y;
    V.vmHp[m] = <f32>r8(b, o - SNAP_ENT + 5) / 255;
    V.vmBits[m] = r8(b, o - SNAP_ENT + 6);
    V.vmAlive[m] = 1;
  }
  for (let m = 0; m < MINION_CAP; m++) {
    if (V.vmAlive[m] != 0 && seenM[m] == 0) {
      V.vmAlive[m] = 0;
      if (!fresh) burst(V.vmX1[m], V.vmY1[m], TEAM_COLOR[V.vmBits[m] & 1], 8, 110, 3);
    }
  }
  for (let p = 0; p < PROJ_CAP; p++) seenP[p] = 0;
  for (let k = 0; k < np; k++) {
    const p = r8(b, o);
    o += SNAP_ENT;
    if (p >= PROJ_CAP) continue;
    const x = ri16(b, o - SNAP_ENT + 1);
    const y = ri16(b, o - SNAP_ENT + 3);
    const vis = r8(b, o - SNAP_ENT + 5);
    seenP[p] = 1;
    if (V.vpAlive[p] == 0 || V.vpVis[p] != vis) {
      V.vpX0[p] = x;
      V.vpY0[p] = y;
    } else {
      V.vpX0[p] = V.vpX1[p];
      V.vpY0[p] = V.vpY1[p];
    }
    V.vpX1[p] = x;
    V.vpY1[p] = y;
    V.vpVis[p] = vis;
    V.vpTeam[p] = r8(b, o - SNAP_ENT + 6) & 1;
    V.vpAlive[p] = 1;
  }
  for (let p = 0; p < PROJ_CAP; p++) {
    if (V.vpAlive[p] != 0 && seenP[p] == 0) {
      V.vpAlive[p] = 0;
      if (!fresh) burst(V.vpX1[p], V.vpY1[p], visColor(V.vpVis[p]), 5, 90, 3);
    }
  }
  // zones: detonation = an old zone missing from the new list
  const oldN = V.vzN;
  for (let i = 0; i < oldN; i++) {
    oldZX[i] = V.vzX[i];
    oldZY[i] = V.vzY[i];
    oldZR[i] = V.vzR[i];
    oldZVis[i] = V.vzVis[i];
  }
  for (let k = 0; k < nz; k++) {
    V.vzX[k] = ri16(b, o);
    V.vzY[k] = ri16(b, o + 2);
    V.vzR[k] = <f32>r8(b, o + 4) * 4;
    V.vzProg[k] = <f32>r8(b, o + 5) / 255;
    V.vzVis[k] = r8(b, o + 6);
    o += SNAP_ENT;
  }
  V.setZoneCount(nz);
  if (!fresh) {
    for (let i = 0; i < oldN; i++) {
      let found = false;
      for (let k = 0; k < nz; k++) if (V.vzX[k] == oldZX[i] && V.vzY[k] == oldZY[i]) found = true;
      if (found) continue;
      const c = visColor(oldZVis[i]);
      burst(oldZX[i], oldZY[i], c, 30, oldZR[i] * 2.2, 6);
      ring(oldZX[i], oldZY[i], oldZR[i], c);
      if (nearLocal(oldZX[i], oldZY[i], 700)) {
        playSound(SND_BOOM, 0, 120);
        shake(oldZR[i] > 180 ? <f32>10 : <f32>5);
      }
    }
  }
  if (phase == PH_OVER && prevPhase != PH_OVER) {
    // result sound is played from meta (winner known there)
  }
  return true;
}

function clampType(t: i32): i32 {
  return t < 0 || t >= N_HERO_TYPES ? 0 : t;
}

function castFx(h: i32, slot: i32, x: f32, y: f32): void {
  const type = clampType(V.heroOfSlot[h]);
  const kind = <i32>ab(type, slot, AB_KIND);
  const c = HERO_COLOR[type];
  const near = nearLocal(x, y, 700);
  if (kind == K_NOVA) {
    const r = ab(type, slot, 5);
    ring(x, y, r, c);
    burst(x, y, c, 26, r * 2, 5);
    if (near) {
      playSound(SND_BOOM, 0, 120);
      shake(slot == 3 ? <f32>9 : <f32>4);
    }
  } else if (kind == K_SHIELD) {
    ring(x, y, 40, 0x9fd8ff);
    if (near) playSound(SND_SHIELD, 0, 150);
  } else if (kind == K_HEAL) {
    ring(x, y, ab(type, slot, 5), 0x7dffa0);
    burst(x, y, 0x7dffa0, 20, 200, 4);
    if (near) playSound(SND_PERFECT, 0, 200);
  } else if (kind == K_BUFF) {
    burst(x, y, c, 14, 150, 4);
    if (near) playSound(SND_READY, 0, 150);
  } else if (kind == K_DASH) {
    burst(x, y, c, 10, 120, 4);
    if (near) playSound(SND_FLIP, 0, 120);
  } else if (kind == K_ZONE) {
    if (near) playSound(SND_TURN, 0, 120);
  } else if (kind == K_PROJ) {
    if (near) playSound(SND_SLASH, slot, 90);
  }
}

// ---------- Meta codec ----------
function buildMeta(seat: i32): void {
  const b = OUT;
  w8(b, 0, MSG_META);
  w8(b, 1, S.phase);
  w8(b, 2, S.winner);
  w8(b, 3, difficulty);
  w8(b, 4, teamMode);
  const sl = slotOfSeat(seat);
  w8(b, 5, sl < 0 ? 255 : sl);
  const inMatch = S.phase != PH_LOBBY;
  for (let i = 0; i < N_HEROES; i++) {
    const st = slotSeatArr[i];
    w8(b, 6 + i, st < 0 ? 255 : st);
    let type = 255;
    if (inMatch) type = S.hType[i];
    else if (st >= 0 && seatPick[st] >= 0) type = seatPick[st];
    w8(b, 16 + i, type);
    w8(b, 26 + i, inMatch ? (S.hKills[i] > 255 ? 255 : S.hKills[i]) : 0);
    w8(b, 36 + i, inMatch ? (S.hDeaths[i] > 255 ? 255 : S.hDeaths[i]) : 0);
    for (let k = 0; k < AUG_PICKS; k++) {
      const a = inMatch ? S.hAug[i * AUG_PICKS + k] : -1;
      w8(b, 46 + i * AUG_PICKS + k, a < 0 ? 255 : a);
    }
  }
  const open = inMatch && sl >= 0 && S.hOfferOpen[sl] != 0;
  w8(b, 86, open ? 1 : 0);
  w8(b, 87, sl >= 0 ? S.hOfferPick[sl] : 0);
  for (let k = 0; k < 3; k++) {
    const a = open ? S.hOfferIds[sl * 3 + k] : -1;
    w8(b, 88 + k, a < 0 ? 255 : a);
  }
  w8(b, 91, sl >= 0 && inMatch ? S.hRerolls[sl] : 0);
  w8(b, 92, matchSeq);
  let conn = 1;
  for (let s = 1; s < seatCount; s++) if (seatSeen[s] != 0 && clock - seatHeard[s] <= DISCONNECT_MS) conn |= 1 << s;
  w8(b, 93, conn);
}

function sendMetaTo(seat: i32): void {
  buildMeta(seat);
  if (seat == localSeat) applyMeta(OUT);
  else netSendReliable(seat, OUT, META_LEN);
}

let connCache: i32 = 1;
/** Sends MSG_META to every seat when it changed. */
export function flushMeta(): void {
  if (!isHost) return;
  // connection changes are meta too
  let conn = 1;
  for (let s = 1; s < seatCount; s++) if (seatSeen[s] != 0 && clock - seatHeard[s] <= DISCONNECT_MS) conn |= 1 << s;
  if (conn != connCache) {
    connCache = conn;
    S.markMetaDirty();
  }
  if (!S.metaDirty) return;
  S.clearMetaDirty();
  for (let s = 0; s < seatCount; s++) sendMetaTo(s);
}

function applyMeta(b: usize): void {
  const phase = r8(b, 1);
  const winner = r8(b, 2);
  if (phase > PH_OVER) return;
  const prevPhase = V.metaPhase;
  const prevOpen = V.offerOpen;
  const prevPick = V.offerPick;
  const prevIds0 = V.offerIds[0];
  const seq = r8(b, 92);
  if (seq != lastMatchSeqSeen && phase != PH_LOBBY && !isHost) {
    // new match: forget stale view state (ticks keep increasing across matches)
    lastMatchSeqSeen = seq;
  }
  const slotB = r8(b, 5);
  V.setMetaHeader(phase, winner, r8(b, 3) % 3, r8(b, 4) & 1, slotB == 255 ? -1 : (slotB < N_HEROES ? slotB : -1),
    r8(b, 86) != 0, r8(b, 87), r8(b, 91), seq, r8(b, 93));
  for (let i = 0; i < N_HEROES; i++) {
    const st = r8(b, 6 + i);
    V.seatOfSlot[i] = st == 255 ? -1 : st;
    const ty = r8(b, 16 + i);
    V.heroOfSlot[i] = ty == 255 || ty >= N_HERO_TYPES ? -1 : ty;
    V.kills[i] = r8(b, 26 + i);
    V.deaths[i] = r8(b, 36 + i);
    for (let k = 0; k < AUG_PICKS; k++) {
      const a = r8(b, 46 + i * AUG_PICKS + k);
      V.augs[i * AUG_PICKS + k] = a == 255 ? -1 : a;
    }
  }
  for (let k = 0; k < 3; k++) {
    const a = r8(b, 88 + k);
    V.offerIds[k] = a == 255 ? -1 : a;
  }
  if (V.offerOpen && (!prevOpen || prevPick != V.offerPick || prevIds0 != V.offerIds[0])) playSound(SND_SHUFFLE, 0, 200);
  if (phase == PH_COUNTDOWN && prevPhase != PH_COUNTDOWN) V.resetView();
  if (phase == PH_OVER && prevPhase != PH_OVER) {
    const me = V.mySlot;
    if (winner == 2 || me < 0) playSound(SND_DANGER, 0, 500);
    else if (slotTeam(me) == winner) playSound(SND_WIN, 0, 500);
    else playSound(SND_LOSE, 0, 500);
  }
}

function applyKill(b: usize, len: i32): void {
  if (len != KILL_LEN) return;
  const k = r8(b, 1);
  const v = r8(b, 2);
  if (v >= N_HEROES) return;
  const killer = k == 255 || k >= N_HEROES ? -1 : k;
  V.pushFeed(killer, v);
  if (v == V.mySlot) {
    playSound(SND_SHATTER, 0, 300);
    shake(8);
  } else if (killer >= 0 && killer == V.mySlot) {
    playSound(SND_COMBO, r8(b, 3), 200);
  } else {
    playSound(SND_CHALLENGE, 0, 300);
  }
}

// ---------- Test accessors ----------
export function lastSnapLen(): i32 {
  return snapLen;
}
export function snapPtr(): usize {
  return SNAP;
}
export function outPtr(): usize {
  return OUT;
}
export function seatConnected(seat: i32): i32 {
  return seatSeen[seat];
}
export function heroSlotSeat(slot: i32): i32 {
  return slotSeatArr[slot];
}
