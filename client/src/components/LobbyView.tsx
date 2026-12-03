import { DoorOpen, Plus, RefreshCw, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { GameInfo } from '../api/protocol';
import { useCatalogStore } from '../stores/catalogStore';
import { useRoomStore } from '../stores/roomStore';

function GameCard({ game, online }: { game: GameInfo; online: boolean }) {
  const [roomName, setRoomName] = useState('');
  const createRoom = useRoomStore((s) => s.createRoom);

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
      {game.thumbnailUrl ? (
        <img src={game.thumbnailUrl} alt="" className="aspect-video w-full rounded-lg object-cover" />
      ) : (
        <div className="flex aspect-video w-full items-center justify-center rounded-lg bg-gradient-to-br from-indigo-900 to-slate-800 text-2xl font-bold text-indigo-200">
          {game.name}
        </div>
      )}
      <div>
        <h3 className="font-semibold">{game.name}</h3>
        {game.description && <p className="mt-1 text-sm text-slate-400">{game.description}</p>}
        <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
          <Users className="h-3 w-3" /> up to {game.maxPlayers} players
        </p>
      </div>
      <form
        className="mt-auto flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          createRoom(game.id, roomName);
        }}
      >
        <input
          value={roomName}
          onChange={(e) => setRoomName(e.target.value)}
          placeholder="Room name (optional)"
          maxLength={32}
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
        />
        <button
          type="submit"
          disabled={!online}
          className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium hover:bg-indigo-500 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" /> Create
        </button>
      </form>
    </div>
  );
}

export function LobbyView() {
  const games = useCatalogStore((s) => s.games);
  const loadingGames = useCatalogStore((s) => s.loading);
  const catalogError = useCatalogStore((s) => s.error);
  const loadGames = useCatalogStore((s) => s.load);
  const rooms = useRoomStore((s) => s.rooms);
  const connection = useRoomStore((s) => s.connection);
  const refreshRooms = useRoomStore((s) => s.refreshRooms);
  const joinRoom = useRoomStore((s) => s.joinRoom);

  const online = connection === 'online';
  const gameName = (id: string) => games.find((g) => g.id === id)?.name ?? id;

  useEffect(() => {
    void loadGames();
  }, [loadGames]);

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
      <section>
        <h2 className="mb-4 text-lg font-semibold">Games</h2>
        {catalogError && <p className="text-sm text-red-300">{catalogError}</p>}
        {!loadingGames && games.length === 0 && !catalogError && (
          <p className="text-sm text-slate-400">No games installed. Add one under /games and rebuild.</p>
        )}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {games.map((game) => (
            <GameCard key={game.id} game={game} online={online} />
          ))}
        </div>
      </section>

      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Open rooms</h2>
          <button
            onClick={refreshRooms}
            disabled={!online}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-50"
            title="Refresh"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
        {rooms.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-sm text-slate-500">
            No rooms yet. Create one from a game.
          </p>
        ) : (
          <ul className="space-y-2">
            {rooms.map((room) => {
              const full = room.playerCount >= room.maxPlayers;
              return (
                <li
                  key={room.id}
                  className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900 px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{room.name}</p>
                    <p className="text-xs text-slate-400">
                      {gameName(room.gameId)} · {room.playerCount}/{room.maxPlayers}
                      {room.started && ' · in game'}
                    </p>
                  </div>
                  <button
                    onClick={() => joinRoom(room.id)}
                    disabled={!online || room.started || full}
                    className="flex items-center gap-1 rounded-lg bg-slate-700 px-3 py-1.5 text-sm hover:bg-slate-600 disabled:opacity-40"
                  >
                    <DoorOpen className="h-4 w-4" /> Join
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
