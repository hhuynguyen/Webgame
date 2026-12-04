// Rendering and immediate-mode UI. Reads the simulation, never writes it directly:
// every game action goes through localCommand() so all peers apply it on the same tick.
import {
  CHAPTERS, E_AIR, E_BOSS, E_HEAVY, E_LIGHT, E_MITE, E_SHARD, E_SHIELD, E_SPLITTER, K_HUB, MAX_PLAYERS,
  T_EMP, T_KINETIC, T_MORTAR, T_PLASMA, TOWER_COST, TOWER_DMG, TOWER_IV, TOWER_KIND, TOWER_MIN_RANGE,
  bossIndex, compShare, compType, interestCap, lastWave, firstWave,
} from "./data";
import { FX_BEAM, FX_BURST, FX_GOLD, FX_RING, FX_TRACE, fxCap, fxColor, fxKind, fxLife, fxMax, fxR, fxUpdate, fxX0, fxX1, fxY0, fxY1 } from "./fx";
import {
  ALIGN_CENTER, ALIGN_LEFT, ALIGN_RIGHT, FONT_BOLD, FONT_MONO, FONT_SANS, IN_ACTION, IN_ACTION2, IN_ACTION3,
  IN_ACTION4, IN_DOWN, IN_LEFT, IN_RIGHT, IN_UP, SND_CANCEL, SND_COIN, SND_DANGER, SND_GO, SND_HIT, SND_LOCK, SND_LOSE, SND_MOVE, SND_READY,
  SND_WIN, drawImage, drawImageRot, fillEllipse, fillRect, fillRound, hostClear, playSound, setAlpha, setFont, setGlow, setTextAlign,
  setOrigin, setTextMaxWidth, strokeEllipse, strokeRound, tDraw, tNum, tReset, tStr, text,
} from "./host";
import {
  CELL_FREE, CELL_PATH, COLS, ROWS, TILE, ZONE_PUBLIC, cellAt, coreX, coreY, laneStartX, laneStartY,
  laneWaypoints, laneWpX, laneWpY, zoneOwner,
} from "./map";
import { progress, tName } from "./names";
import {
  BOSS_SIZE, CORE_SIZE, CREEP_SIZE, HEAD_SIZE, IMG_BASE_0, IMG_BOSS_0, IMG_CORE_1, IMG_CORE_2, IMG_CREEP_0,
  IMG_GROUND_1, IMG_GROUND_2, IMG_HEAD_0, IMG_PAD_1, IMG_PAD_2, IMG_PATH_H_1, IMG_PATH_H_2, IMG_PATH_V_1,
  IMG_PATH_V_2, IMG_PATH_X_1, IMG_PATH_X_2,
} from "./sprites";
import {
  MODE_GAME, MODE_MENU, allJoined, chapterUnlocked, desync, elapsedMs, hostMenu, hostSelect, hostStart,
  hostSuggestNext, isHost, joined, localCommand, localIndex, mode, playerCount, selectedChapter, tickAlpha,
} from "./net";
import {
  CMD_BUILD, CMD_READY, CMD_SELL, CMD_SPEED, CMD_UPGRADE, E_CAP, PH_BUILD, PH_DEFEAT, PH_VICTORY, PH_WAVE,
  T_CAP, canBuildAt, chapter, core3, coreMax3, eAlive, eBoss, eGround, eHP, eMaxHP, eMaxSh, eMelt, ePX, ePY,
  eSh, eSlowT, eStun, eType, eX, eY, gold, kills, leaked, nextUpgradeCost, pRad, pT, pX, pY, phase,
  phaseTicks, ready, sellValue, speed, tAim, tAlive, tBranch, tCol, tFlash, tHaste, tInvested, tOwner, tRow,
  tScrap, tTier, tType, takeEvents, tick, towerIdAt, towerRange, towerSlot, wave, waveEnemiesLeft,
} from "./sim";
import { bossName, briefing, chapterSubtitle, chapterTitle, commLine, defeatLine, enemyName, towerHint, towerName, towerTypeName, victoryLine, branchHint } from "./story";

const W: f32 = 1280;
const H: f32 = 720;
const FIELD_W: f32 = 1040;
const PANEL_X: f32 = 1040;
const HUD_H: f32 = 40;
const GROUND_W: f32 = 1920;
const GROUND_H: f32 = 1080;

const C_BG: i32 = 0x070b14;
const C_PANEL: i32 = 0x0c1322;
const C_LINE: i32 = 0x1a2540;
const C_TEXT: i32 = 0xe6f1ff;
const C_DIM: i32 = 0x7f8ea3;
const C_GOLD: i32 = 0xffd54a;
const C_GOOD: i32 = 0x5dff9d;
const C_BAD: i32 = 0xff5d73;
const C_ACCENT: i32 = 0x4fc3ff;

const LANE_COLOR: StaticArray<i32> = [0x4fc3ff, 0xff6b6b, 0x7cff6b, 0xffc857];
const TOWER_COLOR: StaticArray<i32> = [0x9fb4c8, 0xff4fd8, 0x7cff6b, 0x4fc3ff];
const ENEMY_COLOR: StaticArray<i32> = [0xbfe3ff, 0xff8a3d, 0x6ad1ff, 0x9dff6b, 0xffe066, 0xc77dff, 0xe0b3ff, 0xff3b5c];
const ENEMY_RADIUS: StaticArray<f32> = [7, 12, 9, 4, 8, 11, 6, 20];
/** Last facing of each enemy sprite (radians); render-only state. */
const eFacing = new StaticArray<f32>(E_CAP);

// ---------- Input ----------
let ptrX: f32 = 0;
let ptrY: f32 = 0;
let ptrButtons: i32 = 0;
let prevButtons: i32 = 0;
let clicked: bool = false;
let rclicked: bool = false;
let keys: i32 = 0;
let prevKeys: i32 = 0;

// ---------- UI state ----------
let buildType: i32 = -1;
let selected: i32 = -1;
let bannerMs: f32 = 0;
let bannerWave: i32 = 0;
let seenWave: i32 = -1;
let seenPhase: i32 = -1;
let timeMs: f32 = 0;
let shakeMs: f32 = 0;

// ---------- Camera (world px of the view's top-left corner) ----------
const FIELD_H: f32 = H - HUD_H;
const MAP_W: f32 = <f32>COLS * TILE;
const MAP_H: f32 = <f32>ROWS * TILE;
const PAN_SPEED: f32 = 900; // px per second
const EDGE: f32 = 14; // edge-scroll band
let camX: f32 = 0;
let camY: f32 = 0;
let camPending: bool = true;
// minimap: 2 px per tile, bottom-left of the field
const MM_S: f32 = 2;
const MM_X: f32 = 8;
const MM_Y: f32 = H - <f32>ROWS * 2 - 8;
const MM_W: f32 = <f32>COLS * 2;
const MM_H: f32 = <f32>ROWS * 2;

function clampCam(): void {
  camX = max<f32>(0, min<f32>(MAP_W - FIELD_W, camX));
  camY = max<f32>(0, min<f32>(MAP_H - FIELD_H, camY));
}
/** Centres the camera on a world point (tile units). */
function lookAt(tx: f32, ty: f32): void {
  camX = tx * TILE - FIELD_W / 2;
  camY = ty * TILE - FIELD_H / 2;
  clampCam();
}
function inMinimap(): bool {
  return ptrX >= MM_X && ptrX < MM_X + MM_W && ptrY >= MM_Y && ptrY < MM_Y + MM_H;
}
function worldX(): f32 {
  return ptrX + camX;
}
function worldY(): f32 {
  return ptrY - HUD_H + camY;
}
function updateCamera(dtMs: f32): void {
  if (camPending) {
    // start at the local player's gate, a third of the way in
    const lane = min(localIndex, max(0, playerCount - 1));
    lookAt(laneStartX(lane) + 10, laneStartY(lane));
    camPending = false;
  }
  const step = PAN_SPEED * dtMs / 1000;
  let dx: f32 = 0;
  let dy: f32 = 0;
  if ((keys & IN_LEFT) != 0) dx -= step;
  if ((keys & IN_RIGHT) != 0) dx += step;
  if ((keys & IN_UP) != 0) dy -= step;
  if ((keys & IN_DOWN) != 0) dy += step;
  const onField = ptrX >= 0 && ptrX < FIELD_W && ptrY >= HUD_H && ptrY < H;
  if (onField && !inMinimap()) {
    if (ptrX < EDGE) dx -= step;
    else if (ptrX > FIELD_W - EDGE) dx += step;
    if (ptrY < HUD_H + EDGE) dy -= step;
    else if (ptrY > H - EDGE) dy += step;
  }
  if ((ptrButtons & 1) != 0 && inMinimap()) {
    lookAt((ptrX - MM_X) / MM_S, (ptrY - MM_Y) / MM_S);
    clicked = false;
  }
  camX += dx;
  camY += dy;
  clampCam();
}

export function viewPointer(x: f32, y: f32, buttons: i32): void {
  ptrX = x;
  ptrY = y;
  ptrButtons = buttons;
  clicked = (buttons & 1) != 0 && (prevButtons & 1) == 0;
  rclicked = (buttons & 2) != 0 && (prevButtons & 2) == 0;
  prevButtons = buttons;
}

export function viewInput(mask: i32): void {
  keys = mask;
}

export function viewReset(): void {
  buildType = -1;
  selected = -1;
  bannerMs = 0;
  seenWave = -1;
  seenPhase = -1;
  camPending = true;
}

function pressed(bit: i32): bool {
  return (keys & bit) != 0 && (prevKeys & bit) == 0;
}

export function viewUpdate(dtMs: f32): void {
  timeMs += dtMs;
  fxUpdate(dtMs);
  if (bannerMs > 0) bannerMs -= dtMs;
  if (shakeMs > 0) shakeMs -= dtMs;
  if (mode != MODE_GAME) {
    prevKeys = keys;
    return;
  }
  const ev = takeEvents();
  if ((ev & 2) != 0) {
    playSound(SND_DANGER, 0);
    shakeMs = 500;
  }
  if ((ev & 4) != 0) {
    playSound(SND_HIT, 1);
    shakeMs = max<f32>(shakeMs, 180);
  }
  if ((ev & 1) != 0 && phase == PH_BUILD) playSound(SND_COIN, 3);
  if (phase != seenPhase) {
    if (phase == PH_WAVE) {
      playSound(SND_GO, 0);
      if (commLine(wave).length > 0) {
        bannerMs = 7000;
        bannerWave = wave;
      }
    } else if (phase == PH_VICTORY) {
      playSound(SND_WIN, 0);
      if (isHost) hostSuggestNext();
    } else if (phase == PH_DEFEAT) {
      playSound(SND_LOSE, 0);
    }
    seenPhase = phase;
  }
  if (selected >= 0 && !tAlive[selected]) selected = -1;
  updateCamera(dtMs);
  if (phase == PH_BUILD || phase == PH_WAVE) {
    if (pressed(IN_ACTION) && phase == PH_BUILD) toggleReady();
    if (pressed(IN_ACTION2)) {
      buildType = -1;
      selected = -1;
    }
    if (selected >= 0 && tOwner[selected] == localIndex) {
      if (pressed(IN_ACTION3)) doUpgrade(1);
      if (pressed(IN_ACTION4)) doUpgrade(2);
    }
  }
  prevKeys = keys;
}

function toggleReady(): void {
  localCommand(CMD_READY, ready[localIndex] ? 0 : 1, 0, 0);
  playSound(SND_READY, 0);
}

function doUpgrade(branch: i32): void {
  if (selected < 0) return;
  const cost = nextUpgradeCost(selected, branch);
  if (cost < 0 || gold[localIndex] < cost) {
    playSound(SND_CANCEL, 0);
    return;
  }
  localCommand(CMD_UPGRADE, tCol[selected], tRow[selected], tTier[selected] == 2 ? branch : 0);
  playSound(SND_LOCK, 0);
}

// ---------- Small drawing helpers ----------
function inside(x: f32, y: f32, w: f32, h: f32): bool {
  return ptrX >= x && ptrX < x + w && ptrY >= y && ptrY < y + h;
}

/** Immediate-mode button: draws itself, returns true when clicked. */
function button(x: f32, y: f32, w: f32, h: f32, label: string, enabled: bool, accent: i32): bool {
  const hover = enabled && inside(x, y, w, h);
  fillRound(x, y, w, h, 7, hover ? 0x1d2b48 : 0x131c30);
  strokeRound(x, y, w, h, 7, 1.5, enabled ? accent : 0x2a3550);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  setTextMaxWidth(w - 10);
  text(label, x + w / 2, y + h / 2 + 5, 14, enabled ? C_TEXT : C_DIM);
  setTextMaxWidth(0);
  setTextAlign(ALIGN_LEFT);
  if (hover && clicked) {
    clicked = false;
    return true;
  }
  return false;
}

function dots(x0: f32, y0: f32, x1: f32, y1: f32, n: i32, r: f32, color: i32): void {
  for (let i = 0; i <= n; i++) {
    const t = <f32>i / <f32>n;
    fillEllipse(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, r, color);
  }
}

function bar(x: f32, y: f32, w: f32, h: f32, frac: f32, color: i32): void {
  fillRect(x, y, w, h, 0x0a0f1a);
  fillRect(x, y, w * max<f32>(0, min<f32>(1, frac)), h, color);
}

function tGold(v: i32): void {
  // thousands separator with dots (Vietnamese style)
  if (v >= 1000) {
    tNum(v / 1000);
    tStr(".");
    const r = v % 1000;
    if (r < 100) tStr("0");
    if (r < 10) tStr("0");
    tNum(r);
  } else tNum(v);
}

// ---------- Render ----------
export function viewRender(): void {
  hostClear(C_BG);
  if (mode == MODE_MENU) {
    renderMenu();
    clicked = false;
    return;
  }
  const sx: f32 = shakeMs > 0 ? (<f32>((tick * 7919) % 5) - 2) * shakeMs / 250 : 0;
  setOrigin(sx - camX, HUD_H - camY);
  renderField();
  setOrigin(0, 0);
  renderMinimap();
  renderHud();
  renderPanel();
  renderBanner();
  if (phase == PH_VICTORY || phase == PH_DEFEAT) renderEnd();
  else handleFieldInput();
  clicked = false;
}

function cellX(c: i32): f32 {
  return <f32>c * TILE;
}
function cellY(r: i32): f32 {
  return <f32>r * TILE;
}

function isPath(c: i32, r: i32): bool {
  return cellAt(c, r) == CELL_PATH;
}

function renderField(): void {
  const ch2 = chapter == 2;
  // ground: one 1920x1080 painting tiled 2x2 over the map
  const g = ch2 ? IMG_GROUND_2 : IMG_GROUND_1;
  for (let gy: f32 = 0; gy < MAP_H; gy += GROUND_H) {
    for (let gx: f32 = 0; gx < MAP_W; gx += GROUND_W) {
      if (gx + GROUND_W < camX || gx > camX + FIELD_W || gy + GROUND_H < camY || gy > camY + FIELD_H) continue;
      drawImage(g, gx, gy, GROUND_W, GROUND_H);
    }
  }
  // visible cells only
  const c0 = max(0, <i32>(camX / TILE));
  const c1 = min(COLS - 1, <i32>((camX + FIELD_W) / TILE));
  const r0 = max(0, <i32>(camY / TILE));
  const r1 = min(ROWS - 1, <i32>((camY + FIELD_H) / TILE));
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const cell = cellAt(c, r);
      if (cell == CELL_PATH) {
        const h = isPath(c - 1, r) || isPath(c + 1, r);
        const v = isPath(c, r - 1) || isPath(c, r + 1);
        const img = h && v ? (ch2 ? IMG_PATH_X_2 : IMG_PATH_X_1) : (h ? (ch2 ? IMG_PATH_H_2 : IMG_PATH_H_1) : (ch2 ? IMG_PATH_V_2 : IMG_PATH_V_1));
        drawImage(img, cellX(c), cellY(r), TILE, TILE);
        continue;
      }
      if (cell != CELL_FREE) continue;
      const owner = zoneOwner(c, r, playerCount);
      if (owner == localIndex && playerCount > 1) {
        setAlpha(0.1);
        fillRect(cellX(c) + 1, cellY(r) + 1, TILE - 2, TILE - 2, C_ACCENT);
      } else if (owner != ZONE_PUBLIC && owner != localIndex) {
        setAlpha(0.28);
        fillRect(cellX(c), cellY(r), TILE, TILE, 0x000000);
      }
      setAlpha(1);
    }
  }
  setAlpha(0.1);
  for (let c = c0; c <= c1 + 1; c++) fillRect(cellX(c), camY, 1, FIELD_H, 0xffffff);
  for (let r = r0; r <= r1 + 1; r++) fillRect(camX, cellY(r), FIELD_W, 1, 0xffffff);
  setAlpha(1);
  // lane center lines + portals
  for (let lane = 0; lane < playerCount; lane++) {
    const col = LANE_COLOR[lane];
    setAlpha(0.22);
    const n = laneWaypoints(lane);
    for (let i = 1; i < n; i++) {
      const x0 = laneWpX(lane, i - 1) * TILE;
      const y0 = laneWpY(lane, i - 1) * TILE;
      const x1 = laneWpX(lane, i) * TILE;
      const y1 = laneWpY(lane, i) * TILE;
      fillRect(min(x0, x1) - 1.5, min(y0, y1) - 1.5, Mathf.abs(x1 - x0) + 3, Mathf.abs(y1 - y0) + 3, col);
    }
    setAlpha(1);
    const px = laneStartX(lane) * TILE;
    const py = laneStartY(lane) * TILE;
    const pulse: f32 = 0.5 + 0.5 * Mathf.sin(timeMs / 300 + <f32>lane);
    setGlow(14, col);
    strokeEllipse(px, py, 18 + pulse * 4, 18 + pulse * 4, 3, col);
    setGlow(0, 0);
  }
  // core
  const cx: f32 = coreX() * TILE + 20;
  const cy: f32 = coreY() * TILE;
  const frac = <f32>core3 / <f32>max(1, coreMax3);
  const pulse: f32 = 0.5 + 0.5 * Mathf.sin(timeMs / 400);
  setGlow(18 + pulse * 12, frac > 0.35 ? (ch2 ? 0x4fe6ff : 0xffa040) : 0xff5d73);
  drawImage(ch2 ? IMG_CORE_2 : IMG_CORE_1, cx - 20 - CORE_SIZE / 2, cy - CORE_SIZE / 2, CORE_SIZE, CORE_SIZE);
  setGlow(0, 0);
  if (frac <= 0.35) {
    setAlpha(0.25 + 0.2 * pulse);
    fillEllipse(cx - 20, cy, CORE_SIZE * 0.42, CORE_SIZE * 0.42, 0xff3b5c);
    setAlpha(1);
  }
  bar(cx - 60, cy + CORE_SIZE / 2 + 6, 80, 7, frac, frac > 0.35 ? C_GOOD : C_BAD);

  // pools
  for (let p = 0; p < 64; p++) {
    if (pT[p] <= 0) continue;
    setAlpha(0.18);
    fillEllipse(pX[p] * TILE, pY[p] * TILE, pRad[p] * TILE, pRad[p] * TILE, 0x7cff6b);
    setAlpha(1);
  }

  renderTowers();
  renderEnemies();
  renderFx();
  renderPlacement();
}

function renderTowers(): void {
  for (let i = 0; i < T_CAP; i++) {
    if (!tAlive[i]) continue;
    const x = cellX(tCol[i]);
    const y = cellY(tRow[i]);
    const cx = x + 20;
    const cy = y + 20;
    const type = tType[i];
    const col = TOWER_COLOR[type];
    if (tScrap[i] > 0) setAlpha(0.45);
    drawImage(chapter == 2 ? IMG_PAD_2 : IMG_PAD_1, x, y, TILE, TILE);
    strokeRound(x + 2, y + 2, 36, 36, 6, 1.5, LANE_COLOR[tOwner[i] % 4]);
    drawImage(IMG_BASE_0 + type, x + 2, y + 2, 36, 36);
    const flash = tick - tFlash[i] < 3;
    const s = towerSlot(i);
    const hs = HEAD_SIZE[s];
    if (flash) setGlow(12, col);
    else if (TOWER_KIND[s] == K_HUB) setGlow(8, 0xffd54a);
    drawImageRot(IMG_HEAD_0 + s, cx, cy, hs, hs, tAim[i]);
    setGlow(0, 0);
    // tier pips / branch letter
    if (tTier[i] < 3) {
      for (let t = 0; t <= tTier[i]; t++) fillEllipse(x + 14 + <f32>t * 6, y + 34, 2, 2, C_TEXT);
    } else {
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_CENTER);
      text(tBranch[i] == 1 ? "A" : "B", x + 20, y + 38, 10, C_GOLD);
      setTextAlign(ALIGN_LEFT);
    }
    if (tHaste[i] > 0) fillEllipse(x + 33, y + 8, 2.5, 2.5, C_GOLD);
    setAlpha(1);
  }
}

function renderEnemies(): void {
  const a = tickAlpha();
  for (let e = 0; e < E_CAP; e++) {
    if (!eAlive[e]) continue;
    const x = (ePX[e] + (eX[e] - ePX[e]) * a) * TILE;
    const y = (ePY[e] + (eY[e] - ePY[e]) * a) * TILE;
    const type = eType[e];
    const r = ENEMY_RADIUS[type];
    const col = ENEMY_COLOR[type];
    const dx = eX[e] - ePX[e];
    const dy = eY[e] - ePY[e];
    if (dx * dx + dy * dy > 1e-6) eFacing[e] = Mathf.atan2(dy, dx);
    const face = eFacing[e];
    if (type == E_BOSS) {
      const pulse: f32 = 0.5 + 0.5 * Mathf.sin(timeMs / 200);
      setAlpha(0.35);
      fillEllipse(x + 4, y + 6, BOSS_SIZE * 0.42, BOSS_SIZE * 0.3, 0x000000);
      setAlpha(1);
      setGlow(14 + pulse * 10, col);
      drawImageRot(IMG_BOSS_0 + max(0, eBoss[e]) % 4, x, y, BOSS_SIZE, BOSS_SIZE, face);
      setGlow(0, 0);
    } else {
      const sz = CREEP_SIZE[type];
      const air = type == E_AIR && eGround[e] <= 0;
      setAlpha(0.3);
      fillEllipse(x + (air ? 4 : 1), y + (air ? 10 : 3), sz * 0.36, sz * 0.24, 0x000000);
      setAlpha(1);
      drawImageRot(IMG_CREEP_0 + type, x, y - (air ? 4 : 0), sz, sz, face);
    }
    if (eMaxSh[e] > 0 && eSh[e] > 0) {
      setAlpha(0.35 + 0.65 * eSh[e] / eMaxSh[e]);
      strokeEllipse(x, y, r + 4, r + 4, 2, 0x3da5ff);
      setAlpha(1);
    }
    if (eStun[e] > 0) strokeEllipse(x, y, r + 2, r + 2, 1.5, 0xffe08a);
    else if (eSlowT[e] > 0) fillEllipse(x + r, y - r, 2.5, 2.5, 0x4fc3ff);
    if (eMelt[e] > 0) fillEllipse(x - r, y - r, 2.5, 2.5, 0x7cff6b);
    if (eHP[e] < eMaxHP[e] && type != E_MITE) {
      const bw = r * 2 + 6;
      bar(x - bw / 2, y - r - 8, bw, 3, eHP[e] / eMaxHP[e], type == E_BOSS ? 0xff3b5c : C_GOOD);
    }
  }
}

function renderFx(): void {
  const n = fxCap();
  for (let i = 0; i < n; i++) {
    if (fxLife[i] <= 0) continue;
    const t = fxLife[i] / fxMax[i];
    const kind = fxKind[i];
    const x0 = fxX0[i] * TILE;
    const y0 = fxY0[i] * TILE;
    const x1 = fxX1[i] * TILE;
    const y1 = fxY1[i] * TILE;
    setAlpha(t);
    if (kind == FX_TRACE) {
      dots(x0, y0, x1, y1, 6, 1.6, fxColor[i]);
    } else if (kind == FX_BEAM) {
      setGlow(10, fxColor[i]);
      dots(x0, y0, x1, y1, 10, fxR[i] == 2 ? 2.5 : 2, fxColor[i]);
      setGlow(0, 0);
    } else if (kind == FX_RING) {
      const rr = fxR[i] * TILE * (1 - t * 0.6);
      strokeEllipse(x0, y0, rr, rr, 2, fxColor[i]);
    } else if (kind == FX_BURST) {
      const rr = fxR[i] * TILE * (1.4 - t);
      fillEllipse(x0, y0, rr, rr, fxColor[i]);
    } else if (kind == FX_GOLD) {
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_CENTER);
      tReset();
      tStr("+");
      tNum(<i32>fxR[i]);
      tDraw(x0, y0 - 10 - (1 - t) * 24, 13, fxColor[i]);
      setTextAlign(ALIGN_LEFT);
    }
    setAlpha(1);
  }
}

function hoverCell(): bool {
  return ptrX >= 0 && ptrX < FIELD_W && ptrY >= HUD_H && ptrY < H && !inMinimap();
}

function renderPlacement(): void {
  if (selected >= 0 && tAlive[selected]) {
    const cx = cellX(tCol[selected]) + 20;
    const cy = cellY(tRow[selected]) + 20;
    const rr = towerRange(selected) * TILE;
    setAlpha(0.12);
    fillEllipse(cx, cy, rr, rr, TOWER_COLOR[tType[selected]]);
    setAlpha(1);
    strokeEllipse(cx, cy, rr, rr, 1.5, TOWER_COLOR[tType[selected]]);
    const minR = TOWER_MIN_RANGE[towerSlot(selected)] * TILE;
    if (minR > 0) strokeEllipse(cx, cy, minR, minR, 1, C_BAD);
    strokeRound(cellX(tCol[selected]) + 2, cellY(tRow[selected]) + 2, 36, 36, 7, 2, C_TEXT);
  }
  if (buildType < 0 || !hoverCell()) return;
  const c = <i32>(worldX() / TILE);
  const r = <i32>(worldY() / TILE);
  const ok = canBuildAt(localIndex, c, r) && gold[localIndex] >= TOWER_COST[buildType * 5];
  const col = ok ? C_GOOD : C_BAD;
  setAlpha(0.3);
  fillRect(cellX(c), cellY(r), TILE, TILE, col);
  setAlpha(1);
  if (ok) {
    setAlpha(0.6);
    drawImage(IMG_BASE_0 + buildType, cellX(c) + 2, cellY(r) + 2, 36, 36);
    drawImageRot(IMG_HEAD_0 + buildType * 5, cellX(c) + 20, cellY(r) + 20, HEAD_SIZE[buildType * 5], HEAD_SIZE[buildType * 5], 0);
    setAlpha(1);
    const rr = TOWER_RANGE_T1(buildType) * TILE;
    strokeEllipse(cellX(c) + 20, cellY(r) + 20, rr, rr, 1.5, TOWER_COLOR[buildType]);
  }
}

function TOWER_RANGE_T1(type: i32): f32 {
  switch (type) {
    case T_KINETIC: return 3.0;
    case T_PLASMA: return 2.75;
    case T_MORTAR: return 5.0;
    default: return 2.5;
  }
}

function handleFieldInput(): void {
  if (rclicked) {
    buildType = -1;
    selected = -1;
    rclicked = false;
    return;
  }
  if (!clicked || !hoverCell()) return;
  clicked = false;
  const c = <i32>(worldX() / TILE);
  const r = <i32>(worldY() / TILE);
  const id = towerIdAt(c, r);
  if (buildType >= 0 && id < 0) {
    if (canBuildAt(localIndex, c, r) && gold[localIndex] >= TOWER_COST[buildType * 5]) {
      localCommand(CMD_BUILD, buildType, c, r);
      playSound(SND_LOCK, 0);
    } else {
      playSound(SND_CANCEL, 0);
    }
    return;
  }
  if (id >= 0) {
    selected = id;
    buildType = -1;
    playSound(SND_MOVE, 0);
  } else {
    selected = -1;
  }
}

// ---------- Minimap ----------
function renderMinimap(): void {
  setAlpha(0.85);
  fillRect(MM_X - 2, MM_Y - 2, MM_W + 4, MM_H + 4, 0x05080f);
  setAlpha(1);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = cellAt(c, r);
      if (cell == CELL_PATH) fillRect(MM_X + <f32>c * MM_S, MM_Y + <f32>r * MM_S, MM_S, MM_S, 0x5a6478);
      else if (cell == CELL_FREE && playerCount > 1 && zoneOwner(c, r, playerCount) == localIndex) {
        setAlpha(0.35);
        fillRect(MM_X + <f32>c * MM_S, MM_Y + <f32>r * MM_S, MM_S, MM_S, C_ACCENT);
        setAlpha(1);
      }
    }
  }
  fillRect(MM_X + (coreX() - 2) * MM_S, MM_Y + (coreY() - 2) * MM_S, 4 * MM_S, 4 * MM_S, chapter == 2 ? 0x4fe6ff : 0xffa040);
  for (let lane = 0; lane < playerCount; lane++) {
    fillEllipse(MM_X + laneStartX(lane) * MM_S, MM_Y + laneStartY(lane) * MM_S, 3, 3, LANE_COLOR[lane]);
  }
  for (let i = 0; i < T_CAP; i++) {
    if (!tAlive[i]) continue;
    fillRect(MM_X + <f32>tCol[i] * MM_S, MM_Y + <f32>tRow[i] * MM_S, MM_S, MM_S, TOWER_COLOR[tType[i]]);
  }
  for (let e = 0; e < E_CAP; e++) {
    if (!eAlive[e]) continue;
    const boss = eType[e] == E_BOSS;
    fillRect(MM_X + eX[e] * MM_S - 1, MM_Y + eY[e] * MM_S - 1, boss ? 4 : 2, boss ? 4 : 2, boss ? 0xff3b5c : 0xff8a3d);
  }
  strokeRound(MM_X + camX / TILE * MM_S, MM_Y + camY / TILE * MM_S, FIELD_W / TILE * MM_S, FIELD_H / TILE * MM_S, 1, 1.2, 0xffffff);
  strokeRound(MM_X - 2, MM_Y - 2, MM_W + 4, MM_H + 4, 3, 1, C_LINE);
}

// ---------- HUD ----------
function renderHud(): void {
  fillRect(0, 0, W, HUD_H, C_PANEL);
  fillRect(0, HUD_H - 1, W, 1, C_LINE);
  setFont(FONT_BOLD);
  tReset();
  tStr("CHƯƠNG ");
  tNum(chapter);
  tStr(" · ");
  tStr(chapterTitle(chapter));
  tDraw(14, 26, 15, C_ACCENT);

  const first = firstWave(chapter);
  const shown = phase == PH_BUILD ? wave + 1 : wave;
  setTextAlign(ALIGN_CENTER);
  tReset();
  tStr("ĐỢT ");
  tNum(shown - first + 1);
  tStr("/20");
  if (bossIndex(shown) >= 0) tStr("  ☠ BOSS");
  tDraw(480, 26, 17, bossIndex(shown) >= 0 ? C_BAD : C_TEXT);
  setFont(FONT_SANS);
  tReset();
  if (phase == PH_BUILD) {
    tStr("Xây dựng: ");
    tNum((phaseTicks + 19) / 20);
    tStr("s");
  } else if (phase == PH_WAVE) {
    tStr("Địch còn: ");
    tNum(waveEnemiesLeft());
  }
  tDraw(660, 26, 14, phase == PH_BUILD ? C_GOLD : C_DIM);
  setTextAlign(ALIGN_LEFT);

  // core HP
  const frac = <f32>core3 / <f32>max(1, coreMax3);
  setFont(FONT_BOLD);
  tReset();
  tStr("LÕI ");
  tNum((core3 + 2) / 3);
  tStr("/");
  tNum(coreMax3 / 3);
  tDraw(780, 26, 14, frac > 0.35 ? C_TEXT : C_BAD);
  bar(880, 16, 140, 10, frac, frac > 0.35 ? C_GOOD : C_BAD);

  if (desync) {
    setTextAlign(ALIGN_RIGHT);
    text("⚠ lệch đồng bộ", 1270, 26, 12, C_BAD);
    setTextAlign(ALIGN_LEFT);
  }

  // boss HP bar
  for (let e = 0; e < E_CAP; e++) {
    if (!eAlive[e] || eBoss[e] < 0) continue;
    fillRound(320, 48, 400, 26, 6, 0x1a0a12);
    bar(326, 64, 388, 6, (eHP[e] + eSh[e]) / (eMaxHP[e] + eMaxSh[e]), 0xff3b5c);
    if (eMaxSh[e] > 0) bar(326, 71, 388, 2, eSh[e] / eMaxSh[e], 0x3da5ff);
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    text(bossName(eBoss[e]), 520, 61, 12, 0xffc2cc);
    setTextAlign(ALIGN_LEFT);
    break;
  }
}

function renderBanner(): void {
  if (bannerMs <= 0) return;
  const line = commLine(bannerWave);
  if (line.length == 0) return;
  const a = min<f32>(1, bannerMs / 600);
  setAlpha(a * 0.92);
  fillRound(140, 650, 760, 44, 10, 0x0c1830);
  setAlpha(a);
  strokeRound(140, 650, 760, 44, 10, 1.5, line.charCodeAt(0) == 0x43 ? C_BAD : C_ACCENT);
  setFont(FONT_SANS);
  setTextAlign(ALIGN_CENTER);
  setTextMaxWidth(730);
  text(line, 520, 678, 15, C_TEXT);
  setTextMaxWidth(0);
  setTextAlign(ALIGN_LEFT);
  setAlpha(1);
}

// ---------- Side panel ----------
function renderPanel(): void {
  const x = PANEL_X;
  fillRect(x, HUD_H, W - x, H - HUD_H, C_PANEL);
  fillRect(x, HUD_H, 1, H - HUD_H, C_LINE);
  const me = localIndex;
  const nx = x + 14;

  setFont(FONT_SANS);
  text("VÀNG", nx, 64, 11, C_DIM);
  setFont(FONT_BOLD);
  tReset();
  tGold(gold[me]);
  tDraw(nx, 92, 26, C_GOLD);
  const nextW = phase == PH_BUILD ? wave + 1 : wave;
  const cap = interestCap(max(1, phase == PH_BUILD ? wave : wave));
  const interest = min(<i32>Mathf.floor(<f32>gold[me] * 0.1), interestCap(max(1, wave)));
  setFont(FONT_SANS);
  tReset();
  tStr("Lãi cuối đợt +");
  tNum(interest);
  tStr(" (trần ");
  tNum(cap);
  tStr(")");
  tDraw(nx, 112, 12, interest >= cap ? C_GOOD : C_DIM);

  // next wave preview
  setFont(FONT_BOLD);
  tReset();
  tStr(phase == PH_BUILD ? "ĐỢT KẾ " : "ĐỢT HIỆN TẠI ");
  tNum(nextW);
  tDraw(nx, 138, 12, C_ACCENT);
  let ly: f32 = 156;
  setFont(FONT_SANS);
  if (nextW >= 1 && nextW <= 40) {
    for (let k = 0; k < 6; k++) {
      const share = compShare(nextW, k);
      if (share <= 0) continue;
      const type = compType(k);
      fillEllipse(nx + 5, ly - 4, 4, 4, ENEMY_COLOR[type]);
      tReset();
      tStr(enemyName(type));
      tStr("  ");
      tNum(share);
      tStr("%");
      tDraw(nx + 16, ly, 12, C_TEXT);
      ly += 16;
    }
    const b = bossIndex(nextW);
    if (b >= 0) {
      fillEllipse(nx + 5, ly - 4, 4, 4, ENEMY_COLOR[E_BOSS]);
      text(bossName(b), nx + 16, ly, 12, C_BAD);
    }
  }

  // build buttons
  for (let t = 0; t < 4; t++) {
    const bx = x + 12 + <f32>(t % 2) * 112;
    const by: f32 = 258 + <f32>(t / 2) * 70;
    const cost = TOWER_COST[t * 5];
    const can = gold[me] >= cost;
    const hover = inside(bx, by, 104, 62);
    const sel = buildType == t;
    fillRound(bx, by, 104, 62, 8, sel ? 0x1f2e4f : (hover ? 0x172238 : 0x111a2c));
    strokeRound(bx, by, 104, 62, 8, sel ? 2.5 : 1.2, sel ? TOWER_COLOR[t] : 0x26324c);
    fillEllipse(bx + 16, by + 18, 7, 7, TOWER_COLOR[t]);
    setFont(FONT_BOLD);
    text(towerTypeName(t), bx + 28, by + 23, 13, C_TEXT);
    setFont(FONT_SANS);
    text(towerHint(t), bx + 8, by + 40, 10, C_DIM);
    tReset();
    tNum(cost);
    tStr(" vàng");
    tDraw(bx + 8, by + 55, 11, can ? C_GOLD : C_BAD);
    if (hover && clicked) {
      clicked = false;
      buildType = sel ? -1 : t;
      selected = -1;
      playSound(SND_MOVE, 0);
    }
  }

  renderSelection(x + 12, 404);
  renderPlayers(x + 12, 592);

  // ready + speed
  if (phase == PH_BUILD) {
    const r = ready[me];
    if (button(x + 12, 668, isHost ? 160 : 216, 38, r ? "ĐÃ SẴN SÀNG ✓" : "SẴN SÀNG (Space)", true, r ? C_GOOD : C_ACCENT)) toggleReady();
  } else {
    fillRound(x + 12, 668, isHost ? 160 : 216, 38, 7, 0x111a2c);
    setFont(FONT_SANS);
    setTextAlign(ALIGN_CENTER);
    text("Đang chiến đấu…", x + 12 + (isHost ? 80 : 108), 692, 13, C_DIM);
    setTextAlign(ALIGN_LEFT);
  }
  if (isHost) {
    if (button(x + 180, 668, 48, 38, speed == 2 ? "x2" : "x1", true, speed == 2 ? C_GOLD : C_DIM)) {
      localCommand(CMD_SPEED, speed == 2 ? 1 : 2, 0, 0);
    }
  }
}

function renderSelection(x: f32, y: f32): void {
  const w: f32 = 216;
  fillRound(x, y, w, 180, 8, 0x0f1828);
  if (selected < 0 || !tAlive[selected]) {
    setFont(FONT_SANS);
    setTextMaxWidth(w - 16);
    text("Chọn loại trụ rồi bấm ô trống", x + 8, y + 24, 12, C_DIM);
    text("trong vùng sáng của bạn.", x + 8, y + 42, 12, C_DIM);
    text("Bấm trụ để nâng cấp / bán.", x + 8, y + 66, 12, C_DIM);
    text("Chuột phải / C: bỏ chọn.", x + 8, y + 84, 12, C_DIM);
    text("Z / X: nâng cấp nhánh A / B.", x + 8, y + 102, 12, C_DIM);
    setTextMaxWidth(0);
    return;
  }
  const i = selected;
  const sl = towerSlot(i);
  setFont(FONT_BOLD);
  text(towerName(sl), x + 8, y + 22, 15, TOWER_COLOR[tType[i]]);
  setFont(FONT_SANS);
  tReset();
  tStr("Cấp ");
  if (tTier[i] < 3) tNum(tTier[i] + 1);
  else tStr(tBranch[i] == 1 ? "4A" : "4B");
  tStr(" · ");
  tName(tOwner[i]);
  tDraw(x + 8, y + 40, 11, C_DIM);
  tReset();
  const kind = TOWER_KIND[sl];
  if (kind == K_HUB) {
    tStr("Tăng tốc bắn +30% quanh trụ");
  } else {
    tStr("DPS ");
    let dps = TOWER_DMG[sl] / TOWER_IV[sl];
    if (sl == 9) dps *= 4;
    tNum(<i32>dps);
    tStr(" · Tầm ");
    tNum(<i32>(towerRange(i) * 10));
    tStr("/10 ô");
  }
  tDraw(x + 8, y + 58, 12, C_TEXT);

  const mine = tOwner[i] == localIndex;
  if (!mine) {
    text("Trụ của đồng đội", x + 8, y + 84, 12, C_DIM);
    return;
  }
  if (tScrap[i] > 0) {
    text("Đang tháo dỡ…", x + 8, y + 84, 13, C_GOLD);
    return;
  }
  const me = localIndex;
  if (tTier[i] < 2) {
    const cost = nextUpgradeCost(i, 0);
    tReset();
    tStr("↑ ");
    tStr(towerName(tType[i] * 5 + tTier[i] + 1));
    tStr(" ");
    tNum(cost);
    if (buttonT(x + 8, y + 70, w - 16, 34, gold[me] >= cost, TOWER_COLOR[tType[i]])) doUpgrade(0);
  } else if (tTier[i] == 2) {
    for (let b = 1; b <= 2; b++) {
      const cost = nextUpgradeCost(i, b);
      const bs = tType[i] * 5 + 2 + b;
      tReset();
      tStr(b == 1 ? "A: " : "B: ");
      tStr(towerName(bs));
      tStr(" ");
      tNum(cost);
      const by = y + 66 + <f32>(b - 1) * 40;
      if (buttonT(x + 8, by, w - 16, 26, gold[me] >= cost, TOWER_COLOR[tType[i]])) doUpgrade(b);
      setFont(FONT_SANS);
      text(branchHint(bs), x + 12, by + 37, 10, C_DIM);
    }
  } else {
    text("Đã đạt cấp tối đa", x + 8, y + 90, 12, C_GOOD);
  }
  tReset();
  tStr("Bán +");
  tNum(sellValue(i));
  tStr(" (đã đầu tư ");
  tNum(tInvested[i]);
  tStr(")");
  if (buttonT(x + 8, y + 146, w - 16, 26, true, C_BAD)) {
    localCommand(CMD_SELL, tCol[i], tRow[i], 0);
    playSound(SND_CANCEL, 0);
  }
}

/** Button whose label is the current text buffer. */
function buttonT(x: f32, y: f32, w: f32, h: f32, enabled: bool, accent: i32): bool {
  const hover = enabled && inside(x, y, w, h);
  fillRound(x, y, w, h, 6, hover ? 0x1d2b48 : 0x131c30);
  strokeRound(x, y, w, h, 6, 1.2, enabled ? accent : 0x2a3550);
  setFont(FONT_BOLD);
  setTextMaxWidth(w - 12);
  tDraw(x + 8, y + h / 2 + 5, 12, enabled ? C_TEXT : C_DIM);
  setTextMaxWidth(0);
  if (hover && clicked) {
    clicked = false;
    return true;
  }
  return false;
}

function renderPlayers(x: f32, y: f32): void {
  setFont(FONT_BOLD);
  text("ĐỘI PHÒNG THỦ", x, y, 11, C_DIM);
  for (let p = 0; p < playerCount; p++) {
    const py = y + 18 + <f32>p * 17;
    fillEllipse(x + 4, py - 4, 4, 4, LANE_COLOR[p]);
    setFont(FONT_SANS);
    setTextMaxWidth(110);
    tReset();
    tName(p);
    tDraw(x + 14, py, 12, p == localIndex ? C_TEXT : C_DIM);
    setTextMaxWidth(0);
    tReset();
    tGold(gold[p]);
    if (phase == PH_BUILD && ready[p]) tStr(" ✓");
    setTextAlign(ALIGN_RIGHT);
    tDraw(x + 216, py, 12, ready[p] && phase == PH_BUILD ? C_GOOD : C_GOLD);
    setTextAlign(ALIGN_LEFT);
  }
}

// ---------- End of match ----------
function renderEnd(): void {
  setAlpha(0.78);
  fillRect(0, HUD_H, FIELD_W, H - HUD_H, 0x03060c);
  setAlpha(1);
  const win = phase == PH_VICTORY;
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  setGlow(24, win ? C_GOOD : C_BAD);
  text(win ? "CHIẾN THẮNG" : "THẤT THỦ", 520, 210, 56, win ? C_GOOD : C_BAD);
  setGlow(0, 0);
  setFont(FONT_SANS);
  text(win ? victoryLine(chapter) : defeatLine(), 520, 252, 17, C_TEXT);
  if (win) text("Tiến độ đã được lưu vào tài khoản của mọi người chơi trong phòng.", 520, 278, 13, C_DIM);
  // stats
  for (let p = 0; p < playerCount; p++) {
    const y: f32 = 330 + <f32>p * 26;
    tReset();
    tName(p);
    tStr("   hạ ");
    tNum(kills[p]);
    tStr(" · lọt ");
    tNum(leaked[p]);
    tDraw(520, y, 14, LANE_COLOR[p]);
  }
  setTextAlign(ALIGN_LEFT);
  if (isHost) {
    const hasNext = win && chapter < CHAPTERS;
    if (hasNext) {
      if (button(300, 470, 200, 46, "CHƯƠNG TIẾP ▶", true, C_GOOD)) {
        hostSelect(chapter + 1);
        hostStart();
        viewReset();
      }
    } else {
      if (button(300, 470, 200, 46, "CHƠI LẠI", true, C_ACCENT)) {
        hostSelect(chapter);
        hostStart();
        viewReset();
      }
    }
    if (button(540, 470, 200, 46, "CHỌN CHƯƠNG", true, C_DIM)) {
      hostMenu();
      viewReset();
    }
  } else {
    setFont(FONT_SANS);
    setTextAlign(ALIGN_CENTER);
    text("Chờ chủ phòng chọn bước tiếp theo…", 520, 500, 15, C_DIM);
    setTextAlign(ALIGN_LEFT);
  }
}

// ---------- Menu (chapter select) ----------
function renderMenu(): void {
  // backdrop grid
  for (let i = 0; i < 33; i++) fillRect(<f32>i * 40, 0, 1, H, 0x0b1222);
  for (let i = 0; i < 19; i++) fillRect(0, <f32>i * 40, W, 1, 0x0b1222);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  setGlow(22, C_ACCENT);
  text("BASTION PROTOCOL", 640, 86, 50, C_TEXT);
  setGlow(0, 0);
  setFont(FONT_SANS);
  text("Phòng tuyến cuối cùng của nhân loại trước quân đoàn LEGION", 640, 118, 16, C_DIM);
  setTextAlign(ALIGN_LEFT);

  for (let ch = 1; ch <= CHAPTERS; ch++) {
    const x: f32 = ch == 1 ? 110 : 670;
    const y: f32 = 150;
    const unlocked = chapterUnlocked(ch);
    const sel = selectedChapter == ch;
    const hover = isHost && unlocked && inside(x, y, 500, 150);
    fillRound(x, y, 500, 150, 12, sel ? 0x13223d : (hover ? 0x101b30 : 0x0c1424));
    strokeRound(x, y, 500, 150, 12, sel ? 2.5 : 1.2, sel ? C_ACCENT : 0x26324c);
    setFont(FONT_BOLD);
    tReset();
    tStr("CHƯƠNG ");
    tNum(ch);
    tDraw(x + 24, y + 40, 14, C_ACCENT);
    text(chapterTitle(ch), x + 24, y + 78, 30, unlocked ? C_TEXT : C_DIM);
    setFont(FONT_SANS);
    text(chapterSubtitle(ch), x + 24, y + 108, 13, C_DIM);
    if (!unlocked) {
      setFont(FONT_BOLD);
      text("ĐÃ KHÓA · Chủ phòng cần thắng Chương 1", x + 24, y + 134, 13, C_BAD);
    } else if (progress[0] >= ch) {
      setFont(FONT_BOLD);
      text("✓ Chủ phòng đã hoàn thành", x + 24, y + 134, 13, C_GOOD);
    }
    if (hover && clicked) {
      clicked = false;
      hostSelect(ch);
      playSound(SND_MOVE, 0);
    }
  }

  // briefing of the selected chapter
  fillRound(110, 322, 1060, 150, 12, 0x0b1322);
  setFont(FONT_BOLD);
  text("BÁO CÁO TÌNH HUỐNG", 134, 352, 12, C_GOLD);
  setFont(FONT_SANS);
  for (let i = 0; i < 4; i++) text(briefing(selectedChapter, i), 134, 384 + <f32>i * 24, 16, C_TEXT);

  // roster
  setFont(FONT_BOLD);
  text("ĐỘI HÌNH", 110, 512, 12, C_DIM);
  for (let p = 0; p < playerCount; p++) {
    const x: f32 = 110 + <f32>p * 265;
    fillRound(x, 524, 250, 54, 10, 0x0c1424);
    fillEllipse(x + 18, 551, 6, 6, joined[p] ? LANE_COLOR[p] : 0x2a3550);
    setFont(FONT_BOLD);
    setTextMaxWidth(200);
    tReset();
    tName(p);
    if (p == 0) tStr(" (chủ phòng)");
    tDraw(x + 32, 546, 14, C_TEXT);
    setTextMaxWidth(0);
    setFont(FONT_SANS);
    tReset();
    if (!joined[p]) tStr("đang kết nối…");
    else if (progress[p] <= 0) tStr("Chưa qua chương nào");
    else {
      tStr("Đã qua chương ");
      tNum(progress[p]);
    }
    tDraw(x + 32, 566, 12, progress[p] > 0 ? C_GOOD : C_DIM);
  }

  setTextAlign(ALIGN_CENTER);
  if (isHost) {
    const ready = allJoined() || elapsedMs > 15000;
    const ok = ready && chapterUnlocked(selectedChapter);
    tReset();
    tStr("BẮT ĐẦU CHƯƠNG ");
    tNum(selectedChapter);
    setTextAlign(ALIGN_LEFT);
    if (buttonT(530, 612, 220, 50, ok, C_GOOD)) {
      hostStart();
      viewReset();
      playSound(SND_GO, 0);
    }
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_SANS);
    if (!ready) text("Đang chờ mọi người tải xong game…", 640, 690, 13, C_DIM);
    else text("Ai tham gia và thắng chương đều được lưu tiến độ. Chương sau mở khi chủ phòng đã thắng chương trước.", 640, 690, 12, C_DIM);
  } else {
    setFont(FONT_SANS);
    text("Chủ phòng đang chọn chương…", 640, 640, 17, C_DIM);
    text("Ai tham gia và thắng chương đều được lưu tiến độ.", 640, 668, 12, C_DIM);
  }
  setTextAlign(ALIGN_LEFT);
}
