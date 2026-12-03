import { create } from 'zustand';
import { api } from '../api/client';
import type { GameInfo } from '../api/protocol';
import { errorMessage } from '../lib/guards';

interface CatalogState {
  games: GameInfo[];
  loading: boolean;
  error: string | null;
  load: () => Promise<void>;
}

export const useCatalogStore = create<CatalogState>()((set) => ({
  games: [],
  loading: false,
  error: null,
  load: async () => {
    set({ loading: true, error: null });
    try {
      set({ games: await api.games(), loading: false });
    } catch (err) {
      set({ loading: false, error: errorMessage(err) });
    }
  },
}));
