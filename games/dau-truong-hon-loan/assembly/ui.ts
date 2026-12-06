// Screens, HUD, menus and local input routing (keyboard bitmask + pointer).
import {
  fillRect, fillRound, strokeRound, fillEllipse, strokeEllipse, setAlpha, setGlow, setTextAlign, setFont,
  setTextMaxWidth, tReset, tStr, tNum, tTime, tDraw, text, playSound, ALIGN_LEFT, ALIGN_CENTER, ALIGN_RIGHT,
  FONT_BOLD, FONT_SANS, FONT_MONO, SND_MOVE, SND_LOCK, SND_CANCEL, SND_DANGER,
} from "./host";
import {
  N_HEROES, TEAM_SIZE, HUD_Y, WORLD_W, PH_LOBBY, PH_COUNTDOWN, PH_PLAY, PH_OVER, IN_UP, IN_DOWN, IN_LEFT,
  IN_RIGHT, IN_A1, IN_A2, IN_A3, IN_A4, TEAMMODE_COOP, AUG_PICKS, slotTeam,
} from "./shared";
import {
  HERO_COLOR, HERO_NAME, HERO_ROLE, HERO_BLURB, ABILITY_NAME, AUG_NAME, AUG_DESC1, AUG_DESC2, AUG_RARITY,
  RARITY_COLOR, RARITY_NAME, PICK_RARITY,
} from "./data";
import * as V from "./vstate";
import {
  isHost, localSeat, localPick, localAug, hostStart, hostRematch, hostCycleDifficulty, hostToggleTeamMode,
  setLocalInput, TEAM_COLOR,
} from "./net";
import { camX } from "./render";
import { tSeatName } from "./names";

let keys: i32 = 0;
let prevKeys: i32 = 0;
let edge: i32 = 0;
let px: f32 = -100;
let py: f32 = -100;
let pDown: bool = false;
let pPrev: bool = false;
let click: bool = false;
let mouseActive: f32 = 0;
let lastPX: f32 = -100;
let lastPY: f32 = -100;
let presses: i32 = 0;
let lobbyCursor: i32 = 0;
let augCursor: i32 = 1;
export let exitRequested: bool = false;
let clock: f32 = 0;
let dangerT: f32 = 0;

const MINI_TOWER_X: StaticArray<f32> = [1150, 640, 2050, 2560];
const DIFF_NAME: StaticArray<string> = ["Dễ", "Thường", "Khó"];
const KEY_NAME: StaticArray<string> = ["Space", "Shift", "Z", "X"];

export function uiReset(): void {
  keys = 0;
  prevKeys = 0;
  presses = 0;
  lobbyCursor = 0;
  augCursor = 1;
  exitRequested = false;
}

export function uiInput(mask: i32): void {
  keys = mask & 255;
}

export function uiPointer(x: f32, y: f32, buttons: i32): void {
  px = x;
  py = y;
  pDown = (buttons & 1) != 0;
  if (Mathf.abs(x - lastPX) + Mathf.abs(y - lastPY) > 2) mouseActive = 4000;
  lastPX = x;
  lastPY = y;
}

function inRect(x: f32, y: f32, w: f32, h: f32): bool {
  return px >= x && px <= x + w && py >= y && py <= y + h;
}
function clicked(x: f32, y: f32, w: f32, h: f32): bool {
  return click && inRect(x, y, w, h);
}

// ---------- Layout constants ----------
const CARD_X0: f32 = 40;
const CARD_Y0: f32 = 112;
const CARD_W: f32 = 200;
const CARD_H: f32 = 132;
const CARD_GAP: f32 = 14;
function cardX(i: i32): f32 {
  return CARD_X0 + <f32>(i % 4) * (CARD_W + CARD_GAP);
}
function cardY(i: i32): f32 {
  return CARD_Y0 + <f32>(i / 4) * (CARD_H + CARD_GAP);
}
const BTN_DIFF_X: f32 = 920;
const BTN_DIFF_Y: f32 = 470;
const BTN_MODE_Y: f32 = 512;
const BTN_START_Y: f32 = 560;
const BTN_W: f32 = 320;
const BTN_H: f32 = 36;
const EXIT_X: f32 = 1180;
const EXIT_Y: f32 = 16;
const EXIT_W: f32 = 84;
const EXIT_H: f32 = 30;
const OFFER_CX: StaticArray<f32> = [310, 640, 970];
const OFFER_W: f32 = 290;
const OFFER_Y: f32 = 190;
const OFFER_H: f32 = 250;
const REROLL_X: f32 = 540;
const REROLL_Y: f32 = 466;
const REROLL_W: f32 = 200;
const REROLL_H: f32 = 40;
const ABIL_X: f32 = 470;
const ABIL_Y: f32 = 630;
const ABIL_S: f32 = 56;
const OVER_BTN_Y: f32 = 640;

/** Per-frame input routing. */
export function uiUpdate(dt: f32): void {
  clock += dt;
  edge = keys & ~prevKeys;
  prevKeys = keys;
  click = pDown && !pPrev;
  pPrev = pDown;
  if (mouseActive > 0) mouseActive -= dt;
  if (dangerT > 0) dangerT -= dt;
  V.tickFeed(dt);

  if (clicked(EXIT_X, EXIT_Y, EXIT_W, EXIT_H) && V.metaPhase != PH_PLAY && V.metaPhase != PH_COUNTDOWN) {
    exitRequested = true;
    playSound(SND_CANCEL, 0, 100);
  }

  let gameMask = 0;
  const phase = V.metaPhase;
  if (!V.gotMeta) {
    // waiting for seat 0
  } else if (phase == PH_LOBBY) {
    lobbyInput();
  } else if (phase == PH_OVER) {
    if (isHost && ((edge & IN_A1) != 0 || clicked(470, OVER_BTN_Y, 160, 44))) {
      hostRematch();
      playSound(SND_LOCK, 0, 100);
    }
    if ((edge & IN_A4) != 0 || clicked(650, OVER_BTN_Y, 160, 44)) exitRequested = true;
  } else if (V.offerOpen) {
    offerInput();
  } else {
    gameMask = keys;
    for (let s = 0; s < 4; s++) {
      let pressed = (edge & (IN_A1 << s)) != 0;
      if (clicked(ABIL_X + <f32>s * (ABIL_S + 8), ABIL_Y, ABIL_S, ABIL_S)) pressed = true;
      if (pressed) presses = (presses & ~(3 << (s * 2))) | ((((presses >> (s * 2)) & 3) + 1 & 3) << (s * 2));
    }
    const me = V.mySlot;
    if (me >= 0 && (V.vhFlags[me] & 1) != 0 && V.vhHp[me] < V.vhMaxHp[me] * 0.25 && dangerT <= 0) {
      playSound(SND_DANGER, 0, 3000);
      dangerT = 3000;
    }
  }
  const aimValid = mouseActive > 0 && py >= 0 && py < HUD_Y ? 1 : 0;
  setLocalInput(gameMask, presses, aimValid, camX + px, py);
}

function lobbyInput(): void {
  let moved = false;
  if ((edge & IN_LEFT) != 0) {
    lobbyCursor = (lobbyCursor + 7) % 8;
    moved = true;
  }
  if ((edge & IN_RIGHT) != 0) {
    lobbyCursor = (lobbyCursor + 1) % 8;
    moved = true;
  }
  if ((edge & (IN_UP | IN_DOWN)) != 0) {
    lobbyCursor = (lobbyCursor + 4) % 8;
    moved = true;
  }
  if (moved) playSound(SND_MOVE, 0, 60);
  for (let i = 0; i < 8; i++) {
    if (clicked(cardX(i), cardY(i), CARD_W, CARD_H)) {
      lobbyCursor = i;
      localPick(i);
      playSound(SND_LOCK, 0, 100);
    }
  }
  if ((edge & IN_A1) != 0) {
    localPick(lobbyCursor);
    playSound(SND_LOCK, 0, 100);
  }
  if (isHost) {
    if ((edge & IN_A3) != 0 || clicked(BTN_DIFF_X, BTN_DIFF_Y, BTN_W, BTN_H)) hostCycleDifficulty();
    if ((edge & IN_A2) != 0 || clicked(BTN_DIFF_X, BTN_MODE_Y, BTN_W, BTN_H)) hostToggleTeamMode();
    if ((edge & IN_A4) != 0 || clicked(BTN_DIFF_X, BTN_START_Y, BTN_W, 48)) hostStart();
  }
}

function offerInput(): void {
  if ((edge & IN_LEFT) != 0) {
    augCursor = (augCursor + 2) % 3;
    playSound(SND_MOVE, 0, 60);
  }
  if ((edge & IN_RIGHT) != 0) {
    augCursor = (augCursor + 1) % 3;
    playSound(SND_MOVE, 0, 60);
  }
  for (let k = 0; k < 3; k++) {
    if (inRect(OFFER_CX[k] - OFFER_W * 0.5, OFFER_Y, OFFER_W, OFFER_H)) {
      if (mouseActive > 0) augCursor = k;
      if (click) {
        localAug(k);
        playSound(SND_LOCK, 0, 100);
        return;
      }
    }
  }
  if ((edge & IN_A1) != 0) {
    localAug(augCursor);
    playSound(SND_LOCK, 0, 100);
  } else if ((edge & IN_A2) != 0 || clicked(REROLL_X, REROLL_Y, REROLL_W, REROLL_H)) {
    if (V.rerolls > 0) localAug(3);
    else playSound(SND_CANCEL, 0, 100);
  }
}

// ---------- Rendering ----------
function button(x: f32, y: f32, w: f32, h: f32, label: string, enabled: bool, accent: i32): void {
  const hover = enabled && inRect(x, y, w, h);
  const pressed = hover && pDown;
  const base = enabled ? (pressed ? 0x2a2f52 : (hover ? 0x3b4378 : 0x272b48)) : 0x1c1e2c;
  fillRound(x, y + (pressed ? <f32>2 : <f32>0), w, h, 8, base);
  strokeRound(x, y + (pressed ? <f32>2 : <f32>0), w, h, 8, 2, enabled ? accent : 0x3a3d52);
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  text(label, x + w * 0.5, y + h * 0.5 + 6 + (pressed ? <f32>2 : <f32>0), 16, enabled ? 0xffffff : 0x777a90);
}

function exitButton(): void {
  button(EXIT_X, EXIT_Y, EXIT_W, EXIT_H, "Thoát", true, 0xff6a6a);
}

function title(): void {
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  setGlow(18, 0xff7a3a);
  text("ĐẤU TRƯỜNG HỖN LOẠN", 640, 60, 38, 0xffe3b0);
  setGlow(0, 0);
  setFont(FONT_SANS);
  text("Đấu trường một đường 5v5 · nhặt Lõi để mạnh lên mỗi trận", 640, 88, 15, 0xa9b0d0);
}

/** Draws every screen-space element for the current phase. */
export function uiRender(): void {
  if (!V.gotMeta) {
    fillRect(0, 0, 1280, 720, 0x090b18);
    title();
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_SANS);
    const dots = (<i32>(clock / 400)) % 4;
    tReset();
    tStr("Đang kết nối tới chủ phòng");
    for (let i = 0; i < dots; i++) tStr(".");
    tDraw(640, 380, 20, 0xffffff);
    exitButton();
    return;
  }
  const phase = V.metaPhase;
  if (phase == PH_LOBBY) {
    renderLobby();
    return;
  }
  renderHud();
  if (phase == PH_OVER) {
    renderOver();
    return;
  }
  if (V.vPhase == PH_COUNTDOWN) {
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_BOLD);
    setGlow(24, 0xffb050);
    tReset();
    tNum(<i32>Mathf.ceil(V.vClock));
    tDraw(640, 330, 110, 0xffffff);
    setGlow(0, 0);
    setFont(FONT_SANS);
    text("Chuẩn bị! Lính xuất hiện ngay sau khi bắt đầu.", 640, 380, 18, 0xdde3ff);
  }
  if (V.offerOpen) renderOffer();
}

function renderLobby(): void {
  fillRect(0, 0, 1280, 720, 0x0a0c1c);
  setAlpha(0.15);
  fillEllipse(640, 360, 700, 300, 0x3a2a6a);
  setAlpha(1);
  title();
  const me = V.mySlot;
  const myPick = me >= 0 ? V.heroOfSlot[me] : -1;
  for (let i = 0; i < 8; i++) {
    const x = cardX(i);
    const y = cardY(i);
    const sel = i == lobbyCursor;
    const hover = inRect(x, y, CARD_W, CARD_H);
    fillRound(x, y, CARD_W, CARD_H, 12, hover ? 0x262a4a : 0x1a1d34);
    strokeRound(x, y, CARD_W, CARD_H, 12, sel ? <f32>3 : <f32>1.5, sel ? 0xffd36a : (i == myPick ? 0x6dff8a : 0x34385a));
    setGlow(14, HERO_COLOR[i]);
    fillEllipse(x + 46, y + 56, 30, 30, HERO_COLOR[i]);
    setGlow(0, 0);
    fillEllipse(x + 46, y + 64, 18, 14, darkenUi(HERO_COLOR[i]));
    fillEllipse(x + 60, y + 50, 5, 5, 0xffffff);
    setTextAlign(ALIGN_LEFT);
    setFont(FONT_BOLD);
    setTextMaxWidth(118);
    text(HERO_NAME[i], x + 84, y + 44, 15, 0xffffff);
    setTextMaxWidth(0);
    setFont(FONT_SANS);
    text(HERO_ROLE[i], x + 84, y + 66, 13, 0xa9b0d0);
    if (i == myPick) {
      fillRound(x + 12, y + 98, 110, 22, 6, 0x1f5a34);
      setTextAlign(ALIGN_CENTER);
      setFont(FONT_BOLD);
      text("Đã chọn", x + 67, y + 114, 13, 0xb8ffc8);
    }
  }
  // details of the cursor hero
  const h = lobbyCursor;
  fillRound(40, 410, 842, 200, 12, 0x141729);
  setTextAlign(ALIGN_LEFT);
  setFont(FONT_BOLD);
  tReset();
  tStr(HERO_NAME[h]);
  tStr(" · ");
  tStr(HERO_ROLE[h]);
  tDraw(60, 442, 22, HERO_COLOR[h]);
  setFont(FONT_SANS);
  text(HERO_BLURB[h], 60, 470, 15, 0xdde3ff);
  for (let s = 0; s < 4; s++) {
    const x: f32 = <f32>60 + <f32>(s % 2) * <f32>400;
    const y: f32 = <f32>510 + <f32>(s / 2) * <f32>40;
    fillRound(x, y - 20, 70, 28, 6, s == 3 ? 0x5a3a7a : 0x2c3150);
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_BOLD);
    text(KEY_NAME[s], x + 35, y - 1, 14, 0xffffff);
    setTextAlign(ALIGN_LEFT);
    setFont(FONT_SANS);
    text(ABILITY_NAME[h * 4 + s], x + 82, y - 1, 16, 0xffffff);
  }
  // players panel
  fillRound(905, 104, 340, 350, 12, 0x141729);
  setTextAlign(ALIGN_LEFT);
  for (let team = 0; team < 2; team++) {
    const y0: f32 = <f32>130 + <f32>team * <f32>165;
    setFont(FONT_BOLD);
    text(team == 0 ? "Đội Xanh" : "Đội Đỏ", 922, y0, 16, TEAM_COLOR[team]);
    for (let k = 0; k < TEAM_SIZE; k++) {
      const sl = team * TEAM_SIZE + k;
      const y: f32 = y0 + <f32>24 + <f32>k * <f32>26;
      const seat = V.seatOfSlot[sl];
      setFont(FONT_SANS);
      tReset();
      if (seat >= 0) {
        tSeatName(seat);
        if (seat == localSeat) tStr(" (bạn)");
        if (seat != 0 && (V.connMask & (1 << seat)) == 0) tStr(" · chưa kết nối");
      } else tStr("Bot");
      setTextMaxWidth(190);
      tDraw(922, y, 14, seat >= 0 ? 0xffffff : 0x8088a8);
      setTextMaxWidth(0);
      const ty = V.heroOfSlot[sl];
      setTextAlign(ALIGN_RIGHT);
      tReset();
      if (ty >= 0) tStr(HERO_NAME[ty]);
      else tStr(seat >= 0 ? "Ngẫu nhiên" : "Tự chọn");
      tDraw(1230, y, 13, ty >= 0 ? HERO_COLOR[ty] : 0x8088a8);
      setTextAlign(ALIGN_LEFT);
    }
  }
  // settings
  tReset();
  tStr("Độ khó Bot: ");
  tStr(DIFF_NAME[V.metaDifficulty]);
  if (isHost) tStr("  (Z)");
  buttonT(BTN_DIFF_X, BTN_DIFF_Y, BTN_W, BTN_H, isHost, 0xffc94a);
  tReset();
  tStr("Chế độ: ");
  tStr(V.metaTeamMode == TEAMMODE_COOP ? "Hợp sức đánh Bot" : "Chia hai đội");
  if (isHost) tStr("  (Shift)");
  buttonT(BTN_DIFF_X, BTN_MODE_Y, BTN_W, BTN_H, isHost, 0x7fd8ff);
  if (isHost) button(BTN_DIFF_X, BTN_START_Y, BTN_W, 48, "BẮT ĐẦU (X)", true, 0x6dff8a);
  else {
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_SANS);
    text("Chờ chủ phòng bắt đầu...", BTN_DIFF_X + BTN_W * 0.5, BTN_START_Y + 30, 16, 0xa9b0d0);
  }
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_SANS);
  text("← → ↑ ↓ chọn tướng · Space / bấm thẻ để xác nhận · Ghế trống do Bot chơi", 640, 650, 15, 0x9aa2c8);
  text("Trong trận: WASD di chuyển, tự động đánh thường · Space / Shift / Z / X tung kỹ năng · chuột để ngắm", 640, 676, 14, 0x7d85ab);
  exitButton();
}

/** Button whose label is the current text builder contents. */
function buttonT(x: f32, y: f32, w: f32, h: f32, enabled: bool, accent: i32): void {
  const hover = enabled && inRect(x, y, w, h);
  fillRound(x, y, w, h, 8, hover ? 0x3b4378 : 0x272b48);
  strokeRound(x, y, w, h, 8, 2, enabled ? accent : 0x3a3d52);
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  tDraw(x + w * 0.5, y + h * 0.5 + 6, 15, 0xffffff);
}

function darkenUi(c: i32): i32 {
  return ((((c >> 16) & 255) * 6 / 10) << 16) | ((((c >> 8) & 255) * 6 / 10) << 8) | ((c & 255) * 6 / 10);
}

function renderHud(): void {
  const me = V.mySlot;
  // top bar
  fillRound(470, 8, 340, 44, 12, 0x101326);
  strokeRound(470, 8, 340, 44, 12, 1.5, 0x2f3456);
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  tReset();
  tNum(V.vKills[0]);
  tDraw(540, 40, 26, TEAM_COLOR[0]);
  tReset();
  tNum(V.vKills[1]);
  tDraw(740, 40, 26, TEAM_COLOR[1]);
  setFont(FONT_MONO);
  tReset();
  tTime(V.vPhase == PH_COUNTDOWN ? 0 : <i32>V.vClock);
  tDraw(640, 38, 20, 0xffffff);
  // kill feed
  setTextAlign(ALIGN_RIGHT);
  setFont(FONT_SANS);
  for (let i = 0; i < V.FEED_N; i++) {
    if (V.feedT[i] <= 0) continue;
    const a = V.feedT[i] < 800 ? V.feedT[i] / <f32>800 : <f32>1;
    setAlpha(a);
    const y: f32 = <f32>80 + <f32>i * <f32>24;
    fillRound(930, y - 17, 340, 22, 6, 0x101326);
    const k = V.feedKiller[i];
    const v = V.feedVictim[i];
    tReset();
    if (k >= 0) tHeroLabel(k);
    else tStr("Trụ / Lính");
    tStr("  hạ gục  ");
    tHeroLabel(v);
    const col = k >= 0 ? TEAM_COLOR[slotTeam(k)] : TEAM_COLOR[1 - slotTeam(v)];
    tDraw(1262, y, 14, col);
  }
  setAlpha(1);
  if (V.vPhase == PH_PLAY && V.vClock < 25) {
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_SANS);
    setAlpha(V.vClock > 20 ? (<f32>25 - V.vClock) / 5 : <f32>1);
    text("WASD di chuyển · tự đánh thường · Space/Shift/Z/X kỹ năng · chuột để ngắm · nhặt Lõi khi lên cấp 1, 5, 9, 13", 640, 76, 14, 0xdde3ff);
    setAlpha(1);
  }
  // bottom panel
  fillRect(0, HUD_Y, 1280, 100, 0x0d0f1e);
  fillRect(0, HUD_Y, 1280, 2, 0x2f3456);
  if (me >= 0) renderMyPanel(me);
  renderMinimap();
}

function tHeroLabel(slot: i32): void {
  const ty = V.heroOfSlot[slot];
  tStr(ty >= 0 ? HERO_NAME[ty] : "?");
  const seat = V.seatOfSlot[slot];
  if (seat >= 0) {
    tStr(" (");
    tSeatName(seat);
    tStr(")");
  }
}

function renderMyPanel(me: i32): void {
  const ty = V.heroOfSlot[me] < 0 ? 0 : V.heroOfSlot[me];
  const alive = (V.vhFlags[me] & 1) != 0;
  setGlow(16, HERO_COLOR[ty]);
  fillEllipse(56, 670, 36, 36, HERO_COLOR[ty]);
  setGlow(0, 0);
  fillEllipse(56, 680, 22, 16, darkenUi(HERO_COLOR[ty]));
  fillRound(76, 690, 26, 22, 6, 0x111122);
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  tReset();
  tNum(V.vhLevel[me]);
  tDraw(89, 706, 14, 0xffe08a);
  setTextAlign(ALIGN_LEFT);
  text(HERO_NAME[ty], 112, 644, 16, HERO_COLOR[ty]);
  // hp
  const maxHp = V.vhMaxHp[me] > 0 ? V.vhMaxHp[me] : <f32>1;
  fillRound(112, 654, 330, 20, 5, 0x000000);
  const r = V.vhHp[me] / maxHp;
  fillRound(114, 656, 326 * (r < 0 ? <f32>0 : r), 16, 4, 0x3fbf5f);
  if (V.vhShield[me] > 0) {
    const sr = V.vhShield[me] / maxHp;
    setAlpha(0.85);
    fillRect(114 + 326 * r, 656, 326 * (sr > 1 - r ? <f32>1 - r : sr), 16, 0xe8f4ff);
    setAlpha(1);
  }
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_MONO);
  tReset();
  tNum(<i32>V.vhHp[me]);
  tStr(" / ");
  tNum(<i32>maxHp);
  tDraw(277, 669, 13, 0xffffff);
  // xp
  fillRect(112, 680, 330, 6, 0x000000);
  fillRect(113, 681, 328 * V.vhXp[me], 4, 0xb48aff);
  // augment slots
  for (let k = 0; k < AUG_PICKS; k++) {
    const a = V.augs[me * AUG_PICKS + k];
    const x: f32 = <f32>112 + <f32>k * <f32>83;
    const y: f32 = 693;
    if (a < 0) {
      strokeRound(x, y, 78, 22, 5, 1, 0x33385a);
      continue;
    }
    fillRound(x, y, 78, 22, 5, 0x1a1d34);
    strokeRound(x, y, 78, 22, 5, 1.5, RARITY_COLOR[AUG_RARITY[a]]);
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_SANS);
    setTextMaxWidth(72);
    text(AUG_NAME[a], x + 39, y + 15, 11, RARITY_COLOR[AUG_RARITY[a]]);
    setTextMaxWidth(0);
  }
  // abilities
  for (let s = 0; s < 4; s++) {
    const x = ABIL_X + <f32>s * (ABIL_S + 8);
    const cd = V.vhCd[me * 4 + s];
    const hover = inRect(x, ABIL_Y, ABIL_S, ABIL_S);
    fillRound(x, ABIL_Y, ABIL_S, ABIL_S, 10, hover ? 0x3b4378 : 0x252a48);
    if (cd <= 0 && alive) setGlow(10, HERO_COLOR[ty]);
    strokeRound(x, ABIL_Y, ABIL_S, ABIL_S, 10, 2, cd <= 0 ? HERO_COLOR[ty] : 0x444a70);
    setGlow(0, 0);
    fillEllipse(x + ABIL_S * 0.5, ABIL_Y + ABIL_S * 0.5, 14, 14, s == 3 ? 0xd28aff : HERO_COLOR[ty]);
    if (cd > 0) {
      setAlpha(0.7);
      fillRound(x, ABIL_Y, ABIL_S, ABIL_S, 10, 0x05060c);
      setAlpha(1);
      setTextAlign(ALIGN_CENTER);
      setFont(FONT_BOLD);
      tReset();
      tNum(<i32>Mathf.ceil(cd));
      tDraw(x + ABIL_S * 0.5, ABIL_Y + 36, 20, 0xffffff);
    }
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_SANS);
    text(KEY_NAME[s], x + ABIL_S * 0.5, ABIL_Y + ABIL_S + 15, 12, 0xa9b0d0);
    if (hover) {
      fillRound(x - 30, ABIL_Y - 34, ABIL_S + 60, 24, 6, 0x000000);
      text(ABILITY_NAME[ty * 4 + s], x + ABIL_S * 0.5, ABIL_Y - 17, 13, 0xffffff);
    }
  }
  // stats summary
  setTextAlign(ALIGN_LEFT);
  setFont(FONT_SANS);
  tReset();
  tStr("Hạ ");
  tNum(V.kills[me]);
  tStr(" · Chết ");
  tNum(V.deaths[me]);
  tDraw(730, 648, 14, 0xdde3ff);
  tReset();
  const nextPick = V.offerPick;
  if (nextPick < AUG_PICKS) {
    tStr("Lõi tiếp theo: ");
    tStr(RARITY_NAME[PICK_RARITY[nextPick]]);
  } else tStr("Đã đủ 4 Lõi");
  tDraw(730, 672, 13, nextPick < AUG_PICKS ? RARITY_COLOR[PICK_RARITY[nextPick]] : 0x9aa2c8);
  if (!alive) {
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_BOLD);
    setGlow(12, 0xff4040);
    tReset();
    tStr("Hồi sinh sau ");
    tNum(<i32>Mathf.ceil(V.vhRespawn[me]));
    tStr(" giây");
    tDraw(640, 300, 34, 0xffffff);
    setGlow(0, 0);
  }
}

function renderMinimap(): void {
  const x0: f32 = 1000;
  const y0: f32 = 632;
  const w: f32 = 266;
  const h: f32 = 76;
  fillRound(x0, y0, w, h, 8, 0x05070f);
  strokeRound(x0, y0, w, h, 8, 1.5, 0x2f3456);
  const k = (w - 16) / WORLD_W;
  const ly: f32 = y0 + 14;
  const lh: f32 = h - 28;
  fillRect(x0 + 8, ly, w - 16, lh, 0x2b2638);
  // camera window
  setAlpha(0.25);
  fillRect(x0 + 8 + camX * k, ly, 1280 * k, lh, 0xffffff);
  setAlpha(1);
  for (let i = 0; i < 4; i++) {
    if (V.vTowerHp[i] <= 0) continue;
    fillRect(x0 + 8 + MINI_TOWER_X[i] * k - 3, ly + lh * 0.5 - 3, 6, 6, TEAM_COLOR[i < 2 ? 0 : 1]);
  }
  for (let c = 0; c < 2; c++) {
    if (V.vCoreHp[c] <= 0) continue;
    const cx: f32 = c == 0 ? <f32>300 : <f32>2900;
    fillEllipse(x0 + 8 + cx * k, ly + lh * 0.5, 5, 5, TEAM_COLOR[c]);
  }
  for (let m = 0; m < 60; m++) {
    if (V.vmAlive[m] == 0) continue;
    const mx = V.vmX1[m];
    const my = V.vmY1[m];
    fillRect(x0 + 8 + mx * k - 1, ly + (my - 48) / <f32>524 * lh - 1, 2, 2, TEAM_COLOR[V.vmBits[m] & 1]);
  }
  for (let hh = 0; hh < N_HEROES; hh++) {
    if ((V.vhFlags[hh] & 1) == 0) continue;
    const hx = x0 + 8 + V.vhX1[hh] * k;
    const hy = ly + (V.vhY1[hh] - 48) / <f32>524 * lh;
    if (hh == V.mySlot) fillEllipse(hx, hy, 5, 5, 0x6dff8a);
    fillEllipse(hx, hy, 3.5, 3.5, TEAM_COLOR[slotTeam(hh)]);
  }
}

function renderOffer(): void {
  setAlpha(0.55);
  fillRect(0, 0, 1280, HUD_Y, 0x000000);
  setAlpha(1);
  const pick = V.offerPick < AUG_PICKS ? V.offerPick : AUG_PICKS - 1;
  const rar = PICK_RARITY[pick];
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  setGlow(16, RARITY_COLOR[rar]);
  tReset();
  tStr("CHỌN LÕI · BẬC ");
  tStr(RARITY_NAME[rar]);
  tDraw(640, 150, 30, RARITY_COLOR[rar]);
  setGlow(0, 0);
  setFont(FONT_SANS);
  text("Nhân vật đứng yên khi đang chọn · ← → chọn thẻ · Space nhận · Shift đổi bộ thẻ", 640, 176, 14, 0xdde3ff);
  for (let k = 0; k < 3; k++) {
    const a = V.offerIds[k];
    const cx = OFFER_CX[k];
    const x = cx - OFFER_W * 0.5;
    const sel = k == augCursor;
    const lift: f32 = sel ? <f32>-8 : <f32>0;
    fillRound(x, OFFER_Y + lift, OFFER_W, OFFER_H, 16, sel ? 0x23284a : 0x171a30);
    if (a < 0) continue;
    const rc = RARITY_COLOR[AUG_RARITY[a]];
    if (sel) setGlow(20, rc);
    strokeRound(x, OFFER_Y + lift, OFFER_W, OFFER_H, 16, sel ? <f32>4 : <f32>2, rc);
    setGlow(0, 0);
    // emblem
    setGlow(14, rc);
    fillEllipse(cx, OFFER_Y + lift + 62, 30, 30, rc);
    setGlow(0, 0);
    fillEllipse(cx, OFFER_Y + lift + 62, 16, 16, 0x171a30);
    fillEllipse(cx, OFFER_Y + lift + 62, 7, 7, rc);
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_BOLD);
    setTextMaxWidth(OFFER_W - 20);
    text(AUG_NAME[a], cx, OFFER_Y + lift + 130, 22, 0xffffff);
    setFont(FONT_SANS);
    text(AUG_DESC1[a], cx, OFFER_Y + lift + 164, 16, 0xdde3ff);
    text(AUG_DESC2[a], cx, OFFER_Y + lift + 186, 16, 0xdde3ff);
    setTextMaxWidth(0);
    text(RARITY_NAME[AUG_RARITY[a]], cx, OFFER_Y + lift + 228, 13, rc);
  }
  tReset();
  tStr("Đổi bộ thẻ (Shift) · còn ");
  tNum(V.rerolls);
  const enabled = V.rerolls > 0;
  const hover = enabled && inRect(REROLL_X, REROLL_Y, REROLL_W, REROLL_H);
  fillRound(REROLL_X - 40, REROLL_Y, REROLL_W + 80, REROLL_H, 10, hover ? 0x3b4378 : 0x272b48);
  strokeRound(REROLL_X - 40, REROLL_Y, REROLL_W + 80, REROLL_H, 10, 2, enabled ? 0xe07cff : 0x3a3d52);
  setFont(FONT_BOLD);
  tDraw(640, REROLL_Y + 26, 15, enabled ? 0xffffff : 0x777a90);
}

function renderOver(): void {
  setAlpha(0.75);
  fillRect(0, 0, 1280, 720, 0x05060c);
  setAlpha(1);
  const me = V.mySlot;
  const w = V.metaWinner;
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  let label = "HÒA";
  let col = 0xffe08a;
  if (w == 0 || w == 1) {
    if (me >= 0) {
      const win = slotTeam(me) == w;
      label = win ? "CHIẾN THẮNG" : "THẤT BẠI";
      col = win ? 0x6dff8a : 0xff6060;
    } else {
      label = w == 0 ? "ĐỘI XANH THẮNG" : "ĐỘI ĐỎ THẮNG";
      col = TEAM_COLOR[w];
    }
  }
  setGlow(24, col);
  text(label, 640, 82, 52, col);
  setGlow(0, 0);
  setFont(FONT_SANS);
  tReset();
  tStr("Thời gian trận: ");
  tTime(<i32>V.vClock);
  tDraw(640, 112, 16, 0xa9b0d0);
  for (let team = 0; team < 2; team++) {
    const x0: f32 = team == 0 ? <f32>30 : <f32>650;
    fillRound(x0, 130, 600, 490, 12, 0x101326);
    setTextAlign(ALIGN_LEFT);
    setFont(FONT_BOLD);
    tReset();
    tStr(team == 0 ? "Đội Xanh · " : "Đội Đỏ · ");
    tNum(V.vKills[team]);
    tStr(" mạng hạ");
    tDraw(x0 + 20, 160, 18, TEAM_COLOR[team]);
    for (let k = 0; k < TEAM_SIZE; k++) {
      const sl = team * TEAM_SIZE + k;
      const y: f32 = <f32>200 + <f32>k * <f32>84;
      if (sl == me) {
        fillRound(x0 + 8, y - 22, 584, 78, 8, 0x1d3a2a);
      }
      const ty = V.heroOfSlot[sl] < 0 ? 0 : V.heroOfSlot[sl];
      fillEllipse(x0 + 36, y + 6, 20, 20, HERO_COLOR[ty]);
      setTextAlign(ALIGN_CENTER);
      setFont(FONT_BOLD);
      tReset();
      tNum(V.vhLevel[sl]);
      tDraw(x0 + 36, y + 12, 14, 0x000000);
      setTextAlign(ALIGN_LEFT);
      tReset();
      tStr(HERO_NAME[ty]);
      tDraw(x0 + 66, y, 16, 0xffffff);
      setFont(FONT_SANS);
      tReset();
      const seat = V.seatOfSlot[sl];
      if (seat >= 0) tSeatName(seat);
      else tStr("Bot");
      setTextMaxWidth(200);
      tDraw(x0 + 66, y + 20, 13, 0xa9b0d0);
      setTextMaxWidth(0);
      setTextAlign(ALIGN_RIGHT);
      setFont(FONT_MONO);
      tReset();
      tNum(V.kills[sl]);
      tStr(" / ");
      tNum(V.deaths[sl]);
      tDraw(x0 + 580, y + 4, 18, 0xffffff);
      setTextAlign(ALIGN_LEFT);
      setFont(FONT_SANS);
      for (let a = 0; a < AUG_PICKS; a++) {
        const id = V.augs[sl * AUG_PICKS + a];
        if (id < 0) continue;
        const ax: f32 = x0 + <f32>66 + <f32>a * <f32>128;
        fillRound(ax, y + 30, 122, 20, 5, 0x1a1d34);
        setTextAlign(ALIGN_CENTER);
        setTextMaxWidth(116);
        text(AUG_NAME[id], ax + 61, y + 44, 11, RARITY_COLOR[AUG_RARITY[id]]);
        setTextMaxWidth(0);
        setTextAlign(ALIGN_LEFT);
      }
    }
  }
  if (isHost) button(470, OVER_BTN_Y, 160, 44, "Chơi lại (Space)", true, 0x6dff8a);
  else {
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_SANS);
    text("Chờ chủ phòng mở ván mới...", 550, OVER_BTN_Y + 28, 15, 0xa9b0d0);
  }
  button(650, OVER_BTN_Y, 160, 44, "Thoát (X)", true, 0xff6a6a);
}
