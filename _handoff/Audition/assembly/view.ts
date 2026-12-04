// 1280x720 rendering: stage, dancers, beat bar, arrow sequence, HUD, lobby and result board.
import { arrowDir, arrowRev, measureLen } from "./chart";
import {
  fxPopJudge, fxPulse, fxRenderOverlay, fxRenderParticles, fxRenderStage, fxShakeX, fxShakeY,
} from "./fx";
import {
  ALIGN_CENTER, ALIGN_LEFT, ALIGN_RIGHT, FONT_BOLD, FONT_SANS, drawImageRot, fillEllipse, fillRect,
  fillRound, hostClear, setAlpha, setFont, setGlow, setOrigin, setTextAlign, setTextMaxWidth,
  strokeRound, tBytes, tChar, tDraw, tNum, tReset, tStr, text,
} from "./host";
import { hostSetSong, hostStart, hostToLobby } from "./net";
import {
  ARROW_GAP, ARROW_SIZE, ARROW_Y, BAR_H, BAR_W, BAR_X, BAR_Y, FINISH_LEVEL, FINISH_MEASURE,
  FLOOR_Y, IMG_ARROW, IMG_ARROW_HIT, IMG_ARROW_RED, J_NONE, KEY_ACTION2, KEY_DOWN, KEY_LEFT,
  KEY_RIGHT, KEY_SPACE, KEY_UP, MAX_BOTS, MAX_PLAYERS, MEASURES, PH_LOBBY, PH_PLAY, PH_RESULT,
  PLAYER_COLORS, POSE_COUNT, POSE_IDLE, SCREEN_H, SCREEN_W, SONG_COUNT, TARGET_FRACTION, WIN_BAD,
  WIN_COOL, WIN_GREAT, WIN_PERFECT, judgeColor, judgeName, songBpm, songMood, songName,
} from "./shared";
import {
  COUNTS, P_ANIM, P_CHAIN, P_COMBO, P_FINISHED, P_JUDGE, P_MAX_COMBO, P_PERFECTS, P_POSE, P_SCORE,
  P_SEEN, P_SEQ, activeLevel, currentMeasure, getActive, getBots, getCycleMs, getInputPos,
  getLocal, getPhase, getPlayers, getSong, getSongMs, getWrongMs, isBot, isHost, isSolo, nameLen,
  namePtr, resultReady, setBots, slotCount, songLengthMs,
} from "./state";

// Pose table: lean, lUpper, lLower, rUpper, rLower, lThigh, lShin, rThigh, rShin, hipDrop.
// Angles in radians from "pointing down"; positive turns toward screen right.
const POSE_STRIDE: i32 = 10;
const POSES: StaticArray<f32> = [
  0.0, -0.25, 0.2, 0.25, -0.2, -0.12, 0.0, 0.12, 0.0, 0,
  0.0, -2.6, 0.0, 2.6, 0.0, -0.2, 0.1, 0.2, -0.1, 0,
  0.15, -0.5, -1.2, 1.6, 0.0, -0.35, 0.2, 0.15, 0.0, 2,
  -0.1, -2.7, 0.0, 0.5, -1.8, -0.1, 0.0, 0.5, -0.6, 4,
  0.0, -1.3, -0.4, 1.3, 0.4, -0.9, 0.9, 0.9, -0.9, 18,
  -0.15, -1.9, 0.6, 1.0, 0.8, -0.05, 0.0, 1.2, 0.2, 0,
  0.0, -1.57, -0.6, 1.57, 0.6, -0.25, 0.0, 0.25, 0.0, 0,
  0.25, -0.1, 0.0, 0.1, 0.0, -0.2, 0.3, 0.2, -0.3, 10,
  0.0, -2.9, 0.0, 2.2, 0.6, -0.6, 0.9, 0.05, 0.0, 0,
];
// Stage x positions by draw order (local dancer first, center).
const SLOT_X: StaticArray<f32> = [640, 430, 850, 250, 1030, 1160];
const POSE_FROM = new StaticArray<i32>(MAX_PLAYERS);
const POSE_TO = new StaticArray<i32>(MAX_PLAYERS);
const POSE_T = new StaticArray<f32>(MAX_PLAYERS);
const SEEN_SEQ = new StaticArray<i32>(MAX_PLAYERS);
const ORDER = new StaticArray<i32>(MAX_PLAYERS);
const BLEND = new StaticArray<f32>(POSE_STRIDE);

let pointerX: f32 = 0;
let pointerY: f32 = 0;
let pointerDown: bool = false;
let renderCount: i32 = 0;

export function viewInit(): void {
  for (let i = 0; i < MAX_PLAYERS; i++) {
    POSE_FROM[i] = POSE_IDLE;
    POSE_TO[i] = POSE_IDLE;
    POSE_T[i] = 1;
    SEEN_SEQ[i] = 0;
  }
  pointerDown = false;
  renderCount = 0;
}

export function viewRenderCount(): i32 { return renderCount; }

// ---- menu input ----------------------------------------------------------------------------
function inRect(x: f32, y: f32, w: f32, h: f32): bool {
  return pointerX >= x && pointerX <= x + w && pointerY >= y && pointerY <= y + h;
}

function songCardX(i: i32): f32 { return 250 + <f32>i * 270; }
const CARD_Y: f32 = 220;
const CARD_W: f32 = 240;
const CARD_H: f32 = 160;
const BOT_Y: f32 = 430;
const START_X: f32 = 520;
const START_Y: f32 = 520;
const START_W: f32 = 240;
const START_H: f32 = 64;
const RES_BTN_Y: f32 = 610;

function botBtnX(n: i32): f32 { return 520 + <f32>n * 64; }

export function viewMenu(pressed: i32): void {
  const phase = getPhase();
  if (pressed == 0 || !isHost()) return;
  if (phase == PH_LOBBY) {
    const song = getSong();
    if ((pressed & KEY_LEFT) != 0) hostSetSong((song + SONG_COUNT - 1) % SONG_COUNT);
    if ((pressed & KEY_RIGHT) != 0) hostSetSong((song + 1) % SONG_COUNT);
    if ((pressed & KEY_UP) != 0) setBots(getBots() + 1);
    if ((pressed & KEY_DOWN) != 0) setBots(getBots() - 1);
    if ((pressed & KEY_SPACE) != 0) hostStart();
  } else if (phase == PH_RESULT && resultReady()) {
    if ((pressed & KEY_SPACE) != 0) hostStart();
    else if ((pressed & KEY_ACTION2) != 0) hostToLobby();
  }
}

export function viewPointer(x: f32, y: f32, buttons: i32): void {
  pointerX = x;
  pointerY = y;
  const down = (buttons & 1) != 0;
  const click = down && !pointerDown;
  pointerDown = down;
  if (!click || !isHost()) return;
  const phase = getPhase();
  if (phase == PH_LOBBY) {
    for (let i = 0; i < SONG_COUNT; i++) {
      if (inRect(songCardX(i), CARD_Y, CARD_W, CARD_H)) hostSetSong(i);
    }
    if (isSolo()) {
      for (let n = 0; n <= MAX_BOTS; n++) if (inRect(botBtnX(n), BOT_Y, 52, 44)) setBots(n);
    }
    if (inRect(START_X, START_Y, START_W, START_H)) hostStart();
  } else if (phase == PH_RESULT && resultReady()) {
    if (inRect(400, RES_BTN_Y, 220, 56)) hostStart();
    else if (inRect(660, RES_BTN_Y, 220, 56)) hostToLobby();
  }
}

// ---- animation -----------------------------------------------------------------------------
export function viewUpdate(dt: f32): void {
  for (let s = 0; s < MAX_PLAYERS; s++) {
    if (P_SEQ[s] != SEEN_SEQ[s]) {
      SEEN_SEQ[s] = P_SEQ[s];
      POSE_FROM[s] = POSE_TO[s];
      POSE_TO[s] = P_POSE[s] < POSE_COUNT ? P_POSE[s] : POSE_IDLE;
      POSE_T[s] = 0;
    } else if (P_ANIM[s] <= 0 && POSE_TO[s] != POSE_IDLE) {
      POSE_FROM[s] = POSE_TO[s];
      POSE_TO[s] = POSE_IDLE;
      POSE_T[s] = 0;
    }
    POSE_T[s] = min(<f32>1, POSE_T[s] + dt / 160);
  }
}

// ---- drawing helpers -----------------------------------------------------------------------
function tName(slot: i32): void {
  tBytes(namePtr(slot), nameLen(slot));
}

function segment(x1: f32, y1: f32, x2: f32, y2: f32, r: f32, color: i32): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Mathf.sqrt(dx * dx + dy * dy);
  const steps = max(2, <i32>(len / (r * 0.8)) + 1);
  for (let i = 0; i <= steps; i++) {
    const t = <f32>i / <f32>steps;
    fillEllipse(x1 + dx * t, y1 + dy * t, r, r, color);
  }
}

function blendPose(slot: i32, groove: f32): void {
  const from = POSE_FROM[slot] * POSE_STRIDE;
  const to = POSE_TO[slot] * POSE_STRIDE;
  const t = POSE_T[slot];
  const e = t * t * (3 - 2 * t);
  for (let i = 0; i < POSE_STRIDE; i++) BLEND[i] = POSES[from + i] + (POSES[to + i] - POSES[from + i]) * e;
  // Idle groove: sway arms and torso with the beat.
  BLEND[0] += groove * 0.08;
  BLEND[1] -= groove * 0.15;
  BLEND[3] -= groove * 0.15;
}

function drawDancer(slot: i32, cx: f32, scale: f32, bob: f32, groove: f32, highlight: bool): void {
  blendPose(slot, groove);
  const color = PLAYER_COLORS[slot % MAX_PLAYERS];
  const s = scale;
  const thigh: f32 = 42 * s;
  const shin: f32 = 42 * s;
  const torso: f32 = 62 * s;
  const upper: f32 = 32 * s;
  const lower: f32 = 30 * s;
  const lean = BLEND[0];
  const hipX = cx;
  const hipY = FLOOR_Y - thigh - shin + BLEND[9] * s + bob * s;
  const ta: f32 = <f32>3.14159265 - lean;
  const tdx = Mathf.sin(ta);
  const tdy = Mathf.cos(ta);
  const shX = hipX + tdx * (torso - 6 * s);
  const shY = hipY + tdy * (torso - 6 * s);
  const headX = hipX + tdx * (torso + 18 * s);
  const headY = hipY + tdy * (torso + 18 * s);

  // Floor shadow.
  setAlpha(0.35);
  fillEllipse(cx, FLOOR_Y + 4, 46 * s, 9 * s, 0x000000);
  setAlpha(1);
  if (highlight) setGlow(18, color);

  // Legs.
  const pants = 0x232046;
  const lkx = hipX - 8 * s + Mathf.sin(BLEND[5]) * thigh;
  const lky = hipY + Mathf.cos(BLEND[5]) * thigh;
  const lfx = lkx + Mathf.sin(BLEND[5] + BLEND[6]) * shin;
  const lfy = lky + Mathf.cos(BLEND[5] + BLEND[6]) * shin;
  const rkx = hipX + 8 * s + Mathf.sin(BLEND[7]) * thigh;
  const rky = hipY + Mathf.cos(BLEND[7]) * thigh;
  const rfx = rkx + Mathf.sin(BLEND[7] + BLEND[8]) * shin;
  const rfy = rky + Mathf.cos(BLEND[7] + BLEND[8]) * shin;
  segment(hipX - 8 * s, hipY, lkx, lky, 8 * s, pants);
  segment(lkx, lky, lfx, lfy, 7 * s, pants);
  segment(hipX + 8 * s, hipY, rkx, rky, 8 * s, pants);
  segment(rkx, rky, rfx, rfy, 7 * s, pants);
  fillEllipse(lfx - 4 * s, lfy + 2 * s, 11 * s, 5 * s, 0xf2f2f2);
  fillEllipse(rfx + 4 * s, rfy + 2 * s, 11 * s, 5 * s, 0xf2f2f2);

  // Torso.
  segment(hipX, hipY, shX, shY, 13 * s, color);

  // Arms.
  const skin = 0xffd6b3;
  const lex = shX + Mathf.sin(BLEND[1]) * upper;
  const ley = shY + Mathf.cos(BLEND[1]) * upper;
  const lhx = lex + Mathf.sin(BLEND[1] + BLEND[2]) * lower;
  const lhy = ley + Mathf.cos(BLEND[1] + BLEND[2]) * lower;
  const rex = shX + Mathf.sin(BLEND[3]) * upper;
  const rey = shY + Mathf.cos(BLEND[3]) * upper;
  const rhx = rex + Mathf.sin(BLEND[3] + BLEND[4]) * lower;
  const rhy = rey + Mathf.cos(BLEND[3] + BLEND[4]) * lower;
  segment(shX, shY, lex, ley, 6 * s, color);
  segment(lex, ley, lhx, lhy, 5 * s, skin);
  segment(shX, shY, rex, rey, 6 * s, color);
  segment(rex, rey, rhx, rhy, 5 * s, skin);
  fillEllipse(lhx, lhy, 6 * s, 6 * s, skin);
  fillEllipse(rhx, rhy, 6 * s, 6 * s, skin);

  // Head and hair.
  fillEllipse(headX, headY, 16 * s, 17 * s, skin);
  fillEllipse(headX, headY - 8 * s, 18 * s, 11 * s, 0x2a1a3a);
  fillEllipse(headX + 10 * s, headY - 10 * s, 8 * s, 6 * s, color);
  setGlow(0, 0);
}

function arrowAngle(dir: i32): f32 {
  if (dir == 1) return 3.14159265;
  if (dir == 2) return -1.5707963;
  if (dir == 3) return 1.5707963;
  return 0;
}

// ---- play screen ---------------------------------------------------------------------------
function buildOrder(): i32 {
  const n = slotCount();
  const me = getLocal();
  let k = 0;
  ORDER[k++] = me;
  for (let i = 0; i < n; i++) if (i != me) ORDER[k++] = i;
  return k;
}

function drawDancers(): void {
  const n = buildOrder();
  const songMs = getSongMs();
  const beatMs = getCycleMs() / 4;
  let beatPhase: f32 = 0;
  let parity: f32 = 1;
  if (getPhase() == PH_PLAY && songMs >= 0) {
    const beats = songMs / beatMs;
    beatPhase = <f32>(beats - Math.floor(beats));
    parity = (<i32>Math.floor(beats) & 1) == 0 ? 1 : -1;
  }
  const bob = -Mathf.abs(Mathf.sin(beatPhase * 3.14159265)) * 7;
  // Back row first, local dancer last so it is on top.
  for (let k = n - 1; k >= 0; k--) {
    const slot = ORDER[k];
    const local = k == 0;
    const x = SLOT_X[k];
    const scale: f32 = local ? 1.15 : 0.78;
    if (!local && P_SEEN[slot] == 0) setAlpha(0.4);
    drawDancer(slot, x, scale, bob, parity * Mathf.sin(beatPhase * 3.14159265), local && fxPulse() > 0.5);
    setAlpha(1);
    // Name tag.
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_BOLD);
    setTextMaxWidth(150);
    tReset();
    tName(slot);
    if (isBot(slot)) tStr(" (bot)");
    tDraw(x, FLOOR_Y + 32, local ? 18 : 14, PLAYER_COLORS[slot % MAX_PLAYERS]);
    setTextMaxWidth(0);
    // Remote / bot judgement bubble.
    if (!local && P_ANIM[slot] > 0 && P_JUDGE[slot] != J_NONE) {
      setAlpha(min(<f32>1, P_ANIM[slot] / 300));
      tReset();
      tStr(judgeName(P_JUDGE[slot]));
      tDraw(x, FLOOR_Y - 205 * scale, 18, judgeColor(P_JUDGE[slot]));
      setAlpha(1);
    }
  }
}

function drawHud(): void {
  const song = getSong();
  const me = getLocal();
  // Song panel.
  fillRound(16, 70, 300, 104, 14, 0x140b2c);
  strokeRound(16, 70, 300, 104, 14, 2, 0x5a3fa0);
  setTextAlign(ALIGN_LEFT);
  setFont(FONT_BOLD);
  text(songName(song), 32, 104, 24, 0xffffff);
  setFont(FONT_SANS);
  tReset();
  tStr("BPM ");
  tNum(songBpm(song));
  tStr(" · ");
  const level = activeLevel();
  if (level == FINISH_LEVEL) tStr("FINISH MOVE");
  else if (level > 0) { tStr("Lv"); tNum(level); }
  else tStr("—");
  tDraw(32, 132, 18, level == FINISH_LEVEL ? 0xff6fd8 : 0xbfb2ff);
  const progress = <f32>max(0.0, min(1.0, getSongMs() / songLengthMs()));
  fillRound(32, 148, 268, 10, 5, 0x2a1f4a);
  fillRound(32, 148, max(<f32>10, 268 * progress), 10, 5, 0xff4fd8);

  // Local score.
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  setGlow(12, 0xff4fd8);
  tReset();
  tNum(P_SCORE[me]);
  tDraw(640, 58, 40, 0xffffff);
  setGlow(0, 0);
  setFont(FONT_SANS);
  tReset();
  tStr("COMBO ");
  tNum(P_COMBO[me]);
  if (P_CHAIN[me] >= 2) {
    tStr("   ·   PERFECT x");
    tNum(P_CHAIN[me]);
  }
  tDraw(640, 88, 18, P_CHAIN[me] >= 2 ? 0xffe14d : 0xbfb2ff);

  // Live ranking.
  drawRanking(1040, 70, false);
}

function sortByScore(): i32 {
  const n = slotCount();
  for (let i = 0; i < n; i++) ORDER[i] = i;
  for (let i = 1; i < n; i++) {
    const v = ORDER[i];
    let j = i - 1;
    while (j >= 0 && P_SCORE[ORDER[j]] < P_SCORE[v]) {
      ORDER[j + 1] = ORDER[j];
      j--;
    }
    ORDER[j + 1] = v;
  }
  return n;
}

function drawRanking(x: f32, y: f32, big: bool): void {
  const n = sortByScore();
  const rowH: f32 = big ? 52 : 32;
  const w: f32 = big ? 760 : 224;
  fillRound(x, y, w, rowH * <f32>n + 16, 14, 0x140b2c);
  strokeRound(x, y, w, rowH * <f32>n + 16, 14, 2, 0x5a3fa0);
  const me = getLocal();
  for (let r = 0; r < n; r++) {
    const slot = ORDER[r];
    const ry = y + 8 + rowH * <f32>r;
    if (slot == me) {
      setAlpha(0.22);
      fillRound(x + 6, ry, w - 12, rowH - 4, 8, PLAYER_COLORS[slot]);
      setAlpha(1);
    }
    const base = ry + rowH * 0.66;
    const size: f32 = big ? 22 : 15;
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_LEFT);
    tReset();
    tNum(r + 1);
    tDraw(x + 14, base, size, r == 0 ? 0xffe14d : 0xbfb2ff);
    setTextMaxWidth(big ? 230 : 110);
    tReset();
    tName(slot);
    tDraw(x + (big ? 60 : 40), base, size, PLAYER_COLORS[slot]);
    setTextMaxWidth(0);
    setTextAlign(ALIGN_RIGHT);
    tReset();
    tNum(P_SCORE[slot]);
    tDraw(x + (big ? 420 : w - 14), base, size, 0xffffff);
    if (big) {
      setFont(FONT_SANS);
      tReset();
      tStr("Max combo ");
      tNum(P_MAX_COMBO[slot]);
      tDraw(x + 580, base, 18, 0xbfb2ff);
      tReset();
      if (P_FINISHED[slot] != 0) {
        tStr("Perfect ");
        tNum(P_PERFECTS[slot]);
      } else {
        tStr("đang nhảy…");
      }
      tDraw(x + w - 16, base, 18, P_FINISHED[slot] != 0 ? 0xffe14d : 0x8f86b8);
    }
  }
}

function drawSequence(): void {
  const m = getActive();
  const songMs = getSongMs();
  if (getPhase() != PH_PLAY) return;
  if (songMs < 0 || currentMeasure() == 0) {
    // Countdown.
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_BOLD);
    tReset();
    if (songMs < 0) tStr("READY");
    else {
      const beat = <i32>Math.floor(songMs / (getCycleMs() / 4));
      if (beat < 3) tNum(3 - beat);
      else tStr("GO!");
    }
    setGlow(20, 0x4fd2ff);
    tDraw(640, 230, 72, 0xffffff);
    setGlow(0, 0);
  }
  if (m < 0) {
    if (currentMeasure() >= MEASURES - 1) {
      setTextAlign(ALIGN_CENTER);
      setFont(FONT_BOLD);
      text("Hết bài!", 640, ARROW_Y + 10, 28, 0xffffff);
    }
    return;
  }
  const len = measureLen(m);
  const input = getInputPos();
  const wrong = getWrongMs();
  const shakeX: f32 = wrong > 0 ? Mathf.sin(wrong * 0.25) * 8 : 0;
  const width = <f32>(len - 1) * ARROW_GAP;
  const x0: f32 = <f32>640 - width / 2 + shakeX;
  // Panel.
  const finish = m == FINISH_MEASURE;
  fillRound(x0 - 46, ARROW_Y - 40, width + 92, 80, 18, finish ? 0x3a0f33 : 0x140b2c);
  strokeRound(x0 - 46, ARROW_Y - 40, width + 92, 80, 18, 2, wrong > 0 ? 0xff4d6d : finish ? 0xff4fd8 : 0x5a3fa0);
  for (let i = 0; i < len; i++) {
    const x = x0 + <f32>i * ARROW_GAP;
    const dir = arrowDir(m, i);
    const img = i < input ? IMG_ARROW_HIT : arrowRev(m, i) ? IMG_ARROW_RED : IMG_ARROW;
    const size = i == input ? ARROW_SIZE * 1.1 : ARROW_SIZE;
    if (i < input) setAlpha(0.75);
    drawImageRot(img, x, ARROW_Y, size, size, arrowAngle(dir));
    setAlpha(1);
  }
  setTextAlign(ALIGN_LEFT);
  setFont(FONT_BOLD);
  tReset();
  if (finish) tStr("FINISH");
  else { tStr("Lv"); tNum(activeLevel()); }
  tDraw(x0 - 40, ARROW_Y - 46, 16, finish ? 0xff6fd8 : 0xbfb2ff);
}

function zone(halfMs: f64, color: i32, alpha: f32): void {
  const cycle = getCycleMs();
  const cx = BAR_X + <f32>TARGET_FRACTION * BAR_W;
  const half = <f32>(halfMs / cycle) * BAR_W;
  setAlpha(alpha);
  fillRect(cx - half, BAR_Y + 3, half * 2, BAR_H - 6, color);
  setAlpha(1);
}

function drawBeatBar(): void {
  if (getPhase() != PH_PLAY) return;
  fillRound(BAR_X - 10, BAR_Y - 8, BAR_W + 20, BAR_H + 16, 14, 0x140b2c);
  fillRound(BAR_X, BAR_Y, BAR_W, BAR_H, 8, 0x241a44);
  const pulse = fxPulse();
  zone(WIN_BAD, 0xc08cff, 0.35);
  zone(WIN_COOL, 0x55c8ff, 0.5);
  zone(WIN_GREAT, 0x5dffb0, 0.65);
  zone(WIN_PERFECT, 0xffe14d, 0.75 + pulse * 0.25);
  for (let b = 1; b < 4; b++) fillRect(BAR_X + BAR_W * <f32>b / 4 - 1, BAR_Y + 2, 2, BAR_H - 4, 0x5a3fa0);
  const songMs = getSongMs();
  if (songMs >= 0) {
    const cycle = getCycleMs();
    const frac = <f32>((songMs - Math.floor(songMs / cycle) * cycle) / cycle);
    const x = BAR_X + frac * BAR_W;
    setGlow(14, 0xffffff);
    fillRound(x - 4, BAR_Y - 6, 8, BAR_H + 12, 4, 0xffffff);
    setGlow(0, 0);
  }
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_SANS);
  const m = getActive();
  const ready = m >= 0 && getInputPos() >= measureLen(m);
  text(ready ? "SPACE đúng vùng sáng!" : "Nhập chuỗi phím ← ↑ ↓ →", 640, BAR_Y + BAR_H + 26, 16, ready ? 0xffe14d : 0x8f86b8);
}

// ---- lobby & result ------------------------------------------------------------------------
function drawLobby(): void {
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  setGlow(24, 0xff4fd8);
  text("AUDITION RHYTHM", 640, 120, 60, 0xffffff);
  setGlow(0, 0);
  setFont(FONT_SANS);
  text(isSolo() ? "Chế độ Solo · đấu điểm với bot" : "Phòng nhảy P2P", 640, 160, 20, 0xbfb2ff);
  const song = getSong();
  for (let i = 0; i < SONG_COUNT; i++) {
    const x = songCardX(i);
    const sel = i == song;
    const hover = isHost() && inRect(x, CARD_Y, CARD_W, CARD_H);
    if (sel) setGlow(20, 0xff4fd8);
    fillRound(x, CARD_Y, CARD_W, CARD_H, 18, sel ? 0x3a1760 : hover ? 0x241446 : 0x170d30);
    strokeRound(x, CARD_Y, CARD_W, CARD_H, 18, sel ? 3 : 1.5, sel ? 0xff4fd8 : 0x5a3fa0);
    setGlow(0, 0);
    setFont(FONT_BOLD);
    text(songName(i), x + CARD_W / 2, CARD_Y + 54, 26, 0xffffff);
    tReset();
    tNum(songBpm(i));
    tStr(" BPM");
    tDraw(x + CARD_W / 2, CARD_Y + 100, 34, sel ? 0xffe14d : 0xbfb2ff);
    setFont(FONT_SANS);
    text(songMood(i), x + CARD_W / 2, CARD_Y + 134, 16, 0x8f86b8);
  }
  if (isSolo()) {
    setTextAlign(ALIGN_RIGHT);
    setFont(FONT_BOLD);
    text("Bot đối thủ", 500, BOT_Y + 30, 20, 0xbfb2ff);
    setTextAlign(ALIGN_CENTER);
    for (let n = 0; n <= MAX_BOTS; n++) {
      const x = botBtnX(n);
      const sel = n == getBots();
      fillRound(x, BOT_Y, 52, 44, 10, sel ? 0x4fd2ff : 0x170d30);
      strokeRound(x, BOT_Y, 52, 44, 10, 1.5, 0x5a3fa0);
      tReset();
      tNum(n);
      tDraw(x + 26, BOT_Y + 30, 22, sel ? 0x0b0618 : 0xffffff);
    }
  } else {
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_SANS);
    tReset();
    tNum(getPlayers());
    tStr(" người chơi trong phòng");
    tDraw(640, BOT_Y + 30, 20, 0xbfb2ff);
  }
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  if (isHost()) {
    const hover = inRect(START_X, START_Y, START_W, START_H);
    setGlow(hover ? 26 : 14, 0xff4fd8);
    fillRound(START_X, START_Y, START_W, START_H, 32, 0xff4fd8);
    setGlow(0, 0);
    text("BẮT ĐẦU", 640, START_Y + 42, 28, 0xffffff);
    setFont(FONT_SANS);
    text("← → chọn bài · ↑ ↓ số bot · Space bắt đầu", 640, START_Y + 100, 16, 0x8f86b8);
  } else {
    text("Chờ chủ phòng bắt đầu…", 640, START_Y + 42, 26, 0xffe14d);
  }
  setFont(FONT_SANS);
  text("Gõ đúng chuỗi mũi tên (mũi tên đỏ = bấm ngược), rồi Space khi vạch nhịp chạm vùng sáng", 640, 690, 16, 0x8f86b8);
}

function drawResult(): void {
  setAlpha(0.78);
  fillRect(0, 0, SCREEN_W, SCREEN_H, 0x07030f);
  setAlpha(1);
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  setGlow(20, 0xffe14d);
  text("KẾT QUẢ", 640, 96, 52, 0xffffff);
  setGlow(0, 0);
  drawRanking(260, 130, true);
  // Local judgement breakdown.
  setFont(FONT_SANS);
  setTextAlign(ALIGN_CENTER);
  tReset();
  for (let j = 1; j <= 5; j++) {
    tStr(judgeName(j));
    tChar(32);
    tNum(COUNTS[j]);
    if (j < 5) tStr("   ");
  }
  tDraw(640, 580, 18, 0xbfb2ff);
  setFont(FONT_BOLD);
  if (isHost()) {
    const ready = resultReady();
    setAlpha(ready ? 1 : 0.4);
    fillRound(400, RES_BTN_Y, 220, 56, 28, 0xff4fd8);
    text("Chơi lại (Space)", 510, RES_BTN_Y + 36, 20, 0xffffff);
    fillRound(660, RES_BTN_Y, 220, 56, 28, 0x3a1760);
    strokeRound(660, RES_BTN_Y, 220, 56, 28, 2, 0xff4fd8);
    text("Đổi bài (Shift)", 770, RES_BTN_Y + 36, 20, 0xffffff);
    setAlpha(1);
  } else {
    text("Chờ chủ phòng chọn Chơi lại…", 640, RES_BTN_Y + 36, 22, 0xffe14d);
  }
}

export function viewRender(): void {
  renderCount++;
  hostClear(0x0b0618);
  fxRenderStage();
  const phase = getPhase();
  if (phase == PH_LOBBY) {
    drawLobby();
    fxRenderParticles();
    return;
  }
  setOrigin(fxShakeX(), fxShakeY());
  drawDancers();
  setOrigin(0, 0);
  drawHud();
  drawSequence();
  drawBeatBar();
  fxRenderParticles();
  if (fxPopJudge() != J_NONE || phase == PH_PLAY) fxRenderOverlay();
  if (phase == PH_RESULT) drawResult();
}
