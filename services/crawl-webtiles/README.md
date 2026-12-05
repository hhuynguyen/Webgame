# Crawl WebTiles service

Runs [Dungeon Crawl Stone Soup](https://github.com/crawl/crawl) (GPL-2.0-or-later) with its
official WebTiles server. The game loop runs here, in native crawl processes (one per active
player), not in the hub server: the hub only lists the game and embeds this service in an iframe
(`games/crawl/game.json`, `"kind": "web"`).

## Run

```sh
docker compose -f services/crawl-webtiles/docker-compose.yml up -d --build
# WebTiles lobby: http://localhost:8080/
```

| Env | Default | |
| --- | --- | --- |
| `CRAWL_VERSION` | `0.34.1` | git tag of crawl to build |
| `CRAWL_BIND` | `127.0.0.1` | host interface the port is published on |
| `CRAWL_PORT` | `8080` | host port |
| `HUB_URL` | – | hub URL, shown as the lobby link inside WebTiles |
| `HUB_SSO_SECRET` | – | enables hub single sign-on; same value as the hub's `GAME_SSO_SECRET_CRAWL` |
| `CRAWL_MAX_CONNECTIONS` | `100` | WebTiles connection cap |
| `CRAWL_MEM_LIMIT` | `2g` | container memory cap |

Accounts, saves, morgues and ttyrecs live in the `crawl-data` volume (`/data`).

## Production

Serve WebTiles on its **own origin** (e.g. `https://crawl.example.com` behind a TLS reverse proxy
with WebSocket upgrade for `/socket`), then point the hub at it:

```sh
GAME_URL_CRAWL=https://crawl.example.com/ npm start
```

The hub refuses relative URLs for web games on purpose: a same-origin iframe could read the hub's
login token. Prefer a subdomain of the hub's site so WebTiles' login cookie is first-party.

## Single sign-on with the hub

With `HUB_SSO_SECRET` set here and the same value in the hub's `GAME_SSO_SECRET_CRAWL`
(at least 32 characters, e.g. `openssl rand -hex 32`), "Chơi ngay" opens
`/hub-sso?token=…`: the hub signs a one-time token valid for 60 s, WebTiles
(`hub_patch.py`) verifies it, creates a WebTiles account for that hub user on first use and
logs them in. Hub users are linked by id in `/data/hub_sso.db3`; an existing WebTiles account
with the same name is never taken over (the hub user gets a numbered name instead). Without
the secret, players use the normal WebTiles login.

`hub_patch.py` also sends `Cross-Origin-Embedder-Policy: require-corp` and
`Cross-Origin-Resource-Policy: cross-origin`, which the hub's cross-origin-isolated pages need
to embed WebTiles in an iframe.

The first game started after a fresh install builds Crawl's level/description caches, which can
take up to a minute on a small server; later starts are fast.
