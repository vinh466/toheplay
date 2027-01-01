# Runbook: remove v1, install the rebuild fresh

> **On hold.** The owner decides when this runs (2026-12-27, [log](../plans/p3-mvp/log.md)). It was written on 2026-12-19
> for chart `0.2.0`: read every step again against `main` first, and give `knownGames` in infra pull request #537 every
> game the release ships.
>
> **Since 2027-01-02** steps 3 and 4 and the cluster's row of step 9 are done: v1, its database and its role are gone, and so
> is everything of it in `vinetic-spaces/infra` (pull request #565). `uat` runs at `toheplay.io.vn` with this runbook's Google
> client and secrets ([ADR-0021](../decisions/0021-uat-at-the-main-domain.md)). So at go-live:
>
> - keep the Google client and the three keys of Infisical, `oidc-client-id` with them: do not make or delete any;
> - the role, its password and an empty database are made anew in `infra`, as for any app, and so is the namespace with the
>   credentials of its Infisical identity; then bring over the data of `uat` instead of beginning empty;
> - the names leave the group of the home gateway in `infra`, and the DNS records are proxied again.
>
> The steps below are not rewritten for that yet.

Packet [prod-cutover](../plans/p3-mvp/packets/prod-cutover.md) (M2 of the [P3 plan](../plans/p3-mvp/plan.md)). The
owner runs every step on prod, Google, Cloudflare, Infisical and GitHub; the master only opens the two pull requests
on `vinetic-spaces/infra` and writes the results into the [log](../plans/p3-mvp/log.md). Nothing of v1 is kept: no
backup, no data moved (owner, 2026-12-19).

Run the steps in order. Each ends with a **Check**; do not go on until it passes. Write down what each check printed,
without secret values, for the log.

Placeholders: `<version>` is the release, such as `0.2.0-g1a2b3c4` (the chart README, "Releasing"); `<primary>` is the
CloudNativePG primary pod, from `kubectl -n data get pod -l cnpg.io/cluster=postgres,cnpg.io/instanceRole=primary -o name`.

## 0. Before you start

- Packet `identity-oidc` (M1) is merged and the owner has tried it on the dev stack ("Sign-in provider in dev" in the
  [development guide](../guides/development.md)).
- This packet's pull request is merged: it sets the chart's version to `0.2.0`, the first release with sign-in. Its
  release notes: new values `identity.oidc.{issuer, clientId, clientSecretSecret}` and
  `networkPolicy.identityProvider`, and a new Secret key `oidc-client-secret`.
- The owner tags that commit of `main` and pushes the tag; CI's `delivery` run builds, checks the chart on a k3d
  cluster and publishes the three images and the chart `toheplay` at `<version>` (`0.2.0-g<sha7>`):

  ```sh
  git switch main && git pull && git tag -a v0.2.0 -m "v0.2.0: M1, sign-in with Google" && git push origin v0.2.0
  ```

- **Close infra pull request #514 without merging it.** It was opened on 2026-12-14 to switch prod to the rebuild in
  place, at `0.1.0`, without sign-in and keeping v1's data: this runbook replaces it.
- Pick a quiet hour: from step 3 to step 7 the site is down.

**Check:** `gh run list -R vinh466/toheplay --workflow delivery --limit 3` shows the tag's run green, and
`gh pr view 514 -R vinetic-spaces/infra --json state -q .state` prints `CLOSED`.

## 1. Make the rebuild's packages readable

Argo CD reads the chart registry without a credential (infra `argocd/managed/repositories/tohe-charts.yaml`), and
the chart names no pull secret, so these four packages must be **public**: `charts/toheplay`, `toheplay-api`,
`toheplay-web`, `toheplay-games`. They were made public for `0.1.0` (infra pull request #514 checked an anonymous pull);
a new version keeps its package's visibility. If a check below answers `401` or `403`, make that package public on
GitHub (the package → Package settings → Change visibility). They hold no secret: the repository is the source.

**Check**, with no login:

```sh
helm show chart oci://ghcr.io/vinh466/charts/toheplay --version <version>
for i in api web games; do
  t="$(curl -fsS "https://ghcr.io/token?scope=repository:vinh466/toheplay-$i:pull" | jq -r .token)"
  curl -fsS -o /dev/null -w "toheplay-$i %{http_code}\n" -H "Authorization: Bearer $t" \
    -H 'Accept: application/vnd.oci.image.index.v1+json' "https://ghcr.io/v2/vinh466/toheplay-$i/manifests/<version>"
done
```

Each prints `200`.

## 2. The Google OAuth client

In the Google Cloud console, in a project for Tò He (a new one is cleanest):

1. **OAuth consent screen**: type External; app name "Tò He"; a support e-mail and a developer contact of yours;
   authorised domain `toheplay.io.vn`; scopes: none added (`openid` is always allowed; the app asks for nothing else,
   ADR-0012 §4). Publish it ("In production"): with only `openid`, Google asks for no verification.
2. **Credentials → Create credentials → OAuth client ID**: type **Web application**, name `toheplay prod`, authorised
   redirect URI exactly `https://toheplay.io.vn/play/auth`. No JavaScript origin.
3. Keep the client id for step 6 (it goes in a pull request: it is not a secret) and the client secret for step 5
   (Infisical only).
4. Delete v1's OAuth client (the one v1's Infisical folder `/api` named as `Auth__Providers__Google__ClientId`).

**Check:** the client's page lists exactly one redirect URI, `https://toheplay.io.vn/play/auth`.

## 3. Remove v1 from the cluster

1. Merge **infra PR 1**, [vinetic-spaces/infra#536](https://github.com/vinetic-spaces/infra/pull/536) ("remove v1"). It deletes the ApplicationSet `tohe` and `apps/tohe/`. The ApplicationSet has
   `preserveResourcesOnDeletion: true`, so Argo CD deletes the Application `tohe` but **leaves v1's resources
   running**; the next commands delete them.
2. Wait until the Application is gone: `kubectl -n argocd get application tohe` answers `NotFound`.
3. Delete everything in namespace `tohe` except the Infisical identity's credentials, which the rebuild reuses:

   ```sh
   kubectl -n tohe delete infisicalstaticsecret,infisicalauth --all
   kubectl -n tohe delete deploy,statefulset,job,cronjob,svc,ingress,networkpolicy,configmap,pdb,hpa,servicemonitor,prometheusrule,serviceaccount,role,rolebinding,pvc --all --ignore-not-found
   kubectl -n tohe delete secret --field-selector metadata.name!=infisical-universal-auth-credentials
   ```

   A kind the cluster does not know (`servicemonitor`, `prometheusrule` without their CRDs) makes `kubectl` stop with
   an error: drop it from the list and run the line again.

**Check:** only the credentials are left (the `default` ServiceAccount and `kube-root-ca.crt` come back on their own):

```sh
kubectl api-resources --verbs=list --namespaced -o name |
  xargs -n1 kubectl -n tohe get --ignore-not-found -o name 2>/dev/null
```

prints only `secret/infisical-universal-auth-credentials`, `serviceaccount/default`, `configmap/kube-root-ca.crt`
and nothing else.

## 4. A new, empty database

v1's pods are gone, so nothing holds a connection.

```sh
kubectl -n data exec -it <primary> -c postgres -- psql -U postgres -c 'DROP DATABASE tohe WITH (FORCE)'
```

The CloudNativePG `Database` CR `tohe` (`ensure: present`) makes it again, empty, owned by `tohe`, on its next
reconcile `[U]`. If after two minutes `\l` does not list it, make it by hand:

```sh
kubectl -n data exec -it <primary> -c postgres -- psql -U postgres -c 'CREATE DATABASE tohe OWNER tohe'
```

Then a new password for the role, from the infra repository's checkout:

```sh
system/data/postgres/bootstrap/rotate-password.sh tohe
```

**Check:**

```sh
kubectl -n data exec -it <primary> -c postgres -- psql -U postgres -d tohe -Atc \
  "select current_database(), pg_get_userbyid(datdba) from pg_database where datname = 'tohe'; \
   select nspname from pg_namespace where nspname not like 'pg\_%' and nspname <> 'information_schema'"
```

prints `tohe|tohe` and then only `public`.

## 5. The secrets in Infisical

Project `tohe`, environment `prod`:

1. Delete every key of `/` (`postgres-password`, `email-smtp-password`, `telemetry-operator-token`,
   `studio-storage-*`, anything else) and the folder `/api` with all its keys.
2. Add to `/`:

   | Key | Value |
   | --- | --- |
   | `postgres-password` | `kubectl -n data get secret pg-role-tohe -o jsonpath='{.data.password}' \| base64 -d` (the new one, step 4) |
   | `identity-code-key` | `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`. **Also keep a copy outside the cluster** (a password manager): losing it voids every invite and orphans every profile from its Google account (ADR-0012) |
   | `oidc-client-secret` | The Google client's secret (step 2) |

**Check:** `/` holds exactly those three keys, and there is no folder `/api`.

## 6. Install the rebuild

1. The master updates **infra PR 2**, [vinetic-spaces/infra#537](https://github.com/vinetic-spaces/infra/pull/537) ("install the rebuild"), with `<version>` and the Google client id, if they are
   not in it yet; its `validate` run is green. It adds a new ApplicationSet `tohe` (chart `toheplay`, release
   `toheplay`, namespace `tohe`), `apps/tohe/values.yaml`, and `apps/tohe/base/` (the InfisicalAuth `tohe` and one
   InfisicalStaticSecret, `tohe-secrets`).
2. Merge it. Argo CD syncs: the migration Job, then the API, `web` and `games`.

**Check:**

```sh
kubectl -n argocd get application tohe -o jsonpath='{.status.sync.status} {.status.health.status}{"\n"}'
kubectl -n tohe get secret tohe-secrets -o jsonpath='{.data}' | jq -r 'keys[]'
kubectl -n tohe get deploy,ingress
kubectl -n tohe logs deploy/toheplay-api --tail 20
```

`Synced Healthy`; the three keys; `toheplay-api`, `toheplay-web`, `toheplay-games` all `1/1`; no `error` line in the
API's logs. If the Job failed: `kubectl -n tohe logs job/toheplay-migrate`; fix, then sync again.

## 7. DNS and the edge

In the Cloudflare zone `toheplay.io.vn`:

- **Add** `*` — A, **proxied**, production's IP (the same as `@`). It gives every game its host,
  `game-<id>.toheplay.io.vn` (ADR-0010); Universal SSL covers one level.
- **Keep** `@` (A, proxied) and `www` with its redirect rule.
- **Delete** the records `games`, `docs`, `console`, `studio`; Resend's records (`resend._domainkey`, `send`) and
  `_dmarc`; the Cloudflare Access application of `console.toheplay.io.vn`; the R2 custom domain `assets` and the R2
  bucket `tohe-studio`.
- **Zone settings stay** as v1's README set them: Always Use HTTPS on; Bot Fight Mode, "I'm Under Attack", WAF
  challenges, Rocket Loader, automatic Web Analytics and Email Obfuscation off.

Not in the packet, the owner decides: Cloudflare Email Routing for `security@toheplay.io.vn` (v1's `security.txt`
named it; the rebuild does not) — remove it with its MX and TXT records, or keep it.

**Check:**

```sh
curl -fsS https://toheplay.io.vn/api/health/ready                 # 200
curl -fsSI https://toheplay.io.vn/play/ | grep -i content-security-policy
curl -fsS -o /dev/null -w '%{http_code}\n' https://game-hello.toheplay.io.vn/   # 200, the game hello
curl -sS -o /dev/null -w '%{http_code}\n' https://games.toheplay.io.vn/          # no answer, or 404 at the edge
```

## 8. First use

1. An invite, in a terminal (never piped, never as a Job):

   ```sh
   kubectl -n tohe exec -it deploy/toheplay-api -- node dist/identity-cli.js invite create --label owner
   ```

2. On a phone: open the printed link, pick a username, "Tiếp tục với Google", sign in. The game list shows `hello`;
   play it.
3. **The iPhone measurement** (K5c O10) `[A]`: on an iPhone, in Safari, Share → Add to Home Screen; open the installed
   app once online and start `hello`; close it; turn on airplane mode; open it again and play `hello`; turn the
   network back on and check on another browser, signed in with the same Google account, that the save arrived.
   Note the iOS version and what worked.
4. Sign out on `/play/me`, then sign in again with Google: the same profile comes back, with no invite.

**Check:** the database holds only the rebuild's schemas:

```sh
kubectl -n data exec -it <primary> -c postgres -- psql -U postgres -d tohe -Atc \
  "select nspname from pg_namespace where nspname not like 'pg\_%' and nspname <> 'information_schema' order by 1"
```

prints `public` and `tohe_*` names only.

## 9. The last of v1

After the rebuild has run for a day:

| Place | What to delete | Check |
| --- | --- | --- |
| GHCR | v1's packages: its images (every `tohe-*` package of `vinh466`) and the chart `charts/tohe` | `gh api '/user/packages?package_type=container' --jq '.[].name'` lists none of them |
| R2 | v1's dumps of `tohe` (`tohe-<timestamp>.dump` from before step 4) in the logical-backup bucket | the newest `tohe-*.dump` is from after step 6 |
| Resend | the domain `toheplay.io.vn` and its API key | Resend lists neither |
| Google | v1's OAuth client (step 2) | the project lists only `toheplay prod` |
| GitHub | the repository `vinh466/tohe-play`: **archived; delete it when the owner says no other v1 game will be ported** ([Q-029](../questions.md#q-029-keep-v1s-repository-until-the-ports-are-done)) | until then: `gh repo view vinh466/tohe-play --json isArchived` says `true`; after: it fails |
| Cluster | nothing of release `tohe` | `kubectl get all -A -l app.kubernetes.io/instance=tohe` prints nothing |
| Infisical | nothing of v1 (step 5) | `/` holds the three keys only |
| Cloudflare | v1's hosts (step 7) | the zone's records are `@`, `www`, `*` and any the owner kept |

This repository keeps v1's PRD under `archive/v1/`; nothing else of v1 stays.

**Check:** the owner confirms each row; the master writes the results into the log, and the packet is done.

## If something goes wrong

- **Before step 3** nothing has changed in prod.
- **After step 3** there is no way back to v1: its images stay on GHCR until step 9, but its database is dropped in
  step 4. Fix forward: the rebuild's chart and values are in the infra repository, the release is pinned, and a sync
  installs it again on an empty database.
- **The API does not turn ready**: `kubectl -n tohe describe pod -l app.kubernetes.io/component=api` and its logs. A
  missing Secret key fails the pod with `CreateContainerConfigError` naming the key; a wrong database password, with
  the role named in the log.
- **Sign-in answers "unavailable"**: the API cannot reach Google. The chart's NetworkPolicy allows TCP 443 to public
  addresses (`networkPolicy.identityProvider`); check the cluster's egress.
- **Sign-in answers "sign_in_failed" every time**: the client id or secret is wrong, or the redirect URI is not exactly
  `https://toheplay.io.vn/play/auth`.
