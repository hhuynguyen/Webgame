// Shared constants, asset IDs, enums, and network message offsets for Đảo Catan.

export const MAX_PLAYERS: i32 = 6;
export const NO_OWNER: i32 = 255;
export const WIN_VP: i32 = 10;
export const TURN_TIMEOUT_MS: f32 = 30000;

export const MAX_HEXES: i32 = 30;
export const MAX_VERTICES: i32 = 80;
export const MAX_EDGES: i32 = 109;
export const MAX_PORTS: i32 = 11;
export const MAX_PROD: i32 = 36;

export const MAX_ROADS: i32 = 15;
export const MAX_SETTLEMENTS: i32 = 5;
export const MAX_CITIES: i32 = 4;

// Asset IDs matching game.json "assets" order
export const IMG_HEX_BASE: i32 = 0;    // 0..5: desert, wood, brick, sheep, wheat, ore
export const IMG_RES_BASE: i32 = 6;    // 6..10: wood, brick, sheep, wheat, ore
export const IMG_ROBBER: i32 = 11;
export const IMG_ROAD_BASE: i32 = 12;  // 12..17
export const IMG_SET_BASE: i32 = 18;   // 18..23
export const IMG_CITY_BASE: i32 = 24;  // 24..29

// Terrains (1..5 produce resource TER - 1)
export const TER_DESERT: i32 = 0;
export const TER_WOOD: i32 = 1;
export const TER_BRICK: i32 = 2;
export const TER_SHEEP: i32 = 3;
export const TER_WHEAT: i32 = 4;
export const TER_ORE: i32 = 5;

// Resources (0..4)
export const RES_WOOD: i32 = 0;
export const RES_BRICK: i32 = 1;
export const RES_SHEEP: i32 = 2;
export const RES_WHEAT: i32 = 3;
export const RES_ORE: i32 = 4;
export const NUM_RES: i32 = 5;

// Harbors / Ports
export const PORT_NONE: i32 = 0;
export const PORT_3TO1: i32 = 1;
export const PORT_WOOD: i32 = 2;
export const PORT_BRICK: i32 = 3;
export const PORT_SHEEP: i32 = 4;
export const PORT_WHEAT: i32 = 5;
export const PORT_ORE: i32 = 6;

// Buildings on vertices
export const BLD_NONE: i32 = 0;
export const BLD_SETTLEMENT: i32 = 1;
export const BLD_CITY: i32 = 2;

// Development Cards
export const DEV_KNIGHT: i32 = 0;
export const DEV_VP: i32 = 1;
export const DEV_ROAD_BUILDING: i32 = 2;
export const DEV_YEAR_OF_PLENTY: i32 = 3;
export const DEV_MONOPOLY: i32 = 4;
export const NUM_DEV: i32 = 5;
export const MAX_DEV_DECK: i32 = 34;

// Game Phases
export const PH_SETUP_SETTLEMENT: i32 = 0;
export const PH_SETUP_ROAD: i32 = 1;
export const PH_ROLL: i32 = 2;
export const PH_DISCARD: i32 = 3;
export const PH_ROBBER_MOVE: i32 = 4;
export const PH_ROBBER_STEAL: i32 = 5;
export const PH_MAIN: i32 = 6;
export const PH_ROAD_BUILDING: i32 = 7;
export const PH_GAME_OVER: i32 = 8;

// Animation Event Types
export const EV_NONE: i32 = 0;
export const EV_ROLL: i32 = 1;
export const EV_PRODUCTION: i32 = 2;
export const EV_ROBBER: i32 = 3;
export const EV_STEAL: i32 = 4;
export const EV_BUILD_ROAD: i32 = 5;
export const EV_BUILD_SETTLEMENT: i32 = 6;
export const EV_BUILD_CITY: i32 = 7;
export const EV_DEV_BUY: i32 = 8;
export const EV_DEV_PLAY: i32 = 9;
export const EV_TRADE: i32 = 10;
export const EV_LONGEST_ROAD: i32 = 11;
export const EV_LARGEST_ARMY: i32 = 12;
export const EV_WIN: i32 = 13;
export const EV_DISCARD: i32 = 14;
export const EV_MAP: i32 = 15;

// Client <-> Dealer Message Opcodes
export const MSG_HELLO: i32 = 1;
export const MSG_STATE: i32 = 2;
export const MSG_BUILD_SETTLEMENT: i32 = 3;
export const MSG_BUILD_ROAD: i32 = 4;
export const MSG_BUILD_CITY: i32 = 5;
export const MSG_ROLL: i32 = 6;
export const MSG_DISCARD: i32 = 7;
export const MSG_MOVE_ROBBER: i32 = 8;
export const MSG_STEAL_TARGET: i32 = 9;
export const MSG_BUY_DEV: i32 = 10;
export const MSG_PLAY_DEV: i32 = 11;
export const MSG_MARITIME_TRADE: i32 = 12;
export const MSG_TRADE_OFFER: i32 = 13;
export const MSG_TRADE_RESPOND: i32 = 14;
export const MSG_TRADE_CANCEL: i32 = 15;
export const MSG_END_TURN: i32 = 16;
export const MSG_REROLL_MAP: i32 = 17;
export const MSG_TOGGLE_EXTENDED: i32 = 18;
export const MSG_REMATCH: i32 = 19;

// Fixed Byte Offsets inside MSG_STATE (STATE_LEN = 560)
export const OFF_PHASE: usize = 1;
export const OFF_SEATS: usize = 2;
export const OFF_BOTS: usize = 3;
export const OFF_EXTENDED: usize = 4;
export const OFF_TURN: usize = 5;
export const OFF_SETUP_STEP: usize = 6;
export const OFF_LAST_SETUP_V: usize = 7;
export const OFF_DIE1: usize = 8;
export const OFF_DIE2: usize = 9;
export const OFF_ROBBER_HEX: usize = 10;
export const OFF_ROBBER_BLOCKED: usize = 11;
export const OFF_LONGEST_OWNER: usize = 12;
export const OFF_ARMY_OWNER: usize = 13;
export const OFF_WINNER: usize = 14;
export const OFF_DEV_PLAYED: usize = 15;
export const OFF_FREE_ROADS: usize = 16;
export const OFF_DEV_DECK_LEFT: usize = 17;
export const OFF_EV_SEQ: usize = 18;      // u16
export const OFF_EV_TYPE: usize = 20;
export const OFF_EV_ACTOR: usize = 21;
export const OFF_EV_TARGET: usize = 22;
export const OFF_EV_ARG0: usize = 23;
export const OFF_EV_ARG1: usize = 24;
export const OFF_BANK: usize = 25;        // 5 bytes
export const OFF_RES_COUNTS: usize = 30;  // 6 bytes
export const OFF_DEV_COUNTS: usize = 36;  // 6 bytes
export const OFF_KNIGHTS: usize = 42;     // 6 bytes
export const OFF_ROAD_LENS: usize = 48;   // 6 bytes
export const OFF_PUBLIC_VP: usize = 54;   // 6 bytes
export const OFF_REVEAL_VP: usize = 60;   // 6 bytes
export const OFF_DISCARD_OWED: usize = 66;// 6 bytes
export const OFF_ROADS_BUILT: usize = 72; // 6 bytes
export const OFF_SETS_BUILT: usize = 78;  // 6 bytes
export const OFF_CITIES_BUILT: usize = 84;// 6 bytes
export const OFF_MY_RES: usize = 90;      // 5 bytes
export const OFF_MY_DEV: usize = 95;      // 5 bytes
export const OFF_MY_DEV_NEW: usize = 100; // 5 bytes
export const OFF_TRADE_ACTIVE: usize = 105;
export const OFF_TRADE_FROM: usize = 106;
export const OFF_TRADE_GIVE: usize = 107; // 5 bytes
export const OFF_TRADE_WANT: usize = 112; // 5 bytes
export const OFF_HEX_TERRAIN: usize = 117;// 30 bytes
export const OFF_HEX_NUMBER: usize = 147; // 30 bytes
export const OFF_PORT_EDGE: usize = 177;  // 11 bytes
export const OFF_PORT_TYPE: usize = 188;  // 11 bytes
export const OFF_VERTEX_PACK: usize = 199;// 80 bytes
export const OFF_EDGE_OWNER: usize = 279; // 109 bytes
export const OFF_PROD_COUNT: usize = 388; // 1 byte
export const OFF_PROD_LIST: usize = 389;  // 36 * 4 = 144 bytes (ends at 533)
export const OFF_MAP_GEN: usize = 534;    // u16 map generation counter
export const OFF_TURN_TIMER: usize = 536; // u16, seconds remaining
export const OFF_TURN_TIMER_TOTAL: usize = 538; // u16, seconds per turn

export const STATE_LEN: i32 = 560;
export const INBOX_SIZE: i32 = 1024;
