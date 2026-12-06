// Player display names, copied from the host once after game_init.
import { MAX_SEATS } from "./shared";
import { tBytes, tNum, tStr } from "./host";

const NAME_CAP: i32 = 48;
const NAMES: usize = memory.data(8 * 48);
const NAME_LEN = new StaticArray<i32>(MAX_SEATS);

/** Stores the UTF-8 name of seat `index` (truncated to 48 bytes, cut at a character boundary). */
export function setName(index: i32, ptr: usize, len: i32): void {
  if (index < 0 || index >= MAX_SEATS || len <= 0) return;
  let n = len > NAME_CAP ? NAME_CAP : len;
  // Do not end inside a multi-byte UTF-8 sequence.
  while (n > 0 && n < len && (<i32>load<u8>(ptr + <usize>n) & 0xc0) == 0x80) n--;
  memory.copy(NAMES + <usize>(index * NAME_CAP), ptr, <usize>n);
  NAME_LEN[index] = n;
}

/** Appends the display name of `seat` to the text buffer, or a fallback. */
export function tName(seat: i32, humans: i32): void {
  if (seat >= 0 && seat < MAX_SEATS && seat < humans && NAME_LEN[seat] > 0) {
    tBytes(NAMES + <usize>(seat * NAME_CAP), NAME_LEN[seat]);
    return;
  }
  if (seat < humans) tStr("Người chơi ");
  else tStr("Bot ");
  tNum(seat + 1);
}
