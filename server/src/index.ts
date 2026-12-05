import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { CLIENT_DIST, GAMES_DIR, PORT } from './config.js';
import { closeDb } from './db.js';
import { getGame, listGames, loadGameCatalog } from './games.js';
import type { GamesResponse } from './protocol.js';
import { authRouter } from './routes/auth.js';
import { adminRouter } from './routes/admin.js';
import { launchRouter } from './routes/launch.js';
import { savesRouter } from './routes/saves.js';
import { attachSignaling } from './signaling/rooms.js';

const gameCount = loadGameCatalog();

const app = express();
app.disable('x-powered-by');
// Enable Cross-Origin Isolation so pthread-based Emscripten builds (SharedArrayBuffer) run cleanly.
app.use((_req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  next();
});
app.use('/api/saves', savesRouter);
app.use(express.json({ limit: '16kb' }));

app.use('/api/auth', authRouter);
app.use('/api/admin', adminRouter);
app.use('/api/games', launchRouter);

app.get('/api/games', (_req, res) => {
  const body: GamesResponse = { games: listGames() };
  res.json(body);
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rssMb: Math.round(process.memoryUsage().rss / 1024 / 1024) });
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Wasm game plugins (manifest + binary). express.static serves .wasm as application/wasm.
app.use('/games', express.static(GAMES_DIR, { index: false, dotfiles: 'ignore', fallthrough: false }));

// Production: serve the built client with SPA fallback.
const clientIndex = path.join(CLIENT_DIST, 'index.html');
if (fs.existsSync(clientIndex)) {
  app.use(express.static(CLIENT_DIST, { index: false }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || !req.accepts('html')) return next();
    res.sendFile(clientIndex);
  });
}

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const status = typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
    ? err.status
    : 500;
  if (status >= 500) console.error('[http]', err);
  res.status(status).json({ error: status >= 500 ? 'Internal server error' : 'Request error' });
});

const server = http.createServer(app);
const wss = attachSignaling(server, { getGame });

server.listen(PORT, () => {
  console.log(`[server] http://localhost:${PORT}  (games: ${gameCount}, ws: /ws)`);
});

function shutdown(): void {
  console.log('[server] shutting down');
  for (const ws of wss.clients) ws.terminate();
  wss.close();
  server.close(() => {
    closeDb();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
