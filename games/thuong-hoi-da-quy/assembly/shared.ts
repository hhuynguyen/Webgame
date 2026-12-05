// Shared constants, enums and the network packet layout for Thương Hội Đá Quý.

export const MAX_PLAYERS: i32 = 4;
export const SOLO_SEATS: i32 = 4; // solo: 1 human + 3 bots

// Gem colors 0..4, gold (wild) is token kind 5.
export const COLORS: i32 = 5;
export const GOLD: i32 = 5;
export const TOKEN_KINDS: i32 = 6;
export const C_RUBY: i32 = 0;
export const C_SAPPHIRE: i32 = 1;
export const C_EMERALD: i32 = 2;
export const C_DIAMOND: i32 = 3;
export const C_ONYX: i32 = 4;

export const TIERS: i32 = 3;
export const MARKET_SLOTS: i32 = 4;
export const DECK_SLOT: i32 = 4; // reserve slot index meaning "blind from the deck"
export const SRC_RESERVED: i32 = 3; // buy source meaning "from my reserved cards"
export const DECK_CAP: i32 = 40;
export const MAX_RESERVED: i32 = 3;
export const MAX_TOKENS: i32 = 10;
export const WIN_POINTS: i32 = 15;
export const PATRON_POINTS: i32 = 3;
export const MAX_PATRONS: i32 = 5;
export const GOLD_SUPPLY: i32 = 5;
export const DOUBLE_MIN: i32 = 4; // bank must hold at least this many to take 2 of a color

export const CARD_COUNT: i32 = 90;
export const PATRON_COUNT: i32 = 10;
export const NO_CARD: i32 = 255;
export const NO_SEAT: i32 = 255;
export const NO_COLOR: i32 = 255;
/** A reserved card hidden from this viewer is sent as HIDDEN_BASE + tier. */
export const HIDDEN_BASE: i32 = 200;

// Timing
export const BOT_DELAY_MS: f32 = 1100;
export const BOT_DISCARD_MS: f32 = 450;
export const TURN_TIMEOUT_MS: f32 = 60000;
export const HELLO_MS: f32 = 500;

// Network
export const INBOX_SIZE: i32 = 1024;
export const STATE_LEN: i32 = 128;

export const MSG_HELLO: i32 = 1; // [type]
export const MSG_TAKE: i32 = 2; // [type, n, c0, c1, c2]
export const MSG_RESERVE: i32 = 3; // [type, tier, slot(0..3 | 4 = deck)]
export const MSG_BUY: i32 = 4; // [type, src(0..2 tier | 3 reserved), idx]
export const MSG_DISCARD: i32 = 5; // [type, color]
export const MSG_PASS: i32 = 6; // [type]
export const MSG_REMATCH: i32 = 7; // [type]
export const MSG_STATE: i32 = 10;

export const LEN_TAKE: i32 = 5;
export const LEN_RESERVE: i32 = 3;
export const LEN_BUY: i32 = 3;
export const LEN_DISCARD: i32 = 2;

// Phases
export const PH_PLAY: i32 = 0;
export const PH_DISCARD: i32 = 1;
export const PH_OVER: i32 = 2;

// Events (one per MSG_STATE, identified by a wrapping sequence number)
export const EV_NONE: i32 = 0;
export const EV_START: i32 = 1;
export const EV_TAKE: i32 = 2; // a, b, c = colors (255 = none), d = count
export const EV_RESERVE: i32 = 3; // a = card (or hidden), b = tier, c = slot, d = got gold
export const EV_BUY: i32 = 4; // a = card, b = src, c = idx, d = points
export const EV_PATRON: i32 = 5; // a = patron id, b = slot
export const EV_DISCARD: i32 = 6; // a = color
export const EV_PASS: i32 = 7;
export const EV_FINAL: i32 = 8; // actor reached the goal: last round starts
export const EV_OVER: i32 = 9; // actor = winner
export const EV_TIMEOUT: i32 = 10; // actor ran out of time, auto-play

// MSG_STATE layout (STATE_LEN bytes)
export const OFF_TYPE: i32 = 0;
export const OFF_SEATS: i32 = 1;
export const OFF_PHASE: i32 = 2;
export const OFF_TURN: i32 = 3;
export const OFF_SOLO: i32 = 4;
export const OFF_GAME_NO: i32 = 5;
export const OFF_FINAL: i32 = 6;
export const OFF_WINNER: i32 = 7;
export const OFF_BANK: i32 = 8; // 6
export const OFF_MARKET: i32 = 14; // 12 = tier * 4 + slot
export const OFF_DECK: i32 = 26; // 3
export const OFF_PATRONS: i32 = 29; // 5
export const OFF_PATRON_OWNER: i32 = 34; // 5
export const OFF_SEAT_BASE: i32 = 39; // MAX_PLAYERS * SEAT_BLOCK
export const SEAT_BLOCK: i32 = 18;
export const SB_TOKENS: i32 = 0; // 6
export const SB_BONUS: i32 = 6; // 5
export const SB_POINTS: i32 = 11;
export const SB_CARDS: i32 = 12;
export const SB_RES_N: i32 = 13;
export const SB_RES: i32 = 14; // 3
export const SB_PATRONS: i32 = 17;
export const OFF_EV_SEQ: i32 = 111;
export const OFF_EV_TYPE: i32 = 112;
export const OFF_EV_ACTOR: i32 = 113;
export const OFF_EV_A: i32 = 114;
export const OFF_EV_B: i32 = 115;
export const OFF_EV_C: i32 = 116;
export const OFF_EV_D: i32 = 117;
export const OFF_TIMER: i32 = 118; // seconds left in this turn (0 = no limit)
export const OFF_TURN_NO: i32 = 119; // u16
export const OFF_START_SEAT: i32 = 121;
