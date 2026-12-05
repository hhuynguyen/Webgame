import { isRecord } from '../lib/guards';
import type {
  AdminUserEntry,
  AuthResponse,
  GameInfo,
  GameSaveDataResponse,
  GameSaveMeta,
  PublicUser,
  ResetCodeResponse,
} from './protocol';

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
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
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
  return (
    isRecord(v) &&
    typeof v.id === 'number' &&
    typeof v.username === 'string' &&
    typeof v.isAdmin === 'boolean'
  );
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

  /** URL to open a `kind: 'web'` game at, with a one-time sign-on token when the game supports it. */
  async launchGame(gameId: string): Promise<string> {
    const data = await request(`/games/${encodeURIComponent(gameId)}/launch`, { method: 'POST' });
    if (isRecord(data) && typeof data.url === 'string') return data.url;
    throw new ApiError(500, 'Malformed launch response');
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await request('/auth/change-password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    });
  },

  async resetPassword(username: string, code: string, newPassword: string): Promise<AuthResponse> {
    return expectAuth(
      await request('/auth/reset-password', {
        method: 'POST',
        body: { username, code, newPassword },
      }),
    );
  },

  async adminUsers(): Promise<AdminUserEntry[]> {
    const data = await request('/admin/users');
    if (isRecord(data) && Array.isArray(data.users)) return data.users as AdminUserEntry[];
    throw new ApiError(500, 'Malformed /admin/users response');
  },

  async adminCreateResetCode(userId: number): Promise<ResetCodeResponse> {
    const data = await request(`/admin/users/${userId}/reset-code`, { method: 'POST' });
    if (isRecord(data) && typeof data.code === 'string' && typeof data.expiresAt === 'number') {
      return data as unknown as ResetCodeResponse;
    }
    throw new ApiError(500, 'Malformed reset-code response');
  },

  async adminDeleteUser(userId: number): Promise<void> {
    await request(`/admin/users/${userId}`, { method: 'DELETE' });
  },

  async adminSaves(): Promise<GameSaveMeta[]> {
    const data = await request('/admin/saves');
    if (isRecord(data) && Array.isArray(data.saves)) return data.saves as GameSaveMeta[];
    throw new ApiError(500, 'Malformed /admin/saves response');
  },

  async adminDeleteSave(saveId: number): Promise<void> {
    await request(`/admin/saves/${saveId}`, { method: 'DELETE' });
  },

  async listSaves(gameId: string): Promise<GameSaveMeta[]> {
    const data = await request(`/saves/${encodeURIComponent(gameId)}`);
    if (isRecord(data) && Array.isArray(data.saves)) return data.saves as GameSaveMeta[];
    throw new ApiError(500, 'Malformed /saves response');
  },

  async loadSave(gameId: string, id: number): Promise<GameSaveDataResponse> {
    const data = await request(`/saves/${encodeURIComponent(gameId)}/load/${id}`);
    if (isRecord(data) && typeof data.data === 'string') return data as unknown as GameSaveDataResponse;
    throw new ApiError(500, 'Malformed save load response');
  },

  async putSave(gameId: string, slot: string, data: string, shared = true): Promise<GameSaveMeta> {
    const res = await request(`/saves/${encodeURIComponent(gameId)}/${encodeURIComponent(slot)}`, {
      method: 'PUT',
      body: { data, shared },
    });
    if (isRecord(res) && typeof res.id === 'number') return res as unknown as GameSaveMeta;
    throw new ApiError(500, 'Malformed save put response');
  },

  async deleteSave(gameId: string, id: number): Promise<void> {
    await request(`/saves/${encodeURIComponent(gameId)}/${id}`, { method: 'DELETE' });
  },
};
