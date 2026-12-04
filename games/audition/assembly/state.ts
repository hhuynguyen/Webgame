// Match state: song clock, beat bar, arrow input, judgement, scoring, combos, bots, synthesized groove.
import {
  CHART_LEVEL, expectedKey, generateChart, hash4, measureLen, measureLevel, nextPlayable,
} from "./chart";
import { fxBeat, fxBurst, fxJudge, fxReset, fxShake } from "./fx";
import { playSound } from "./host";
import {
  BAR_W, BAR_X, BAR_Y, EARLY_IGNORE_FRACTION, FINISH_MEASURE, J_BAD, J_COOL, J_GREAT, J_MISS,
  J_NONE, J_PERFECT, JUDGE_KINDS, KEY_SPACE, MAX_BOTS, MAX_CHAIN_BONUS, MAX_LEVEL, MAX_PLAYERS,
  MAX_SCORE, MEASURES, NAME_CAP, PH_LOBBY, PH_PLAY, PH_RESULT, POSE_FINISH, POSE_IDLE, POSE_SLUMP,
  RESULT_GUARD_MS, SND_BIGCLEAR, SND_BUZZER, SND_CANCEL, SND_COMBO, SND_FLIP, SND_GO, SND_HOLD,
  SND_LOCK, SND_LOSE, SND_MOVE, SND_PERFECT, SND_READY, SND_ROTATE, SND_STREAK, SND_TICK, SND_WIN,
  TARGET_FRACTION, WIN_BAD, WIN_COOL, WIN_GREAT, WIN_PERFECT, clampSong, judgeBase, judgeColor,
  measureMs, songRoot, songStepOn,
} from "./shared";

// Per-slot scoreboard (local player, remote peers or bots).
export const P_SCORE = new StaticArray<i32>(MAX_PLAYERS);
export const P_COMBO = new StaticArray<i32>(MAX_PLAYERS);
export const P_MAX_COMBO = new StaticArray<i32>(MAX_PLAYERS);
export const P_CHAIN = new StaticArray<i32>(MAX_PLAYERS);
export const P_PERFECTS = new StaticArray<i32>(MAX_PLAYERS);
export const P_JUDGE = new StaticArray<i32>(MAX_PLAYERS);
export const P_SEQ = new StaticArray<i32>(MAX_PLAYERS);
export const P_POSE = new StaticArray<i32>(MAX_PLAYERS);
export const P_LEVEL = new StaticArray<i32>(MAX_PLAYERS);
export const P_FINISHED = new StaticArray<i32>(MAX_PLAYERS);
export const P_MEASURE = new StaticArray<i32>(MAX_PLAYERS);
export const P_SEEN = new StaticArray<i32>(MAX_PLAYERS);
export const P_ANIM = new StaticArray<f32>(MAX_PLAYERS);
export const COUNTS = new StaticArray<i32>(JUDGE_KINDS);
const NAMES = new StaticArray<u8>(MAX_PLAYERS * NAME_CAP);
const NAME_LEN = new StaticArray<i32>(MAX_PLAYERS);

let localIdx: i32 = 0;
let players: i32 = 1;
let seedValue: i32 = 1;
let phase: i32 = PH_LOBBY;
let song: i32 = 1;
let bots: i32 = 0;
let round: i32 = 0;
let songMs: f64 = 0;
let cycle: f64 = 2000;
let active: i32 = -1;
let inputPos: i32 = 0;
let wrongMs: f32 = 0;
let prevMask: i32 = 0;
let lastEighth: i32 = -1;
let botMeasure: i32 = -1;
let sendNow: bool = false;
let sendFinal: bool = false;
let resultMs: f32 = 0;

// ---- getters -------------------------------------------------------------------------------
export function getPhase(): i32 { return phase; }
export function getSong(): i32 { return song; }
export function getBots(): i32 { return bots; }
export function getRound(): i32 { return round; }
export function getSongMs(): f64 { return songMs; }
export function getCycleMs(): f64 { return cycle; }
export function getActive(): i32 { return active; }
export function getInputPos(): i32 { return inputPos; }
export function getLocal(): i32 { return localIdx; }
export function getPlayers(): i32 { return players; }
export function getWrongMs(): f32 { return wrongMs; }
export function getResultMs(): f32 { return resultMs; }
export function isSolo(): bool { return players <= 1; }
export function isHost(): bool { return localIdx == 0; }
export function slotCount(): i32 { return isSolo() ? 1 + bots : players; }
export function isBot(slot: i32): bool { return isSolo() && slot >= 1 && slot <= bots; }
export function currentMeasure(): i32 { return songMs < 0 ? -1 : <i32>Math.floor(songMs / cycle); }
export function targetMs(m: i32): f64 { return (<f64>m + TARGET_FRACTION) * cycle; }
export function songLengthMs(): f64 { return <f64>MEASURES * cycle; }

export function consumeSendNow(): bool {
  const v = sendNow;
  sendNow = false;
  return v;
}

export function consumeSendFinal(): bool {
  const v = sendFinal;
  sendFinal = false;
  return v;
}

// ---- names ---------------------------------------------------------------------------------
function setNameStr(slot: i32, value: string): void {
  let n = 0;
  for (let i = 0; i < value.length && n < NAME_CAP; i++) {
    const c = value.charCodeAt(i);
    if (c >= 0x80) continue;
    NAMES[slot * NAME_CAP + n] = <u8>c;
    n++;
  }
  NAME_LEN[slot] = n;
}

export function setName(slot: i32, ptr: usize, len: i32): void {
  if (slot < 0 || slot >= MAX_PLAYERS || len <= 0) return;
  let n = min(len, NAME_CAP);
  // Do not cut a UTF-8 sequence in half.
  while (n > 0 && n < len && (<i32>load<u8>(ptr + <usize>n) & 0xc0) == 0x80) n--;
  for (let i = 0; i < n; i++) NAMES[slot * NAME_CAP + i] = load<u8>(ptr + <usize>i);
  NAME_LEN[slot] = n;
}

export function nameLen(slot: i32): i32 { return NAME_LEN[slot]; }
export function namePtr(slot: i32): usize { return changetype<usize>(NAMES) + <usize>(slot * NAME_CAP); }

function defaultNames(): void {
  for (let i = 0; i < MAX_PLAYERS; i++) {
    NAMES[i * NAME_CAP] = 80; // 'P'
    NAMES[i * NAME_CAP + 1] = <u8>(49 + i);
    NAME_LEN[i] = 2;
  }
}

function botNames(): void {
  if (!isSolo()) return;
  setNameStr(1, "Bot Mina");
  setNameStr(2, "Bot Kenji");
  setNameStr(3, "Bot Lulu");
}

// ---- lifecycle -----------------------------------------------------------------------------
function resetSlots(): void {
  for (let i = 0; i < MAX_PLAYERS; i++) {
    P_SCORE[i] = 0;
    P_COMBO[i] = 0;
    P_MAX_COMBO[i] = 0;
    P_CHAIN[i] = 0;
    P_PERFECTS[i] = 0;
    P_JUDGE[i] = J_NONE;
    P_SEQ[i] = 0;
    P_POSE[i] = POSE_IDLE;
    P_LEVEL[i] = 0;
    P_FINISHED[i] = 0;
    P_MEASURE[i] = 0;
    P_SEEN[i] = 0;
    P_ANIM[i] = 0;
  }
  for (let j = 0; j < JUDGE_KINDS; j++) COUNTS[j] = 0;
}

export function stateInit(local: i32, count: i32, seed: i32): void {
  players = max(1, min(MAX_PLAYERS, count));
  localIdx = max(0, min(players - 1, local));
  seedValue = seed == 0 ? 1 : seed;
  phase = PH_LOBBY;
  song = 1;
  bots = isSolo() ? 2 : 0;
  round = 0;
  songMs = 0;
  cycle = measureMs(song);
  active = -1;
  inputPos = 0;
  wrongMs = 0;
  prevMask = 0;
  lastEighth = -1;
  botMeasure = -1;
  sendNow = false;
  sendFinal = false;
  resultMs = 0;
  resetSlots();
  defaultNames();
  generateChart(seedValue, round, song);
}

export function setSong(value: i32): void {
  song = clampSong(value);
  cycle = measureMs(song);
}

export function setBots(value: i32): void {
  if (!isSolo()) return;
  bots = max(0, min(MAX_BOTS, value));
}

export function toLobby(): void {
  phase = PH_LOBBY;
  active = -1;
  inputPos = 0;
}

// First measure whose sequence can still be played at time `ms`.
function firstOpen(ms: f64): i32 {
  let m = nextPlayable(0);
  while (m >= 0 && targetMs(m) + WIN_BAD < ms) m = nextPlayable(m + 1);
  return m;
}

function eighthAt(ms: f64): i32 {
  return <i32>Math.floor(ms / (cycle / 8));
}

export function startSong(newSong: i32, newRound: i32, newBots: i32, elapsed: f64): void {
  setSong(newSong);
  round = newRound & 255;
  bots = isSolo() ? max(0, min(MAX_BOTS, newBots)) : 0;
  generateChart(seedValue, round, song);
  resetSlots();
  botNames();
  phase = PH_PLAY;
  songMs = elapsed;
  inputPos = 0;
  wrongMs = 0;
  active = firstOpen(songMs);
  botMeasure = firstOpen(songMs);
  lastEighth = eighthAt(songMs);
  resultMs = 0;
  sendFinal = false;
  sendNow = true;
  for (let i = 0; i < slotCount(); i++) P_SEEN[i] = 1;
  fxReset();
}

// ---- judgement & scoring -------------------------------------------------------------------
export function judgeForOffset(dt: f64): i32 {
  const a = Math.abs(dt);
  if (a <= WIN_PERFECT) return J_PERFECT;
  if (a <= WIN_GREAT) return J_GREAT;
  if (a <= WIN_COOL) return J_COOL;
  if (a <= WIN_BAD) return J_BAD;
  return J_MISS;
}

// Points for one judgement. `chain` is the Perfect chain after this judgement.
export function scoreFor(judge: i32, level: i32, chain: i32, finish: bool): i32 {
  let points = judgeBase(judge) * (4 + min(level, MAX_LEVEL)) / 4;
  if (judge == J_PERFECT && chain > 1) points = points * (10 + min(chain - 1, MAX_CHAIN_BONUS)) / 10;
  if (finish && (judge == J_PERFECT || judge == J_GREAT)) points *= 3;
  return points;
}

function poseFor(judge: i32, m: i32, slot: i32): i32 {
  if (judge >= J_BAD) return POSE_SLUMP;
  if (m == FINISH_MEASURE) return POSE_FINISH;
  return 1 + (m * 3 + slot) % 6;
}

function applyJudge(slot: i32, judge: i32, m: i32): i32 {
  const level = measureLevel(m);
  const finish = m == FINISH_MEASURE;
  if (judge == J_PERFECT) {
    P_CHAIN[slot]++;
    P_PERFECTS[slot]++;
  } else {
    P_CHAIN[slot] = 0;
  }
  if (judge == J_PERFECT || judge == J_GREAT || judge == J_COOL) {
    P_COMBO[slot]++;
    if (P_COMBO[slot] > P_MAX_COMBO[slot]) P_MAX_COMBO[slot] = P_COMBO[slot];
  } else {
    P_COMBO[slot] = 0;
  }
  const points = scoreFor(judge, level, P_CHAIN[slot], finish);
  P_SCORE[slot] = min(MAX_SCORE, P_SCORE[slot] + points);
  P_JUDGE[slot] = judge;
  P_SEQ[slot] = (P_SEQ[slot] + 1) & 255;
  P_LEVEL[slot] = level;
  P_MEASURE[slot] = m;
  P_POSE[slot] = poseFor(judge, m, slot);
  P_ANIM[slot] = <f32>(cycle * 0.9);
  return points;
}

function localJudge(judge: i32): void {
  const m = active;
  if (m < 0) return;
  applyJudge(localIdx, judge, m);
  COUNTS[judge]++;
  const chain = P_CHAIN[localIdx];
  const finish = m == FINISH_MEASURE;
  const hitX = BAR_X + <f32>TARGET_FRACTION * BAR_W;
  if (judge == J_PERFECT) {
    playSound(SND_STREAK, 0);
    if (chain >= 2) playSound(SND_COMBO, min(chain, 18));
    fxBurst(hitX, BAR_Y, 22, judgeColor(judge), 420);
    fxBurst(640, 330, 14, 0xffffff, 300);
  } else if (judge == J_GREAT) {
    playSound(SND_ROTATE, 0);
    fxBurst(hitX, BAR_Y, 14, judgeColor(judge), 340);
  } else if (judge == J_COOL) {
    playSound(SND_HOLD, 0);
    fxBurst(hitX, BAR_Y, 8, judgeColor(judge), 260);
  } else if (judge == J_BAD) {
    playSound(SND_CANCEL, 0);
  } else {
    playSound(SND_BUZZER, 0);
  }
  if (finish && (judge == J_PERFECT || judge == J_GREAT)) {
    playSound(SND_PERFECT, 0);
    playSound(SND_BIGCLEAR, 0);
    fxBurst(640, 320, 48, 0xff3fbf, 620);
    fxBurst(640, 320, 32, 0xffe14d, 520);
  }
  fxJudge(judge, chain, P_COMBO[localIdx], finish);
  sendNow = true;
  active = nextPlayable(m + 1);
  inputPos = 0;
}

function handleArrow(dir: i32): void {
  if (active < 0) return;
  const len = measureLen(active);
  if (inputPos >= len) return;
  if (dir == expectedKey(active, inputPos)) {
    inputPos++;
    playSound(SND_MOVE, 0);
  } else {
    // A wrong key resets the whole sequence, like the arcade original.
    inputPos = 0;
    wrongMs = 260;
    playSound(SND_CANCEL, 0);
    fxShake(4);
  }
}

function handleSpace(): void {
  if (active < 0) return;
  const dt = songMs - targetMs(active);
  if (dt < -cycle * EARLY_IGNORE_FRACTION) return;
  if (dt < -WIN_BAD || inputPos < measureLen(active)) {
    localJudge(J_MISS);
    return;
  }
  localJudge(judgeForOffset(dt));
}

// Edge-triggered key handling; returns the freshly pressed bits for menu handling.
export function stateKeys(mask: i32): i32 {
  const pressed = mask & ~prevMask;
  prevMask = mask;
  if (phase != PH_PLAY || pressed == 0) return pressed;
  if (active >= 0 && songMs <= targetMs(active) + WIN_BAD) {
    for (let d = 0; d < 4; d++) if ((pressed & (1 << d)) != 0) handleArrow(d);
  }
  if ((pressed & KEY_SPACE) != 0) handleSpace();
  return pressed;
}

// ---- bots ----------------------------------------------------------------------------------
export function botJudgeFor(slot: i32, m: i32): i32 {
  const roll = <i32>(hash4(seedValue, round, slot, m) % 100);
  const skill = slot - 1;
  const level = measureLevel(m);
  const perfect = max(12, 64 - skill * 14 - level * 3);
  const great = perfect + 20;
  const cool = great + 9;
  const bad = cool + 4;
  if (roll < perfect) return J_PERFECT;
  if (roll < great) return J_GREAT;
  if (roll < cool) return J_COOL;
  if (roll < bad) return J_BAD;
  return J_MISS;
}

function botsJudge(m: i32): void {
  for (let slot = 1; slot <= bots; slot++) applyJudge(slot, botJudgeFor(slot, m), m);
}

// ---- remote peers --------------------------------------------------------------------------
export function setRemote(
  slot: i32, score: i32, combo: i32, maxCombo: i32, chain: i32, perfects: i32,
  judge: i32, pose: i32, level: i32, finished: bool, seq: i32, measure: i32,
): void {
  if (slot < 0 || slot >= MAX_PLAYERS || slot == localIdx) return;
  P_SCORE[slot] = max(0, min(MAX_SCORE, score));
  P_COMBO[slot] = combo;
  P_MAX_COMBO[slot] = max(combo, maxCombo);
  P_CHAIN[slot] = chain;
  P_PERFECTS[slot] = perfects;
  P_LEVEL[slot] = level;
  P_MEASURE[slot] = measure;
  if (finished) P_FINISHED[slot] = 1;
  P_SEEN[slot] = 1;
  if (seq != P_SEQ[slot]) {
    P_SEQ[slot] = seq;
    P_JUDGE[slot] = judge;
    P_POSE[slot] = pose;
    P_ANIM[slot] = <f32>(cycle * 0.9);
  }
}

// ---- clock, groove & end of song -----------------------------------------------------------
function playEighth(e: i32): void {
  const beat = e >> 1;
  const off = e & 1;
  const measure = beat >> 2;
  const b = beat & 3;
  if (measure == 0) {
    // Countdown bar: 3, 2, 1, GO.
    if (off == 0) {
      playSound(b < 3 ? SND_TICK : SND_GO, 0);
      fxBeat(b == 0);
    }
    return;
  }
  if (measure >= MEASURES - 1) {
    if (off == 0 && b == 0) playSound(SND_LOCK, 0);
    return;
  }
  const step = e & 7;
  if (off == 0) {
    if (b == 0 || b == 2) playSound(SND_LOCK, 0);
    else playSound(SND_FLIP, 0);
    fxBeat(b == 0);
  } else {
    playSound(SND_READY, 0);
  }
  if (songStepOn(song, step)) {
    const melody = songRoot(song, measure) + (step >= 4 ? 7 : 0) + (step & 1) * 3;
    playSound(SND_COMBO, max(0, min(18, melody)));
  }
}

function rankOfLocal(): i32 {
  let rank = 0;
  const mine = P_SCORE[localIdx];
  for (let i = 0; i < slotCount(); i++) {
    if (i == localIdx) continue;
    if (P_SCORE[i] > mine || (P_SCORE[i] == mine && i < localIdx)) rank++;
  }
  return rank;
}

function finishSong(): void {
  phase = PH_RESULT;
  active = -1;
  inputPos = 0;
  resultMs = 0;
  P_FINISHED[localIdx] = 1;
  for (let slot = 1; slot <= bots; slot++) P_FINISHED[slot] = 1;
  sendNow = true;
  sendFinal = true;
  playSound(rankOfLocal() == 0 ? SND_WIN : SND_LOSE, 0);
}

export function stateUpdate(dt: f32): void {
  for (let i = 0; i < MAX_PLAYERS; i++) P_ANIM[i] = max(<f32>0, P_ANIM[i] - dt);
  wrongMs = max(<f32>0, wrongMs - dt);
  if (phase == PH_RESULT) {
    resultMs += dt;
    return;
  }
  if (phase != PH_PLAY) return;
  songMs += <f64>dt;
  const e = eighthAt(songMs);
  if (e > lastEighth) {
    lastEighth = e;
    if (songMs >= 0) playEighth(e);
  }
  while (active >= 0 && songMs > targetMs(active) + WIN_BAD) localJudge(J_MISS);
  while (botMeasure >= 0 && songMs >= targetMs(botMeasure)) {
    botsJudge(botMeasure);
    botMeasure = nextPlayable(botMeasure + 1);
  }
  if (songMs >= songLengthMs()) finishSong();
}

export function resultReady(): bool {
  return phase == PH_RESULT && resultMs >= RESULT_GUARD_MS;
}

// ---- test hooks ----------------------------------------------------------------------------
export function debugSetTime(ms: f64): void {
  songMs = ms;
  lastEighth = eighthAt(ms);
}

export function debugSetResultMs(ms: f32): void {
  resultMs = ms;
}

export function activeLevel(): i32 {
  return active >= 0 ? CHART_LEVEL[active] : 0;
}
