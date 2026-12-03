import type { WebSocket } from 'ws';

/** One authenticated (or authenticating) WebSocket connection. */
export interface Client {
  readonly ws: WebSocket;
  readonly peerId: string;
  userId: number | null;
  username: string | null;
  roomId: string | null;
  alive: boolean;
  readonly chatLimit: RateLimiter;
  readonly socialLimit: RateLimiter;
  readonly relayLimit: RateLimiter;
}

export interface RoomInfo {
  readonly gameId: string;
  readonly started: boolean;
  readonly members: readonly Client[];
}

/** Token bucket: `capacity` units, refilled at `perSecond`. */
export class RateLimiter {
  private tokens: number;
  private last = Date.now();
  private readonly capacity: number;
  private readonly perSecond: number;

  constructor(capacity: number, perSecond: number) {
    this.capacity = capacity;
    this.perSecond = perSecond;
    this.tokens = capacity;
  }

  take(cost = 1): boolean {
    const now = Date.now();
    this.tokens = Math.min(this.capacity, this.tokens + ((now - this.last) / 1000) * this.perSecond);
    this.last = now;
    if (this.tokens < cost) return false;
    this.tokens -= cost;
    return true;
  }
}
