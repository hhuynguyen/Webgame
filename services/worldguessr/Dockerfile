# WorldGuessr (https://github.com/codergautam/worldguessr), PolyForm Noncommercial 1.0.0.
# Two targets from one build:
#   server: API (3001), WebSocket game server (3002), auth (3004) and cron, all Node. Container ports; docker-compose publishes them as 3101/3102/3104.
#   web:    the static Next.js export, served by nginx on 8080 (published as 3100).
FROM node:22-bookworm AS build
ARG WG_REPO=https://github.com/codergautam/worldguessr.git
ARG WG_COMMIT=ee312e06191443eee39e7ccee1fd5582621f2260
# Host[:port] of each backend as the BROWSER reaches it (no scheme: the page's own http/https is used).
ARG NEXT_PUBLIC_API_URL=localhost:3101
ARG NEXT_PUBLIC_WS_HOST=localhost:3102
ARG NEXT_PUBLIC_AUTH_URL=localhost:3104
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID=
WORKDIR /app
RUN git init -q . \
 && git remote add origin "$WG_REPO" \
 && git fetch -q --depth 1 origin "$WG_COMMIT" \
 && git checkout -q FETCH_HEAD
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
# Root package only: the mobile (Expo) workspace is not needed.
RUN pnpm install --frozen-lockfile --filter worldguessr
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_WS_HOST=$NEXT_PUBLIC_WS_HOST \
    NEXT_PUBLIC_AUTH_URL=$NEXT_PUBLIC_AUTH_URL \
    NEXT_PUBLIC_GOOGLE_CLIENT_ID=$NEXT_PUBLIC_GOOGLE_CLIENT_ID \
    NEXT_TELEMETRY_DISABLED=1
RUN pnpm exec next build

FROM nginx:1.27-alpine AS web
# The image renders templates/*.template with envsubst (only defined env vars, so $uri stays).
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/out /usr/share/nginx/html
EXPOSE 8080

FROM node:22-bookworm-slim AS server
ENV NODE_ENV=production NODE_OPTIONS=--no-warnings UWS_HTTP_MAX_HEADERS_SIZE=16384
WORKDIR /app
COPY --from=build /app /app
RUN rm -rf /app/out /app/.next /app/mobile /app/.git
COPY start-server.sh /usr/local/bin/start-server.sh
RUN chmod +x /usr/local/bin/start-server.sh
USER node
EXPOSE 3001 3002 3004
CMD ["start-server.sh"]
