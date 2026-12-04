// Texas Hold'em state protocol and shared constants (Game Hub ABI v1).

export const MAX_PLAYERS: i32 = 6;
export const DECK_SIZE: i32 = 52;
export const HOLE_CARDS: i32 = 2;
export const BOARD_CARDS: i32 = 5;
export const STARTING_STACK: i32 = 1000;
export const SMALL_BLIND: i32 = 10;
export const BIG_BLIND: i32 = 20;
export const TURN_TIMEOUT_MS: f32 = 30000;
export const STATE_LEN: i32 = 115;

export const PH_WAIT: i32 = 0;
export const PH_PREFLOP: i32 = 1;
export const PH_FLOP: i32 = 2;
export const PH_TURN: i32 = 3;
export const PH_RIVER: i32 = 4;
export const PH_SHOWDOWN: i32 = 5;
export const PH_TOURNAMENT_OVER: i32 = 6;

export const ACT_FOLD: i32 = 0;
export const ACT_CHECK_CALL: i32 = 1;
export const ACT_RAISE: i32 = 2;
export const ACT_ALL_IN: i32 = 3;

export const MSG_HELLO: i32 = 1;
export const MSG_ACTION: i32 = 2;
export const MSG_NEXT_HAND: i32 = 3;
export const MSG_STATE: i32 = 10;

export const EV_NONE: i32 = 0;
export const EV_DEAL: i32 = 1;
export const EV_ACTION: i32 = 2;
export const EV_FLOP: i32 = 3;
export const EV_TURN: i32 = 4;
export const EV_RIVER: i32 = 5;
export const EV_SHOWDOWN: i32 = 6;
export const EV_WIN: i32 = 7;

export const HAND_HIGH_CARD: i32 = 0;
export const HAND_PAIR: i32 = 1;
export const HAND_TWO_PAIR: i32 = 2;
export const HAND_TRIPS: i32 = 3;
export const HAND_STRAIGHT: i32 = 4;
export const HAND_FLUSH: i32 = 5;
export const HAND_FULL_HOUSE: i32 = 6;
export const HAND_QUADS: i32 = 7;
export const HAND_STRAIGHT_FLUSH: i32 = 8;

export const NO_SEAT: i32 = 255;
export const NO_CARD: i32 = 255;

// MSG_STATE byte layout. All peers receive only their own hole cards until showdown.
export const OFF_PHASE: i32 = 1;
export const OFF_SEATS: i32 = 2;
export const OFF_BOTS: i32 = 3;
export const OFF_BUTTON: i32 = 4;
export const OFF_TURN: i32 = 5;
export const OFF_WINNER: i32 = 6;
export const OFF_BOARD_LEN: i32 = 7;
export const OFF_EV_SEQ: i32 = 8;
export const OFF_EV_TYPE: i32 = 10;
export const OFF_EV_ACTOR: i32 = 11;
export const OFF_WIN_CATEGORY: i32 = 12;
export const OFF_CURRENT_BET: i32 = 14;
export const OFF_MIN_RAISE: i32 = 16;
export const OFF_POT: i32 = 18;
export const OFF_HAND_NO: i32 = 22;
export const OFF_STACKS: i32 = 24;
export const OFF_STREET_BETS: i32 = 48;
export const OFF_CONTRIBUTIONS: i32 = 60;
export const OFF_FOLDED: i32 = 84;
export const OFF_ALL_IN: i32 = 90;
export const OFF_HOLES: i32 = 96;
export const OFF_BOARD: i32 = 108;
export const OFF_TURN_TIMER: i32 = 113;

export function isBettingPhase(value: i32): bool {
  return value >= PH_PREFLOP && value <= PH_RIVER;
}
