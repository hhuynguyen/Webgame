// Đấu Trường Hỗn Loạn: 5v5 single-lane arena brawl with roguelite augments ("Lõi").
// WebGame Hub ABI v1, network model B (seat 0 authoritative snapshots).
import { hostClear, setOrigin, soundTick } from "./host";
import { NET_CAP, N_HEROES, PH_COUNTDOWN, PH_PLAY } from "./shared";
import * as S from "./sim";
import { setDifficulty } from "./bot";
import * as V from "./vstate";
import {
  netInit, netUpdate, netMessage, hostStart, hostRematch, hostStep, localPick, localAug, setLocalInput,
  hostCycleDifficulty, hostToggleTeamMode, lastSnapLen, setForceAllBots, slotOfSeat,
} from "./net";
import { fxClear, fxUpdate, shakeX, shakeY } from "./fx";
import { renderWorld, updateCamera } from "./render";
import { uiInput, uiPointer, uiUpdate, uiRender, uiReset, exitRequested } from "./ui";
import { setName } from "./names";

const INBOX: usize = memory.data(2048);

export function game_init(localIndex: i32, playerCount: i32, seed: i32): void {
  fxClear();
  uiReset();
  netInit(localIndex, playerCount, seed);
}

export function game_player_name(index: i32, len: i32): void {
  setName(index, INBOX, len < 0 ? 0 : (len > NET_CAP ? NET_CAP : len));
}

export function game_input(mask: i32): void {
  uiInput(mask);
}

export function game_pointer(x: f32, y: f32, buttons: i32): void {
  uiPointer(x, y, buttons);
}

export function game_update(dtMs: f32): void {
  let dt = dtMs;
  if (!(dt >= 0)) dt = 0;
  if (dt > 100) dt = 100;
  soundTick(dt);
  uiUpdate(dt);
  netUpdate(dt);
  updateCamera(dt);
  fxUpdate(dt);
}

export function game_render(): void {
  hostClear(0x070a1a);
  setOrigin(shakeX, shakeY);
  renderWorld();
  setOrigin(0, 0);
  uiRender();
}

export function game_on_packet(fromIndex: i32, len: i32): void {
  if (len <= 0 || len > NET_CAP) return;
  netMessage(fromIndex, INBOX, len);
}

export function game_on_message(fromIndex: i32, len: i32): void {
  if (len <= 0 || len > NET_CAP) return;
  netMessage(fromIndex, INBOX, len);
}

export function net_buffer_ptr(): usize {
  return INBOX;
}

export function net_buffer_size(): i32 {
  return NET_CAP;
}

export function game_should_exit(): i32 {
  return exitRequested ? 1 : 0;
}

// ---------- Test hooks (test.mjs); no default parameters ----------
export function debug_phase(): i32 { return S.phase; }
export function debug_meta_phase(): i32 { return V.metaPhase; }
export function debug_got_meta(): i32 { return V.gotMeta ? 1 : 0; }
export function debug_my_slot(): i32 { return V.mySlot; }
export function debug_slot_of_seat(seat: i32): i32 { return slotOfSeat(seat); }
export function debug_host_start(): void { hostStart(); }
export function debug_host_rematch(): void { hostRematch(); }
export function debug_pick(hero: i32): void { localPick(hero); }
export function debug_local_aug(choice: i32): void { localAug(choice); }
export function debug_cycle_difficulty(): void { hostCycleDifficulty(); }
export function debug_toggle_mode(): void { hostToggleTeamMode(); }
export function debug_set_difficulty(d: i32): void { setDifficulty(d); }
export function debug_force_bots(on: i32): void { setForceAllBots(on != 0); }
export function debug_local_input(mask: i32, presses: i32, aimValid: i32, ax: f32, ay: f32): void {
  setLocalInput(mask, presses, aimValid, ax, ay);
}
/** Runs n authoritative steps on seat 0 (only during countdown / play). */
export function debug_tick(n: i32): void {
  for (let i = 0; i < n; i++) {
    if (S.phase != PH_COUNTDOWN && S.phase != PH_PLAY) return;
    hostStep();
  }
}
export function debug_sim_ticks(): i32 { return <i32>S.simTicks; }
export function debug_match_time(): f32 { return S.matchTime; }
export function debug_winner(): i32 { return S.winner; }
export function debug_team_kills(t: i32): i32 { return S.teamKills[t & 1]; }
export function debug_hero_x(h: i32): f32 { return S.hX[h % N_HEROES]; }
export function debug_hero_y(h: i32): f32 { return S.hY[h % N_HEROES]; }
export function debug_hero_hp(h: i32): f32 { return S.hHp[h % N_HEROES]; }
export function debug_hero_maxhp(h: i32): f32 { return S.hMaxHp[h % N_HEROES]; }
export function debug_hero_alive(h: i32): i32 { return S.hAlive[h % N_HEROES]; }
export function debug_hero_level(h: i32): i32 { return S.hLevel[h % N_HEROES]; }
export function debug_hero_bot(h: i32): i32 { return S.hBot[h % N_HEROES]; }
export function debug_hero_type(h: i32): i32 { return S.hType[h % N_HEROES]; }
export function debug_hero_power(h: i32): f32 { return S.hPower[h % N_HEROES]; }
export function debug_hero_armor(h: i32): f32 { return S.hArmor[h % N_HEROES]; }
export function debug_hero_cd(h: i32, s: i32): f32 { return S.hCd[(h % N_HEROES) * 4 + (s & 3)]; }
export function debug_hero_kills(h: i32): i32 { return S.hKills[h % N_HEROES]; }
export function debug_hero_invuln(h: i32): f32 { return S.hInvulnT[h % N_HEROES]; }
export function debug_hero_aug_count(h: i32): i32 { return S.hAugN[h % N_HEROES]; }
export function debug_set_hero_pos(h: i32, x: f32, y: f32): void {
  S.hX[h % N_HEROES] = x;
  S.hY[h % N_HEROES] = y;
}
export function debug_set_hero_hp(h: i32, hp: f32): void { S.hHp[h % N_HEROES] = hp; }
export function debug_damage_hero(h: i32, amount: f32, src: i32): void { S.damageHero(h % N_HEROES, amount, src, true); }
export function debug_give_aug(h: i32, a: i32): void { S.giveAugment(h % N_HEROES, a); }
export function debug_add_xp(h: i32, amount: f32): void { S.addXp(h % N_HEROES, amount); }
export function debug_offer_open(h: i32): i32 { return S.hOfferOpen[h % N_HEROES]; }
export function debug_offer_id(h: i32, k: i32): i32 { return S.hOfferIds[(h % N_HEROES) * 3 + (k % 3)]; }
export function debug_offer_pick(h: i32): i32 { return S.hOfferPick[h % N_HEROES]; }
export function debug_rerolls(h: i32): i32 { return S.hRerolls[h % N_HEROES]; }
export function debug_aug_choose(h: i32, choice: i32, pick: i32): i32 { return S.augChoose(h % N_HEROES, choice, pick) ? 1 : 0; }
export function debug_tower_hp(i: i32): f32 { return S.tHp[i & 3]; }
export function debug_core_hp(t: i32): f32 { return S.coreHp[t & 1]; }
export function debug_damage_structure(kind: i32, i: i32, amount: f32): void { S.damageStructure((kind << 8) | i, amount); }
export function debug_force_core(t: i32, hp: f32): void { S.forceCoreHp(t & 1, hp); }
export function debug_minions(): i32 { return S.minionCount(); }
export function debug_snap_len(): i32 { return lastSnapLen(); }
export function debug_view_tick(): i32 { return <i32>V.vTick; }
export function debug_view_phase(): i32 { return V.vPhase; }
export function debug_view_hero_x(h: i32): f32 { return V.vhX1[h % N_HEROES]; }
export function debug_view_hero_y(h: i32): f32 { return V.vhY1[h % N_HEROES]; }
export function debug_view_hero_hp(h: i32): f32 { return V.vhHp[h % N_HEROES]; }
export function debug_view_kills(t: i32): i32 { return V.vKills[t & 1]; }
export function debug_view_hero_type(h: i32): i32 { return V.heroOfSlot[h % N_HEROES]; }
export function debug_view_offer_open(): i32 { return V.offerOpen ? 1 : 0; }
export function debug_view_offer_id(k: i32): i32 { return V.offerIds[k % 3]; }
export function debug_view_aug(h: i32, k: i32): i32 { return V.augs[(h % N_HEROES) * 4 + (k & 3)]; }
export function debug_view_tower_hp(i: i32): f32 { return V.vTowerHp[i & 3]; }
export function debug_view_winner(): i32 { return V.metaWinner; }
export function debug_view_difficulty(): i32 { return V.metaDifficulty; }
