// Constants shared by the dealer (rules) and the table view, plus the wire format.

export const MAX_PLAYERS: i32 = 6;
export const NOBODY: i32 = 255;
export const TREASURY: i32 = 255;

// Roles. Image asset ids in game.json use the same numbers (0 = card back).
export const R_NONE: i32 = 0;
export const R_DUKE: i32 = 1;
export const R_ASSASSIN: i32 = 2;
export const R_CAPTAIN: i32 = 3;
export const R_AMBASSADOR: i32 = 4;
export const R_CONTESSA: i32 = 5;
export const R_INQUISITOR: i32 = 6;
export const IMG_BACK: i32 = 0;
export const IMG_COIN: i32 = 7;
export const IMG_COIN_EAGLE: i32 = 8;
export const IMG_TABLE: i32 = 9;
export const COPIES_PER_ROLE: i32 = 3;
export const DECK_SIZE: i32 = 15;

// Actions.
export const A_NONE: i32 = 0;
export const A_INCOME: i32 = 1;
export const A_FOREIGN_AID: i32 = 2;
export const A_COUP: i32 = 3;
export const A_TAX: i32 = 4;
export const A_ASSASSINATE: i32 = 5;
export const A_STEAL: i32 = 6;
export const A_EXCHANGE: i32 = 7;
export const A_EXAMINE: i32 = 8;
export const ACTION_COUNT: i32 = 9;

export const COUP_COST: i32 = 7;
export const ASSASSINATE_COST: i32 = 3;
export const MUST_COUP_COINS: i32 = 10;
// House rule: nobody may hold more than this; extra income stays in the treasury.
export const MAX_COINS: i32 = 10;

// Phases.
export const PH_LOBBY: i32 = 0;
export const PH_ACTION: i32 = 1;
export const PH_CHALLENGE: i32 = 2; // anyone may challenge the actor's claimed role
export const PH_BLOCK: i32 = 3; // eligible players may block
export const PH_BLOCK_CHALLENGE: i32 = 4; // anyone may challenge the block
export const PH_REVEAL: i32 = 5; // dramatic pause while a challenge resolves
export const PH_LOSE: i32 = 6; // `loser` picks a card to give up
export const PH_EXCHANGE: i32 = 7; // actor picks cards to keep
export const PH_EXAMINE_SHOW: i32 = 8; // target picks the card the Inquisitor sees
export const PH_EXAMINE_DECIDE: i32 = 9; // Inquisitor returns it or forces a swap
export const PH_OVER: i32 = 10;
export const PH_PROVE: i32 = 11; // the challenged claimant picks which card to turn over

// Events: each state message carries at most one, and every view plays its effect.
export const EV_NONE: i32 = 0;
export const EV_START: i32 = 1;
export const EV_TURN: i32 = 2; // a = player
export const EV_DECLARE: i32 = 3; // a = actor, b = target, role = action, amount = claimed role
export const EV_COINS: i32 = 4; // a = from (255 treasury), b = to (255 treasury), amount
export const EV_CHALLENGE: i32 = 5; // a = challenger, b = claimant, role
export const EV_TRUTH: i32 = 6; // a = claimant, b = challenger, role, card
export const EV_BLUFF: i32 = 7; // a = claimant, b = challenger, role, amount = shown role, card
export const EV_SWAP: i32 = 8; // a = player, card (returned to the deck, redrawn)
export const EV_BLOCK: i32 = 9; // a = blocker, b = actor, role
export const EV_BLOCKED: i32 = 10; // a = actor
export const EV_ASSASSINATE: i32 = 11; // a = actor, b = target
export const EV_COUP: i32 = 12; // a = actor, b = target
export const EV_LOSE: i32 = 13; // a = player, role, card, amount = cause
export const EV_ELIMINATED: i32 = 14; // a = player
export const EV_EXCHANGE: i32 = 15; // a = actor, amount = cards drawn
export const EV_EXAMINE: i32 = 16; // a = actor, b = target
export const EV_FORCE_SWAP: i32 = 17; // a = actor, b = target, card
export const EV_WIN: i32 = 18; // a = winner
export const EV_ACTION_FAIL: i32 = 19; // a = actor
export const EV_EXAMINE_RETURN: i32 = 20; // a = actor, b = target

// Why a card was lost (EV_LOSE amount).
export const CAUSE_CHALLENGE: i32 = 1; // lost a challenge
export const CAUSE_BLUFF: i32 = 2; // caught bluffing
export const CAUSE_ASSASSINATED: i32 = 3;
export const CAUSE_COUP: i32 = 4;

// Messages. Intents (player -> dealer): [type, seq lo, seq hi, a, b].
export const MSG_HELLO: i32 = 1;
export const MSG_ACTION: i32 = 2; // a = action, b = target
export const MSG_CHALLENGE: i32 = 3;
export const MSG_PASS: i32 = 4;
export const MSG_BLOCK: i32 = 5; // a = role
export const MSG_LOSE: i32 = 6; // a = card index
export const MSG_EXCHANGE: i32 = 7; // a = keep mask over the pool
export const MSG_SHOW: i32 = 8; // a = card index
export const MSG_DECIDE: i32 = 9; // a = 1 to force a swap
export const MSG_START: i32 = 10; // dealer only, a = variant
export const MSG_PROVE: i32 = 11; // a = card index turned over to answer a challenge
export const MSG_VARIANT: i32 = 12; // dealer only, a = deck variant for the next game (synced to all)
export const MSG_STATE: i32 = 20; // dealer -> player
export const INTENT_LEN: i32 = 5;

// State message layout (one per recipient: other players' hidden roles are zeroed).
export const S_TYPE: i32 = 0;
export const S_PHASE: i32 = 1;
export const S_SEQ: i32 = 2; // u16
export const S_COUNT: i32 = 4;
export const S_VARIANT: i32 = 5;
export const S_TURN: i32 = 6;
export const S_ACTION: i32 = 7;
export const S_TARGET: i32 = 8;
export const S_CLAIMANT: i32 = 9;
export const S_CLAIM_ROLE: i32 = 10;
export const S_CHALLENGER: i32 = 11;
export const S_LOSER: i32 = 12;
export const S_WINNER: i32 = 13;
export const S_DECK: i32 = 14;
export const S_TIMER_TOTAL: i32 = 15; // u16, 100 ms units
export const S_TIMER_LEFT: i32 = 17; // u16, 100 ms units
export const S_EV: i32 = 19;
export const S_EV_A: i32 = 20;
export const S_EV_B: i32 = 21;
export const S_EV_ROLE: i32 = 22;
export const S_EV_AMOUNT: i32 = 23;
export const S_EV_CARD: i32 = 24;
export const S_ELIGIBLE: i32 = 25;
export const S_PASSED: i32 = 26;
export const S_READY: i32 = 27;
export const S_POOL_COUNT: i32 = 28;
export const S_POOL: i32 = 29; // 4 roles
export const S_KEEP: i32 = 33;
export const S_SHOWN_ROLE: i32 = 34;
export const S_SHOWN_CARD: i32 = 35;
export const S_BLOCKER: i32 = 36;
export const S_LOSE_CAUSE: i32 = 37;
export const S_NEXT_VARIANT: i32 = 38; // deck chosen for the next game (lobby / game over)
export const S_PLAYERS: i32 = 40; // 4 bytes each: coins, flags, role0, role1
export const S_LEN: i32 = 64;
export const F_ALIVE: i32 = 1;
export const F_REVEALED0: i32 = 2;
export const F_REVEALED1: i32 = 4;

/** Which role an action claims (0 = none). Exchange belongs to the Inquisitor in that variant. */
export function actionRole(action: i32, variant: i32): i32 {
  if (action == A_TAX) return R_DUKE;
  if (action == A_ASSASSINATE) return R_ASSASSIN;
  if (action == A_STEAL) return R_CAPTAIN;
  if (action == A_EXCHANGE) return variant != 0 ? R_INQUISITOR : R_AMBASSADOR;
  if (action == A_EXAMINE) return R_INQUISITOR;
  return R_NONE;
}

export function actionNeedsTarget(action: i32): bool {
  return action == A_COUP || action == A_ASSASSINATE || action == A_STEAL || action == A_EXAMINE;
}

export function actionCost(action: i32): i32 {
  if (action == A_COUP) return COUP_COST;
  if (action == A_ASSASSINATE) return ASSASSINATE_COST;
  return 0;
}

/** True when `role` may block `action` in this variant. */
export function canBlockWith(action: i32, role: i32, variant: i32): bool {
  if (action == A_FOREIGN_AID) return role == R_DUKE;
  if (action == A_ASSASSINATE) return role == R_CONTESSA;
  if (action == A_STEAL) {
    if (role == R_CAPTAIN) return true;
    return variant != 0 ? role == R_INQUISITOR : role == R_AMBASSADOR;
  }
  return false;
}

export function isBlockable(action: i32): bool {
  return action == A_FOREIGN_AID || action == A_ASSASSINATE || action == A_STEAL;
}

export const ROLE_NAMES: StaticArray<string> = [
  "?", "Công Tước", "Sát Thủ", "Đại Úy", "Đại Sứ", "Nữ Bá Tước", "Điều Tra Viên",
];

export const ROLE_COLORS: StaticArray<i32> = [
  0x9ca3af, 0xc084fc, 0xf87171, 0x60a5fa, 0x34d399, 0xfbbf24, 0xf472b6,
];

export const ACTION_NAMES: StaticArray<string> = [
  "", "Thu nhập", "Viện trợ", "Đảo chính", "Thu thuế", "Ám sát", "Cướp", "Đổi bài", "Thẩm vấn",
];

export const ACTION_HINTS: StaticArray<string> = [
  "", "+1 xu", "+2 xu", "-7 xu", "+3 xu", "-3 xu", "lấy 2 xu", "rút bài", "xem 1 lá",
];
