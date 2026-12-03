// Game Hub ABI v1 host imports and shared input/sound constants.

@external("env", "clear") export declare function hostClear(color: i32): void;
@external("env", "fill_rect") export declare function fillRect(x: f32, y: f32, w: f32, h: f32, color: i32): void;
@external("env", "draw_text") export declare function drawTextRaw(ptr: usize, len: i32, x: f32, y: f32, size: f32, color: i32): void;
@external("env", "net_send") export declare function netSend(ptr: usize, len: i32): void;
@external("env", "set_alpha") export declare function setAlpha(alpha: f32): void;
@external("env", "set_glow") export declare function setGlow(blur: f32, color: i32): void;
@external("env", "set_text_align") export declare function setTextAlign(align: i32): void;
@external("env", "set_font") export declare function setFont(style: i32): void;
@external("env", "play_sound") export declare function playSound(id: i32, param: i32): void;

// Input mask bits (client/src/engine/input-manager.ts).
export const IN_UP: i32 = 1;       // Up / W      -> rotate CW
export const IN_DOWN: i32 = 2;     // Down / S    -> soft drop
export const IN_LEFT: i32 = 4;     // Left / A
export const IN_RIGHT: i32 = 8;    // Right / D
export const IN_ACTION: i32 = 16;  // Space / J   -> hard drop
export const IN_ACTION2: i32 = 32; // Shift / C   -> hold
export const IN_ACTION3: i32 = 64; // Z           -> rotate CCW
export const IN_ACTION4: i32 = 128; // X          -> rotate CW

// Sound presets (client/src/engine/audio.ts).
export const SND_MOVE: i32 = 0;
export const SND_ROTATE: i32 = 1;
export const SND_LOCK: i32 = 2;
export const SND_HARD_DROP: i32 = 3;
export const SND_HOLD: i32 = 4;
export const SND_CLEAR: i32 = 5;
export const SND_TETRIS: i32 = 6;
export const SND_SPIN: i32 = 7;
export const SND_COMBO: i32 = 8;
export const SND_B2B: i32 = 9;
export const SND_PERFECT: i32 = 10;
export const SND_ATTACK: i32 = 11;
export const SND_HIT: i32 = 12;
export const SND_TICK: i32 = 13;
export const SND_GO: i32 = 14;
export const SND_WIN: i32 = 15;
export const SND_LOSE: i32 = 16;
export const SND_SPIN_READY: i32 = 17;
export const SND_GARBAGE_RISE: i32 = 18;
export const SND_DANGER: i32 = 19;
export const SND_CANCEL: i32 = 20;

// ---------- Text builder (no allocations: writes ASCII into a static buffer) ----------

const TEXT_CAP: i32 = 64;
const TEXT_BUF: usize = memory.data(64);
let textLen: i32 = 0;

export function tReset(): void {
  textLen = 0;
}

export function tChar(code: i32): void {
  if (textLen >= TEXT_CAP) return;
  store<u8>(TEXT_BUF + <usize>textLen, <u8>code);
  textLen++;
}

export function tStr(s: string): void {
  for (let i = 0; i < s.length; i++) tChar(s.charCodeAt(i));
}

export function tNum(value: i32, minDigits: i32 = 1): void {
  let n = value;
  if (n < 0) {
    tChar(45);
    n = -n;
  }
  let digits = 1;
  let p = 10;
  while (digits < 10 && p <= n) {
    digits++;
    p *= 10;
  }
  for (let i = digits; i < minDigits; i++) tChar(48);
  if (textLen + digits > TEXT_CAP) return;
  const start = textLen;
  textLen += digits;
  for (let i = digits - 1; i >= 0; i--) {
    store<u8>(TEXT_BUF + <usize>(start + i), <u8>(48 + n % 10));
    n /= 10;
  }
}

/** Fixed-point decimal: tFixed(1234, 2) -> "12.34". */
export function tFixed(hundredths: i32): void {
  tNum(hundredths / 100);
  tChar(46);
  tNum(hundredths % 100, 2);
}

export function tDraw(x: f32, y: f32, size: f32, color: i32): void {
  drawTextRaw(TEXT_BUF, textLen, x, y, size, color);
}

export function text(s: string, x: f32, y: f32, size: f32, color: i32): void {
  tReset();
  tStr(s);
  tDraw(x, y, size, color);
}
