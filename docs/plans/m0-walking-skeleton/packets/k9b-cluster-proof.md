# Packet K9b: Proof on a cluster, and publishing

- **Milestone:** M0, the walking skeleton. This packet closes M0's "Done when".
- **Tier:** T2. A `reviewer` at effort high read it before the build (2026-12-14: 1 critical, 4 high, 8 medium and
  7 low, all taken). It adds no npm package and changes no contract, schema or route; one that would is a stop.
- **Worker:** `builder`, effort high (a cluster in CI, TLS, a CSP that must not break the hub, the site or the games).
- **Depends on:** K5b (PR #26) and K9a (PR #27) merged. Not before.

## Goal

M0's last proof ([plan](../plan.md), "Done when"): CI installs the chart on a throwaway k3d cluster, the migration
Job runs, `/api/health/ready` answers `200`, and K5b's end-to-end tests pass against the installed stack. The players'
host gets its full Content-Security-Policy, proven by that run. A release tag publishes the very images the cluster
ran, and the chart, in a version format the infra repository can pin. Nothing here touches prod.

## Read first

- `AGENTS.md`, `docs/lessons.md`; ADR-0005 (CI "publishes images and the chart only on a release tag"; the chart can
  be tested "on a throwaway k3d/kind cluster"; the versioning scheme "comes with the first release packet": this
  one), ADR-0008, ADR-0009.
- Packets [K9a](k9a-images-chart.md) and [K5b](k5b-play-sync.md) (B11 and its deployed mode: `TOHE_E2E_BASE_URL`,
  `TOHE_E2E_DATABASE_URL`, `TOHE_E2E_IDENTITY_CODE_KEY`), and the M0 log entries of both.
- `deploy/helm/toheplay/` (`values.yaml`, `ci/values.yaml`, `templates/`, README), `deploy/docker/` (the
  `web.Caddyfile`, its `handle_errors` too), `deploy/smoke.ts`, `.github/workflows/delivery.yml`, `apps/play/e2e/`
  (`harness.ts` and its `CHROMIUM_ARGS`, `support.ts`, `playwright.config.ts`), `apps/site` (`astro.config.ts`,
  `Page.astro`), `docs/architecture/play.md`, `docs/architecture/contracts/game-contract.md` §6.
- The infra repository's bump contract (`vinetic-spaces/infra`, `contracts/product-bump.md` at `231c654`, read on
  2026-12-14): a chart is pinned by `targetRevision` = `<x.y.z>-g<sha7>`, its images default to the same commit.
  Its `tohe` row belongs to v1 (`vinh466/tohe-play`, chart `tohe`); nothing there reads this repository's chart yet.

## Decisions

Proposed by the master (2026-12-14) under the owner's words "cư tiếp tục giả định hiệu quả và làm end-to-end đi" and
"không cần, từ test local đây prod cho tôi dùng luôn".

| # | Point | Proposal | Why |
| --- | --- | --- | --- |
| E1 | The cluster | A job `cluster` in `delivery.yml`. It builds the three images itself from the Actions cache (images do not cross jobs), tags them as the chart names them (`ghcr.io/vinh466/toheplay-<c>:<x.y.z>-g<sha7>`, `pullPolicy: IfNotPresent`) and imports them with `k3d image import`; never pushed. k3d at a pinned version with a checksum; a random cluster name; `--kubeconfig-update-default=false --kubeconfig-switch-context=false`, then `k3d kubeconfig get > $KUBECONFIG` (a file of the run's own); `--api-port 127.0.0.1:<free>`, `-p 127.0.0.1:<free>:443@loadbalancer`; k3s's own Traefik, like prod; a `trap` deletes the cluster on any exit. Tools (k3d, kubectl, helm) are fetched at pinned versions into a folder of the run's own, never with `sudo`; the job also runs `pnpm install` and installs Playwright's Chromium | ADR-0005's throwaway cluster; the run must never touch another cluster or kube context |
| E2 | The database | PostgreSQL from the image tag of `deploy/compose/compose.yaml`, in namespace `data`, Service `postgres-rw`, pod label `cnpg.io/cluster: postgres`, so the chart's default `database.url` and NetworkPolicy defaults hold. An admin role for the tests; `tohe` a non-superuser that owns database `tohe`, may create schemas, with `CONNECTION LIMIT 10` (as `deploy/smoke.ts` makes it). The job waits for `pg_isready` before `helm install`. The chart is installed with `networkPolicy.enabled=true`: k3s enforces NetworkPolicy, so the run proves it | Prod's shape (a non-superuser holds the limit; a superuser ignores it) |
| E3 | Hosts, ports and TLS | Players' host `toheplay.localhost`, games `*.games.toheplay.localhost`, both reached on port **443 as the browser sees it**: the API's origin check, the games' `frame-ancestors` and the CSP's `frame-src` all assume the default port. Chromium gets, in deployed mode only, `--host-resolver-rules="MAP toheplay.localhost:443 127.0.0.1:<port>, MAP *.games.toheplay.localhost:443 127.0.0.1:<port>"` beside the harness's existing `CHROMIUM_ARGS`; the run proves the rule applies to `.localhost` names, or the builder stops and reports. TLS: a throwaway CA and one certificate for both names, as a TLS Secret named by `ingress.players.tls` and `ingress.games.tls`, with the annotation `traefik.ingress.kubernetes.io/router.entrypoints: websecure` as `ci/values.yaml` has. Command-line checks use `curl --connect-to` | A non-443 port would make every `POST` a `403` and every game refuse its frame |
| E4 | The proof | `helm install --wait`. The Job's log is streamed (`kubectl logs -f job/<release>-migrate`) while it runs, since `hook-succeeded` deletes it; afterwards a query on the module migration tables shows them applied. `GET /api/health/ready` through the Ingress answers `200`. Then B11's tests run in deployed mode, in **Chromium only** (WebKit is the in-process `e2e` job's), with `TOHE_E2E_BASE_URL=https://toheplay.localhost`, the admin database URL through a port-forward, and the identity key. The tests' own database connections use the admin role, so the API's 8 stay inside `tohe`'s 10. The deployed mode refuses any base URL whose host is not `localhost` or `*.localhost` (a guard in `harness.ts`, beside K5b's `TOHE_E2E_ALLOW_PROD`). On failure the job prints pods, events and logs | M0's "Done when" |
| E5 | The players' host's CSP | In `web.Caddyfile`, on every answer, `handle_errors` included: `default-src 'self'`, `script-src 'self'`, `style-src 'self'`, `img-src 'self' data:`, `font-src 'self'`, `connect-src 'self'`, `frame-src https://*.games.{host}` (Caddy's request host, no port), `worker-src 'self'`, `manifest-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'self'`, `frame-ancestors 'none'`. The site inlines its global style today (`Page.astro`, Astro's `inlineStylesheets: 'auto'`): set `build.inlineStylesheets: 'never'` in `apps/site/astro.config.ts` rather than allow `'unsafe-inline'`. **Enforcement:** `support.ts` adds, to every context the tests create, an init script that records `securitypolicyviolation` events, and each test fails on any; one test loads `/` and `/play/` with none. `pnpm smoke` asserts the new header; the chart README's "What each host sends" says it | K9a's review (M6): only a run through the `web` image proves a CSP |
| E6 | Version and publishing | The release version is `Chart.yaml`'s `version` (`x.y.z`); a tag `v<x.y.z>` must equal it, and the tagged commit must be on `main` (`fetch-depth: 0`, `git merge-base --is-ancestor`), or `publish` fails. `delivery.yml` gains `push: tags: ['v*']`. On a tag, after `cluster` passes in the same run: push the images `cluster` tested (retagged `<x.y.z>-g<sha7>` and `sha-<sha7>`) to `ghcr.io/vinh466/toheplay-{api,web,games}`, and the chart with `version` and `appVersion` `<x.y.z>-g<sha7>` to `oci://ghcr.io/vinh466/charts` (`toheplay`). `packages: write` on that job only. **Dry run on every pull request:** `helm package` with the computed version and the image tags printed, nothing pushed. Packages start private; making them readable by prod, and pointing prod at this chart, are the owner's and the infra repository's steps | ADR-0005 (same images in CI and prod; publish on a tag); the infra contract's format |
| E7 | Docs | The chart README gains "Releasing": bump `Chart.yaml`, tag, what is published, the `targetRevision` to pin, that prod's switch from v1 needs an infra change, and that migrations do not roll back. `docs/guides/development.md` gains "Cluster check": `pnpm cluster` (a script in `deploy/`), the tools it needs and where it puts them. The M0 plan row and log record the result and the versioning scheme | ADR-0005 item 3; ADR-0005 defers the scheme to this packet |

## Scope

**In:** E1 to E7.

**Out:** any change in the infra repository, a bump PR, DNS, certificates for prod, making packages public, a deploy;
WebKit against the cluster; the measurement on a real iPhone, which follows the first deploy (the owner, with a
phone; the M0 plan row says so).

## Paths you may change

`.github/workflows/delivery.yml`, `deploy/**`, `apps/play/e2e/**` (what a run against an installed stack needs),
`apps/site/astro.config.ts` (E5 only), `package.json` (the `cluster` script only), `docs/guides/development.md` (its
K9 sections), `docs/plans/m0-walking-skeleton/plan.md` and `log.md` (the K9b row and entry).

## Done when

- `pnpm verify` passes; the lockfile is unchanged (revert `@pnpm/exe` entries a local pnpm writes).
- `pnpm e2e` (in-process, Chromium) still passes with the CSP listener; `pnpm smoke` passes with the new header.
- `pnpm cluster` passes locally: paste its tail with the Job's log, the migration query and the E2E result. It uses
  its own kubeconfig file and cluster name and deletes the cluster at the end, on failure too.
- The master: CI's `delivery` workflow green on the pull request, `cluster` and the publish dry run included.

## Constraints

- Never touch the owner's k3s, its kube contexts or `~/.kube/config`. Never ports 80, 443 or 5432 on the host, never
  a Compose project, never `tohe-uat-*` or any container you did not start. No `sudo`. Never push an image or a
  chart from a local run.
- Do not commit, push or open a PR.

## Report

Files changed; commands with their tails; the cluster run's output; the CSP as served and any directive the builds
forced; the publish dry run; deviations and why; open questions.
