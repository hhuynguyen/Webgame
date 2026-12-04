import { create } from 'zustand';
import { ApiError, api, setTokenGetter } from '../api/client';
import type { AuthResponse, PublicUser } from '../api/protocol';
import { errorMessage } from '../lib/guards';

const TOKEN_KEY = 'hub.token';

type AuthStatus = 'restoring' | 'idle' | 'submitting';

interface AuthState {
  token: string | null;
  user: PublicUser | null;
  status: AuthStatus;
  error: string | null;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string) => Promise<void>;
  resetPassword: (username: string, code: string, newPassword: string) => Promise<void>;
  restore: () => Promise<void>;
  logout: () => void;
  clearError: () => void;
}

function readStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function storeToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage unavailable (private mode): session-only login.
  }
}

const initialToken = readStoredToken();

export const useAuthStore = create<AuthState>()((set, get) => {
  async function authenticate(request: () => Promise<AuthResponse>): Promise<void> {
    set({ status: 'submitting', error: null });
    try {
      const { token, user } = await request();
      storeToken(token);
      set({ token, user, status: 'idle' });
    } catch (err) {
      set({ status: 'idle', error: errorMessage(err) });
    }
  }

  return {
    token: initialToken,
    user: null,
    status: initialToken ? 'restoring' : 'idle',
    error: null,

    login: (username, password) => authenticate(() => api.login(username, password)),
    register: (username, password) => authenticate(() => api.register(username, password)),
    resetPassword: (username, code, newPassword) =>
      authenticate(() => api.resetPassword(username, code, newPassword)),

    restore: async () => {
      if (!get().token) {
        set({ status: 'idle' });
        return;
      }
      try {
        const user = await api.me();
        set({ user, status: 'idle' });
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          storeToken(null);
          set({ token: null, user: null, status: 'idle' });
        } else {
          set({ status: 'idle', error: errorMessage(err) });
        }
      }
    },

    logout: () => {
      storeToken(null);
      set({ token: null, user: null, error: null });
    },

    clearError: () => set({ error: null }),
  };
});

setTokenGetter(() => useAuthStore.getState().token);
