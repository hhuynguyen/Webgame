// View state: what every peer renders. Filled from MSG_SNAP / MSG_META (seat 0 feeds itself the same packets).
import { N_HEROES, MINION_CAP, PROJ_CAP, SNAP_MAX_ZONES, N_TOWERS, AUG_PICKS, PH_LOBBY, WIN_NONE, TEAMMODE_SPLIT } from "./shared";

// ---------- From MSG_SNAP ----------
export let vTick: u32 = 0;
export let vHaveSnap: bool = false;
export let vPhase: i32 = PH_LOBBY;
export let vClock: f32 = 0;
export const vKills = new StaticArray<i32>(2);
export const vTowerHp = new StaticArray<f32>(N_TOWERS);
export const vCoreHp = new StaticArray<f32>(2);
export let vRelics: i32 = 0;

export const vhX0 = new StaticArray<f32>(N_HEROES);
export const vhY0 = new StaticArray<f32>(N_HEROES);
export const vhX1 = new StaticArray<f32>(N_HEROES);
export const vhY1 = new StaticArray<f32>(N_HEROES);
export const vhHp = new StaticArray<f32>(N_HEROES);
export const vhMaxHp = new StaticArray<f32>(N_HEROES);
export const vhShield = new StaticArray<f32>(N_HEROES);
export const vhLevel = new StaticArray<i32>(N_HEROES);
export const vhFlags = new StaticArray<i32>(N_HEROES);
export const vhRespawn = new StaticArray<f32>(N_HEROES);
export const vhFace = new StaticArray<f32>(N_HEROES);
export const vhCd = new StaticArray<f32>(N_HEROES * 4);
export const vhCastSeq = new StaticArray<i32>(N_HEROES);
export const vhCastSlot = new StaticArray<i32>(N_HEROES);
export const vhXp = new StaticArray<f32>(N_HEROES);
export const vhAtkSeq = new StaticArray<i32>(N_HEROES);
export const vhAtkAnim = new StaticArray<f32>(N_HEROES);

export const vmAlive = new StaticArray<i32>(MINION_CAP);
export const vmX0 = new StaticArray<f32>(MINION_CAP);
export const vmY0 = new StaticArray<f32>(MINION_CAP);
export const vmX1 = new StaticArray<f32>(MINION_CAP);
export const vmY1 = new StaticArray<f32>(MINION_CAP);
export const vmHp = new StaticArray<f32>(MINION_CAP);
export const vmBits = new StaticArray<i32>(MINION_CAP);

export const vpAlive = new StaticArray<i32>(PROJ_CAP);
export const vpX0 = new StaticArray<f32>(PROJ_CAP);
export const vpY0 = new StaticArray<f32>(PROJ_CAP);
export const vpX1 = new StaticArray<f32>(PROJ_CAP);
export const vpY1 = new StaticArray<f32>(PROJ_CAP);
export const vpVis = new StaticArray<i32>(PROJ_CAP);
export const vpTeam = new StaticArray<i32>(PROJ_CAP);

export let vzN: i32 = 0;
export const vzX = new StaticArray<f32>(SNAP_MAX_ZONES);
export const vzY = new StaticArray<f32>(SNAP_MAX_ZONES);
export const vzR = new StaticArray<f32>(SNAP_MAX_ZONES);
export const vzProg = new StaticArray<f32>(SNAP_MAX_ZONES);
export const vzVis = new StaticArray<i32>(SNAP_MAX_ZONES);

// interpolation between the previous (0) and current (1) snapshot
export let vLerpT: f32 = 0;
export let vInterval: f32 = 66;

export function setSnapHeader(tick: u32, phase: i32, clock: f32, relics: i32): void {
  vTick = tick;
  vPhase = phase;
  vClock = clock;
  vRelics = relics;
  vHaveSnap = true;
}
export function setZoneCount(n: i32): void {
  vzN = n;
}
export function onSnapArrived(sinceLastMs: f32): void {
  if (sinceLastMs > 10 && sinceLastMs < 400) vInterval = vInterval * 0.8 + sinceLastMs * 0.2;
  vLerpT = 0;
}
export function advanceLerp(dt: f32): void {
  vLerpT += dt;
}
/** Interpolation factor 0..1 between the last two snapshots. */
export function lerpA(): f32 {
  const a = vLerpT / vInterval;
  return a > 1 ? <f32>1 : (a < 0 ? <f32>0 : a);
}
export function heroX(h: i32): f32 {
  return vhX0[h] + (vhX1[h] - vhX0[h]) * lerpA();
}
export function heroY(h: i32): f32 {
  return vhY0[h] + (vhY1[h] - vhY0[h]) * lerpA();
}
export function minionX(m: i32): f32 {
  return vmX0[m] + (vmX1[m] - vmX0[m]) * lerpA();
}
export function minionY(m: i32): f32 {
  return vmY0[m] + (vmY1[m] - vmY0[m]) * lerpA();
}
export function projX(p: i32): f32 {
  return vpX0[p] + (vpX1[p] - vpX0[p]) * lerpA();
}
export function projY(p: i32): f32 {
  return vpY0[p] + (vpY1[p] - vpY0[p]) * lerpA();
}

// ---------- From MSG_META ----------
export let gotMeta: bool = false;
export let metaPhase: i32 = PH_LOBBY;
export let metaWinner: i32 = WIN_NONE;
export let metaDifficulty: i32 = 1;
export let metaTeamMode: i32 = TEAMMODE_SPLIT;
export let mySlot: i32 = -1;
export const seatOfSlot = new StaticArray<i32>(N_HEROES);
export const heroOfSlot = new StaticArray<i32>(N_HEROES);
export const kills = new StaticArray<i32>(N_HEROES);
export const deaths = new StaticArray<i32>(N_HEROES);
export const augs = new StaticArray<i32>(N_HEROES * AUG_PICKS);
export let offerOpen: bool = false;
export let offerPick: i32 = 0;
export const offerIds = new StaticArray<i32>(3);
export let rerolls: i32 = 0;
export let matchSeq: i32 = 0;
export let connMask: i32 = 0;

export function setMetaHeader(phase: i32, winner: i32, diff: i32, mode: i32, slot: i32, open: bool, pick: i32, rr: i32, seq: i32, conn: i32): void {
  gotMeta = true;
  metaPhase = phase;
  metaWinner = winner;
  metaDifficulty = diff;
  metaTeamMode = mode;
  mySlot = slot;
  offerOpen = open;
  offerPick = pick;
  rerolls = rr;
  matchSeq = seq;
  connMask = conn;
}

// ---------- Kill feed ----------
export const FEED_N: i32 = 5;
export const feedKiller = new StaticArray<i32>(FEED_N);
export const feedVictim = new StaticArray<i32>(FEED_N);
export const feedT = new StaticArray<f32>(FEED_N);

export function pushFeed(killer: i32, victim: i32): void {
  for (let i = FEED_N - 1; i > 0; i--) {
    feedKiller[i] = feedKiller[i - 1];
    feedVictim[i] = feedVictim[i - 1];
    feedT[i] = feedT[i - 1];
  }
  feedKiller[0] = killer;
  feedVictim[0] = victim;
  feedT[0] = 5000;
}
export function tickFeed(dt: f32): void {
  for (let i = 0; i < FEED_N; i++) if (feedT[i] > 0) feedT[i] -= dt;
}

/** Clears snapshot-derived state between matches. */
export function resetView(): void {
  vHaveSnap = false;
  vTick = 0;
  vzN = 0;
  for (let m = 0; m < MINION_CAP; m++) vmAlive[m] = 0;
  for (let p = 0; p < PROJ_CAP; p++) vpAlive[p] = 0;
  for (let i = 0; i < FEED_N; i++) feedT[i] = 0;
}
