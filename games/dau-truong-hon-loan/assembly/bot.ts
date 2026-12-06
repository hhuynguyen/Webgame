// Bot AI: runs only on seat 0 for every hero slot flagged hBot (empty seats and disconnected players).
import { N_HEROES, TICK_S, TOWER_RANGE, LANE_MID, LANE_TOP, LANE_BOT, PH_PLAY, IN_UP, IN_DOWN, IN_LEFT, IN_RIGHT, slotTeam, TEAM_SIZE } from "./shared";
import {
  hs, ab, HS_RANGE, HS_RANGED, HS_PSPEED, AB_KIND, AB_RANGE, AB_RADIUS, AB_DMG, AB_SPEED, AB_FLAGS,
  K_PROJ, K_DASH, K_ZONE, K_NOVA, K_SHIELD, K_HEAL, K_BUFF, F_BLINK,
} from "./data";
import {
  phase, matchTime, hType, hX, hY, hHp, hMaxHp, hAlive, hCd, hBot, hOfferOpen, hOfferPick, hHurtT, hRadius,
  tHp, tTarget, setHeroInput, requestCast, augChoose, bestOfferChoice, nearestEnemyHero, nearestEnemyMinion,
  frontLine, alliedMinionsNear, towerX, coreX, fountainX, inFountain, rand01, distSq, mX, mY,
} from "./sim";

export let difficulty: i32 = 1;
export function setDifficulty(d: i32): void {
  difficulty = d < 0 ? 0 : (d > 2 ? 2 : d);
}

const THINK_TICKS: StaticArray<i32> = [12, 6, 3];
const SKILL_CHANCE: StaticArray<f32> = [0.35, 0.7, 1.0];
const AIM_ERR: StaticArray<f32> = [0.35, 0.12, 0.0];
const RETREAT_HP: StaticArray<f32> = [0.15, 0.25, 0.3];

const bThink = new StaticArray<i32>(N_HEROES);
const bRetreat = new StaticArray<i32>(N_HEROES);
const bPrevX = new StaticArray<f32>(N_HEROES);
const bPrevY = new StaticArray<f32>(N_HEROES);
const bVelX = new StaticArray<f32>(N_HEROES);
const bVelY = new StaticArray<f32>(N_HEROES);
const bMask = new StaticArray<i32>(N_HEROES);
const bAimX = new StaticArray<f32>(N_HEROES);
const bAimY = new StaticArray<f32>(N_HEROES);

/** Resets per-match bot memory. */
export function botReset(): void {
  for (let h = 0; h < N_HEROES; h++) {
    bThink[h] = h % 3;
    bRetreat[h] = 0;
    bPrevX[h] = hX[h];
    bPrevY[h] = hY[h];
    bVelX[h] = 0;
    bVelY[h] = 0;
    bMask[h] = 0;
  }
}

/** Called once per simulation tick before simTick. */
export function botTick(): void {
  // velocity estimate for every hero (used for leading shots)
  for (let h = 0; h < N_HEROES; h++) {
    bVelX[h] = bVelX[h] * 0.7 + (hX[h] - bPrevX[h]) / TICK_S * 0.3;
    bVelY[h] = bVelY[h] * 0.7 + (hY[h] - bPrevY[h]) / TICK_S * 0.3;
    bPrevX[h] = hX[h];
    bPrevY[h] = hY[h];
  }
  if (phase != PH_PLAY) return;
  for (let h = 0; h < N_HEROES; h++) {
    if (hBot[h] == 0) continue;
    bThink[h]--;
    if (bThink[h] > 0) {
      setHeroInput(h, bMask[h], bAimX[h], bAimY[h], 1);
      continue;
    }
    bThink[h] = THINK_TICKS[difficulty];
    think(h);
    setHeroInput(h, bMask[h], bAimX[h], bAimY[h], 1);
  }
}

/** X of the first living enemy structure (outer tower, inner tower, then core). */
function nextEnemyStructureX(team: i32): f32 {
  const et = 1 - team;
  if (tHp[et * 2] > 0) return towerX(et * 2);
  if (tHp[et * 2 + 1] > 0) return towerX(et * 2 + 1);
  return coreX(et);
}

function aimAt(h: i32, e: i32, projSpeed: f32): void {
  let tx = hX[e];
  let ty = hY[e];
  if (difficulty == 2 && projSpeed > 0) {
    const dist = Mathf.sqrt(distSq(hX[h], hY[h], tx, ty));
    const tt = dist / projSpeed;
    tx += bVelX[e] * tt;
    ty += bVelY[e] * tt;
  }
  const err = AIM_ERR[difficulty];
  if (err > 0) {
    const ang = Mathf.atan2(ty - hY[h], tx - hX[h]) + (rand01() - 0.5) * 2 * err;
    const dist = Mathf.sqrt(distSq(hX[h], hY[h], tx, ty));
    tx = hX[h] + Mathf.cos(ang) * dist;
    ty = hY[h] + Mathf.sin(ang) * dist;
  }
  bAimX[h] = tx;
  bAimY[h] = ty;
}

function think(h: i32): void {
  if (hOfferOpen[h] != 0) augChoose(h, bestOfferChoice(h), hOfferPick[h]);
  if (hAlive[h] == 0) {
    bMask[h] = 0;
    return;
  }
  const team = slotTeam(h);
  const t = hType[h];
  const dir: f32 = team == 0 ? <f32>1 : <f32>-1;
  const hpr = hHp[h] / hMaxHp[h];
  const ranged = hs(t, HS_RANGED) > 0;
  const range = hs(t, HS_RANGE);

  if (hpr < RETREAT_HP[difficulty]) bRetreat[h] = 1;
  if (bRetreat[h] != 0 && hpr > 0.85) bRetreat[h] = 0;

  const enemy = nearestEnemyHero(team, hX[h], hY[h], 760);
  let goalX: f32 = hX[h];
  let goalY: f32 = <f32>200 + <f32>(h % TEAM_SIZE) * <f32>55;
  let fighting = false;

  if (bRetreat[h] != 0) {
    goalX = fountainX(team);
    goalY = LANE_MID;
  } else {
    const front = frontLine(team);
    goalX = front - dir * (ranged ? <f32>90 : <f32>30);
    if (enemy >= 0) {
      const ehp = hHp[enemy] / hMaxHp[enemy];
      const brave = difficulty == 2 ? <f32>0.65 : <f32>0.85;
      if (hpr >= ehp * brave || ehp < 0.3) {
        fighting = true;
        const keep: f32 = ranged ? range * 0.85 : <f32>0;
        const dx = hX[h] - hX[enemy];
        const dy = hY[h] - hY[enemy];
        const dist = Mathf.sqrt(dx * dx + dy * dy) + 0.01;
        goalX = hX[enemy] + dx / dist * keep;
        goalY = hY[enemy] + dy / dist * keep;
      } else if (ranged) {
        goalX = front - dir * <f32>160;
      }
    } else {
      const m = nearestEnemyMinion(team, hX[h], hY[h], range + 220);
      if (m >= 0) {
        const keep: f32 = ranged ? range * 0.85 : <f32>10;
        goalX = mX[m] - dir * keep;
        goalY = mY[m];
      }
    }
    // siege: with a numbers advantage (or late game) push the next enemy structure
    let allies = 0;
    let foes = 0;
    for (let j = 0; j < N_HEROES; j++) {
      if (hAlive[j] == 0) continue;
      if (slotTeam(j) == team) allies++;
      else foes++;
    }
    const adv = allies - foes;
    const siege = adv >= 2 || (adv >= 1 && matchTime > 540) || (adv >= 0 && matchTime > 900);
    if (siege && !fighting) {
      const sx = nextEnemyStructureX(team);
      goalX = sx - dir * (ranged ? range * 0.8 : <f32>60);
      goalY = LANE_MID + <f32>((h % TEAM_SIZE) - 2) * <f32>40;
    }
    // tower safety: do not stand in an enemy tower's range without allied minions there
    for (let k = 0; k < 2 && !siege; k++) {
      const i = (1 - team) * 2 + k;
      if (tHp[i] <= 0) continue;
      const tx = towerX(i);
      const inRange = Mathf.abs(goalX - tx) < TOWER_RANGE + 40;
      const shotAtMe = tTarget[i] == h;
      const escort = alliedMinionsNear(team, tx, LANE_MID, TOWER_RANGE);
      const finishing = enemy >= 0 && hHp[enemy] < hMaxHp[enemy] * 0.2 && difficulty == 2;
      if ((inRange && escort == 0 && !finishing) || shotAtMe) {
        goalX = tx - dir * (TOWER_RANGE + 70);
      }
    }
  }
  goalY = goalY < LANE_TOP ? LANE_TOP : (goalY > LANE_BOT ? LANE_BOT : goalY);

  let mask = 0;
  const gx = goalX - hX[h];
  const gy = goalY - hY[h];
  if (gx > 14) mask |= IN_RIGHT;
  else if (gx < -14) mask |= IN_LEFT;
  if (gy > 14) mask |= IN_DOWN;
  else if (gy < -14) mask |= IN_UP;
  bMask[h] = mask;
  bAimX[h] = hX[h] + dir * 300;
  bAimY[h] = hY[h];
  if (enemy >= 0) aimAt(h, enemy, 0);

  // one skill decision per think
  if (rand01() > SKILL_CHANCE[difficulty]) return;
  for (let s = 0; s < 4; s++) {
    if (hCd[h * 4 + s] > 0) continue;
    if (decideSkill(h, s, enemy, fighting, hpr)) {
      requestCast(h, s);
      return;
    }
  }
}

function decideSkill(h: i32, s: i32, enemy: i32, fighting: bool, hpr: f32): bool {
  const t = hType[h];
  const team = slotTeam(h);
  const kind = <i32>ab(t, s, AB_KIND);
  const range = ab(t, s, AB_RANGE);
  const radius = ab(t, s, AB_RADIUS);
  const dEnemy: f32 = enemy >= 0 ? Mathf.sqrt(distSq(hX[h], hY[h], hX[enemy], hY[enemy])) - hRadius[enemy] : <f32>99999;
  const retreat = bRetreat[h] != 0;
  if (kind == K_PROJ) {
    if (enemy >= 0 && dEnemy < range * 0.9) {
      aimAt(h, enemy, ab(t, s, AB_SPEED));
      return true;
    }
    if (s < 3 && difficulty >= 1 && rand01() < 0.12) {
      const m = nearestEnemyMinion(team, hX[h], hY[h], range * 0.6);
      if (m >= 0) {
        bAimX[h] = mX[m];
        bAimY[h] = mY[m];
        return true;
      }
    }
    return false;
  }
  if (kind == K_ZONE) {
    if (enemy >= 0 && dEnemy < range) {
      aimAt(h, enemy, difficulty == 2 ? <f32>900 : <f32>0);
      return true;
    }
    return false;
  }
  if (kind == K_DASH) {
    const escape = ab(t, s, AB_DMG) <= 0 || (<i32>ab(t, s, AB_FLAGS) & F_BLINK) != 0;
    if (retreat && enemy >= 0 && dEnemy < 420) {
      bAimX[h] = fountainX(team);
      bAimY[h] = LANE_MID;
      return true;
    }
    if (!escape && !retreat && fighting && enemy >= 0 && dEnemy < range && hpr > 0.45) {
      if (inFountain(1 - team, hX[enemy])) return false;
      aimAt(h, enemy, 0);
      return true;
    }
    return false;
  }
  if (kind == K_NOVA) {
    if (enemy >= 0 && dEnemy < radius * 0.85) return true;
    if (s < 3 && rand01() < 0.25) {
      const m = nearestEnemyMinion(team, hX[h], hY[h], radius * 0.7);
      if (m >= 0) return true;
    }
    return false;
  }
  if (kind == K_SHIELD) {
    return matchTime - hHurtT[h] < 1.0 && enemy >= 0 && dEnemy < 500;
  }
  if (kind == K_HEAL) {
    if (hpr < 0.6) return true;
    for (let j = 0; j < N_HEROES; j++) {
      if (j == h || hAlive[j] == 0 || slotTeam(j) != team) continue;
      if (hHp[j] < hMaxHp[j] * 0.5 && distSq(hX[h], hY[h], hX[j], hY[j]) < radius * radius) return true;
    }
    return false;
  }
  if (kind == K_BUFF) {
    return fighting && enemy >= 0 && dEnemy < hs(t, HS_RANGE) + 150;
  }
  if (hs(t, HS_PSPEED) < 0) return false;
  return false;
}
