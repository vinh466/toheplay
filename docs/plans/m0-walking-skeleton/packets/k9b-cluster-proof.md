# Packet K9b: Proof on a cluster, and publishing

- **Milestone:** M0, the walking skeleton. This packet closes M0's "Done when".
- **Tier:** T2. A `reviewer` at effort high reads it before the build and the master takes every finding. It adds no
  npm package and changes no contract, schema or route; one that would is a stop.
- **Worker:** `builder`, effort high (a cluster in CI, TLS, a CSP that must not break the hub or the games).
- **Depends on:** K5b (PR #26) and K9a (PR #27) merged. Not before.

## Goal

M0's last proof ([plan](../plan.md), "Done when"): CI installs the chart on a throwaway k3d cluster, the migration
Job runs, `/api/health/ready` answers `200`, and K5b's end-to-end test passes against the installed stack. The
players' host gets its full Content-Security-Policy, proven by that run. A release tag publishes the images and the
chart in the form the infra repository's bump contract reads. Nothing here touches prod.

## Read first

- `AGENTS.md`, `docs/lessons.md`; ADR-0005 (CI publishes "only on a release tag"), ADR-0008, ADR-0009.
- Packets [K9a](k9a-images-chart.md) and [K5b](k5b-play-sync.md) (B11: `TOHE_E2E_BASE_URL`,
  `TOHE_E2E_DATABASE_URL`, `TOHE_E2E_IDENTITY_CODE_KEY`; the refusal of a prod-like URL), and the M0 log entries of
  both.
- `deploy/helm/toheplay/` (values, README), `deploy/docker/`, `deploy/smoke.ts`, `.github/workflows/delivery.yml`,
  `apps/play/e2e/`, `docs/architecture/play.md`, `docs/architecture/contracts/game-contract.md` §6.
- The infra repository's bump contract, read by the master on 2026-12-14 (`vinetic-spaces/infra`,
  `contracts/product-bump.md` at `231c654`): Tò He's chart is pinned by `targetRevision` = `<x.y.z>-g<sha7>`, "the
  chart's images default to the same commit".

## Decisions

Proposed by the master (2026-12-14) under the owner's words "cư tiếp tục giả định hiệu quả và làm end-to-end đi" and
"không cần, từ test local đây prod cho tôi dùng luôn".

| # | Point | Proposal | Why |
| --- | --- | --- | --- |
| E1 | The cluster | A job `cluster` in `delivery.yml`, after the images build: k3d at a pinned version (installed from its release with a checksum, or a pinned action), one server, k3s's own Traefik like prod, the load balancer on a free `127.0.0.1` port. The three images are imported into the cluster (`k3d image import`), never pushed. A throwaway Postgres runs in the cluster from the image tag of `deploy/compose/compose.yaml`, with a role `tohe` limited to 10 connections, as prod has. The Secrets of the chart README are made by the job, with a random identity key | ADR-0005: "a prod-like check runs on a throwaway k3d"; the chart meets the same edge kind as prod |
| E2 | Hosts and TLS | Players' host `toheplay.localhost`, games `*.games.toheplay.localhost`. The job makes a throwaway CA and a certificate for both names, stores it as a TLS Secret, and installs the chart with `ingress.tls` naming it. Playwright trusts that CA or ignores certificate errors for this run only; the browser resolves both names to the load balancer (Chromium's host resolver rules) | `__Host-` cookies need HTTPS (identity §5.2); prod's TLS is Cloudflare's, so here the Ingress holds it |
| E3 | The proof | `helm install` with `--wait`; the Job's log shows the migrations; `GET /api/health/ready` through the Ingress answers `200`; then K5b's B11 tests run with `TOHE_E2E_BASE_URL=https://toheplay.localhost:<port>`, the database URL through a port-forward, and the identity key, in Chromium. On failure the job prints the pods, events and logs, then deletes the cluster | M0's "Done when": the chart installed, the Job run, `200`, and the E2E test against it |
| E4 | The players' host's CSP | In `deploy/docker/web.Caddyfile`, for `/` and `/play/`: `default-src 'self'`, `script-src 'self'`, `style-src 'self'` (or `'unsafe-inline'` only if the builds need it, with the reason), `img-src 'self' data:`, `font-src 'self'`, `connect-src 'self'`, `frame-src https://*.games.{host}` from Caddy's request host, `worker-src 'self'`, `manifest-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'self'`, `frame-ancestors 'none'`. Proven by E3's run and by `pnpm smoke` (the header is present); a violation the E2E run reports fails the job | K9a left it to this packet (its review, M6): only a run through the `web` image proves it |
| E5 | Publishing | On a tag `v<x.y.z>` only (ADR-0005), a job `publish` after `cluster` passes: the images to `ghcr.io/vinh466/toheplay-{api,web,games}` tagged `<x.y.z>-g<sha7>` and `sha-<sha7>`; the chart, its `version` and `appVersion` set to `<x.y.z>-g<sha7>` (so its images default to the same commit), pushed to `oci://ghcr.io/vinh466/charts`. `GITHUB_TOKEN` with `packages: write` on that job only. The tag must point at a commit on `main`. No bump PR into the infra repository: that needs the owner's decision and a credential this repository does not hold; the job prints the `targetRevision` to set | The infra contract's format; publishing stays on a tag |
| E6 | Release docs | `deploy/helm/toheplay/README.md` gains "Releasing": tag, what is published, the `targetRevision`, rollback by reverting the bump (the infra contract), and that migrations do not roll back. `docs/guides/development.md` gains how to run the cluster check locally (`pnpm cluster`, a script in `deploy/`), which never touches another cluster or kube context | ADR-0005 item 3 |

## Scope

**In:** E1 to E6; the `cluster` and `publish` jobs; `deploy/cluster.ts` (or a shell script) that `pnpm cluster` runs
locally.

**Out:** any change in the infra repository, a bump PR, DNS, certificates for prod, making packages public, a deploy;
WebKit against the cluster (CI's in-process `e2e` job proves WebKit); the measurement on a real iPhone, which follows
the first deploy (the owner, with a phone).

## Paths you may change

`.github/workflows/delivery.yml`, `deploy/**`, `apps/play/e2e/**` (only what a run against an installed stack needs),
`package.json` (the `cluster` script only), `docs/guides/development.md` (its K9 sections), `deploy/helm/toheplay/README.md`.

## Done when

- `pnpm verify` passes; the lockfile is unchanged (revert `@pnpm/exe` entries a local pnpm writes).
- `pnpm cluster` passes locally: paste its tail, with the Job's log and the E2E result. It uses its own kubeconfig
  file and cluster name, and deletes the cluster at the end, on failure too.
- `pnpm smoke` passes with the CSP header asserted.
- The master: CI's `delivery` workflow green on the pull request, `cluster` included. `publish` is proven by a dry run
  on the pull request (`helm package` and the image tags printed, nothing pushed).

## Constraints

- Never touch the owner's k3s, its kube contexts or `~/.kube/config`: set `KUBECONFIG` to a file of the run's own.
  Never ports 80, 443 or 5432 on the host, never a Compose project, never `tohe-uat-*` or any container you did not
  start. No `sudo`. Never push an image or a chart from a local run.
- Do not commit, push or open a PR.

## Report

Files changed; commands with their tails; the cluster run's output; the CSP as served and any directive the builds
forced; the publish dry run; deviations and why; open questions.
