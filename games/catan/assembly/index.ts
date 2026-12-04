// Đảo Catan: Settlers of Catan Wasm Plugin (ABI v1).
// Supports Classic 19-hex (1-4P) and Extended 30-hex (5-6P), Solo vs 3 Catan-Simulator Bots.

import {
  HEX_NUMBER, HEX_TERRAIN, HEX_NEIGH_COUNT, HEX_NEIGHS, HEX_VERTS, PORT_EDGE,
  PORT_TYPE, edgeCount, hexCount, isExtended, portCount, vertexCount,
} from "./board";
import {
  dealerDebugGetRes, dealerDebugGetVP, dealerDebugPlaceBuilding,
  dealerDebugPlaceRoad, dealerDebugRoll, dealerDebugSetBank,
  dealerDebugSetDev, dealerDebugSetHex, dealerDebugSetPort,
  dealerDebugSetRes, dealerDebugSetRobber, dealerDebugSetTurnPhase, dealerDebugTimer,
  dealerDebugStepBots, dealerDebugToggleExtended, dealerHandle, dealerInit,
  dealerUpdate,
} from "./dealer";
import { fxSeed } from "./fx";
import { setName } from "./names";
import { INBOX_SIZE, MSG_STATE } from "./shared";
import {
  viewDebugArmyOwner, viewDebugDiscardOwed, viewDebugHasState,
  viewDebugLongestOwner, viewDebugMyDev, viewDebugMyDevNew, viewDebugMyRes,
  viewDebugPhase, viewDebugPublicVP, viewDebugResCount, viewDebugRoadLen,
  viewDebugRobberHex, viewDebugTurn, viewDebugWinner, viewInit, viewInput,
  viewOnState, viewPointer, viewRender, viewUpdate,
} from "./view";

const INBOX: usize = memory.data(1024);

let localIndex: i32 = 0;
let isDealer: bool = false;

export function game_init(local: i32, count: i32, seed: i32): void {
  localIndex = local;
  isDealer = local == 0;
  const players = max(1, min(6, count));
  fxSeed(seed ^ (local * 0x45d9f3b));
  viewInit(local, players);
  if (isDealer) {
    dealerInit(players, local);
    dealerUpdate(0);
  }
}

export function game_player_name(index: i32, len: i32): void {
  setName(index, INBOX, min(len, INBOX_SIZE));
}

export function game_input(mask: i32): void {
  viewInput(mask);
}

export function game_pointer(x: f32, y: f32, buttons: i32): void {
  viewPointer(x, y, buttons);
}

export function game_update(dt: f32): void {
  if (isDealer) dealerUpdate(dt);
  viewUpdate(dt);
}

export function game_render(): void {
  viewRender();
}

export function game_on_message(from: i32, len: i32): void {
  if (len <= 0 || len > INBOX_SIZE) return;
  if (isDealer) {
    dealerHandle(from, INBOX, len);
  } else if (from == 0 && <i32>load<u8>(INBOX) == MSG_STATE) {
    viewOnState(INBOX, len);
  }
}

export function game_on_packet(from: i32, len: i32): void {
  game_on_message(from, len);
}

export function net_buffer_ptr(): usize {
  return INBOX;
}

export function net_buffer_size(): i32 {
  return INBOX_SIZE;
}

// ---------- Test Hooks (zero default params!) ----------
export function debug_hex_count(): i32 { return hexCount; }
export function debug_vertex_count(): i32 { return vertexCount; }
export function debug_edge_count(): i32 { return edgeCount; }
export function debug_port_count(): i32 { return portCount; }
export function debug_is_extended(): bool { return isExtended; }
export function debug_hex_terrain(h: i32): i32 { return <i32>HEX_TERRAIN[h]; }
export function debug_hex_number(h: i32): i32 { return <i32>HEX_NUMBER[h]; }
export function debug_hex_neigh_count(h: i32): i32 { return <i32>HEX_NEIGH_COUNT[h]; }
export function debug_hex_neigh(h: i32, i: i32): i32 { return <i32>HEX_NEIGHS[h * 6 + i]; }
export function debug_hex_vert(h: i32, k: i32): i32 { return <i32>HEX_VERTS[h * 6 + k]; }
export function debug_port_edge(i: i32): i32 { return <i32>PORT_EDGE[i]; }
export function debug_port_type(i: i32): i32 { return <i32>PORT_TYPE[i]; }

export function debug_set_res(seat: i32): void { if (isDealer) dealerDebugSetRes(seat, INBOX); }
export function debug_set_bank(): void { if (isDealer) dealerDebugSetBank(INBOX); }
export function debug_set_dev(seat: i32): void { if (isDealer) dealerDebugSetDev(seat, INBOX); }
export function debug_set_hex(h: i32, ter: i32, num: i32): void { if (isDealer) dealerDebugSetHex(h, ter, num); }
export function debug_set_robber(h: i32): void { if (isDealer) dealerDebugSetRobber(h); }
export function debug_set_port(pIdx: i32, e: i32, pt: i32): void { if (isDealer) dealerDebugSetPort(pIdx, e, pt); }
export function debug_set_turn_phase(seat: i32, ph: i32): void { if (isDealer) dealerDebugSetTurnPhase(seat, ph); }
export function debug_timer(): i32 { return isDealer ? dealerDebugTimer() : 0; }
export function debug_place_building(seat: i32, v: i32, bld: i32): void { if (isDealer) dealerDebugPlaceBuilding(seat, v, bld); }
export function debug_place_road(seat: i32, e: i32): void { if (isDealer) dealerDebugPlaceRoad(seat, e); }
export function debug_roll(d1: i32, d2: i32): bool { return isDealer ? dealerDebugRoll(d1, d2) : false; }
export function debug_toggle_extended(ext: bool): void { if (isDealer) dealerDebugToggleExtended(ext); }
export function debug_get_res(seat: i32, r: i32): i32 { return isDealer ? dealerDebugGetRes(seat, r) : -1; }
export function debug_get_vp(seat: i32): i32 { return isDealer ? dealerDebugGetVP(seat) : -1; }
export function debug_step_bots(): void { if (isDealer) dealerDebugStepBots(); }

export function debug_phase(): i32 { return viewDebugPhase(); }
export function debug_turn(): i32 { return viewDebugTurn(); }
export function debug_winner(): i32 { return viewDebugWinner(); }
export function debug_longest_owner(): i32 { return viewDebugLongestOwner(); }
export function debug_army_owner(): i32 { return viewDebugArmyOwner(); }
export function debug_robber_hex(): i32 { return viewDebugRobberHex(); }
export function debug_has_state(): bool { return viewDebugHasState(); }
export function debug_res_count(p: i32): i32 { return viewDebugResCount(p); }
export function debug_public_vp(p: i32): i32 { return viewDebugPublicVP(p); }
export function debug_my_res(r: i32): i32 { return viewDebugMyRes(r); }
export function debug_my_dev(d: i32): i32 { return viewDebugMyDev(d); }
export function debug_my_dev_new(d: i32): i32 { return viewDebugMyDevNew(d); }
export function debug_road_len(p: i32): i32 { return viewDebugRoadLen(p); }
export function debug_discard_owed(p: i32): i32 { return viewDebugDiscardOwed(p); }
