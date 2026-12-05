// Shared protocol & constants for Catte (Sắc Tê), Wasm ABI v1.
//
// Card id = rank * 4 + suit. Ranks: 0 = 2, 1 = 3, ... 8 = 10, 9 = J, 10 = Q, 11 = K, 12 = A
// (Át is the highest, 2 the lowest). Suits: 0 = ♠, 1 = ♣, 2 = ♦, 3 = ♥.

export const MAX_PLAYERS: i32 = 6;
export const SOLO_SEATS: i32 = 4;
export const DECK_SIZE: i32 = 52;
export const HAND_SIZE: i32 = 6;
export const TRICK_ROUNDS: i32 = 5; // rounds 1..5 are played card by card, round 6 is the reveal
export const NO_CARD: i32 = 255;
export const NO_SEAT: i32 = 255;
/** UP_HIST marker for a round in which the seat folded (card hidden). */
export const FOLD_MARK: i32 = 254;
export const RANK_ACE: i32 = 12;

export const PH_SHUFFLE: i32 = 0;
export const PH_PLAY: i32 = 1;
export const PH_REVEAL: i32 = 2;
export const PH_OVER: i32 = 3;

// Timings (ms)
export const SHUFFLE_MS: f32 = 2600;
export const RIFFLE_MS: f32 = 1000;
export const TURN_TIMEOUT_MS: f32 = 20000;
export const BOT_DELAY_MS: f32 = 900;
export const TRICK_PAUSE_MS: f32 = 1300;
export const REVEAL_MS: f32 = 2600;

// Scoring (shown in the result panel)
export const STAKE: i32 = 10; // thắng thường: each surviving loser pays STAKE
export const ACE_FINE: i32 = 5; // Chết Tùng: per Át never played face up

// Win kinds
export const WIN_NONE: i32 = 0;
export const WIN_NORMAL: i32 = 1;
export const WIN_TUNG: i32 = 2;
export const WIN_TRANG: i32 = 3;

// Thắng Trắng kinds (higher = higher priority)
export const TRANG_NONE: i32 = 0;
export const TRANG_NHO: i32 = 1; // six cards all below 6
export const TRANG_DONG_HOA: i32 = 2; // six cards of one suit
export const TRANG_TU_QUY: i32 = 3; // four of a kind
export const TRANG_SCALE: i32 = 100000000;

// Reliable network messages (exact lengths are enforced by the dealer)
export const MSG_HELLO: i32 = 1; // [type]
export const MSG_PLAY: i32 = 2; // [type, card]
export const MSG_FOLD: i32 = 3; // [type, card]
export const MSG_REMATCH: i32 = 4; // [type]
export const MSG_STATE: i32 = 10; // STATE_LEN bytes

// Gameplay events (one per MSG_STATE, drives FX & SFX)
export const EV_NONE: i32 = 0;
export const EV_DEAL: i32 = 1;
export const EV_PLAY: i32 = 2; // actor played `arg` face up
export const EV_FOLD: i32 = 3; // actor folded a hidden card
export const EV_TRICK_WIN: i32 = 4; // actor won round `arg`
export const EV_CHET_TUNG: i32 = 5; // arg = bitmask of seats eliminated after round 4
export const EV_REVEAL: i32 = 6; // round 6: actor = leader, target = winner
export const EV_WIN: i32 = 7; // actor won normally
export const EV_THANG_TUNG: i32 = 8;
export const EV_THANG_TRANG: i32 = 9; // arg = trắng kind

// Seat flag bits
export const FL_TON: i32 = 1;
export const FL_CHET: i32 = 2;
export const FL_ACTED: i32 = 4;
export const FL_FOLDED: i32 = 8;

// MSG_STATE layout (STATE_LEN bytes), built per seat by the dealer:
//   0 u8 MSG_STATE           1 u8 phase            2 u8 seatCount        3 u8 soloBots
//   4 u8 round (1..6)        5 u8 turn (255 none)  6 u8 leader           7 u8 highSeat
//   8 u8 highCard            9 u8 winner          10 u8 winKind         11 u8 trangKind
//  12 u16 evSeq             14 u8 evType          15 u8 evActor         16 u8 evTarget
//  17 u8 evArg              18 u16 turn timer (s) 20 u16 shuffle ms     22 u16 game number
//  24 u8 myLen              25..30 u8[6] myHand (private: only the receiving seat's cards)
//  31..36 u8[6] handCount   37..42 u8[6] foldCount 43..48 u8[6] flags   49..54 u8[6] trickCard
//  55..60 u8[6] tonCount    61..84 i32[6] scores  85..108 i32[6] delta
// 109..114 u8[6] acePenalty (only in PH_OVER)    115..120 u8[6] revealCard (round 6)
// 121..150 u8[30] upHist (seat * 5 + round - 1): face-up card, FOLD_MARK or NO_CARD
// 151..156 u8[6] trangHand (winner's hand, only for Thắng Trắng in PH_OVER)
export const STATE_LEN: i32 = 160;
export const OFF_PHASE: i32 = 1;
export const OFF_SEATS: i32 = 2;
export const OFF_BOTS: i32 = 3;
export const OFF_ROUND: i32 = 4;
export const OFF_TURN: i32 = 5;
export const OFF_LEADER: i32 = 6;
export const OFF_HIGH_SEAT: i32 = 7;
export const OFF_HIGH_CARD: i32 = 8;
export const OFF_WINNER: i32 = 9;
export const OFF_WIN_KIND: i32 = 10;
export const OFF_TRANG_KIND: i32 = 11;
export const OFF_EV_SEQ: i32 = 12;
export const OFF_EV_TYPE: i32 = 14;
export const OFF_EV_ACTOR: i32 = 15;
export const OFF_EV_TARGET: i32 = 16;
export const OFF_EV_ARG: i32 = 17;
export const OFF_TIMER: i32 = 18;
export const OFF_SHUFFLE_MS: i32 = 20;
export const OFF_GAME_NO: i32 = 22;
export const OFF_MY_LEN: i32 = 24;
export const OFF_MY_HAND: i32 = 25;
export const OFF_COUNTS: i32 = 31;
export const OFF_FOLDS: i32 = 37;
export const OFF_FLAGS: i32 = 43;
export const OFF_TRICK: i32 = 49;
export const OFF_TONS: i32 = 55;
export const OFF_SCORES: i32 = 61;
export const OFF_DELTA: i32 = 85;
export const OFF_ACE_PEN: i32 = 109;
export const OFF_REVEAL: i32 = 115;
export const OFF_UP_HIST: i32 = 121;
export const OFF_TRANG_HAND: i32 = 151;

export const INBOX_SIZE: i32 = 512;
