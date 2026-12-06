// World rendering from view state: bridge, structures, minions, heroes, projectiles, zones.
import {
  fillRect, fillRound, strokeRound, fillEllipse, strokeEllipse, setAlpha, setGlow, setTextAlign, setFont,
  tReset, tStr, tNum, tDraw, ALIGN_CENTER, FONT_BOLD, FONT_SANS,
} from "./host";
import { WORLD_W, LANE_TOP, LANE_BOT, LANE_MID, VIEW_W, N_HEROES, MINION_CAP, PROJ_CAP, TOWER_RANGE, slotTeam } from "./shared";
import { HERO_COLOR, HERO_NAME, hs, HS_RADIUS } from "./data";
import * as V from "./vstate";
import { TEAM_COLOR, visColor } from "./net";
import { fxRender } from "./fx";
import { tSeatName } from "./names";

export let camX: f32 = 960;
let anim: f32 = 0;

const TOWER_XS: StaticArray<f32> = [1150, 640, 2050, 2560];
const CORE_XS: StaticArray<f32> = [300, 2900];
const RELIC_XS: StaticArray<f32> = [900, 900, 2300, 2300];
const RELIC_YS: StaticArray<f32> = [150, 470, 150, 470];

function heroType(h: i32): i32 {
  const t = V.heroOfSlot[h];
  return t < 0 || t > 7 ? 0 : t;
}
/** Display radius of a hero slot. */
export function heroRadius(h: i32): f32 {
  let r = hs(heroType(h), HS_RADIUS);
  if ((V.vhFlags[h] & 64) != 0) r *= 1.5;
  return r;
}

/** Camera follows the local hero. */
export function updateCamera(dt: f32): void {
  anim += dt;
  for (let h = 0; h < N_HEROES; h++) if (V.vhAtkAnim[h] > 0) V.vhAtkAnim[h] -= dt;
  const me = V.mySlot;
  let target: f32 = WORLD_W * 0.5;
  if (me >= 0 && V.vHaveSnap) target = V.heroX(me);
  let want = target - VIEW_W * 0.5;
  want = want < 0 ? <f32>0 : (want > WORLD_W - VIEW_W ? WORLD_W - VIEW_W : want);
  const k: f32 = dt > 100 ? <f32>1 : dt / <f32>100;
  camX += (want - camX) * k;
  if (Mathf.abs(want - camX) > 900) camX = want;
}

function sx(x: f32): f32 {
  return x - camX;
}
function onScreen(x: f32, margin: f32): bool {
  const s = x - camX;
  return s > -margin && s < VIEW_W + margin;
}

function drawBackground(): void {
  fillRect(0, 0, 1280, 620, 0x070a1a);
  // parallax stars in the abyss
  for (let i = 0; i < 70; i++) {
    const seed = <u32>(i * 2654435761);
    const wx = <f32>((seed >> 3) % 2600);
    const y = <f32>((seed >> 13) % 620);
    if (y > LANE_TOP - 40 && y < LANE_BOT + 40) continue;
    let x = wx - camX * 0.5;
    x = x - Mathf.floor(x / <f32>1300) * <f32>1300;
    const tw = <f32>0.4 + <f32>0.6 * Mathf.abs(Mathf.sin(anim * 0.002 + <f32>i));
    setAlpha(tw);
    fillEllipse(x, y, 1.6, 1.6, i % 3 == 0 ? 0x9fc6ff : 0xffffff);
  }
  setAlpha(1);
  // mist bands
  setAlpha(0.25);
  fillRect(0, LANE_TOP - 60, 1280, 20, 0x23305a);
  fillRect(0, LANE_BOT + 40, 1280, 20, 0x23305a);
  setAlpha(1);
  // bridge deck
  const top: f32 = LANE_TOP - 30;
  const bot: f32 = LANE_BOT + 30;
  const left = sx(0);
  fillRect(left, top, WORLD_W, bot - top, 0x2b2638);
  // planks
  const first = <i32>(camX / <f32>64);
  for (let i = first; i < first + 22; i++) {
    const x = sx(<f32>(i * 64));
    fillRect(x, top, 3, bot - top, 0x221e2d);
  }
  // center runes
  setAlpha(0.18);
  for (let i = 0; i < 5; i++) {
    const wi: i32 = i * 400 + 800;
    const wx: f32 = <f32>wi;
    if (!onScreen(wx, 100)) continue;
    strokeEllipse(sx(wx), LANE_MID, 70, 70, 2, 0x8aa0ff);
  }
  setAlpha(1);
  // rails
  fillRect(left, top - 10, WORLD_W, 10, 0x4b4361);
  fillRect(left, bot, WORLD_W, 10, 0x4b4361);
  const firstPost = <i32>(camX / <f32>160);
  for (let i = firstPost; i < firstPost + 10; i++) {
    const x = sx(<f32>(i * 160));
    fillRound(x - 6, top - 18, 12, 18, 3, 0x6a5f86);
    fillRound(x - 6, bot, 12, 18, 3, 0x6a5f86);
  }
  // fountains
  for (let t = 0; t < 2; t++) {
    const x0: f32 = t == 0 ? <f32>0 : WORLD_W - <f32>170;
    if (!onScreen(x0 + 85, 200)) continue;
    setAlpha(0.35);
    fillRect(sx(x0), top, 170, bot - top, TEAM_COLOR[t]);
    setAlpha(0.6 + 0.2 * Mathf.sin(anim * 0.004));
    const fx: f32 = t == 0 ? <f32>70 : WORLD_W - <f32>70;
    setGlow(30, TEAM_COLOR[t]);
    fillEllipse(sx(fx), LANE_MID, 48, 48, TEAM_COLOR[t]);
    setGlow(0, 0);
    setAlpha(1);
    strokeEllipse(sx(fx), LANE_MID, 60, 60, 3, 0xffffff);
  }
}

function hpBar(x: f32, y: f32, w: f32, ratio: f32, shieldRatio: f32, color: i32): void {
  fillRect(x - w * 0.5 - 1, y - 1, w + 2, 7, 0x000000);
  const r = ratio < 0 ? <f32>0 : (ratio > 1 ? <f32>1 : ratio);
  fillRect(x - w * 0.5, y, w * r, 5, color);
  if (shieldRatio > 0) {
    const s = shieldRatio > 1 - r ? <f32>1 - r : shieldRatio;
    fillRect(x - w * 0.5 + w * r, y, w * s, 5, 0xeeeeee);
  }
}

function drawStructures(): void {
  const me = V.mySlot;
  const myTeam = me >= 0 ? slotTeam(me) : 0;
  for (let i = 0; i < 4; i++) {
    const wx = TOWER_XS[i];
    if (!onScreen(wx, TOWER_RANGE + 40)) continue;
    const team = i < 2 ? 0 : 1;
    const x = sx(wx);
    const hp = V.vTowerHp[i];
    if (hp <= 0) {
      fillEllipse(x, LANE_MID + 20, 40, 18, 0x3a3346);
      fillEllipse(x - 10, LANE_MID + 12, 14, 8, 0x58506a);
      fillEllipse(x + 14, LANE_MID + 16, 10, 6, 0x58506a);
      continue;
    }
    const vulnerable = (i & 1) == 0 || V.vTowerHp[i - 1] <= 0;
    // range ring for enemy towers near the local hero
    if (me >= 0 && team != myTeam && Mathf.abs(V.heroX(me) - wx) < TOWER_RANGE + 220) {
      setAlpha(0.22);
      strokeEllipse(x, LANE_MID, TOWER_RANGE, TOWER_RANGE, 3, 0xff4040);
      setAlpha(1);
    }
    fillEllipse(x, LANE_MID + 34, 40, 14, 0x000000);
    fillRound(x - 26, LANE_MID - 50, 52, 86, 10, 0x4e4866);
    fillRound(x - 20, LANE_MID - 44, 40, 74, 8, 0x6b6488);
    fillRect(x - 20, LANE_MID - 12, 40, 6, TEAM_COLOR[team]);
    setGlow(18, TEAM_COLOR[team]);
    fillEllipse(x, LANE_MID - 66, 15, 22, TEAM_COLOR[team]);
    setGlow(0, 0);
    fillEllipse(x - 4, LANE_MID - 72, 5, 8, 0xffffff);
    if (!vulnerable) {
      setAlpha(0.35 + 0.15 * Mathf.sin(anim * 0.005));
      strokeEllipse(x, LANE_MID - 20, 46, 70, 3, 0xbfe0ff);
      setAlpha(1);
    }
    hpBar(x, LANE_MID - 106, 70, hp / <f32>3000, 0, team == myTeam ? 0x5fd07a : 0xe05050);
  }
  for (let c = 0; c < 2; c++) {
    const wx = CORE_XS[c];
    if (!onScreen(wx, 120)) continue;
    const x = sx(wx);
    const hp = V.vCoreHp[c];
    if (hp <= 0) {
      fillEllipse(x, LANE_MID + 20, 70, 26, 0x2a2436);
      continue;
    }
    fillEllipse(x, LANE_MID + 50, 70, 20, 0x000000);
    fillRound(x - 56, LANE_MID - 10, 112, 60, 14, 0x3d3752);
    const pulse = <f32>0.8 + <f32>0.2 * Mathf.sin(anim * 0.003 + <f32>c);
    setGlow(40, TEAM_COLOR[c]);
    fillEllipse(x, LANE_MID - 30, 34 * pulse, 58 * pulse, TEAM_COLOR[c]);
    setGlow(0, 0);
    fillEllipse(x, LANE_MID - 36, 16, 30, 0xffffff);
    const vulnerable = V.vTowerHp[c * 2 + 1] <= 0;
    if (!vulnerable) {
      setAlpha(0.3);
      strokeEllipse(x, LANE_MID - 20, 70, 80, 3, 0xbfe0ff);
      setAlpha(1);
    }
    hpBar(x, LANE_MID - 112, 110, hp / <f32>4000, 0, c == myTeam ? 0x5fd07a : 0xe05050);
  }
}

function drawRelics(): void {
  for (let r = 0; r < 4; r++) {
    if ((V.vRelics & (1 << r)) == 0) continue;
    if (!onScreen(RELIC_XS[r], 40)) continue;
    const x = sx(RELIC_XS[r]);
    const y = RELIC_YS[r] + Mathf.sin(anim * 0.004 + <f32>r) * 4;
    fillEllipse(x, RELIC_YS[r] + 16, 14, 5, 0x000000);
    setGlow(16, 0x6dff8a);
    fillEllipse(x, y, 13, 13, 0x2fbf5a);
    setGlow(0, 0);
    fillRect(x - 2, y - 8, 4, 16, 0xffffff);
    fillRect(x - 8, y - 2, 16, 4, 0xffffff);
  }
}

function drawZones(): void {
  for (let i = 0; i < V.vzN; i++) {
    if (!onScreen(V.vzX[i], V.vzR[i] + 10)) continue;
    const x = sx(V.vzX[i]);
    const y = V.vzY[i];
    const r = V.vzR[i];
    const c = visColor(V.vzVis[i]);
    setAlpha(0.15);
    fillEllipse(x, y, r, r, c);
    setAlpha(0.35);
    const p = V.vzProg[i];
    fillEllipse(x, y, r * p, r * p, c);
    setAlpha(0.9);
    strokeEllipse(x, y, r, r, 3, c);
    setAlpha(1);
  }
}

function drawMinions(): void {
  for (let m = 0; m < MINION_CAP; m++) {
    if (V.vmAlive[m] == 0) continue;
    const wx = V.minionX(m);
    if (!onScreen(wx, 30)) continue;
    const x = sx(wx);
    const y = V.minionY(m);
    const bits = V.vmBits[m];
    const team = bits & 1;
    const c = (bits & 4) != 0 ? 0xffffff : TEAM_COLOR[team];
    fillEllipse(x, y + 12, 12, 4, 0x000000);
    if ((bits & 2) != 0) {
      fillEllipse(x, y, 11, 11, 0x1b1b28);
      fillEllipse(x, y, 9, 9, c);
      fillEllipse(x + (team == 0 ? <f32>5 : <f32>-5), y - 3, 3, 3, 0xffffff);
    } else {
      fillRound(x - 12, y - 12, 24, 24, 6, 0x1b1b28);
      fillRound(x - 10, y - 10, 20, 20, 5, c);
      fillRect(x + (team == 0 ? <f32>2 : <f32>-8), y - 5, 6, 4, 0xffffff);
    }
    if (V.vmHp[m] < 0.99) hpBar(x, y - 22, 26, V.vmHp[m], 0, team == 0 ? 0x6ab8ff : 0xff7070);
  }
}

function drawHeroes(): void {
  const me = V.mySlot;
  const myTeam = me >= 0 ? slotTeam(me) : 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let h = 0; h < N_HEROES; h++) {
      // draw the local hero last so it is always on top
      if ((pass == 0) == (h == me)) continue;
      const flags = V.vhFlags[h];
      if ((flags & 1) == 0) continue;
      const wx = V.heroX(h);
      if (!onScreen(wx, 80)) continue;
      const x = sx(wx);
      const y = V.heroY(h);
      const team = slotTeam(h);
      const t = heroType(h);
      const r = heroRadius(h);
      const col = HERO_COLOR[t];
      fillEllipse(x, y + r * 0.8, r * 1.1, r * 0.4, 0x000000);
      if ((flags & 128) != 0) {
        setAlpha(0.18 + 0.08 * Mathf.sin(anim * 0.01));
        fillEllipse(x, y, 180, 180, 0xff7a2a);
        setAlpha(1);
      }
      if ((flags & 16) != 0) setGlow(18, col);
      if ((flags & 8) != 0) setGlow(26, 0xffe680);
      strokeEllipse(x, y, r + 4, r + 4, h == me ? <f32>4 : <f32>2.5, h == me ? 0x6dff8a : TEAM_COLOR[team]);
      fillEllipse(x, y, r, r, col);
      setGlow(0, 0);
      fillEllipse(x, y + r * 0.25, r * 0.62, r * 0.5, darken(col));
      // weapon / facing
      const face = V.vhFace[h];
      const reach: f32 = V.vhAtkAnim[h] > 0 ? r + 14 : r + 6;
      fillEllipse(x + Mathf.cos(face) * reach, y + Mathf.sin(face) * reach, 6, 6, 0xffffff);
      fillEllipse(x + Mathf.cos(face) * r * 0.45, y - r * 0.2 + Mathf.sin(face) * r * 0.3, 3.5, 3.5, 0x101018);
      if (V.vhShield[h] > 0) {
        setAlpha(0.55);
        strokeEllipse(x, y, r + 9, r + 9, 3, 0xe8f4ff);
        setAlpha(1);
      }
      if ((flags & 4) != 0) {
        setAlpha(0.6);
        strokeEllipse(x, y + r * 0.6, r + 2, r * 0.45, 3, 0x7fd8ff);
        setAlpha(1);
      }
      if ((flags & 2) != 0) {
        for (let k = 0; k < 3; k++) {
          const a = anim * 0.008 + <f32>k * 2.094;
          fillEllipse(x + Mathf.cos(a) * 14, y - r - 10 + Mathf.sin(a) * 4, 4, 4, 0xffe14a);
        }
      }
      // overhead
      const barColor = h == me ? 0x6dff8a : (team == myTeam ? 0x4aa3ff : 0xff5050);
      const maxHp = V.vhMaxHp[h] > 0 ? V.vhMaxHp[h] : <f32>1;
      hpBar(x, y - r - 18, 64, V.vhHp[h] / maxHp, V.vhShield[h] / maxHp, barColor);
      fillRound(x - 46, y - r - 22, 14, 13, 3, 0x111122);
      setTextAlign(ALIGN_CENTER);
      setFont(FONT_BOLD);
      tReset();
      tNum(V.vhLevel[h]);
      tDraw(x - 39, y - r - 12, 10, 0xffffff);
      setFont(FONT_SANS);
      tReset();
      const seat = V.seatOfSlot[h];
      if (seat >= 0) tSeatName(seat);
      else {
        tStr("Bot · ");
        tStr(HERO_NAME[t]);
      }
      if ((flags & 32) != 0 && seat >= 0) tStr(" (Bot)");
      tDraw(x, y - r - 25, 12, h == me ? 0xb8ffc8 : 0xe8e8f0);
    }
  }
}

function darken(c: i32): i32 {
  const r = ((c >> 16) & 255) * 6 / 10;
  const g = ((c >> 8) & 255) * 6 / 10;
  const b = (c & 255) * 6 / 10;
  return (r << 16) | (g << 8) | b;
}

function drawProjectiles(): void {
  setGlow(12, 0xffffff);
  for (let p = 0; p < PROJ_CAP; p++) {
    if (V.vpAlive[p] == 0) continue;
    const wx = V.projX(p);
    if (!onScreen(wx, 30)) continue;
    const v = V.vpVis[p];
    let size: f32 = 5;
    if (v == 0) size = 8;
    else if (v < 3) size = 4;
    else if (v >= 11) size = ((v - 11) & 3) == 3 ? <f32>13 : <f32>9;
    const c = visColor(v);
    const x = sx(wx);
    const y = V.projY(p);
    // short trail toward the previous position
    const tx = sx(V.vpX0[p]);
    const ty = V.vpY0[p];
    setAlpha(0.35);
    fillEllipse((x + tx) * 0.5, (y + ty) * 0.5, size * 0.7, size * 0.7, c);
    setAlpha(1);
    fillEllipse(x, y, size, size, c);
    fillEllipse(x, y, size * 0.45, size * 0.45, 0xffffff);
  }
  setGlow(0, 0);
}

/** Draws the whole world layer (HUD is drawn by ui.ts). */
export function renderWorld(): void {
  drawBackground();
  if (!V.vHaveSnap) return;
  drawZones();
  drawRelics();
  drawStructures();
  drawMinions();
  drawHeroes();
  drawProjectiles();
  fxRender(camX);
  if (V.mySlot >= 0 && (V.vhFlags[V.mySlot] & 1) == 0) {
    setAlpha(0.45);
    fillRect(0, 0, 1280, 620, 0x000000);
    setAlpha(1);
  }
}
