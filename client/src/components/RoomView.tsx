import { Crown, LogOut, Play, Wifi, WifiOff } from 'lucide-react';
import { useEffect } from 'react';
import type { PeerStatus } from '../engine/webrtc-peer';
import { useCatalogStore } from '../stores/catalogStore';
import { useRoomStore } from '../stores/roomStore';
import { GameCanvas } from './GameCanvas';

const STATUS_STYLE: Record<PeerStatus, string> = {
  connecting: 'bg-amber-400',
  open: 'bg-emerald-400',
  closed: 'bg-red-500',
};

export function RoomView() {
  const room = useRoomStore((s) => s.room);
  const selfPeerId = useRoomStore((s) => s.selfPeerId);
  const peers = useRoomStore((s) => s.peers);
  const game = useRoomStore((s) => s.game);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);
  const startGame = useRoomStore((s) => s.startGame);
  const games = useCatalogStore((s) => s.games);
  const loadGames = useCatalogStore((s) => s.load);

  const info = games.find((g) => g.id === room?.gameId);

  useEffect(() => {
    if (games.length === 0) void loadGames();
  }, [games.length, loadGames]);

  if (!room || !selfPeerId) return null;

  const isHost = room.hostPeerId === selfPeerId;
  const others = room.members.filter((m) => m.peerId !== selfPeerId);
  const allConnected = others.every((m) => peers[m.peerId] === 'open');

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
      <section className="min-w-0">
        <div className="mb-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold">{room.name}</h2>
            <p className="text-sm text-slate-400">
              {info?.name ?? room.gameId} · room {room.id}
            </p>
          </div>
          <button
            onClick={leaveRoom}
            className="flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-sm hover:bg-slate-700"
          >
            <LogOut className="h-4 w-4" /> Leave
          </button>
        </div>

        {game && info ? (
          <GameCanvas
            manifestUrl={info.manifestUrl}
            players={game.players}
            selfPeerId={selfPeerId}
            seed={game.seed}
          />
        ) : (
          <div className="flex aspect-video flex-col items-center justify-center gap-4 rounded-xl border border-slate-800 bg-slate-900 text-center">
            {isHost ? (
              <>
                <button
                  onClick={startGame}
                  disabled={!info}
                  className="flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 font-medium hover:bg-emerald-500 disabled:opacity-50"
                >
                  <Play className="h-5 w-5" /> Start game
                </button>
                {!allConnected && (
                  <p className="text-sm text-amber-300">Some peers are still connecting.</p>
                )}
              </>
            ) : (
              <p className="text-slate-400">Waiting for the host to start…</p>
            )}
          </div>
        )}
      </section>

      <aside>
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400">
          Players {room.members.length}/{room.maxPlayers}
        </h3>
        <ul className="space-y-2">
          {room.members.map((member) => {
            const self = member.peerId === selfPeerId;
            const status = peers[member.peerId] ?? 'connecting';
            return (
              <li
                key={member.peerId}
                className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2"
              >
                <span className="min-w-0 flex-1 truncate">
                  {member.username}
                  {self && <span className="text-slate-500"> (you)</span>}
                </span>
                {member.peerId === room.hostPeerId && <Crown className="h-4 w-4 text-amber-400" />}
                {self ? (
                  <Wifi className="h-4 w-4 text-slate-500" />
                ) : (
                  <span className="flex items-center gap-1 text-xs text-slate-400" title={`P2P: ${status}`}>
                    {status === 'closed' ? (
                      <WifiOff className="h-4 w-4 text-red-400" />
                    ) : (
                      <span className={`h-2 w-2 rounded-full ${STATUS_STYLE[status]}`} />
                    )}
                    {status}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </aside>
    </div>
  );
}
