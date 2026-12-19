# Packet prod-cutover: Remove v1, install the rebuild fresh

- **Milestone:** M2 of the [P3 plan](../plan.md).
- **Tier:** T3, decided by the owner on 2026-12-19 ([log](../log.md)): v1 goes entirely, with no backup and no data
  migrated; the rebuild is installed fresh; the owner runs the runbook, and the master may open pull requests on the
  infra repository. Every step that deletes or writes to prod is the owner's.
- **Worker:** the master (runbook, infra pull requests); the owner (every step on prod, Google, Cloudflare,
  Infisical, GitHub packages).
- **Depends on:** M1 merged and a release tag published (ADR-0005; the chart README, "Releasing").

## Goal

After it, prod (`toheplay.io.vn`) runs the rebuild's chart from a release, with sign-in through a Google client made
for it, and nothing of v1 is left: not in the cluster, the database, Infisical, Cloudflare, GHCR or GitHub.

## Facts (infra repository `vinetic-spaces/infra` at `b3cc85b`, read 2026-12-19)

- v1 is the Argo CD ApplicationSet `tohe` (project `tohe`, namespace `tohe`, wave 3, `prune: true`,
  `preserveResourcesOnDeletion: true`): chart `tohe` from `ghcr.io/vinh466/charts` at `0.1.0-g6426e0a`, values
  `apps/tohe/values.yaml`, and `apps/tohe/base/` (InfisicalAuth `tohe`, InfisicalStaticSecrets `tohe-secrets` from
  Infisical project `tohe` `/`, and `tohe-api-env` from `/api`, which holds v1's Google client).
- Database and role `tohe` on CloudNativePG cluster `postgres` (namespace `data`):
  `system/data/postgres/overlays/production/tohe-database.yaml`, `connectionLimit: 10`, `databaseReclaimPolicy:
  retain` and `databaseRoleReclaimPolicy: retain` (dropping is manual). The nightly logical backup dumps `tohe` to R2
  (`logical-backup.yaml`, `DBS="infisical outline tohe idp"`), beside barman base backups of the whole cluster.
- Hosts of v1 in the Cloudflare zone `toheplay.io.vn`: `@`, `games`, `docs`, `console` (behind Cloudflare Access),
  `studio`, `www` (a redirect rule), `assets` (an R2 custom domain on bucket `tohe-studio`), and Resend's mail records
  (`resend._domainkey`, `send`, `_dmarc`). TLS ends at Cloudflare; Traefik serves HTTP.
- `contracts/product-bump.md` names `vinh466/tohe-play`'s CI as the writer of `tohe`'s `targetRevision`.
- A merge to `master` is the deploy; secrets only from Infisical; DNS by hand in Cloudflare (infra `CLAUDE.md`).

## Decisions `[A]`

| # | Point | Proposal |
| --- | --- | --- |
| P1 | Names kept | Argo CD project `tohe`, namespace `tohe`, Infisical project `tohe` and its identity `k8s-tohe`, database and role `tohe`, the chart registry entry `tohe-charts` (`ghcr.io/vinh466/charts` also holds the rebuild's chart). Reusing the names keeps the infra repo's pre-steps and budget lines; the contents are all new. |
| P2 | Two infra pull requests | **PR 1, remove v1**: deletes `argocd/managed/application-sets/apps/tohe.yaml` and `apps/tohe/`, and points the README row and `contracts/product-bump.md` at the rebuild. **PR 2, install the rebuild**: a new ApplicationSet `tohe` (chart `toheplay`, release `toheplay`, `targetRevision` the release), `apps/tohe/values.yaml` for the rebuild, `apps/tohe/base/` with one InfisicalStaticSecret (`tohe-secrets`), and a README in the infra conventions' shape. The owner's teardown steps run between the two merges. |
| P3 | Database | Dropped with `DROP DATABASE tohe WITH (FORCE)` after v1's pods are gone; the CNPG `Database` CR (`ensure: present`) makes it again, empty `[U]` (the runbook checks, and falls back to `CREATE DATABASE tohe OWNER tohe`). The role's password is rotated (`rotate-password.sh tohe`). |
| P4 | Secrets | Infisical project `tohe`, env `prod`: every key of `/` and the folder `/api` deleted; then `postgres-password` (new), `identity-code-key` (new, also kept by the owner outside the cluster: losing it orphans every profile, ADR-0012), `oidc-client-secret` (Google). |
| P5 | Google | A new OAuth client of type "Web application" in a Google Cloud project for Tò He; authorized redirect URI `https://toheplay.io.vn/play/auth`; consent screen "External", scope `openid` only, published to production. v1's client is deleted. |
| P6 | DNS | Kept: `@` (A, proxied) and the `www` redirect. Added: `*` (A, proxied) for `game-<id>.toheplay.io.vn` (ADR-0010; Universal SSL covers one level). Deleted: `games`, `docs`, `console`, `studio`, `assets`, Resend's records, the Cloudflare Access application of `console`, the R2 bucket `tohe-studio`. The zone settings of v1's README (Always Use HTTPS on; Bot Fight Mode, challenges, Rocket Loader, automatic Web Analytics and Email Obfuscation off) stay. |
| P7 | v1's artefacts | GHCR packages of v1 (its images and the chart `tohe`), v1's logical dumps of `tohe` in R2, the Resend domain, and the repository `vinh466/tohe-play`: deleted by the owner, last, after the rebuild runs. This repository keeps v1's PRD under `archive/v1/`. |
| P8 | Bumps | The rebuild's CI does not open bump PRs yet; until it does, the master opens a PR that changes only `targetRevision`, as the contract shapes it. |

## Scope

**In:** the runbook `docs/ops/prod-cutover.md` (every command, in order, with its check); the chart README's
"Prod still runs v1" notes replaced; the two infra pull requests; the log entry with the owner's results. **Out:**
monitoring, backups policy changes, the bump automation, the first invite to friends (gate of M5).

## Paths you may change

`docs/ops/**`, `docs/plans/**`, `deploy/helm/toheplay/README.md`; in `vinetic-spaces/infra`, through pull requests
only: `argocd/managed/application-sets/apps/tohe.yaml`, `apps/tohe/**`, `README.md` (its row),
`contracts/product-bump.md`, `contracts/product-values.md`.

## Done when

- Both infra pull requests pass `validate.yml` and are merged by the owner, in order.
- The runbook's checks pass in prod: the Application `tohe` is Synced and Healthy; `/api/health/ready` answers `200`;
  `game-hello.toheplay.io.vn` serves `hello`; the database holds only `tohe_*` schemas.
- The owner made an invite with `kubectl exec -it`, signed in with Google on a phone, played `hello` offline, and ran
  the K5c O10 measurement; results in the log.
- Nothing of v1 is left: the runbook's last check lists each place and the owner confirms it.

## Constraints

The master never runs a command against prod, Cloudflare, Google, Infisical or GHCR, and never merges in the infra
repository. No secret value in any file, pull request or log.

## Report

The runbook, the two pull requests, the owner's results.
