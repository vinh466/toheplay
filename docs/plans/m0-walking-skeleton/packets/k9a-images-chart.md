# Packet K9a: Images and the chart

- **Milestone:** M0, the walking skeleton.
- **Tier:** T2. A `reviewer` at effort high reads this packet before the build and the master takes every finding
  (the day-to-day rule of [working with agents](../../../guides/working-with-agents.md#day-to-day-calls)). It adds
  no npm package, changes no contract, schema or route. A point that would need one is a stop.
- **Worker:** `builder`, effort high (three images, a chart that must fit an edge it cannot see, a connection
  budget, security headers).
- **Depends on:** K3, K5a, K5c, K6b, K8b (all merged). Not on K5b: K9b, the proof on a cluster, waits for K5b
  (owner, 2026-12-14, in the [M0 log](../log.md)). Runs beside K5b; it must not touch the lockfile.

## Goal

The three deployables of [ADR-0005](../../../decisions/0005-environments-and-delivery.md) as OCI images, and one Helm
chart that runs them on k3s behind the infra team's edge, with the migration Job, the headers ADR-0008 and ADR-0009
ask for, and the operator's docs. CI builds the images, lints and templates the chart, and runs each image once.
Installing the chart on a cluster, running the end-to-end test against it and publishing are K9b.

## Read first

- `AGENTS.md`; ADR-0002 (rule 6: one API replica), ADR-0005, ADR-0008 (decisions 2, 3, 8), ADR-0009 (decision 1).
- `docs/architecture/overview.md` ("Shape", "Data and migrations", "Connection budget", "Environments").
- `docs/architecture/play.md` ("Offline": what the players' host must send), `docs/architecture/identity.md` (the
  owner's command, §5.2 cookies, §5.3 origin), `docs/architecture/contracts/game-contract.md` §6 and §11.
- `docs/guides/development.md` (every `TOHE_*` setting, "API", "Play", "Site", "Conformance").
- The M0 log entries for K8, K8b, K11, K5a, K5c: inputs for K9 (`TOHE_KNOWN_GAMES`, `TOHE_IDENTITY_CODE_KEY` as a
  Secret, the owner's command by `kubectl exec -it`, never a Job; `strategy: Recreate`; build from a clean tree).
- The code: `apps/api/src/{main,migrate,identity-cli}.ts`, `apps/api/src/platform/{config,http,db,jobs}.ts`,
  `apps/site` (Astro, static), `apps/play` (Vite; `scripts/web-app.ts`, `scripts/hub-games.ts`),
  `packages/game-kit/src/{server,headers,mime}.ts`, `games/hello`, `deploy/compose/Caddyfile` (the dev edge: the
  routes to copy).

## Facts about prod

Read by a `scout` on 2026-12-14 in the infra repository `vinetic-spaces/infra` at `231c654`, without touching the
cluster. The chart must work there, but this packet changes nothing in that repository.

- Argo CD installs charts from an OCI registry; a Helm hook `pre-install`/`pre-upgrade` becomes an Argo CD
  `PreSync` hook. The namespace is created by Argo CD.
- The edge: Cloudflare terminates TLS; k3s's Traefik, class `traefik`, speaks plain HTTP to the pods; Ingresses use
  the entrypoint `websecure` with `tls: []`. Traefik trusts Cloudflare's `X-Forwarded-For`.
- PostgreSQL: service `postgres-rw.data.svc.cluster.local:5432`, database and role `tohe`, `connectionLimit: 10`,
  `sslmode=disable` in other apps. The password reaches the namespace in a Secret (`tohe-secrets`, key
  `postgres-password` for v1); names are values, never hard-coded.
- Images come from `ghcr.io` with an image pull secret named by a value (`ghcr-secret` elsewhere).
- No pod security admission is enforced; the chart is strict anyway (D6).

## Decisions

Proposed by the master (2026-12-14) under the owner's rule "cứ tự quyết định các giả định tốt sạch rẻ ổn định và tự
làm đi" and the owner's "cư tiếp tục giả định hiệu quả và làm end-to-end đi" (2026-12-14).

| # | Point | Proposal | Why |
| --- | --- | --- | --- |
| D1 | `api` image | `deploy/docker/api.Dockerfile`, multi-stage from the official `node:26` Debian slim image (pin the exact tag the builder finds, by version, not `latest`). Build stage: `pnpm install --frozen-lockfile` from a clean copy (`.dockerignore` keeps out every `node_modules`, `dist`, `.env`, `.git`, test output), `pnpm --filter @toheplay/api... build`, then `pnpm deploy --prod` of `@toheplay/api` into `/out`. Run stage: `/out` only, user `node` (uid 1000), `NODE_ENV=production`, `CMD ["node", "dist/main.js"]`. The same image runs `node dist/migrate.js` (the Job) and `node dist/identity-cli.js` (the owner's command). If `dist` cannot run on Node without its workspace packages built to JavaScript, the stage builds them; if a package only ships TypeScript sources, run from sources with Node's type stripping instead and say so | One image per deployable (ADR-0005); a clean tree (K8b review); the owner's command beside `migrate` (identity §, K8b B4) |
| D2 | `web` image | `deploy/docker/web.Dockerfile`: build `@toheplay/site` and `@toheplay/play` from a clean tree; serve both with Caddy, the image the dev stack already pins (`caddy:2.11.9-alpine`), from `deploy/docker/web.Caddyfile`, on port 8080, as a non-root user, admin off, no automatic HTTPS (the edge holds TLS). Routes: `/play` redirects to `/play/`; `/play/*` serves a file of the play build, else `/play/index.html`; everything else the site build (its own 404 page when it has one). Headers on every response: `X-Robots-Tag: noindex`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`; `Cache-Control` as play.md's "What the players' host must send" lists (`no-cache` for `/play/sw.js`, `index.html`, every SPA route, the manifest and icons; a year and `immutable` for `/play/assets/*`), `application/manifest+json` for the manifest. A CSP for `/` and `/play/` only if the builder can prove it breaks nothing in the E2E and conformance runs (frames: `frame-src https://*.games.<host>` from a value); otherwise a stop item in the report, not a guess | No Node at run time for static files; Caddy is already the dev edge. play.md fixes the cache rules. ADR-0009: noindex everywhere |
| D3 | `games` image | `deploy/docker/games.Dockerfile`: build every `games/*` from a clean tree; run `startHostGamesServer` of `@toheplay/game-kit` over the built games (one entry script, e.g. `packages/game-kit/src/serve.ts`, reading `TOHE_PLAYERS_ORIGIN`, `PORT` 8080 and the games folder). It needs a listen host: add an option to the server (default stays `127.0.0.1`; the image sets `0.0.0.0`), with a test. Headers stay `gameFileHeaders`, one source. Non-root | The games host must reuse the kit's headers (headers.ts: "one source for the conformance kit and the games host") |
| D4 | The chart | `deploy/helm/toheplay`, `apiVersion: v2`, version `0.1.0`. Deployments `api`, `web`, `games`; one Service each; the API at one replica with `strategy: Recreate` and no value that changes it. A migration Job annotated `helm.sh/hook: pre-install,pre-upgrade`, `hook-delete-policy: before-hook-creation,hook-succeeded`, `backoffLimit` 2, `activeDeadlineSeconds` 300, running `migrate`. Ingresses, class from a value (default `traefik`), annotations from values (empty by default), `tls` from values (empty by default): the players' host routes `/api` and `/ws` to `api`, everything else to `web`; the games host pattern (a value, default `*.games.<players' host>`) routes to `games`. Probes: `api` liveness `/api/health`, readiness `/api/health/ready`; `web` and `games` a TCP or HTTP probe that never touches the API | ADR-0005's chart; overview's budget (8 for the API, 2 for `migrate`); Recreate so the old pod's 8 are gone before the new pod opens 8 |
| D5 | Configuration | Values, never hard-coded: `playersHost` (the API gets `TOHE_PLAYERS_ORIGIN=https://<playersHost>`; `games` gets the same), `gamesHost` pattern, `knownGames` → `TOHE_KNOWN_GAMES` (required: `helm template` fails without it, `required`), `logLevel`, image registry, names and tags per image, `imagePullSecrets`, resources per Deployment (requests and limits, small defaults). **Database:** `database.url` without a password (default `postgres://tohe@postgres-rw.data.svc.cluster.local:5432/tohe?sslmode=disable`) and `database.passwordSecret.{name,key}` → `PGPASSWORD`, which `pg` 8 reads when the URL has no password; the builder proves this with a test against a Testcontainers Postgres, or switches to a whole-URL Secret key and says why. **Identity:** `identity.codeKeySecret.{name,key}` → `TOHE_IDENTITY_CODE_KEY`. The chart creates no Secret; `helm template` fails when a required Secret name is missing | ADR-0005: secrets only by reference. A password inside a URL would need URL-encoding; `PGPASSWORD` does not |
| D6 | Pod security | Every pod: `runAsNonRoot`, a fixed uid, `readOnlyRootFilesystem` (an `emptyDir` at `/tmp` where a process needs one), `allowPrivilegeEscalation: false`, all capabilities dropped, `seccompProfile: RuntimeDefault`, `automountServiceAccountToken: false`. An optional NetworkPolicy (`networkPolicy.enabled`, default `false`): ingress to each pod from the ingress controller's namespace (a value, default `kube-system`); egress from `api` and the Job to DNS and to the database pods (selector and namespace from values, defaults `cnpg.io/cluster: postgres` in `data`); `web` and `games` no egress | Cheap now, costly to add later; prod enforces none, so nothing breaks |
| D7 | Headers from the API | The API adds `X-Robots-Tag: noindex` to every response, in `apps/api/src/platform/http.ts`, with a test. Nothing else in `apps/api` changes, and the OpenAPI document must not change | ADR-0009 decision 1: every response; the edge is not ours to configure |
| D8 | CI | A new workflow, `.github/workflows/delivery.yml`, on pull requests and pushes to `main`: (1) build the three images with `docker buildx` (load, no push), with the GitHub Actions cache; (2) `helm lint` and `helm template` with `deploy/helm/toheplay/ci/values.yaml`, and a check that templating without `knownGames` or a required Secret name fails; (3) a smoke test script (`deploy/smoke.ts`, Node, no new package) that starts a throwaway Postgres container, runs the `api` image's `migrate`, starts `api`, `web` and `games` on a Docker network, and asserts `200` from `/api/health/ready`, the headers of D2 on `/`, `/play/`, `/play/sw.js`, `/play/assets/<a file>`, the headers of `gameFileHeaders` and the `sw.js` of `hello` on `hello.games.<host>/<version>/` (by `Host` header), `X-Robots-Tag` on an API response, and that every container runs as non-root. It never pushes. `ci.yml` is not changed | Images on every PR (ADR-0005); publishing is K9b. A separate file keeps K5b's `ci.yml` change apart |
| D9 | Operator docs | `deploy/helm/toheplay/README.md`: what each Deployment is, every value, the Secrets and keys to create, the hosts and DNS the edge needs (the players' host; a wildcard for the games hosts), the connection budget, the owner's command (`kubectl exec -it deploy/<release>-api -- node dist/identity-cli.js invite create`), upgrade steps. `docs/guides/development.md` gains "Images and chart": how to build the images and run the smoke test locally | ADR-0005 item 3 |

## Scope

**In:** D1 to D9; `.dockerignore`; a root script `pnpm smoke` (or `pnpm delivery:smoke`) that runs the smoke test
locally; the M0 plan's K9a row stays as it is (the master updates states).

**Out:**

- Installing on a cluster, k3d, the end-to-end test against the chart, publishing images and the chart, release
  tags and versioning (K9b).
- Any change in the infra repository, any DNS or certificate, any contact with a running cluster.
- The privacy notice, the measurement on a real iPhone.
- Any npm package or lockfile change. Any route, schema, contract or OpenAPI change (only D7's header). Stop and
  report instead.

## Paths you may change

`deploy/docker/**`, `deploy/helm/**`, `deploy/smoke.ts`, `.dockerignore`, `.github/workflows/delivery.yml`,
`package.json` (scripts only), `packages/game-kit/src/**` and its tests (D3 only), `apps/api/src/platform/http.ts` and
its test (D7 only), `docs/guides/development.md`, `docs/architecture/overview.md` (the Components and Environments
rows, if a fact changes).

## Done when

Run with Node 26 (`source ~/.nvm/nvm.sh && nvm use 26`), Docker available:

- `pnpm install --frozen-lockfile`, then `pnpm verify`, pass; `git diff pnpm-lock.yaml` is empty. Paste the tail.
- The three images build from a clean clone of the worktree (not from a tree with `dist` folders). Paste their sizes.
- `helm lint` and `helm template` pass with the CI values, and fail without `knownGames` or a Secret name. Paste
  the rendered Job and the API Deployment.
- The smoke test passes locally. Paste its output.
- `node scripts/check-docs.ts` passes.
- The master, not the builder: CI's `delivery` and `ci` workflows green on the pull request.

## Constraints

- Containers and networks the smoke test starts are its own, named with a unique prefix, removed at the end, on
  free `127.0.0.1` ports; never ports 80, 443 or 5432, never a Compose project, never `--remove-orphans`, never a
  running container or cluster of the owner's (`tohe-uat-*` and others). No `kubectl`, no `helm install`.
- Never push an image. Never `sudo`. Never weaken a check. Do not commit, push or open a PR.
- Another builder changes `apps/play/**`, `packages/api-client/**`, `.github/workflows/ci.yml` and the lockfile
  (K5b) at the same time: do not touch them.

## Report

Return: the files changed; the commands run with their tails; the image sizes; the rendered Job and API Deployment;
the smoke test's output; how `PGPASSWORD` was proven (D5); each deviation from this packet and why; what the infra
team must provide (Secrets and keys, DNS, certificate, pull secret), as a list for the operator docs; open questions.
