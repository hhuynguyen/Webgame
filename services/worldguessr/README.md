# WorldGuessr service

Runs [WorldGuessr](https://github.com/codergautam/worldguessr), a geography guessing game on
Google Street View imagery. The hub only lists it and embeds it in an iframe
(`games/worldguessr/game.json`, `"kind": "web"`); the game, its multiplayer server and its
database all run here.

> **License: PolyForm Noncommercial 1.0.0.** Self-hosting is allowed for noncommercial use only.
> Do not run this service on a hub that makes money (ads, paid features, sponsorships) without
> the author's permission.

## Run

```sh
docker compose -f services/worldguessr/docker-compose.yml up -d --build
# Web client: http://localhost:3100/
```

| Container | | |
| --- | --- | --- |
| `web` | nginx, static Next.js export | `:3100` |
| `server` | `server.js` API, `ws/ws.js` game server, `authServer.js`, `cron.js` | `:3101`, `:3102`, `:3104` |
| `mongo` | MongoDB 7, volume `wg-mongo` | not published |

The first build clones the pinned commit, runs `pnpm install` and `next build`: expect several
minutes and ~2 GB of build cache.

| Env | Default | |
| --- | --- | --- |
| `WG_COMMIT` | pinned | WorldGuessr commit to build |
| `WG_BIND` | `127.0.0.1` | host interface the ports are published on |
| `WG_WEB_PORT` / `WG_API_PORT` / `WG_WS_PORT` / `WG_AUTH_PORT` | `3100` / `3101` / `3102` / `3104` | host ports |
| `WG_API_HOST` / `WG_WS_HOST` / `WG_AUTH_HOST` | `localhost:3101` / `:3102` / `:3104` | host[:port] the **browser** uses for each backend; baked in at build time |
| `HUB_ORIGIN` | `http://localhost:5173 http://localhost:3001` | origins allowed to frame the game (CSP `frame-ancestors`) |
| `WG_GOOGLE_CLIENT_ID` / `WG_GOOGLE_CLIENT_SECRET` | – | Google sign-in; without them only guest play works |

Changing a `WG_*_HOST` needs a rebuild (`--build`): Next.js inlines them into the client bundle.

## Production

Put each port behind its own HTTPS host on a TLS reverse proxy (WebSocket upgrade on the
game-server host), rebuild with those hosts, and point the hub at the web host:

```sh
WG_API_HOST=wg-api.example.com WG_WS_HOST=wg-ws.example.com WG_AUTH_HOST=wg-auth.example.com \
HUB_ORIGIN=https://hub.example.com \
docker compose -f services/worldguessr/docker-compose.yml up -d --build
GAME_URL_WORLDGUESSR=https://wg.example.com/ npm start   # hub
```

## Embedding in the hub

The hub page is cross-origin isolated (`COEP: require-corp`), and WorldGuessr embeds Google
Street View frames that send no CORP/COEP headers. The manifest therefore sets
`"credentialless": true`: the hub loads the game in a
[credentialless iframe](https://developer.mozilla.org/docs/Web/Security/IFrame_credentialless),
which is exempt from COEP. Consequences:

- Supported in Chromium browsers (Chrome, Edge, Opera). Firefox and Safari get a
  "Mở trong tab mới" button instead.
- Cookies and storage inside the frame are ephemeral: they reset on every hub page load, so
  Google sign-in and settings do not persist inside the hub. Open the game in a new tab
  (toolbar button) to keep them.

There is no hub single sign-on: WorldGuessr has its own Google-based accounts.
