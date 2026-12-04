/** Bit flags passed to the Wasm module through `game_input(mask)`. Part of ABI v1. */
export const InputBit = {
  Up: 1 << 0,
  Down: 1 << 1,
  Left: 1 << 2,
  Right: 1 << 3,
  Action: 1 << 4,
  Action2: 1 << 5,
  Action3: 1 << 6,
  Action4: 1 << 7,
} as const;

const KEY_BINDINGS: Readonly<Record<string, number>> = {
  KeyW: InputBit.Up,
  ArrowUp: InputBit.Up,
  KeyS: InputBit.Down,
  ArrowDown: InputBit.Down,
  KeyA: InputBit.Left,
  ArrowLeft: InputBit.Left,
  KeyD: InputBit.Right,
  ArrowRight: InputBit.Right,
  Space: InputBit.Action,
  KeyJ: InputBit.Action,
  KeyK: InputBit.Action2,
  KeyC: InputBit.Action2,
  ShiftLeft: InputBit.Action2,
  ShiftRight: InputBit.Action2,
  KeyZ: InputBit.Action3,
  KeyX: InputBit.Action4,
};

export interface PointerState {
  /** Position in logical game coordinates (manifest canvas width/height). */
  x: number;
  y: number;
  /** Bitmask, same as MouseEvent.buttons. */
  buttons: number;
}

function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

/** Captures keyboard (window) and pointer (canvas) input into a compact state. */
export class InputManager {
  private readonly canvas: HTMLCanvasElement;
  private logicalWidth = 0;
  private logicalHeight = 0;
  private keyMask = 0;
  private readonly pointerState: PointerState = { x: 0, y: 0, buttons: 0 };
  // Buttons pressed since the last frame, so a click shorter than one frame is not lost.
  private pressedLatch = 0;
  private readonly frameState: PointerState = { x: 0, y: 0, buttons: 0 };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.reset);
    canvas.addEventListener('pointermove', this.onPointer);
    canvas.addEventListener('pointerdown', this.onPointer);
    canvas.addEventListener('pointerup', this.onPointer);
    canvas.addEventListener('contextmenu', this.preventDefault);
  }

  setLogicalSize(width: number, height: number): void {
    this.logicalWidth = width;
    this.logicalHeight = height;
  }

  get mask(): number {
    return this.keyMask;
  }

  get pointer(): Readonly<PointerState> {
    return this.pointerState;
  }

  /** Pointer state for one frame: includes presses released before this frame. Call once per frame. */
  readPointerFrame(): Readonly<PointerState> {
    this.frameState.x = this.pointerState.x;
    this.frameState.y = this.pointerState.y;
    this.frameState.buttons = this.pointerState.buttons | this.pressedLatch;
    this.pressedLatch = 0;
    return this.frameState;
  }

  detach(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.reset);
    this.canvas.removeEventListener('pointermove', this.onPointer);
    this.canvas.removeEventListener('pointerdown', this.onPointer);
    this.canvas.removeEventListener('pointerup', this.onPointer);
    this.canvas.removeEventListener('contextmenu', this.preventDefault);
    this.reset();
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const bit = KEY_BINDINGS[event.code];
    if (bit === undefined || isTypingTarget(event.target)) return;
    event.preventDefault(); // stop arrows/space from scrolling the page
    this.keyMask |= bit;
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    const bit = KEY_BINDINGS[event.code];
    if (bit !== undefined) this.keyMask &= ~bit;
  };

  private readonly onPointer = (event: PointerEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const targetW = this.logicalWidth > 0 ? this.logicalWidth : this.canvas.width;
    const targetH = this.logicalHeight > 0 ? this.logicalHeight : this.canvas.height;
    this.pointerState.x = ((event.clientX - rect.left) * targetW) / rect.width;
    this.pointerState.y = ((event.clientY - rect.top) * targetH) / rect.height;
    this.pointerState.buttons = event.buttons;
    if (event.type === 'pointerdown') this.pressedLatch |= event.buttons;
  };

  private readonly preventDefault = (event: Event): void => {
    event.preventDefault();
  };

  private readonly reset = (): void => {
    this.keyMask = 0;
    this.pointerState.buttons = 0;
    this.pressedLatch = 0;
  };
}
