import { motion, useReducedMotion } from 'framer-motion';
import { Activity, Crown, DoorOpen, Dumbbell, Globe, Play, Plus, RefreshCw, Sparkles, Users, Zap } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { GameInfo, RoomSummary } from '../api/protocol';
import { formatBytes, useGameMeta } from '../lib/gameMeta';
import { useCatalogStore } from '../stores/catalogStore';
import { useRoomStore } from '../stores/roomStore';
import { useWebPlayStore } from '../stores/webPlayStore';

const STROKE = 1.75;
const PARTICLES = 14;

// ---------- Shared bits ----------

function GameBadges({ game }: { game: GameInfo }) {
  const meta = useGameMeta(game.manifestUrl);
  return (
    <div className="flex flex-wrap gap-1.5">
      {game.kind === 'web' && (
        <span className="badge" title="Chơi qua web client riêng của game">
          <Globe aria-hidden="true" className="h-3 w-3 text-net-mid" strokeWidth={STROKE} />
          Web
        </span>
      )}
      {meta.wasmBytes !== null && (
        <span className="badge font-mono" title="Kích thước Wasm">
          <Zap aria-hidden="true" className="h-3 w-3 text-net-mid" strokeWidth={STROKE} />
          {formatBytes(meta.wasmBytes)}
        </span>
      )}
      {game.kind === 'wasm' && (
        <span className="badge font-mono" title={`Tối đa ${game.maxPlayers} người`}>
          <Users aria-hidden="true" className="h-3 w-3" strokeWidth={STROKE} />
          {game.maxPlayers}P
        </span>
      )}
      {meta.tags.map((tag) => (
        <span key={tag} className="badge">
          {tag}
        </span>
      ))}
    </div>
  );
}

function GameArt({ game, className = '' }: { game: GameInfo; className?: string }) {
  return game.thumbnailUrl ? (
    <img src={game.thumbnailUrl} alt="" className={`h-full w-full object-cover ${className}`} loading="lazy" />
  ) : (
    <div
      aria-hidden="true"
      className={`flex h-full w-full items-center justify-center bg-gradient-to-br from-violet-600/80 via-indigo-600/70 to-cyan-500/70 ${className}`}
    >
      <span className="px-4 text-center font-display text-2xl font-extrabold text-white/90">{game.name}</span>
    </div>
  );
}

interface ActionsProps {
  game: GameInfo;
  online: boolean;
  size?: 'md' | 'lg';
}

function WebGameActions({ game, size = 'md' }: Omit<ActionsProps, 'online'>) {
  const open = useWebPlayStore((s) => s.open);
  return (
    <button
      type="button"
      onClick={() => open(game)}
      className={`btn-primary ${size === 'lg' ? 'px-6 py-3 text-base' : 'w-full'}`}
    >
      <Play aria-hidden="true" className="h-4 w-4" strokeWidth={STROKE} /> Chơi ngay
    </button>
  );
}

function GameActions({ game, online, size = 'md' }: ActionsProps) {
  if (game.kind === 'web') return <WebGameActions game={game} size={size} />;
  return <RoomGameActions game={game} online={online} size={size} />;
}

function RoomGameActions({ game, online, size = 'md' }: ActionsProps) {
  const createRoom = useRoomStore((s) => s.createRoom);
  const practice = useRoomStore((s) => s.practice);
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => createRoom(game.id, '')}
        disabled={!online}
        className={`btn-primary ${size === 'lg' ? 'px-6 py-3 text-base' : 'flex-1'}`}
      >
        <Crown aria-hidden="true" className="h-4 w-4" strokeWidth={STROKE} /> Tạo phòng
      </button>
      <button
        type="button"
        onClick={() => practice(game.id)}
        disabled={!online}
        className={`icon-btn border ${size === 'lg' ? 'h-12 w-12 border-white/30 text-white hover:bg-white/15 hover:text-white' : 'border-line-strong'}`}
        aria-label={`Luyện tập một mình: ${game.name}`}
        title="Luyện tập một mình"
      >
        <Dumbbell aria-hidden="true" className="h-5 w-5" strokeWidth={STROKE} />
      </button>
    </div>
  );
}

// ---------- Bento tiles ----------

function Particles() {
  const reduce = useReducedMotion();
  const dots = useMemo(
    () =>
      Array.from({ length: PARTICLES }, (_, i) => ({
        left: `${(i * 53) % 100}%`,
        size: 2 + (i % 3) * 2,
        delay: `${(i * 0.9) % 12}s`,
        duration: `${10 + (i % 5) * 2}s`,
      })),
    [],
  );
  if (reduce) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {dots.map((d, i) => (
        <span
          key={i}
          className="absolute bottom-0 animate-drift rounded-full bg-white/60"
          style={{ left: d.left, width: d.size, height: d.size, animationDelay: d.delay, animationDuration: d.duration }}
        />
      ))}
    </div>
  );
}

function HeroTile({ game, online }: { game: GameInfo; online: boolean }) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
      className="group relative isolate flex min-h-[360px] flex-col justify-end overflow-hidden rounded-2xl border border-line md:col-span-2 md:row-span-2 lg:min-h-[440px]"
    >
      <div className="absolute inset-0 -z-10">
        <GameArt game={game} className="scale-105 transition duration-700 group-hover:scale-110" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/50 to-black/10" />
        <div className="absolute -top-24 -right-24 h-72 w-72 rounded-full bg-violet-500/30 blur-3xl" />
        <Particles />
      </div>
      <div className="flex flex-col gap-4 p-6 sm:p-8">
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white backdrop-blur">
          <Sparkles aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={STROKE} /> Nổi bật
        </span>
        <div>
          <h2 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">{game.name}</h2>
          {game.description && <p className="mt-2 max-w-xl text-sm text-white/80 sm:text-base">{game.description}</p>}
        </div>
        <div className="[&_.badge]:border-white/15 [&_.badge]:bg-white/10 [&_.badge]:text-white">
          <GameBadges game={game} />
        </div>
        <GameActions game={game} online={online} size="lg" />
      </div>
    </motion.article>
  );
}

function QuickCreateTile({ games, online }: { games: GameInfo[]; online: boolean }) {
  const createRoom = useRoomStore((s) => s.createRoom);
  const [gameId, setGameId] = useState(games[0]?.id ?? '');
  const [name, setName] = useState('');

  useEffect(() => {
    if (!games.some((g) => g.id === gameId)) setGameId(games[0]?.id ?? '');
  }, [games, gameId]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (gameId) createRoom(gameId, name.trim());
  };

  return (
    <form onSubmit={submit} className="card flex flex-col gap-3 p-5">
      <div className="flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary-ink">
          <Plus aria-hidden="true" className="h-5 w-5" strokeWidth={STROKE} />
        </span>
        <h3 className="text-base font-bold">Tạo phòng nhanh</h3>
      </div>
      <label className="sr-only" htmlFor="qc-game">
        Game
      </label>
      <select id="qc-game" value={gameId} onChange={(e) => setGameId(e.target.value)} className="field appearance-none">
        {games.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor="qc-name">
        Tên phòng
      </label>
      <input
        id="qc-name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Tên phòng (tuỳ chọn)"
        maxLength={32}
        className="field"
      />
      <button type="submit" disabled={!online || !gameId} className="btn-primary mt-auto">
        Tạo & mời bạn
      </button>
    </form>
  );
}

function LiveStatsTile({ rooms }: { rooms: RoomSummary[] }) {
  const playing = rooms.filter((r) => r.started).length;
  const players = rooms.reduce((sum, r) => sum + r.playerCount, 0);
  const stats = [
    { label: 'Phòng mở', value: rooms.length },
    { label: 'Đang chơi', value: playing },
    { label: 'Người chơi', value: players },
  ];
  return (
    <section className="card relative overflow-hidden p-5" aria-label="Thống kê trực tiếp">
      <div className="absolute -right-10 -bottom-10 h-32 w-32 rounded-full bg-accent/20 blur-2xl" aria-hidden="true" />
      <div className="flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-mint/15 text-mint-ink">
          <Activity aria-hidden="true" className="h-5 w-5" strokeWidth={STROKE} />
        </span>
        <h3 className="text-base font-bold">Trực tiếp</h3>
        <span className="ml-auto flex items-center gap-1.5 text-xs font-medium text-net-good">
          <span className="h-2 w-2 animate-pulse rounded-full bg-net-good" aria-hidden="true" /> live
        </span>
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2">
        {stats.map((s) => (
          <div key={s.label}>
            <dd className="font-mono text-3xl font-semibold text-heading">{s.value}</dd>
            <dt className="mt-0.5 text-xs text-muted">{s.label}</dt>
          </div>
        ))}
      </dl>
    </section>
  );
}

function OpenRoomsTile({ rooms, games, online }: { rooms: RoomSummary[]; games: GameInfo[]; online: boolean }) {
  const refreshRooms = useRoomStore((s) => s.refreshRooms);
  const joinRoom = useRoomStore((s) => s.joinRoom);
  const gameName = (id: string) => games.find((g) => g.id === id)?.name ?? id;

  return (
    <section className="card flex flex-col p-5 md:col-span-2 lg:col-span-2" aria-labelledby="open-rooms">
      <div className="mb-3 flex items-center justify-between">
        <h3 id="open-rooms" className="text-base font-bold">
          Phòng đang mở
        </h3>
        <button type="button" onClick={refreshRooms} disabled={!online} className="icon-btn h-9 w-9" aria-label="Làm mới">
          <RefreshCw aria-hidden="true" className="h-4 w-4" strokeWidth={STROKE} />
        </button>
      </div>
      {rooms.length === 0 ? (
        <p className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-line-strong p-6 text-center text-sm text-muted">
          Chưa có phòng nào. Tạo phòng và gửi mã cho bạn bè!
        </p>
      ) : (
        <ul className="-mx-1 max-h-64 space-y-1 overflow-y-auto px-1">
          {rooms.map((room) => {
            const full = room.playerCount >= room.maxPlayers;
            return (
              <li key={room.id} className="flex items-center gap-3 rounded-xl px-3 py-2 transition hover:bg-elevated">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-heading">{room.name}</p>
                  <p className="truncate text-xs text-muted">
                    {gameName(room.gameId)} · <span className="font-mono">{room.id}</span>
                  </p>
                </div>
                <span className="font-mono text-xs text-body">
                  {room.playerCount}/{room.maxPlayers}
                </span>
                {room.started ? (
                  <span className="badge text-net-mid">Đang chơi</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => joinRoom(room.id)}
                    disabled={!online || full}
                    className="btn-ghost px-3 py-1.5 text-xs"
                  >
                    <DoorOpen aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={STROKE} />
                    {full ? 'Đầy' : 'Vào'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// ---------- Game card ----------

function GameCard({ game, online, index }: { game: GameInfo; online: boolean; index: number }) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: index * 0.05, ease: 'easeOut' }}
      className="card group flex flex-col overflow-hidden transition duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-glow"
    >
      <div className="relative aspect-[16/10] overflow-hidden">
        <GameArt game={game} className="transition duration-500 group-hover:scale-105" />
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <h3 className="text-lg font-bold tracking-tight">{game.name}</h3>
          {game.description && <p className="mt-1 line-clamp-2 text-sm text-body">{game.description}</p>}
        </div>
        <GameBadges game={game} />
        <div className="mt-auto pt-1">
          <GameActions game={game} online={online} />
        </div>
      </div>
    </motion.article>
  );
}

function SkeletonCard() {
  return (
    <div className="card overflow-hidden" aria-hidden="true">
      <div className="aspect-[16/10] animate-pulse bg-elevated" />
      <div className="space-y-2 p-4">
        <div className="h-5 w-1/2 animate-pulse rounded-full bg-elevated" />
        <div className="h-4 w-full animate-pulse rounded-full bg-elevated" />
      </div>
    </div>
  );
}

// ---------- Page ----------

export function GameGrid() {
  const games = useCatalogStore((s) => s.games);
  const loading = useCatalogStore((s) => s.loading);
  const catalogError = useCatalogStore((s) => s.error);
  const loadGames = useCatalogStore((s) => s.load);
  const rooms = useRoomStore((s) => s.rooms);
  const online = useRoomStore((s) => s.connection === 'online');

  useEffect(() => {
    void loadGames();
  }, [loadGames]);

  const featured = games[0];
  const roomGames = useMemo(() => games.filter((g) => g.kind === 'wasm'), [games]);

  return (
    <div className="space-y-10">
      {catalogError && (
        <p role="alert" className="rounded-2xl border border-net-bad/30 bg-net-bad/10 px-4 py-3 text-sm text-net-bad">
          {catalogError}
        </p>
      )}

      {/* Hero bento: featured (2x2) + quick create + live stats + open rooms */}
      <section className="grid auto-rows-auto gap-4 md:grid-cols-2 lg:grid-cols-4" aria-label="Nổi bật">
        {featured ? (
          <HeroTile game={featured} online={online} />
        ) : (
          <div className="min-h-[360px] animate-pulse rounded-2xl bg-elevated md:col-span-2 md:row-span-2" aria-hidden="true" />
        )}
        <QuickCreateTile games={roomGames} online={online} />
        <LiveStatsTile rooms={rooms} />
        <OpenRoomsTile rooms={rooms} games={games} online={online} />
      </section>

      <section aria-labelledby="all-games">
        <div className="mb-4 flex items-end justify-between">
          <h2 id="all-games" className="text-2xl font-extrabold tracking-tight">
            Thư viện game
          </h2>
          <span className="text-sm text-muted">{games.length} game · WebAssembly & web</span>
        </div>
        {!loading && games.length === 0 && !catalogError ? (
          <p className="rounded-2xl border border-dashed border-line-strong p-8 text-center text-sm text-muted">
            Chưa cài game nào. Thêm game vào /games rồi build lại.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {loading && games.length === 0
              ? Array.from({ length: 3 }, (_, i) => <SkeletonCard key={i} />)
              : games.map((game, i) => <GameCard key={game.id} game={game} online={online} index={i} />)}
          </div>
        )}
      </section>
    </div>
  );
}
