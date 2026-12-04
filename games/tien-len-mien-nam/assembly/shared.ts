// Shared protocol & constants for Tiến Lên Miền Nam (ABI v1).

export const MAX_PLAYERS: i32 = 4;
export const DECK_SIZE: i32 = 52;
export const HAND_MAX: i32 = 13;

export const PH_SHUFFLE: i32 = 0;
export const PH_PLAYING: i32 = 1;
export const PH_ROUND_OVER: i32 = 2;

// Shuffle + deal animation: riffle for RIFFLE_MS, then deal the cards one by one.
export const SHUFFLE_MS: f32 = 2800;
export const RIFFLE_MS: f32 = 1100;
export const TURN_TIMEOUT_MS: f32 = 30000;

// Reliable network messages
export const MSG_HELLO: i32 = 1;
export const MSG_PLAY: i32 = 2;   // [type, count, card0..card12]
export const MSG_PASS: i32 = 3;   // [type]
export const MSG_REMATCH: i32 = 4; // [type]
export const MSG_STATE: i32 = 10; // 128 bytes

// Special gameplay event ids (mirrored in MSG_STATE for animations & SFX)
export const EV_NONE: i32 = 0;
export const EV_DEAL: i32 = 1;
export const EV_PLAY: i32 = 2;
export const EV_PASS: i32 = 3;
export const EV_HEO: i32 = 4;
export const EV_CHAT_HEO: i32 = 5;
export const EV_CHAT_DOI_HEO: i32 = 6;
export const EV_3_DOI_THONG: i32 = 7;
export const EV_TU_QUY: i32 = 8;
export const EV_4_DOI_THONG: i32 = 9;
export const EV_TOI_TRANG: i32 = 10;
export const EV_ROUND_WIN: i32 = 11;

// Combo types
export const COMBO_INVALID: i32 = 0;
export const COMBO_SINGLE: i32 = 1;
export const COMBO_PAIR: i32 = 2;
export const COMBO_TRIPLE: i32 = 3;
export const COMBO_STRAIGHT: i32 = 4;
export const COMBO_FOUR: i32 = 5;
export const COMBO_CONSEC_PAIRS: i32 = 6;

// Tới Trắng kinds
export const TOI_NONE: i32 = 0;
export const TOI_SANH_RONG: i32 = 1;
export const TOI_TU_QUY_2: i32 = 2;
export const TOI_5_DOI_THONG: i32 = 3;
export const TOI_6_DOI: i32 = 4;
export const TOI_TU_QUY_3: i32 = 5;

// MSG_STATE layout (128 bytes):
//   0 u8  MSG_STATE
//   1 u8  phase
//   2 u8  seatCount (2..4)
//   3 u8  soloBots (1 if single-player vs bots)
//   4 u8  turn (0..3)
//   5 u8  tableOwner (0..3 or 255)
//   6 u8  mustCard: card the opening play must contain (3♠, or the lowest dealt card), 255 = none
//   7 u8  winner (0..3 or 255)
//   8 u16 round
//  10 u16 evSeq
//  12 u8  evType
//  13 u8  evActor
//  14 u8  evTarget
//  15 i8  evBonus
//  16..19  u8[4] handCount
//  20..23  u8[4] passed
//  24..39  i32[4] scores
//  40..43  u8[4] thoiPenalty
//  44 u8  myHandLen
//  45 u8  tableLen
//  46 u8  tableType
//  47 u8  tableHigh
//  48..60  u8[13] myHand
//  61..73  u8[13] tableCards
//  74 u8  toiTrangKind
//  75 u8  reserved
//  76 u16 shuffleMs
export const STATE_LEN: i32 = 128;
export const OFF_PHASE: i32 = 1;
export const OFF_SEATS: i32 = 2;
export const OFF_BOTS: i32 = 3;
export const OFF_TURN: i32 = 4;
export const OFF_TABLE_OWNER: i32 = 5;
export const OFF_MUST_CARD: i32 = 6;
export const NO_CARD: i32 = 255;
export const OFF_WINNER: i32 = 7;
export const OFF_ROUND: i32 = 8;
export const OFF_EV_SEQ: i32 = 10;
export const OFF_EV_TYPE: i32 = 12;
export const OFF_EV_ACTOR: i32 = 13;
export const OFF_EV_TARGET: i32 = 14;
export const OFF_EV_BONUS: i32 = 15;
export const OFF_COUNTS: i32 = 16;
export const OFF_PASSED: i32 = 20;
export const OFF_SCORES: i32 = 24;
export const OFF_THOI: i32 = 40;
export const OFF_MY_LEN: i32 = 44;
export const OFF_TBL_LEN: i32 = 45;
export const OFF_TBL_TYPE: i32 = 46;
export const OFF_TBL_HIGH: i32 = 47;
export const OFF_MY_HAND: i32 = 48;
export const OFF_TBL_CARDS: i32 = 61;
export const OFF_TOI_TRANG: i32 = 74;
export const OFF_SHUFFLE_MS: i32 = 76;
export const OFF_TURN_TIMER: i32 = 78;
