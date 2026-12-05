import { create } from 'zustand';
import type { GameInfo } from '../api/protocol';

/** The `kind: 'web'` game currently shown in the full-window iframe, if any. */
interface WebPlayState {
  game: GameInfo | null;
  open: (game: GameInfo) => void;
  close: () => void;
}

export const useWebPlayStore = create<WebPlayState>()((set) => ({
  game: null,
  open: (game) => {
    if (game.kind === 'web' && game.playUrl) set({ game });
  },
  close: () => set({ game: null }),
}));
