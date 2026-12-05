import crypto from 'node:crypto';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { getGame, getSsoSecret } from '../games.js';
import type { LaunchResponse } from '../protocol.js';
import { authenticateRequest } from './auth.js';

const SSO_AUDIENCE = 'webgame-sso';
const SSO_TTL_SECONDS = 60;
/** Path on the web game's origin that accepts `?token=` (see services/crawl-webtiles/hub_patch.py). */
const SSO_PATH = 'hub-sso';

export const launchRouter = Router();

/**
 * URL to open a web game at. For games with single sign-on it carries a one-time, 60s token
 * that logs the hub user into the game's own account system.
 */
launchRouter.post('/:id/launch', (req, res) => {
  const user = authenticateRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const game = getGame(req.params.id);
  if (!game || game.kind !== 'web' || !game.playUrl) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  const secret = getSsoSecret(game.id);
  let url = game.playUrl;
  if (secret) {
    const token = jwt.sign({ name: user.username }, secret, {
      algorithm: 'HS256',
      subject: String(user.id),
      audience: SSO_AUDIENCE,
      expiresIn: SSO_TTL_SECONDS,
      jwtid: crypto.randomUUID(),
    });
    const target = new URL(SSO_PATH, game.playUrl);
    target.searchParams.set('token', token);
    url = target.href;
  }
  const body: LaunchResponse = { url };
  res.set('Cache-Control', 'no-store').json(body);
});
