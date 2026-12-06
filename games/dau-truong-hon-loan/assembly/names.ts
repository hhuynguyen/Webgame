// Player display names (UTF-8, from game_player_name).
import { MAX_SEATS } from "./shared";
import { tBytes, tStr, tNum } from "./host";

const NAME_CAP: i32 = 48;
const NAMES: usize = memory.data(48 * 4);
const nameLen = new StaticArray<i32>(MAX_SEATS);

/** Stores the UTF-8 name of a seat. */
export function setName(seat: i32, ptr: usize, len: i32): void {
  if (seat < 0 || seat >= MAX_SEATS) return;
  let n = len < 0 ? 0 : (len > NAME_CAP ? NAME_CAP : len);
  // never cut a UTF-8 sequence in half
  while (n > 0 && n < len && (load<u8>(ptr + <usize>n) & 0xc0) == 0x80) n--;
  memory.copy(NAMES + <usize>(seat * NAME_CAP), ptr, <usize>n);
  nameLen[seat] = n;
}

/** Appends the seat's name (or "Người chơi N") to the text builder. */
export function tSeatName(seat: i32): void {
  if (seat >= 0 && seat < MAX_SEATS && nameLen[seat] > 0) {
    tBytes(NAMES + <usize>(seat * NAME_CAP), nameLen[seat]);
    return;
  }
  tStr("Người chơi ");
  tNum(seat + 1);
}
