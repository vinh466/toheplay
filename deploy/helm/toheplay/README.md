# The toheplay chart

For the infra team that runs Tò He on k3s ([ADR-0005](../../../docs/decisions/0005-environments-and-delivery.md)). The
chart runs three images and a migration Job. It brings no database, creates no Secret and sets up no TLS: those are
yours. Its values and this page are the boundary between us; a change to either is announced in the release notes.

## What it runs

| Resource | Image | What |
| --- | --- | --- |
| Deployment and Service `<release>-api` | `api` | The API (`node dist/main.js`) on port 7100: HTTP API, jobs. **Always one replica, `strategy: Recreate`**, by design ([ADR-0002](../../../docs/decisions/0002-architecture-backbone.md), rule 6); no value changes it |
| Job `<release>-migrate` | `api` | `node dist/migrate.js`: the database migrations. A Helm hook `pre-install,pre-upgrade` (an Argo CD `PreSync` hook); deleted once it succeeds |
| Deployment and Service `<release>-web` | `web` | Caddy on port 8080: the entry page at `/` and the Play hub at `/play/`, static files. `TOHE_GAME_ORIGINS`, each known game's origin, is its CSP's `frame-src` |
| Deployment and Service `<release>-games` | `games` | Node on port 8080: every game, one host per game, static files |
| Ingress `<release>-players` | | `<playersHost>`: `/api` and `/ws` to `api`, everything else to `web` |
| Ingress `<release>-games` | | Each known game's host, `game-<id>.<playersHost>` for every id of `knownGames`, to `games`; no wildcard, so a host not listed never reaches it |
| NetworkPolicy ×4 | | Only with `networkPolicy.enabled` |

Every pod runs as uid 1000, non-root, with a read-only root filesystem, every capability dropped, no privilege
escalation, the `RuntimeDefault` seccomp profile, no service account token and no service links. Scratch space is an
`emptyDir` (`/tmp`; and `/config`, `/data` for Caddy).

**Probes.** `api`: liveness `GET /api/health` (never touches the database), readiness `GET /api/health/ready` (`200`
when the database answers within 2 s). `web`: `GET /play/`. `games`: `GET /healthz`, which the games server answers
only on a host that names no game, so it is unreachable through the Ingress.

## Before the first sync

1. **A Secret** in the release's namespace with three keys. Its name and keys are values; with the defaults below:

   | Value | Key | Holds |
   | --- | --- | --- |
   | `database.passwordSecret` | `postgres-password` | The password of the role in `database.url`. It reaches the API and the Job as `PGPASSWORD` |
   | `identity.codeKeySecret` | `identity-code-key` | `TOHE_IDENTITY_CODE_KEY`: 32 random bytes, base64url, 43 characters. The API only; never the Job. Keep it: there is one key for now, so a new one voids every invite not yet used and unbinds every profile from its Google account ([identity spec §3](../../../docs/architecture/identity.md#3-data-model)) |
   | `identity.oidc.clientSecretSecret` | `oidc-client-secret` | `TOHE_OIDC_CLIENT_SECRET`: the Google OAuth client's secret (step 2). The API only |

   Make the code key once, for example with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`.
   The API refuses a key of the wrong shape, and the public key of the repository's `.env.example`.
2. **A Google OAuth client** ([ADR-0012](../../../docs/decisions/0012-sign-in-with-google.md)), in the Google Cloud
   console of a project of yours:
   - the OAuth consent screen: type External, the app's name, a support e-mail, and the only scope `openid` (no e-mail,
     no profile). In Testing mode only listed test users can sign in; publish it to let anyone with an invite in. With
     `openid` alone Google asks for no verification;
   - Credentials → Create credentials → OAuth client ID, type **Web application**, authorised redirect URI exactly
     `https://<playersHost>/play/auth` (no JavaScript origin is needed);
   - its client id goes in `identity.oidc.clientId`, its secret in the Secret of step 1.
   The API reaches Google only when someone signs in (discovery on the first sign-in, then the token endpoint and its
   keys), so it starts and answers ready without it.
3. **An image pull secret** for `ghcr.io`, named in `imagePullSecrets` (such as `ghcr-secret`).
4. **The database:** a database and a role, both `tohe` by default, that may create schemas in that database. The
   role may open at most 10 connections (below).
5. **DNS** ([ADR-0010](../../../docs/decisions/0010-first-level-game-hosts.md), decision 4):
   - the players' host, `<playersHost>`;
   - every game's host, `game-<id>.<playersHost>`, one level below it: **one proxied wildcard record
     `*.<playersHost>`** in Cloudflare. Its free Universal SSL covers the apex and one level of subdomain, so the
     edge certificate covers every game's host: there is no certificate to buy. A host no Ingress names gets the
     edge's `404`. The zone's other first-level hosts keep their own explicit records, which win over the wildcard.
     No platform host may start with `game-` (decision 3).
6. **Cloudflare features off on the players' host and the games' hosts**, because they inject scripts or rewrite
   pages, which the games' Content Security Policy and the Play hub's offline cache refuse: Rocket Loader, Email
   Obfuscation, and automatic Web Analytics (RUM).
7. **Access logs** at the edge should keep neither client IP addresses nor the query strings of `/play/join` and
   `/play/auth` `[A]` (the latter holds Google's single-use code): the app stores no IP ([ADR-0009](../../../docs/decisions/0009-private-app-for-friends.md), decision 4).

## Values

| Value | Default | What |
| --- | --- | --- |
| `playersHost` | none, required | The players' host, a DNS name without scheme, port or path. The API and `games` get `TOHE_PLAYERS_ORIGIN=https://<playersHost>`; each game's host, `game-<id>.<playersHost>`, is derived from it |
| `knownGames` | none, required | `TOHE_KNOWN_GAMES`: the games the API accepts saves for, `id` or `id:saveBytes`, comma-separated, such as `hello`. It also names each game's host on the games' Ingress (`game-<id>.<playersHost>`) and the origins the players' host may frame (`TOHE_GAME_ORIGINS` of `web`): a game not listed is not served. Each id is a manifest id of at most 58 characters |
| `logLevel` | `info` | `LOG_LEVEL` of the API and the Job: `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent` |
| `image.registry` | `ghcr.io` | The registry of the three images |
| `image.pullPolicy` | `IfNotPresent` | |
| `image.api.repository`, `.tag` | `vinh466/toheplay-api`, the chart's `appVersion` | The `api` image (the API, the Job, the owner's command) |
| `image.web.repository`, `.tag` | `vinh466/toheplay-web`, the chart's `appVersion` | The `web` image |
| `image.games.repository`, `.tag` | `vinh466/toheplay-games`, the chart's `appVersion` | The `games` image |
| `imagePullSecrets` | `[]` | Names of existing pull Secrets |
| `database.url` | `postgres://tohe@postgres-rw.data.svc.cluster.local:5432/tohe?sslmode=disable` | `DATABASE_URL`, **without a password**; the chart refuses one that holds a password |
| `database.passwordSecret.name`, `.key` | none (required), `postgres-password` | The Secret and key of the password, given as `PGPASSWORD` |
| `identity.codeKeySecret.name`, `.key` | none (required), `identity-code-key` | The Secret and key of `TOHE_IDENTITY_CODE_KEY`, for the API only |
| `identity.oidc.issuer` | `https://accounts.google.com` | `TOHE_OIDC_ISSUER`, the sign-in provider. An `http://` issuer is refused unless `playersHost` is `localhost` or `*.localhost` |
| `identity.oidc.clientId` | none, required | `TOHE_OIDC_CLIENT_ID`, the OAuth client's id |
| `identity.oidc.clientSecretSecret.name`, `.key` | none (required), `oidc-client-secret` | The Secret and key of `TOHE_OIDC_CLIENT_SECRET`, for the API only |
| `api.resources` | requests 50m / 128Mi, limits 500m / 384Mi | |
| `migrate.resources` | requests 50m / 128Mi, limits 500m / 384Mi | |
| `web.replicas`, `web.resources` | 1; requests 10m / 32Mi, limits 200m / 128Mi | |
| `games.replicas`, `games.resources` | 1; requests 10m / 64Mi, limits 200m / 192Mi | |
| `ingress.enabled` | `true` | Both Ingresses |
| `ingress.className` | `traefik` | |
| `ingress.annotations` | `{}` | Added to both Ingresses, such as `traefik.ingress.kubernetes.io/router.entrypoints: websecure` |
| `ingress.players.tls`, `ingress.games.tls` | `[]` | Each Ingress's `tls` list, as Kubernetes takes it. Empty when the edge terminates TLS. When it is not, `ingress.games.tls` must list every game's host, `game-<id>.<playersHost>`, and change with `knownGames` |
| `networkPolicy.enabled` | `false` | When on: each pod takes traffic only from the ingress controller's namespace; `api` and the Job reach only DNS and the database, and `api` the sign-in provider too; `web` and `games` reach nothing |
| `networkPolicy.ingressNamespace` | `kube-system` | The ingress controller's namespace |
| `networkPolicy.dns.namespace`, `.podSelector` | `kube-system`, `k8s-app: kube-dns` | The cluster's DNS pods |
| `networkPolicy.database.namespace`, `.podSelector`, `.port` | `data`, `cnpg.io/cluster: postgres`, `5432` | The database pods |
| `networkPolicy.identityProvider.to`, `.ports` | any IPv4 address outside `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `100.64.0.0/10`; TCP 443 | Where `api` may reach the sign-in provider: NetworkPolicy peers and ports, neither empty (an empty `to` would allow every address). Google's endpoints have no fixed addresses |

`helm template` fails, naming the value, when `playersHost`, `knownGames`, `identity.oidc.clientId`,
`identity.oidc.issuer` or a Secret name is missing, when
`playersHost` is not a bare DNS name, when an id of `knownGames` is not a game id (kebab-case, at most 58 characters)
or is listed twice, and when `database.url` holds a password. `deploy/helm/toheplay/ci/values.yaml`
is a complete example, with prod's shape.

## The connection budget

The role may open 10 connections: the API holds at most 8, the Job at most 2
([overview](../../../docs/architecture/overview.md#data-and-migrations), "Connection budget"). During a sync the old
API still holds its 8 while the Job runs with its 2; `Recreate` then stops the old API before the new one opens its 8.
A second API replica, or a rolling update, would need more than 10.

The owner's command holds 1 connection beside the API's 8. **Never run it during a sync**: 8 + 2 + 1 is over the
limit.

## The owner's command

Invites, and signing a lost device out, are done by a command in the API's image, run interactively in the API's pod
([identity spec §4.6](../../../docs/architecture/identity.md#46-owner-commands-k8b)):

```sh
kubectl exec -it deploy/<release>-api -- node dist/identity-cli.js invite create --label <who>
kubectl exec -it deploy/<release>-api -- node dist/identity-cli.js invite list
kubectl exec -it deploy/<release>-api -- node dist/identity-cli.js signout <username>
```

Never as a Job, and never with its output piped: a command that makes a code prints it only to a terminal, so a code
never reaches a log pipeline.

## Upgrades

1. Read the release notes for changed values or Secrets, and create any new Secret first.
2. Sync (or `helm upgrade`). The Job migrates first; if it fails, nothing else changes and the old API keeps running
   on the old schema. Its logs say why; it is kept until the next sync, which deletes it before running again.
3. The API is replaced (`Recreate`: a few seconds without it; the Play hub keeps saves on the device and pushes them
   later). `web` and `games` roll.

The Play hub caches itself on the device and picks up a new build on its next start
([Play hub](../../../docs/architecture/play.md#offline)). The games host serves only the game versions in the
current `games` image.

## What each host sends

The players' host (`web`), on every answer, errors included: `X-Robots-Tag: noindex`, `X-Content-Type-Options: nosniff`,
`Referrer-Policy: no-referrer`, and this Content Security Policy, where `<game origins>` is `TOHE_GAME_ORIGINS`: each
known game's origin, `https://game-<id>.<playersHost>`, space-separated, from `knownGames`
([ADR-0010](../../../docs/decisions/0010-first-level-game-hosts.md), decision 5). Nothing of the request goes into it.

```text
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self';
frame-src <game origins>; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none';
form-action 'self'; frame-ancestors 'none'
```

(one line in the header). The entry page and the Play hub load only their own files; the hub frames each known game
from its own host, and no other. `web` refuses to start without `TOHE_GAME_ORIGINS`, or with anything in it but
https origins. `/play/assets/*` is cached a year, `immutable`; everything else `Cache-Control: no-cache`; errors
`no-store`. The API adds `X-Robots-Tag: noindex` and
`Cache-Control: no-store` to its answers. Each game's host sends the game's own Content Security Policy and cache
headers (`packages/game-kit/src/headers.ts`). The edge must pass these through unchanged.

## Releasing

A release is one version for the chart and its three images: `<x.y.z>-g<sha7>`, where `x.y.z` is `version` in
`Chart.yaml` and `sha7` the first seven characters of the released commit, such as `0.1.0-g1a2b3c4`
([ADR-0005](../../../docs/decisions/0005-environments-and-delivery.md); `deploy/release.sh`).

1. Bump `version` in `Chart.yaml` in a pull request, with release notes for any change to the values or Secrets.
2. Once it is merged, tag that commit of `main` `v<x.y.z>` and push the tag. CI's `delivery` workflow fails if the tag
   does not equal `Chart.yaml`'s version or the commit is not on `main`.
3. The same run builds the images, installs the chart on a throwaway k3d cluster and runs the end-to-end suite against
   it. Only then does it publish:
   - the images that cluster ran, each tagged `<x.y.z>-g<sha7>` and `sha-<sha7>`: `ghcr.io/vinh466/toheplay-api`,
     `ghcr.io/vinh466/toheplay-web`, `ghcr.io/vinh466/toheplay-games`;
   - the chart `toheplay`, with `version` and `appVersion` `<x.y.z>-g<sha7>`, to `oci://ghcr.io/vinh466/charts`. Its
     images default to the same tag.

**Pin** the chart in the infra repository by that version: the chart `toheplay` of `oci://ghcr.io/vinh466/charts` at
`targetRevision: <x.y.z>-g<sha7>`. Every pull request runs `deploy/release.sh dry-run`, which prints the version and
the references a release would push, and pushes nothing.

- **New packages are private.** Making them readable by prod's pull secret is the owner's step on GitHub.
- **Prod still runs v1** (`vinh466/tohe-play`, chart `tohe`). Switching it to this chart is a change in the infra
  repository, with this chart's values and the Secrets above; nothing here changes prod. Use a release name other
  than v1's `tohe`: v1's Deployments `tohe-api` and `tohe-games` have other selectors, which Kubernetes cannot change.
  v1's data stays: this chart's schemas are `tohe_*` only
  ([ADR-0011](../../../docs/decisions/0011-schemas-under-one-prefix.md)).
- **The switch from v1 shares the role's 10 connections once.** The Job (2) runs while v1's API still holds up to 8;
  this chart's API then starts while v1's is being pruned, so its first start may fail on the connection limit and
  restart once v1's pods are gone. Nothing is lost; the site may answer errors for a minute or two.
- **Migrations do not roll back.** The Job only migrates forward; going back to an older release keeps the newer
  schema.
