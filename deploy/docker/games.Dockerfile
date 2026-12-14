# syntax=docker/dockerfile:1
# The `games` image (ADR-0005, ADR-0008 decision 8; packet K9a, D3): every built game, served one per host
# (`<id>.games.<players' host>`) by the conformance kit's games server, with the kit's headers, the one source. Built
# from the repository root, whose .dockerignore keeps every local node_modules and dist out:
#   docker build -f deploy/docker/games.Dockerfile -t toheplay-games .
ARG NODE_IMAGE=node:26.13.1-trixie-slim

FROM ${NODE_IMAGE} AS build
ENV PNPM_HOME=/pnpm CI=1 TURBO_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1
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
# Every game, and the kit's server, from source.
RUN pnpm exec turbo run build --filter='./games/*' --filter=@toheplay/game-kit
# The run stage's tree: the games as the server reads them (<dir>/<folder>/dist/game.json); the kit's server alone,
# without its browser suite or Playwright; and the one workspace package it imports, with its production dependencies.
RUN --mount=type=cache,id=toheplay-pnpm-store,target=/pnpm/store \
    set -eu; \
    for game in games/*/; do \
      folder="$(basename "$game")"; \
      if [ -f "$game/dist/game.json" ]; then mkdir -p "/out/games/$folder" && cp -R "$game/dist" "/out/games/$folder/dist"; fi; \
    done; \
    ls /out/games/*/dist/game.json; \
    mkdir -p /out/node_modules/@toheplay/game-kit; \
    cp packages/game-kit/package.json /out/node_modules/@toheplay/game-kit/; \
    cp -R packages/game-kit/dist /out/node_modules/@toheplay/game-kit/dist; \
    pnpm --filter @toheplay/contract deploy --prod --legacy --prefer-offline --store-dir /pnpm/store \
      /out/node_modules/@toheplay/contract; \
    if find /out -iname '*playwright*' | grep .; then echo 'games: Playwright must not reach the image' >&2; exit 1; fi

FROM ${NODE_IMAGE}
ENV NODE_ENV=production \
    TOHE_GAMES_HOST=0.0.0.0 \
    TOHE_GAMES_PORT=8080 \
    TOHE_GAMES_DIR=/app/games
WORKDIR /app
COPY --from=build --chown=0:0 /out /app
# Numeric, so `runAsNonRoot` can check it; the base image's `node` user has this uid.
USER 1000
EXPOSE 8080
CMD ["node", "node_modules/@toheplay/game-kit/dist/serve.js"]
