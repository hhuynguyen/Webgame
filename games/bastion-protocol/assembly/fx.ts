// Render-only effects (tracers, blasts, floating text). Never read by the simulation,
// so peers may differ here without desyncing.

export const FX_TRACE: i32 = 0; // dotted line x0,y0 -> x1,y1
export const FX_BEAM: i32 = 1;  // glowing beam
export const FX_RING: i32 = 2;  // expanding ring at x0,y0 with radius r
export const FX_BURST: i32 = 3; // filled flash at x0,y0
export const FX_GOLD: i32 = 4;  // floating "+N" at x0,y0 (value in r)

const CAP: i32 = 256;
export const fxKind = new StaticArray<i32>(CAP);
export const fxX0 = new StaticArray<f32>(CAP);
export const fxY0 = new StaticArray<f32>(CAP);
export const fxX1 = new StaticArray<f32>(CAP);
export const fxY1 = new StaticArray<f32>(CAP);
export const fxR = new StaticArray<f32>(CAP);
export const fxColor = new StaticArray<i32>(CAP);
export const fxLife = new StaticArray<f32>(CAP); // ms left
export const fxMax = new StaticArray<f32>(CAP);
let head: i32 = 0;

export function fxCap(): i32 {
  return CAP;
}

export function fxAdd(kind: i32, x0: f32, y0: f32, x1: f32, y1: f32, r: f32, color: i32, lifeMs: f32): void {
  const i = head;
  head = (head + 1) % CAP;
  fxKind[i] = kind;
  fxX0[i] = x0;
  fxY0[i] = y0;
  fxX1[i] = x1;
  fxY1[i] = y1;
  fxR[i] = r;
  fxColor[i] = color;
  fxLife[i] = lifeMs;
  fxMax[i] = lifeMs;
}

export function fxUpdate(dtMs: f32): void {
  for (let i = 0; i < CAP; i++) {
    if (fxLife[i] > 0) fxLife[i] -= dtMs;
  }
}

export function fxClear(): void {
  for (let i = 0; i < CAP; i++) fxLife[i] = 0;
}
