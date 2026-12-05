import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, X } from 'lucide-react';
import { useEffect } from 'react';
import { AuthModal } from './components/AuthModal';
import { GameArena } from './components/GameArena';
import { GameGrid } from './components/GameGrid';
import { Header } from './components/Header';
import { RoomLobby } from './components/RoomLobby';
import { SocialPanel } from './components/SocialPanel';
import { Toaster } from './components/ui/Toaster';
import { WebGameFrame } from './components/WebGameFrame';
import { useAuthStore } from './stores/authStore';
import { useRoomStore } from './stores/roomStore';
import { useSocialStore } from './stores/socialStore';
import { useWebPlayStore } from './stores/webPlayStore';

const INVITE_PARAM = 'room';
const ROOM_ID_RE = /^[0-9a-f]{8}$/;

/** Joins the room from an invite link (?room=<id>) once signaling is online, then cleans the URL. */
function useInviteLink(online: boolean, inRoom: boolean, joinRoom: (id: string) => void): void {
  useEffect(() => {
    if (!online || inRoom) return;
    const url = new URL(location.href);
    const roomId = url.searchParams.get(INVITE_PARAM)?.toLowerCase();
    if (!roomId) return;
    url.searchParams.delete(INVITE_PARAM);
    history.replaceState(null, '', url);
    if (ROOM_ID_RE.test(roomId)) joinRoom(roomId);
  }, [online, inRoom, joinRoom]);
}

export default function App() {
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);
  const authStatus = useAuthStore((s) => s.status);
  const restore = useAuthStore((s) => s.restore);

  const online = useRoomStore((s) => s.connection === 'online');
  const room = useRoomStore((s) => s.room);
  const playing = useRoomStore((s) => s.game !== null);
  const roomError = useRoomStore((s) => s.error);
  const connect = useRoomStore((s) => s.connect);
  const disconnect = useRoomStore((s) => s.disconnect);
  const joinRoom = useRoomStore((s) => s.joinRoom);
  const clearRoomError = useRoomStore((s) => s.clearError);
  const panelOpen = useSocialStore((s) => s.panelOpen);
  const webGame = useWebPlayStore((s) => s.game);
  const closeWebGame = useWebPlayStore((s) => s.close);

  useEffect(() => {
    void restore();
  }, [restore]);

  useEffect(() => {
    if (!user || !token) return;
    connect(token);
    return disconnect;
  }, [user, token, connect, disconnect]);

  useInviteLink(online, room !== null, joinRoom);

  if (authStatus === 'restoring') {
    return (
      <div className="flex h-full items-center justify-center text-muted">
        <Loader2 aria-label="Đang tải" className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  const view = !user ? null : room ? (playing ? 'arena' : 'lobby') : 'hub';

  return (
    <div className="min-h-full">
      {view !== 'arena' && <Header />}

      <AnimatePresence>
        {roomError && (
          <motion.div
            role="alert"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="fixed top-20 left-1/2 z-[60] flex w-[min(92vw,32rem)] -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-net-bad/30 bg-surface px-4 py-2.5 text-sm text-net-bad shadow-card"
          >
            {roomError}
            <button type="button" onClick={clearRoomError} className="icon-btn h-8 w-8" aria-label="Đóng">
              <X aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {view === 'arena' ? (
        <GameArena />
      ) : (
        <main className="mx-auto flex max-w-[1600px] gap-6 px-3 py-6 sm:px-6 sm:py-8">
          <div className="min-w-0 flex-1">
            <AnimatePresence mode="wait">
              {view && (
                <motion.div
                  key={view}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8, transition: { duration: 0.12 } }}
                  transition={{ duration: 0.25, ease: 'easeOut' }}
                >
                  {view === 'lobby' ? <RoomLobby /> : <GameGrid />}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          {user && panelOpen && (
            <div className="fixed inset-x-3 top-20 bottom-3 z-40 lg:sticky lg:inset-auto lg:top-24 lg:z-auto lg:h-[calc(100dvh-8rem)] lg:w-80 lg:shrink-0 lg:self-start">
              <SocialPanel />
            </div>
          )}
        </main>
      )}

      {view === 'arena' && panelOpen && (
        <div className="fixed top-16 right-4 bottom-20 z-40 w-[min(20rem,calc(100vw-2rem))]">
          <SocialPanel />
        </div>
      )}

      {user && webGame && view !== 'arena' && <WebGameFrame game={webGame} onClose={closeWebGame} />}

      {!user && <AuthModal />}
      <Toaster />
    </div>
  );
}
