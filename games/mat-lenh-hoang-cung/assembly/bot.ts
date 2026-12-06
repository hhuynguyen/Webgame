// Bot AI. Runs only on Seat 0, so it may read every secret; each decision uses only what
// that seat would legitimately know (its own role, traitor teammates, its censor check).
import {
  DIFF_HARD, MAX_REJECTS, NONE, RES_FAIL, RES_PASS, ROLE_CENSOR, ROLE_TRAITOR, ROUNDS, WIN_EDICTS,
  bits, teamSize, traitorCount,
} from "./shared";
import {
  G, G_CENSOR, G_CHECK_RESULT, G_CHECK_TARGET, G_DIFF, G_LOYAL_WINS, G_REJECTS, G_ROUND, G_SEATS,
  G_TEAM, G_TRAITOR_WINS, HIST_APPROVE, HIST_RES, HIST_SAB, HIST_TEAM, ROLE, SUS,
} from "./state";

let rng: u32 = 0x9e3779b9;

/** Seeds the bot PRNG (deterministic per match). */
export function botSeed(seed: i32): void {
  rng = <u32>seed ^ 0xa5a5a5a5;
  if (rng == 0) rng = 0x12345678;
  botRand();
  botRand();
}

/** xorshift32. */
export function botRand(): u32 {
  let x = rng;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rng = x;
  return x;
}

/** Uniform float in [0, 1). */
export function botFloat(): f32 {
  return <f32>(botRand() >> 8) / <f32>16777216.0;
}

/** Thinking delay for a bot action, in ms. */
export function botDelay(): f32 {
  return <f32>700.0 + botFloat() * <f32>1800.0;
}

function isHard(): bool {
  return G[G_DIFF] == DIFF_HARD;
}

function isTraitor(seat: i32): bool {
  return <i32>ROLE[seat] == ROLE_TRAITOR;
}

/** Rebuilds public suspicion from the edict history and the votes that approved each team. */
export function recomputeSuspicion(): void {
  const seats = G[G_SEATS];
  for (let s = 0; s < seats; s++) SUS[s] = <f32>0.0;
  const done = G[G_ROUND];
  for (let r = 0; r < done && r < ROUNDS; r++) {
    const res = <i32>HIST_RES[r];
    const team = <i32>HIST_TEAM[r];
    const size = bits(team);
    if (size == 0) continue;
    if (res == RES_FAIL) {
      const sab = <f32><i32>HIST_SAB[r];
      const share = <f32>1.3 * sab / <f32>size;
      const approve = <i32>HIST_APPROVE[r];
      for (let s = 0; s < seats; s++) {
        if ((team >> s) & 1) SUS[s] += share;
        else if ((approve >> s) & 1) SUS[s] += <f32>0.2;
      }
    } else if (res == RES_PASS) {
      for (let s = 0; s < seats; s++) {
        if ((team >> s) & 1) SUS[s] -= <f32>0.35;
      }
    }
  }
}

/** Suspicion of `target` as seen by loyal `viewer` (self and censor knowledge included). */
function viewScore(viewer: i32, target: i32): f32 {
  if (target == viewer) return <f32>-100.0;
  if (viewer == G[G_CENSOR] && G[G_CHECK_TARGET] == target) {
    return G[G_CHECK_RESULT] == 1 ? <f32>100.0 : <f32>-50.0;
  }
  return SUS[target];
}

/** Picks a random seat whose bit is not yet in `mask`, or -1. */
function randomFreeSeat(mask: i32): i32 {
  const seats = G[G_SEATS];
  const free = seats - bits(mask);
  if (free <= 0) return -1;
  let k = <i32>(botRand() % <u32>free);
  for (let s = 0; s < seats; s++) {
    if ((mask >> s) & 1) continue;
    if (k == 0) return s;
    k--;
  }
  return -1;
}

/** Team bitmask the chancellor `seat` proposes. Always contains exactly the needed size. */
export function botPropose(seat: i32): i32 {
  const seats = G[G_SEATS];
  const need = teamSize(seats, G[G_ROUND]);
  let mask = 1 << seat;
  if (!isHard()) {
    while (bits(mask) < need) {
      const s = randomFreeSeat(mask);
      if (s < 0) break;
      mask |= 1 << s;
    }
    return mask;
  }
  const traitor = isTraitor(seat);
  while (bits(mask) < need) {
    let best = -1;
    let bestScore: f32 = <f32>1e9;
    for (let s = 0; s < seats; s++) {
      if ((mask >> s) & 1) continue;
      // A traitor brings clean-looking loyalists so its own seal decides the edict.
      let score: f32 = traitor ? (isTraitor(s) ? <f32>50.0 + SUS[s] : SUS[s]) : viewScore(seat, s);
      score += botFloat() * <f32>0.15;
      if (score < bestScore) {
        bestScore = score;
        best = s;
      }
    }
    if (best < 0) break;
    mask |= 1 << best;
  }
  return mask;
}

/** Ballot of `seat` on the current team: true approves. */
export function botVote(seat: i32): bool {
  const team = G[G_TEAM];
  const seats = G[G_SEATS];
  const lastChance = G[G_REJECTS] >= MAX_REJECTS - 1;
  if (isTraitor(seat)) {
    let hasTraitor = false;
    for (let s = 0; s < seats; s++) if (((team >> s) & 1) && isTraitor(s)) hasTraitor = true;
    if (!isHard()) return botFloat() < (hasTraitor ? <f32>0.8 : <f32>0.4);
    if (hasTraitor) return true;
    if (lastChance) return false; // court chaos wins the edict for the traitors
    return botFloat() < <f32>0.3;
  }
  if (!isHard()) {
    const onTeam = ((team >> seat) & 1) != 0;
    return botFloat() < (onTeam ? <f32>0.85 : <f32>0.6);
  }
  // Hard loyalist: reject a team holding one of the top suspects, unless chaos looms.
  const k = traitorCount(seats);
  let worstInTeam: f32 = <f32>-1000.0;
  for (let s = 0; s < seats; s++) {
    if ((team >> s) & 1) {
      const v = viewScore(seat, s);
      if (v > worstInTeam) worstInTeam = v;
    }
  }
  if (worstInTeam >= <f32>99.0) return false; // known traitor on the team
  if (lastChance) return true;
  if (G[G_ROUND] == 0 && G[G_TRAITOR_WINS] == 0) {
    return ((team >> seat) & 1) != 0 || botFloat() < <f32>0.55;
  }
  // Count seats outside the team that look worse than the worst member.
  let worse = 0;
  for (let s = 0; s < seats; s++) {
    if (s == seat || ((team >> s) & 1)) continue;
    if (viewScore(seat, s) > worstInTeam + <f32>0.05) worse++;
  }
  if (worstInTeam > <f32>0.4 && worse < k) return false;
  return true;
}

/** Seal of `seat` on the current mission: true sabotages. Loyal seats never sabotage. */
export function botSeal(seat: i32): bool {
  if (!isTraitor(seat)) return false;
  if (!isHard()) return botFloat() < <f32>0.65;
  if (G[G_TRAITOR_WINS] >= WIN_EDICTS - 1 || G[G_LOYAL_WINS] >= WIN_EDICTS - 1) return true;
  // Only the lowest-index traitor on the team sabotages, so a double fail never exposes both.
  const team = G[G_TEAM];
  for (let s = 0; s < seat; s++) {
    if (((team >> s) & 1) && isTraitor(s)) return false;
  }
  if (G[G_ROUND] == 0 && botFloat() < <f32>0.35) return false; // build trust early
  return true;
}

/** Seat the censor bot checks now, or -1 to wait. */
export function botCheck(seat: i32): i32 {
  if (<i32>ROLE[seat] != ROLE_CENSOR || G[G_CHECK_TARGET] != NONE || G[G_ROUND] < 1) return -1;
  if (!isHard() && botFloat() < <f32>0.5) return -1;
  const seats = G[G_SEATS];
  let best = -1;
  let bestScore: f32 = <f32>-1e9;
  for (let s = 0; s < seats; s++) {
    if (s == seat) continue;
    const v = SUS[s] + botFloat() * <f32>0.1;
    if (v > bestScore) {
      bestScore = v;
      best = s;
    }
  }
  return best;
}

/** Suspicion mark a bot places after an edict: a seat or NONE. */
export function botMark(seat: i32): i32 {
  const seats = G[G_SEATS];
  const traitor = isTraitor(seat);
  let best = NONE;
  let bestScore: f32 = <f32>0.45;
  for (let s = 0; s < seats; s++) {
    if (s == seat) continue;
    if (traitor && isTraitor(s)) continue; // never accuse a teammate
    const v = traitor ? SUS[s] + <f32>0.3 : viewScore(seat, s);
    if (v > bestScore) {
      bestScore = v;
      best = s;
    }
  }
  return best;
}
