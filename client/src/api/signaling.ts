import { isRecord } from '../lib/guards';
import type { ClientMessage, ServerMessage } from './protocol';

const SERVER_MESSAGE_TYPES: ReadonlySet<string> = new Set<ServerMessage['type']>([
  'auth_ok',
  'rooms',
  'room_state',
  'room_left',
  'signal',
  'game_start',
  'error',
  'notice',
  'online_users',
  'presence',
  'presence_off',
  'chat_history',
  'chat',
  'friends',
  'dm',
  'dm_history',
]);

function isServerMessage(value: unknown): value is ServerMessage {
  return isRecord(value) && typeof value.type === 'string' && SERVER_MESSAGE_TYPES.has(value.type);
}

export interface SignalingHandlers {
  onMessage: (message: ServerMessage) => void;
  /** Binary frames (game packets relayed by the server). */
  onBinary: (data: ArrayBuffer) => void;
  onClose: (code: number, reason: string) => void;
}

const MAX_BUFFERED_BINARY = 256 * 1024;

function signalingUrl(): string {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${location.host}/ws`;
}

/** Thin WebSocket wrapper: authenticates with the first message, then exchanges JSON. */
export class SignalingClient {
  private ws: WebSocket | null = null;
  private readonly handlers: SignalingHandlers;

  constructor(handlers: SignalingHandlers) {
    this.handlers = handlers;
  }

  connect(token: string): void {
    this.close();
    const ws = new WebSocket(signalingUrl());
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'auth', token } satisfies ClientMessage));
    };
    ws.onmessage = (event: MessageEvent<unknown>) => {
      if (this.ws !== ws) return;
      if (event.data instanceof ArrayBuffer) {
        this.handlers.onBinary(event.data);
        return;
      }
      if (typeof event.data !== 'string') return;
      let data: unknown;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      if (isServerMessage(data)) this.handlers.onMessage(data);
    };
    ws.onclose = (event) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.handlers.onClose(event.code, event.reason);
    };
  }

  send(message: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
  }

  /** Sends a binary frame; dropped when the socket is backed up (game packets are disposable). */
  sendBinary(data: Uint8Array<ArrayBuffer>, droppable: boolean): void {
    const ws = this.ws;
    if (ws?.readyState !== WebSocket.OPEN) return;
    if (droppable && ws.bufferedAmount > MAX_BUFFERED_BINARY) return;
    ws.send(data);
  }

  close(): void {
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }
}
