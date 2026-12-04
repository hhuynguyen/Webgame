// Game Hub ABI v1 host imports and static UTF-8 text builder (supports Vietnamese).

@external("env", "clear") export declare function hostClear(color: i32): void;
@external("env", "fill_rect") export declare function fillRect(x: f32, y: f32, w: f32, h: f32, color: i32): void;
@external("env", "fill_round_rect") export declare function fillRound(x: f32, y: f32, w: f32, h: f32, r: f32, color: i32): void;
@external("env", "stroke_round_rect") export declare function strokeRound(x: f32, y: f32, w: f32, h: f32, r: f32, width: f32, color: i32): void;
@external("env", "fill_ellipse") export declare function fillEllipse(cx: f32, cy: f32, rx: f32, ry: f32, color: i32): void;
@external("env", "stroke_ellipse") export declare function strokeEllipse(cx: f32, cy: f32, rx: f32, ry: f32, width: f32, color: i32): void;
@external("env", "draw_image") export declare function drawImage(id: i32, x: f32, y: f32, w: f32, h: f32): void;
@external("env", "draw_image_rot") export declare function drawImageRot(id: i32, cx: f32, cy: f32, w: f32, h: f32, angle: f32): void;
@external("env", "draw_text") export declare function drawTextRaw(ptr: usize, len: i32, x: f32, y: f32, size: f32, color: i32): void;
@external("env", "net_send_reliable") export declare function netSendReliable(to: i32, ptr: usize, len: i32): void;
@external("env", "set_alpha") export declare function setAlpha(alpha: f32): void;
@external("env", "set_glow") export declare function setGlow(blur: f32, color: i32): void;
@external("env", "set_text_align") export declare function setTextAlign(align: i32): void;
@external("env", "set_font") export declare function setFont(style: i32): void;
@external("env", "set_text_max_width") export declare function setTextMaxWidth(width: f32): void;
@external("env", "set_origin") export declare function setOrigin(x: f32, y: f32): void;
@external("env", "play_sound") export declare function playSound(id: i32, param: i32): void;
@external("env", "rand_u32") export declare function randU32(): i32;
@external("env", "report_progress") export declare function reportProgress(stage: i32): void;

// Input mask bits (client/src/engine/input-manager.ts).
export const IN_UP: i32 = 1;       // W / ArrowUp
export const IN_DOWN: i32 = 2;     // S / ArrowDown
export const IN_LEFT: i32 = 4;     // A / ArrowLeft
export const IN_RIGHT: i32 = 8;    // D / ArrowRight
export const IN_ACTION: i32 = 16;  // Space
export const IN_ACTION2: i32 = 32; // Shift / C
export const IN_ACTION3: i32 = 64; // Z
export const IN_ACTION4: i32 = 128; // X

export const ALIGN_LEFT: i32 = 0;
export const ALIGN_CENTER: i32 = 1;
export const ALIGN_RIGHT: i32 = 2;
export const FONT_MONO: i32 = 0;
export const FONT_BOLD: i32 = 1;
export const FONT_SANS: i32 = 2;

// Sound presets from client/src/engine/audio.ts
export const SND_HIT: i32 = 12;
export const SND_GO: i32 = 14;
export const SND_READY: i32 = 17;
export const SND_RUMBLE: i32 = 18;
export const SND_DANGER: i32 = 19;
export const SND_COIN: i32 = 21;
export const SND_SHIELD: i32 = 23;
export const SND_MOVE: i32 = 0;
export const SND_LOCK: i32 = 2;
export const SND_PERFECT: i32 = 10;
export const SND_TICK: i32 = 13;
export const SND_WIN: i32 = 15;
export const SND_LOSE: i32 = 16;
export const SND_CANCEL: i32 = 20;
export const SND_SLASH: i32 = 22;
export const SND_FLIP: i32 = 24;
export const SND_BOOM: i32 = 25;
export const SND_BUZZER: i32 = 26;
export const SND_SHUFFLE: i32 = 28;
export const SND_SHATTER: i32 = 30;
export const SND_TURN: i32 = 31;

const TEXT_CAP: i32 = 320;
const TEXT_BUF: usize = memory.data(320);
let textLen: i32 = 0;

export function tReset(): void {
  textLen = 0;
}

function tByte(b: i32): void {
  store<u8>(TEXT_BUF + <usize>textLen, <u8>b);
  textLen++;
}

/** Appends one UTF-16 BMP code unit as UTF-8. */
export function tChar(code: i32): void {
  if (code < 0x80) {
    if (textLen + 1 > TEXT_CAP) return;
    tByte(code);
  } else if (code < 0x800) {
    if (textLen + 2 > TEXT_CAP) return;
    tByte(0xc0 | (code >> 6));
    tByte(0x80 | (code & 0x3f));
  } else {
    if (textLen + 3 > TEXT_CAP) return;
    tByte(0xe0 | (code >> 12));
    tByte(0x80 | ((code >> 6) & 0x3f));
    tByte(0x80 | (code & 0x3f));
  }
}

export function tStr(s: string): void {
  for (let i = 0; i < s.length; i++) tChar(s.charCodeAt(i));
}

export function tBytes(ptr: usize, len: i32): void {
  if (textLen + len > TEXT_CAP) return;
  memory.copy(TEXT_BUF + <usize>textLen, ptr, <usize>len);
  textLen += len;
}

export function tNum(value: i32): void {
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
  if (textLen + digits > TEXT_CAP) return;
  const start = textLen;
  textLen += digits;
  for (let i = digits - 1; i >= 0; i--) {
    store<u8>(TEXT_BUF + <usize>(start + i), <u8>(48 + n % 10));
    n /= 10;
  }
}

export function tDraw(x: f32, y: f32, size: f32, color: i32): void {
  drawTextRaw(TEXT_BUF, textLen, x, y, size, color);
}

export function text(s: string, x: f32, y: f32, size: f32, color: i32): void {
  tReset();
  tStr(s);
  tDraw(x, y, size, color);
}
