# syntax=docker/dockerfile:1
# The `web` image (ADR-0005; packet K9a, D2): the entry page (`apps/site`) at `/` and the Play hub (`apps/play`) at
# `/play/`, static files served by Caddy with the headers and cache rules of web.Caddyfile. Built from the repository
# root, whose .dockerignore keeps every local node_modules and dist out:
#   docker build -f deploy/docker/web.Dockerfile -t toheplay-web .
ARG NODE_IMAGE=node:26.13.1-trixie-slim
# The dev stack's pin (deploy/compose/compose.yaml).
ARG CADDY_IMAGE=caddy:2.11.9-alpine

FROM ${NODE_IMAGE} AS build
ENV PNPM_HOME=/pnpm CI=1 TURBO_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1 ASTRO_TELEMETRY_DISABLED=1
ENV PATH=/pnpm:$PATH
WORKDIR /repo
# Node 26 bundles no Corepack: install the pnpm that `packageManager` names, so package.json stays its one source.
COPY package.json ./
RUN npm install --global --no-fund --no-audit "$(node -p "require('./package.json').packageManager.split('+')[0]")"
# The store from the lockfile alone, so a change of source keeps this layer.
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=toheplay-pnpm-store,target=/pnpm/store pnpm fetch --store-dir /pnpm/store
COPY . .
RUN --mount=type=cache,id=toheplay-pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --offline --store-dir /pnpm/store
# The production builds: never the E2E build (TOHE_PLAY_E2E) nor a map of game origins (VITE_TOHE_GAME_ORIGINS), so
# the hub frames each game from https://game-<id>.<its own host> (ADR-0010).
RUN env -u TOHE_PLAY_E2E -u VITE_TOHE_GAME_ORIGINS \
    pnpm exec turbo run build --filter=@toheplay/site --filter=@toheplay/play
# One tree, as the players' host serves it. Build reports are not served.
RUN set -eu; \
    mkdir -p /out; \
    cp -R apps/site/dist/. /out/; \
    test ! -e /out/play; \
    cp -R apps/play/dist /out/play; \
    rm -f /out/budget.json /out/play/budget.json; \
    test -f /out/index.html && test -f /out/play/index.html && test -f /out/play/sw.js

FROM ${CADDY_IMAGE}
# The binary carries the file capability cap_net_bind_service; remove it, so the server starts with every capability
# dropped and no-new-privileges (it listens on 8080).
RUN setcap -r /usr/bin/caddy \
    && mkdir -p /config /data \
    && chown 1000:1000 /config /data
COPY deploy/docker/web.Caddyfile /etc/caddy/Caddyfile
COPY --chmod=0755 deploy/docker/web-start.sh /usr/local/bin/web-start
COPY --from=build --chown=0:0 /out /srv
ENV XDG_CONFIG_HOME=/config XDG_DATA_HOME=/data
USER 1000
EXPOSE 8080
# Requires TOHE_GAME_ORIGINS, the known games' origins, then runs Caddy (web-start.sh).
ENTRYPOINT ["/usr/local/bin/web-start"]
CMD []
