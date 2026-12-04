// Host-clocked lockstep. The host (player 0) owns the tick counter: every tick it applies the
// queued commands, simulates, and broadcasts ADV(frame, commands). Other peers replay the same
// frames in order, so all simulations stay identical without sending world state.
import { CHAPTERS, MAX_PLAYERS, TICK_MS } from "./data";
import { netSendReliable, reportProgress } from "./host";
import { progress } from "./names";
import { PH_DEFEAT, PH_IDLE, PH_VICTORY, applyCommand, chapter, phase, simHash, simStart, simStop, simTick, speed, wave } from "./sim";

export const MSG_HELLO: i32 = 1;
export const MSG_WELCOME: i32 = 2;
export const MSG_START: i32 = 3;
export const MSG_ADV: i32 = 4;
export const MSG_CMD: i32 = 5;
export const MSG_MENU: i32 = 6;
export const MSG_HASH: i32 = 7;
export const MSG_SEL: i32 = 8;

export const MODE_MENU: i32 = 0;
export const MODE_GAME: i32 = 1;

export let localIndex: i32 = 0;
export let playerCount: i32 = 1;
export let isHost: bool = true;
export let mode: i32 = MODE_MENU;
export let selectedChapter: i32 = 1;
export let welcomed: bool = false;
export let desync: bool = false;
export let elapsedMs: f32 = 0;
export const joined = new StaticArray<bool>(MAX_PLAYERS);

const OUT: usize = memory.data(512);
let helloTimer: f32 = 0;
let selTimer: f32 = 0;
let acc: f32 = 0;
let frame: i32 = 0;
let reported: bool = false;
let prevPhase: i32 = PH_IDLE;

// Host command queue: p, cmd, a, b, c.
const Q_CAP: i32 = 64;
const qData = new StaticArray<i32>(Q_CAP * 5);
let qLen: i32 = 0;

// Client frame ring: commands tagged with their frame.
const R_CAP: i32 = 1024;
const rFrame = new StaticArray<i32>(R_CAP);
const rData = new StaticArray<i32>(R_CAP * 5);
let rHead: i32 = 0;
let rTail: i32 = 0;
let confirmed: i32 = 0;

// Wave checksums: host value and local value per wave (0 = unknown).
const hostHash = new StaticArray<i32>(48);
const localHash = new StaticArray<i32>(48);
const hostHashSet = new StaticArray<bool>(48);
const localHashSet = new StaticArray<bool>(48);

export function netInit(local: i32, count: i32): void {
  localIndex = local;
  playerCount = max(1, min(MAX_PLAYERS, count));
  isHost = local == 0;
  mode = MODE_MENU;
  selectedChapter = 1;
  welcomed = isHost;
  for (let p = 0; p < MAX_PLAYERS; p++) joined[p] = p == 0 || p == local;
  elapsedMs = 0;
  simStop();
}

export function allJoined(): bool {
  for (let p = 0; p < playerCount; p++) if (!joined[p]) return false;
  return true;
}

export function chapterUnlocked(ch: i32): bool {
  return ch == 1 || progress[0] >= ch - 1;
}

function send1(to: i32, type: i32): void {
  store<u8>(OUT, <u8>type);
  netSendReliable(to, OUT, 1);
}

// ---------- Commands from the local player ----------
export function localCommand(cmd: i32, a: i32, b: i32, c: i32): void {
  if (mode != MODE_GAME) return;
  if (isHost) {
    enqueue(0, cmd, a, b, c);
    return;
  }
  store<u8>(OUT, <u8>MSG_CMD);
  store<u8>(OUT + 1, <u8>cmd);
  store<u8>(OUT + 2, <u8>a);
  store<u8>(OUT + 3, <u8>b);
  store<u8>(OUT + 4, <u8>c);
  netSendReliable(0, OUT, 5);
}

function enqueue(p: i32, cmd: i32, a: i32, b: i32, c: i32): void {
  if (qLen >= Q_CAP) return;
  const o = qLen * 5;
  qData[o] = p;
  qData[o + 1] = cmd;
  qData[o + 2] = a;
  qData[o + 3] = b;
  qData[o + 4] = c;
  qLen++;
}

// ---------- Host menu actions ----------
export function hostSelect(ch: i32): void {
  if (!isHost || mode != MODE_MENU || ch < 1 || ch > CHAPTERS || !chapterUnlocked(ch)) return;
  selectedChapter = ch;
  selTimer = 0;
}

export function hostStart(): void {
  if (!isHost || !chapterUnlocked(selectedChapter)) return;
  store<u8>(OUT, <u8>MSG_START);
  store<u8>(OUT + 1, <u8>selectedChapter);
  if (playerCount > 1) netSendReliable(-1, OUT, 2);
  beginGame(selectedChapter);
}

export function hostMenu(): void {
  if (!isHost) return;
  if (playerCount > 1) send1(-1, MSG_MENU);
  mode = MODE_MENU;
  simStop();
}

/** Picks the next chapter the host may play (after a win). */
export function hostSuggestNext(): void {
  if (chapter < CHAPTERS && chapterUnlocked(chapter + 1)) selectedChapter = chapter + 1;
  else selectedChapter = chapter;
}

function beginGame(ch: i32): void {
  mode = MODE_GAME;
  selectedChapter = ch;
  simStart(playerCount, ch);
  frame = 0;
  confirmed = 0;
  rHead = 0;
  rTail = 0;
  qLen = 0;
  acc = 0;
  reported = false;
  prevPhase = phase;
  for (let i = 0; i < 48; i++) {
    hostHashSet[i] = false;
    localHashSet[i] = false;
  }
  desync = false;
}

// ---------- Incoming ----------
export function netMessage(from: i32, ptr: usize, len: i32): void {
  if (len <= 0) return;
  const type = <i32>load<u8>(ptr);
  if (isHost) {
    if (type == MSG_HELLO && from > 0 && from < playerCount) {
      joined[from] = true;
      store<u8>(OUT, <u8>MSG_WELCOME);
      netSendReliable(from, OUT, 1);
      sendSel(from);
      if (mode == MODE_GAME) {
        // A peer that reloaded cannot rejoin a running lockstep match.
      }
    } else if (type == MSG_CMD && len >= 5 && mode == MODE_GAME && from > 0 && from < playerCount) {
      enqueue(from, <i32>load<u8>(ptr + 1), <i32>load<u8>(ptr + 2), <i32>load<u8>(ptr + 3), <i32>load<u8>(ptr + 4));
    }
    return;
  }
  if (from != 0) return;
  switch (type) {
    case MSG_WELCOME:
      welcomed = true;
      break;
    case MSG_SEL:
      if (len >= 2) selectedChapter = <i32>load<u8>(ptr + 1);
      break;
    case MSG_START:
      welcomed = true;
      if (len >= 2) beginGame(<i32>load<u8>(ptr + 1));
      break;
    case MSG_MENU:
      mode = MODE_MENU;
      simStop();
      break;
    case MSG_ADV: {
      if (mode != MODE_GAME || len < 6) break;
      const f = <i32>load<u32>(ptr + 1);
      const n = <i32>load<u8>(ptr + 5);
      for (let k = 0; k < n && 6 + k * 5 + 5 <= len; k++) {
        const o = ptr + <usize>(6 + k * 5);
        if (((rTail + 1) % R_CAP) == rHead) break;
        rFrame[rTail] = f;
        const d = rTail * 5;
        rData[d] = <i32>load<u8>(o);
        rData[d + 1] = <i32>load<u8>(o + 1);
        rData[d + 2] = <i32>load<u8>(o + 2);
        rData[d + 3] = <i32>load<u8>(o + 3);
        rData[d + 4] = <i32>load<u8>(o + 4);
        rTail = (rTail + 1) % R_CAP;
      }
      if (f > confirmed) confirmed = f;
      break;
    }
    case MSG_HASH:
      if (len >= 6) {
        const w = <i32>load<u8>(ptr + 1);
        if (w >= 0 && w < 48) {
          hostHash[w] = <i32>load<u32>(ptr + 2);
          hostHashSet[w] = true;
          checkHash(w);
        }
      }
      break;
  }
}

function sendSel(to: i32): void {
  store<u8>(OUT, <u8>MSG_SEL);
  store<u8>(OUT + 1, <u8>selectedChapter);
  netSendReliable(to, OUT, 2);
}

function checkHash(w: i32): void {
  if (hostHashSet[w] && localHashSet[w] && hostHash[w] != localHash[w]) desync = true;
}

// ---------- Per frame ----------
export function netUpdate(dtMs: f32): void {
  elapsedMs += dtMs;
  if (!isHost) {
    if (!welcomed) {
      helloTimer -= dtMs;
      if (helloTimer <= 0) {
        helloTimer = 500;
        send1(0, MSG_HELLO);
      }
    }
  } else if (mode == MODE_MENU && playerCount > 1) {
    selTimer -= dtMs;
    if (selTimer <= 0) {
      selTimer = 1000;
      sendSel(-1);
    }
  }
  if (mode != MODE_GAME) return;

  const step: f32 = TICK_MS / <f32>speed;
  acc += dtMs;
  if (isHost) {
    if (phase == PH_VICTORY || phase == PH_DEFEAT) {
      acc = 0;
      return;
    }
    let budget = 6;
    while (acc >= step && budget-- > 0) {
      acc -= step;
      hostFrame();
    }
    if (acc > step * 4) acc = step;
  } else {
    const behind = confirmed - frame;
    if (behind > 8) {
      // Catch up quickly after a hitch, keeping two frames of buffer.
      let n = min(behind - 2, 20);
      while (n-- > 0) clientFrame();
      acc = 0;
    } else {
      let budget = 4;
      while (acc >= step && frame < confirmed && budget-- > 0) {
        acc -= step;
        clientFrame();
      }
      if (frame >= confirmed && acc > step) acc = step;
    }
  }
}

/** Fraction of the current tick elapsed, for render interpolation. */
export function tickAlpha(): f32 {
  const step: f32 = TICK_MS / <f32>speed;
  return min<f32>(1, acc / step);
}

function hostFrame(): void {
  frame++;
  store<u8>(OUT, <u8>MSG_ADV);
  store<u32>(OUT + 1, <u32>frame);
  const n = min(qLen, 80);
  store<u8>(OUT + 5, <u8>n);
  for (let k = 0; k < n; k++) {
    const o = k * 5;
    const dst = OUT + <usize>(6 + k * 5);
    for (let j = 0; j < 5; j++) store<u8>(dst + <usize>j, <u8>qData[o + j]);
    applyCommand(qData[o], qData[o + 1], qData[o + 2], qData[o + 3], qData[o + 4]);
  }
  qLen = 0;
  simTick();
  if (playerCount > 1) netSendReliable(-1, OUT, 6 + n * 5);
  afterTick();
}

function clientFrame(): void {
  frame++;
  while (rHead != rTail && rFrame[rHead] <= frame) {
    if (rFrame[rHead] == frame) {
      const d = rHead * 5;
      applyCommand(rData[d], rData[d + 1], rData[d + 2], rData[d + 3], rData[d + 4]);
    }
    rHead = (rHead + 1) % R_CAP;
  }
  simTick();
  afterTick();
}

function afterTick(): void {
  if (phase != prevPhase) {
    // Wave just ended (BUILD after WAVE, or VICTORY): record the checksum.
    if ((prevPhase == 2 && phase != 2) && wave < 48) {
      localHash[wave] = simHash();
      localHashSet[wave] = true;
      if (isHost && playerCount > 1) {
        store<u8>(OUT, <u8>MSG_HASH);
        store<u8>(OUT + 1, <u8>wave);
        store<u32>(OUT + 2, <u32>localHash[wave]);
        netSendReliable(-1, OUT, 6);
      }
      checkHash(wave);
    }
    if (phase == PH_VICTORY && !reported) {
      reported = true;
      if (isHost) reportProgress(chapter);
      for (let p = 0; p < playerCount; p++) progress[p] = max(progress[p], chapter);
    }
    prevPhase = phase;
  }
  if (phase == PH_DEFEAT) reported = true;
}
