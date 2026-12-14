# syntax=docker/dockerfile:1
# The `api` image (ADR-0005; packet K9a, D1): the API process, the migration Job (`node dist/migrate.js`) and the
# owner's commands (`node dist/identity-cli.js`, by `kubectl exec -it`, never a Job). Built from the repository root,
# whose .dockerignore keeps every local node_modules and dist out:
#   docker build -f deploy/docker/api.Dockerfile -t toheplay-api .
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
# The API and the workspace packages it imports, to JavaScript: Node never strips types inside node_modules.
RUN pnpm exec turbo run build --filter=@toheplay/api
# The API with its production dependencies only; a workspace dependency comes with its `files` (dist).
RUN --mount=type=cache,id=toheplay-pnpm-store,target=/pnpm/store \
    pnpm --filter @toheplay/api deploy --prod --legacy --prefer-offline --store-dir /pnpm/store /out \
    && test -f /out/dist/main.js && test -f /out/dist/migrate.js && test -f /out/dist/identity-cli.js

FROM ${NODE_IMAGE}
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=0:0 /out /app
# Numeric, so `runAsNonRoot` can check it; the base image's `node` user has this uid.
USER 1000
EXPOSE 7100
CMD ["node", "dist/main.js"]
