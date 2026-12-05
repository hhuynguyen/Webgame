// Player names (up to 4), stored as UTF-8 bytes copied in by the host.
import { tBytes, tNum, tStr } from "./host";
import { MAX_PLAYERS } from "./shared";

const NAME_CAP: i32 = 48;
const NAMES: usize = memory.data(48 * 4);
const nameLen = new StaticArray<i32>(MAX_PLAYERS);

export function setName(index: i32, src: usize, len: i32): void {
  if (index < 0 || index >= MAX_PLAYERS || len < 0) return;
  const n = min(len, NAME_CAP);
  memory.copy(NAMES + <usize>(index * NAME_CAP), src, <usize>n);
  nameLen[index] = n;
}

/** Appends seat `p`'s display name to the text buffer ("Bot N" for solo bots). */
export function tName(p: i32, soloBots: bool): void {
  if (p < 0 || p >= MAX_PLAYERS) {
    tStr("?");
    return;
  }
  if (soloBots && p > 0) {
    tStr("Bot ");
    tNum(p);
    return;
  }
  if (nameLen[p] > 0) {
    tBytes(NAMES + <usize>(p * NAME_CAP), nameLen[p]);
  } else {
    tStr("Người chơi ");
    tNum(p + 1);
  }
}
