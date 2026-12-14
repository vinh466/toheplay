# Packet K9a: Images and the chart

- **Milestone:** M0, the walking skeleton.
- **Tier:** T2. A `reviewer` at effort high read this packet before the build (2026-12-14: no critical finding; 4
  high, 8 medium and 9 low, all taken), under the day-to-day rule of
  [working with agents](../../../guides/working-with-agents.md#day-to-day-calls). It adds no npm package and changes
  no contract, schema or route. A point that would need one is a stop.
- **Worker:** `builder`, effort high (three images, a chart that must fit an edge it cannot see, a connection
  budget, security headers).
- **Depends on:** K3, K5a, K5c, K6b, K8b (all merged). Not on K5b: K9b, the proof on a cluster, waits for K5b
  (owner, 2026-12-14, in the [M0 log](../log.md)). Runs beside K5b; it must not change the lockfile.

## Goal

The three deployables of [ADR-0005](../../../decisions/0005-environments-and-delivery.md) as OCI images, and one Helm
chart that runs them on k3s behind the infra team's edge, with the migration Job, the headers ADR-0008 and ADR-0009
ask for, and the operator's docs. CI builds the images, lints and templates the chart, and runs the images once,
locked down as the chart runs them. Installing the chart on a cluster, the end-to-end test against it, publishing and
the measurement on a real iPhone are K9b.

## Read first

- `AGENTS.md`; `docs/lessons.md` (the `@pnpm/exe` lesson); ADR-0002 (rule 6: one API replica), ADR-0005, ADR-0008
  (decisions 2, 3, 5, 8), ADR-0009 (decision 1).
- `docs/architecture/overview.md` ("Shape", "Data and migrations", "Connection budget", "Environments").
- `docs/architecture/play.md` ("Offline": what the players' host must send), `docs/architecture/identity.md` (the
  owner's command, §5.2 cookies, §5.3 origin), `docs/architecture/contracts/game-contract.md` §6 and §11.
- `docs/guides/development.md` (every `TOHE_*` setting, "API", "Play", "Site", "Conformance").
- The M0 log entries for K8, K8b, K11, K5a, K5c: inputs for K9 (`TOHE_KNOWN_GAMES`, `TOHE_IDENTITY_CODE_KEY` as a
  Secret, the owner's command by `kubectl exec -it`, never a Job; `strategy: Recreate`; build from a clean tree).
- The code: `apps/api/src/{main,migrate,identity-cli}.ts`, `apps/api/src/platform/{config,http,db,jobs,health}.ts`,
  `apps/site` (Astro, static), `apps/play` (Vite; `scripts/web-app.ts`, `scripts/hub-games.ts`, `src/origins.ts`),
  `packages/game-kit/src/{server,headers,mime}.ts` and its `package.json`, `games/hello`, `deploy/compose/Caddyfile`
  (the dev edge: the routes to copy).

## Facts about prod

Read by a `scout` on 2026-12-14 in the infra repository `vinetic-spaces/infra` at `231c654`, without touching the
cluster. The chart must work there, but this packet changes nothing in that repository.

- Argo CD installs charts from an OCI registry; a Helm hook `pre-install`/`pre-upgrade` becomes an Argo CD
  `PreSync` hook, which runs before any other resource of the chart exists. The namespace is created by Argo CD.
- The edge: Cloudflare terminates TLS; k3s's Traefik, class `traefik`, speaks plain HTTP to the pods; Ingresses use
  the entrypoint `websecure` with `tls: []`. Traefik trusts Cloudflare's `X-Forwarded-For`. Cloudflare's Universal
  SSL covers one level of subdomain only, so `*.games.<host>` needs another certificate (infra's ADR-0001).
- PostgreSQL: service `postgres-rw.data.svc.cluster.local:5432`, database and role `tohe`, `connectionLimit: 10`,
  `sslmode=disable` in other apps. The password reaches the namespace in a Secret (`tohe-secrets`, key
  `postgres-password` for v1); names are values, never hard-coded.
- Images come from `ghcr.io` with an image pull secret named by a value (`ghcr-secret` elsewhere).
- No pod security admission is enforced; the chart is strict anyway (D6).
- `pg` 8.23.1 uses `PGPASSWORD` when the connection URL has no password (`pg/lib/connection-parameters.js`, read by
  the reviewer).

## Decisions

Proposed by the master (2026-12-14) under the owner's rule "cứ tự quyết định các giả định tốt sạch rẻ ổn định và tự
làm đi" and the owner's "cư tiếp tục giả định hiệu quả và làm end-to-end đi" (2026-12-14).

| # | Point | Proposal | Why |
| --- | --- | --- | --- |
| D1 | `api` image | `deploy/docker/api.Dockerfile`, multi-stage from the official `node:26` Debian slim image, pinned by exact version. The build stage installs pnpm at the version of `packageManager` (Node 26 bundles no Corepack), copies the whole workspace through `.dockerignore` (never a hand-made list of packages: K5b adds `packages/api-client`), runs `pnpm install --frozen-lockfile` and builds `@toheplay/api` and its workspace dependencies to JavaScript (`dist`). The run stage holds the production dependencies and every `dist`: `pnpm deploy --prod` (with `--legacy` if pnpm 12 needs it without `injectWorkspacePackages`; adding `"files": ["dist"]` to a `package.json` is allowed, the lockfile is not), or an explicit copy. Node never strips types inside `node_modules`, so every workspace dependency must run from `dist`. `WORKDIR /app`, numeric `USER 1000`, `NODE_ENV=production`, `CMD ["node", "dist/main.js"]`. The same image runs `node dist/migrate.js` (the Job) and `node dist/identity-cli.js` (the owner's command) | One image per deployable (ADR-0005); a clean tree (K8b review); the owner's command beside `migrate` (K8b B4) |
| D2 | `web` image | `deploy/docker/web.Dockerfile`: build `@toheplay/site` and `@toheplay/play` from a clean tree, without `VITE_TOHE_GAME_ORIGINS` and without `TOHE_PLAY_E2E`; serve both with Caddy (`caddy:2.11.9-alpine`, the dev stack's pin) from `deploy/docker/web.Caddyfile`, port 8080, `admin off`, `persist_config off`, no automatic HTTPS, uid 1000. The image removes the binary's file capability (`setcap -r /usr/bin/caddy`), so it starts with every capability dropped. **Routes:** `/play` redirects to `/play/`; `/play/assets/*` serves the file or `404` with `Cache-Control: no-store`, never a fallback; any other `/play/*` serves the file, else `/play/index.html`; everything else the site build, else its 404 page with status 404. Build reports (`budget.json` and the like) are not served. **Headers** on every response: `X-Robots-Tag: noindex`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Content-Security-Policy: frame-ancestors 'none'` (no one frames the players' host; `/play/join` redeems codes). **Cache:** `/play/assets/*` a year and `immutable`; everything else under `/play/` and every site page `no-cache`; `application/manifest+json` for the manifest. A full CSP for `/` and `/play/` is K9b's, proven by its end-to-end run through this image | No Node at run time for static files; play.md fixes the cache rules; a missing asset must not be cached a year as HTML. ADR-0009: noindex everywhere |
| D3 | `games` image | `deploy/docker/games.Dockerfile`: build every `games/*` from a clean tree into the layout the server reads (`<dir>/<folder>/dist/game.json`); run `startHostGamesServer` of `@toheplay/game-kit` over it from one entry script, `packages/game-kit/src/serve.ts`, reading `TOHE_PLAYERS_ORIGIN`, `TOHE_GAMES_HOST` (default `127.0.0.1`; the image sets `0.0.0.0`), `TOHE_GAMES_PORT` (the image: 8080) and `TOHE_GAMES_DIR`, listed in `development.md`. The server gains a listen-host option with a test; headers stay `gameFileHeaders`, one source. The run stage carries no Playwright: `@playwright/test` is a runtime dependency of the kit, so copy only what `serve.ts` imports (its `dist` and `@toheplay/contract`), or say why it cannot. Numeric uid 1000 | The games host must reuse the kit's headers (`headers.ts`: "one source for the conformance kit and the games host") |
| D4 | The chart | `deploy/helm/toheplay`, `apiVersion: v2`, version `0.1.0`. Deployments `api`, `web`, `games`; one Service each; the API at one replica with `strategy: Recreate` and no value that changes it. **The migration Job:** `helm.sh/hook: pre-install,pre-upgrade`, `hook-delete-policy: before-hook-creation,hook-succeeded`, `restartPolicy: Never`, `backoffLimit` 2, `activeDeadlineSeconds` 300, running `migrate`. Under Argo CD it runs before the chart's other resources exist, so it uses only inline env and Secrets made outside the chart: no ConfigMap or ServiceAccount of the chart, no `lookup`, no `.Release.IsUpgrade`, and never the identity key. **Ingresses:** class from a value (default `traefik`), annotations and `tls` from values (empty by default); the players' host routes `/api` and `/ws` to `api`, everything else to `web`; `*.games.<playersHost>` routes to `games`. The games host is derived from `playersHost`, never a free value: the hub frames `https://<id>.games.<its host>` (`apps/play/src/origins.ts`) and the games server reads `<id>.games.<rest>`. **Probes:** `api` liveness `/api/health`, readiness `/api/health/ready` with `timeoutSeconds` 3 (the check may take 2 s); `web` and `games` an HTTP probe on their own port | ADR-0005's chart; overview's budget (8 for the API, 2 for `migrate`); Recreate so the old pod's 8 are gone before the new pod opens 8 |
| D5 | Configuration | Values, never hard-coded: `playersHost` (the API and `games` get `TOHE_PLAYERS_ORIGIN=https://<playersHost>`), `knownGames` → `TOHE_KNOWN_GAMES` (required: `helm template` fails without it), `logLevel`, image registry, names and tags per image, `imagePullSecrets`, resources per Deployment (requests and limits, small defaults). **The API listens on all interfaces:** `TOHE_API_HOST=0.0.0.0`, `TOHE_API_PORT` 7100, the Service's target port. **Database:** `database.url` without a password (default `postgres://tohe@postgres-rw.data.svc.cluster.local:5432/tohe?sslmode=disable`) and `database.passwordSecret.{name,key}` → `PGPASSWORD`; the smoke test (D8) proves it by giving `migrate` and `api` exactly that. **Identity:** `identity.codeKeySecret.{name,key}` → `TOHE_IDENTITY_CODE_KEY`, for `api` only. The chart creates no Secret; `helm template` fails when a required Secret name is missing | ADR-0005: secrets only by reference. A password inside a URL would need URL-encoding; `PGPASSWORD` does not |
| D6 | Pod security | Every pod: `runAsNonRoot`, uid 1000, `readOnlyRootFilesystem`, an `emptyDir` at `/tmp` (and at `/config` and `/data` for Caddy), `allowPrivilegeEscalation: false`, all capabilities dropped, `seccompProfile: RuntimeDefault`, `automountServiceAccountToken: false`. An optional NetworkPolicy (`networkPolicy.enabled`, default `false`): ingress to each pod from the ingress controller's namespace (a value, default `kube-system`); egress from `api` and the Job to DNS and to the database pods (selector and namespace from values, defaults `cnpg.io/cluster: postgres` in `data`); `web` and `games` no egress | Cheap now, costly to add later; prod enforces none, so nothing breaks |
| D7 | Headers from the API | The API adds `X-Robots-Tag: noindex` to every response, in `apps/api/src/platform/http.ts`, with a test. Nothing else in `apps/api` changes, and `openapi.json` must not change | ADR-0009 decision 1: every response; the edge is not ours to configure |
| D8 | CI and the smoke test | A new workflow, `.github/workflows/delivery.yml`, on pull requests and pushes to `main`: (1) build the three images with `docker buildx` (load, no push), with the GitHub Actions cache; (2) `helm lint` and `helm template` with `deploy/helm/toheplay/ci/values.yaml`, and checks that templating fails without `knownGames` or a required Secret name; (3) the smoke test, `deploy/smoke.ts` (Node, no new package), run locally by `pnpm smoke`. It starts a throwaway Postgres container and runs every container as the chart does: `--read-only --cap-drop ALL --security-opt no-new-privileges --user 1000 --tmpfs /tmp` (and `/config`, `/data` for `web`). It runs the `api` image's `migrate` and then `api`, both with a URL without a password plus `PGPASSWORD`; starts `web` and `games` on a Docker network of its own; and asserts: `200` from `/api/health/ready`; D2's headers on `/`, `/play/`, `/play/sw.js`, `/play/assets/<a built file>`; `404` and `no-store` on `/play/assets/missing.js`; `X-Robots-Tag` on an API response; the headers of `gameFileHeaders` and `sw.js` of `hello` on `hello.games.<host>/<version>/` by `Host` header; every process non-root. It never pushes; `ci.yml` is not changed | Images on every PR (ADR-0005); publishing is K9b. Docker's defaults would hide D6's failures |
| D9 | Operator docs | `deploy/helm/toheplay/README.md`: each Deployment, every value, the Secrets and keys to create **before the first sync**, the image pull secret, the hosts and DNS (the players' host; a wildcard DNS record and an edge certificate for `*.games.<playersHost>`, which Universal SSL does not cover), Cloudflare features to keep off on these hosts because they inject scripts (Rocket Loader, Email Obfuscation, automatic Web Analytics), the connection budget (the old API's 8 plus the Job's 2 during a sync: never run the owner's command during a sync), the owner's command (`kubectl exec -it deploy/<release>-api -- node dist/identity-cli.js invite create`), upgrade steps. `docs/guides/development.md` gains a section "Images and chart": building the images and `pnpm smoke` | ADR-0005 item 3 |

## Scope

**In:** D1 to D9; `.dockerignore`, which holds everything in `.gitignore` plus `.git`, `.claude`, `.dev`, `.env*`,
`.turbo` and every `node_modules` and `dist`; the root script `pnpm smoke`.

**Out:**

- Installing on a cluster, k3d, the end-to-end test against the chart, the full CSP of the players' host,
  publishing images and the chart, release tags and versioning, the measurement on a real iPhone (K9b).
- Any change in the infra repository, any DNS or certificate, any contact with a running cluster.
- The privacy notice.
- Any npm package or lockfile change. Any route, schema, contract or OpenAPI change (only D7's header). Stop and
  report instead.

## Paths you may change

`deploy/docker/**`, `deploy/helm/**`, `deploy/smoke.ts`, `.dockerignore`, `.github/workflows/delivery.yml`,
`package.json` (the `smoke` script only), `packages/game-kit/src/**` and its tests (D3 only),
`packages/*/package.json` and `apps/api/package.json` (a `files` field only, D1), `apps/api/src/platform/http.ts`
and its test (D7 only), `docs/guides/development.md` (its own new section only), `docs/architecture/overview.md`
(the Components and Environments rows, if a fact changes).

K5b changes `package.json`, `docs/guides/development.md`, `docs/architecture/overview.md`, `turbo.json`,
`pnpm-workspace.yaml`, `apps/play/**`, `packages/api-client/**`, `.github/workflows/ci.yml` and the lockfile at the
same time. Keep your changes to the shared files in their own lines and sections, and touch nothing else of K5b's.

## Done when

Run with Node 26 (`source ~/.nvm/nvm.sh && nvm use 26`), Docker available:

- `pnpm install --frozen-lockfile`, then `pnpm verify`, pass. `git diff pnpm-lock.yaml` shows nothing but the
  `@pnpm/exe` entries a local pnpm writes (`docs/lessons.md`); revert those before reporting. Paste the tail.
- The three images build from an export of the worktree (`git ls-files -co --exclude-standard` copied to a temporary
  folder), not from a tree with `dist` folders. Paste their sizes. The `api` image holds `dist/main.js`,
  `dist/migrate.js` and `dist/identity-cli.js`; the `games` image holds no Playwright.
- `helm lint` and `helm template` pass with the CI values, and fail without `knownGames` or a Secret name. Paste
  the rendered Job and the API Deployment.
- `pnpm smoke` passes locally. Paste its output.
- `node scripts/check-docs.ts` passes.
- The master, not the builder: CI's `delivery` and `ci` workflows green on the pull request.

## Constraints

- Containers and networks the smoke test starts are its own, named with a unique prefix, removed at the end, on
  free `127.0.0.1` ports; never ports 80, 443 or 5432, never a Compose project, never `--remove-orphans`, never a
  running container or cluster of the owner's (`tohe-uat-*` and others). No `kubectl`, no `helm install`.
- Never push an image. Never `sudo`. Never weaken a check. Do not commit, push or open a PR.

## Report

Return: the files changed; the commands run with their tails; the image sizes; the rendered Job and API Deployment;
the smoke test's output; each deviation from this packet and why; what the infra team must provide (Secrets and
keys, DNS, certificate, pull secret, Cloudflare settings), as the operator docs list it; open questions.
