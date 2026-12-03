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
]);

function isServerMessage(value: unknown): value is ServerMessage {
  return isRecord(value) && typeof value.type === 'string' && SERVER_MESSAGE_TYPES.has(value.type);
}

export interface SignalingHandlers {
  onMessage: (message: ServerMessage) => void;
  onClose: (code: number, reason: string) => void;
}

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
    this.ws = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'auth', token } satisfies ClientMessage));
    };
    ws.onmessage = (event: MessageEvent<unknown>) => {
      if (this.ws !== ws || typeof event.data !== 'string') return;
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

  close(): void {
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }
}
