import { isRecord } from '../lib/guards';
import type { AuthResponse, GameInfo, PublicUser } from './protocol';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

let getToken: () => string | null = () => null;

/** Wired by authStore so requests carry the current JWT. */
export function setTokenGetter(getter: () => string | null): void {
  getToken = getter;
}

interface RequestOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
}

async function request(path: string, { method = 'GET', body }: RequestOptions = {}): Promise<unknown> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message = isRecord(data) && typeof data.error === 'string' ? data.error : `HTTP ${res.status}`;
    throw new ApiError(res.status, message);
  }
  return data;
}

function isPublicUser(v: unknown): v is PublicUser {
  return isRecord(v) && typeof v.id === 'number' && typeof v.username === 'string';
}

function isGameInfo(v: unknown): v is GameInfo {
  return (
    isRecord(v) &&
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    typeof v.manifestUrl === 'string' &&
    typeof v.maxPlayers === 'number'
  );
}

function expectAuth(data: unknown): AuthResponse {
  if (isRecord(data) && typeof data.token === 'string' && isPublicUser(data.user)) {
    return { token: data.token, user: data.user };
  }
  throw new ApiError(500, 'Malformed auth response');
}

export const api = {
  async register(username: string, password: string): Promise<AuthResponse> {
    return expectAuth(await request('/auth/register', { method: 'POST', body: { username, password } }));
  },

  async login(username: string, password: string): Promise<AuthResponse> {
    return expectAuth(await request('/auth/login', { method: 'POST', body: { username, password } }));
  },

  async me(): Promise<PublicUser> {
    const data = await request('/auth/me');
    if (isRecord(data) && isPublicUser(data.user)) return data.user;
    throw new ApiError(500, 'Malformed /me response');
  },

  async games(): Promise<GameInfo[]> {
    const data = await request('/games');
    if (isRecord(data) && Array.isArray(data.games)) return data.games.filter(isGameInfo);
    throw new ApiError(500, 'Malformed /games response');
  },
};
