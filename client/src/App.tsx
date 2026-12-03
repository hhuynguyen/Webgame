import { Gamepad2, Loader2, LogOut, X } from 'lucide-react';
import { useEffect } from 'react';
import { AuthModal } from './components/AuthModal';
import { LobbyView } from './components/LobbyView';
import { RoomView } from './components/RoomView';
import { useAuthStore } from './stores/authStore';
import { useRoomStore, type ConnectionStatus } from './stores/roomStore';

const CONNECTION_LABEL: Record<ConnectionStatus, { text: string; dot: string }> = {
  online: { text: 'Online', dot: 'bg-emerald-400' },
  connecting: { text: 'Connecting', dot: 'bg-amber-400' },
  disconnected: { text: 'Offline', dot: 'bg-red-500' },
};

export default function App() {
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);
  const authStatus = useAuthStore((s) => s.status);
  const logout = useAuthStore((s) => s.logout);
  const restore = useAuthStore((s) => s.restore);

  const connection = useRoomStore((s) => s.connection);
  const room = useRoomStore((s) => s.room);
  const roomError = useRoomStore((s) => s.error);
  const connect = useRoomStore((s) => s.connect);
  const disconnect = useRoomStore((s) => s.disconnect);
  const clearRoomError = useRoomStore((s) => s.clearError);

  useEffect(() => {
    void restore();
  }, [restore]);

  useEffect(() => {
    if (!user || !token) return;
    connect(token);
    return disconnect;
  }, [user, token, connect, disconnect]);

  if (authStatus === 'restoring') {
    return (
      <div className="flex h-full items-center justify-center text-slate-400">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  const label = CONNECTION_LABEL[connection];

  return (
    <div className="min-h-full">
      <header className="border-b border-slate-800 bg-slate-900/60">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-6 py-3">
          <div className="flex items-center gap-2 font-semibold">
            <Gamepad2 className="h-6 w-6 text-indigo-400" /> Game Hub
          </div>
          {user && (
            <div className="ml-auto flex items-center gap-4 text-sm">
              <span className="flex items-center gap-2 text-slate-400">
                <span className={`h-2 w-2 rounded-full ${label.dot}`} /> {label.text}
                {connection === 'disconnected' && token && (
                  <button onClick={() => connect(token)} className="text-indigo-400 hover:underline">
                    Reconnect
                  </button>
                )}
              </span>
              <span className="font-medium">{user.username}</span>
              <button
                onClick={logout}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                title="Log out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </header>

      {roomError && (
        <div className="mx-auto mt-4 flex max-w-7xl items-center justify-between rounded-lg bg-red-500/10 px-4 py-2 text-sm text-red-300">
          {roomError}
          <button onClick={clearRoomError} className="p-1 hover:text-white" title="Dismiss">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-6 py-8">
        {user && (room ? <RoomView /> : <LobbyView />)}
      </main>

      {!user && <AuthModal />}
    </div>
  );
}
