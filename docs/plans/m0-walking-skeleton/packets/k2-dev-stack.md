# Packet K2: Local dev stack

- **Milestone:** M0, the walking skeleton.
- **Tier:** T1. The master approves; the owner reviews the diff.
- **Worker:** `builder`, effort medium.

## Goal

One command brings up the local dependencies under the Compose project `toheplay`: PostgreSQL, and an HTTPS reverse
proxy with a locally trusted CA that serves the players' host and the `games.` host the way prod does (ADR-0002,
ADR-0005, identity spec §5.2). Later packets only point their dev servers at it.

## Read first

- `AGENTS.md`, `docs/guides/development.md`.
- ADR-0005 (`docs/decisions/0005-environments-and-delivery.md`): Compose for dev, and the owner's machine constraints.
- ADR-0002 (`docs/decisions/0002-architecture-backbone.md`): the players' host (`/`, `/play`, `/api`, `/ws`) and the
  `games.` host.
- `docs/architecture/identity.md` §5.2, the last bullet: dev runs over HTTPS with a locally trusted CA, and the cookie
  rules never relax in dev. This packet picks the tool.

## Decisions taken by the master (2026-12-07)

- **The tool is Caddy, with its internal CA (`tls internal`).** It is both the TLS terminator and the reverse proxy
  that puts the site, the Play app and the API on one origin, as in prod. The v1 stack on this machine already runs
  Caddy. It is a dev-only container image, not a dependency of any deployable.
- **Dev hosts:** `toheplay.localhost` (the players' host) and `games.toheplay.localhost` (the `games.` host). `*.localhost`
  resolves to loopback without editing `/etc/hosts`. Both are same-site, as the prod hosts are.
- **Ports.** Host 80 and 443 belong to k3s's Traefik, and 5432 to another Postgres. Every port below is an env value
  with this default:

  | Variable | Default | What |
  | --- | --- | --- |
  | `TOHE_HTTPS_PORT` | `8443` | Caddy, HTTPS, both hosts |
  | `TOHE_PG_PORT` | `55432` | PostgreSQL |
  | `TOHE_API_PORT` | `7100` | API dev server, upstream of `/api` and `/ws` |
  | `TOHE_SITE_PORT` | `7200` | Site dev server, upstream of `/` |
  | `TOHE_PLAY_PORT` | `7300` | Play dev server, upstream of `/play` |
  | `TOHE_GAMES_PORT` | `7400` | Games static server, upstream of `games.` |

- **Everything binds to `127.0.0.1`.** Phones on the LAN are out of this packet (see Out).

## Scope

**In:**

1. **`deploy/compose/compose.yaml`:**
   - top-level `name: toheplay`;
   - `postgres`: the official image, pinned to an exact minor tag of the newest stable major (check the registry and
     say which); a named volume; dev credentials `toheplay`/`toheplay`, database `toheplay`; a `pg_isready`
     healthcheck; published on `127.0.0.1:${TOHE_PG_PORT:-55432}`;
   - `caddy`: the official image, pinned to an exact 2.x tag; named volumes for `/data` and `/config`; the
     Caddyfile mounted read-only. It must reach dev servers listening on the host's `127.0.0.1`. Use
     `network_mode: host` and keep Caddy off ports 80, 443 and 2019 (global `http_port`, `https_port`, `admin off`
     or a free admin port, `default_bind 127.0.0.1`). If host networking does not work, use a bridge with
     `host.docker.internal:host-gateway` and say what the dev servers then have to bind to.
2. **`deploy/compose/Caddyfile`:**
   - `toheplay.localhost`: `/api/*` and `/ws*` → API; `/play` and `/play/*` → Play; everything else → Site;
   - `games.toheplay.localhost` → games;
   - both hosts answer `GET /__stack` with `200 ok` from Caddy itself, so the stack can be checked before any app
     exists;
   - `tls internal` on both; ports and upstreams from the env variables above, with the same defaults.
3. **`scripts/stack.ts`**, run by Node with type stripping like `scripts/check-docs.ts`, wrapping
   `docker compose -f deploy/compose/compose.yaml`:
   - loads the root `.env` when it exists (`process.loadEnvFile`), otherwise the defaults apply;
   - subcommands: `up` (detached, waits until healthy), `down` (keeps volumes), `reset` (`down -v`, this project
     only), `logs`, `ps`, `psql` (a `psql` shell in the `postgres` container), `ca` (copies Caddy's root certificate
     from the container to `.dev/caddy-root.crt`);
   - never passes `--remove-orphans`, and never any project name but `toheplay`.
4. **Root `package.json`:** scripts `stack:up`, `stack:down`, `stack:reset`, `stack:logs`, `stack:ps`, `stack:psql`,
   `stack:ca`, and `dev` = `turbo run dev`. **`turbo.json`:** a `dev` task with `cache: false` and
   `persistent: true`. No dependency changes.
5. **`.env.example`** at the root: the variables above, `DATABASE_URL`
   (`postgres://toheplay:toheplay@127.0.0.1:55432/toheplay`), `CHOKIDAR_USEPOLLING=true`, and a comment per line.
   Add `.dev/` to `.gitignore`.
6. **CI:** in `.github/workflows/ci.yml`, a second job `stack` beside `verify`:
   `docker compose -f deploy/compose/compose.yaml config --quiet`, then `caddy validate` of the Caddyfile in the
   pinned Caddy image. `permissions: contents: read` stays.
7. **Docs:**
   - `docs/guides/development.md`, a section "Local stack": prerequisites (Docker with Compose v2), `.env`, the
     commands, the hosts and ports, how to trust Caddy's root certificate (Linux system store and the browsers' NSS
     database, as commands for the developer to run), and why dev is HTTPS (link identity spec §5.2). State the
     Postgres version as `[A]`: prod's Postgres belongs to the infra team (ADR-0005).
   - Link Q-022 (which PostgreSQL major prod runs; the master added it) from that `[A]`.

**Out:**

- Any app or package (`apps/*`, `packages/*`, `games/*`), any npm dependency, any change to `pnpm-lock.yaml`.
- A mail catcher (it comes with email), Helm, Dockerfiles.
- Phones on the LAN. Caddy can issue certificates for an IP address; a later packet with the PWA (K5) adds it.
- Installing the CA into this machine's trust stores. Document it only.

## Paths you may change

`deploy/compose/**`, `scripts/stack.ts`, `.env.example`, `.gitignore`, `package.json` (scripts only), `turbo.json`
(the `dev` task only), `.github/workflows/ci.yml`, `docs/guides/development.md`, `biome.json` (ignores only, if needed).

## Done when

Run with Node 26 (`export PATH="$HOME/.nvm/versions/node/v26.13.1/bin:$PATH"`; the machine default is Node 24):

- `pnpm verify` passes. Paste the tail.
- `docker compose -f deploy/compose/compose.yaml config --quiet` and `caddy validate` (in the pinned image) pass.
- `pnpm stack:up` reaches healthy; `docker compose ls` lists `toheplay`.
- From the host, a query reaches Postgres through `DATABASE_URL` (for example `psql` in a throwaway
  `--network host` container of the same image): `select version()`. Paste it.
- `pnpm stack:ca`, then `curl --cacert .dev/caddy-root.crt https://toheplay.localhost:8443/__stack` and the same for
  `games.toheplay.localhost` return `200 ok`. `/api/x` answers 502 while no API runs; say what it returns.
- `pnpm stack:down`, then `pnpm stack:up` again: the data survives. `pnpm stack:reset` removes this project's
  volumes only.
- Before and after, `docker ps` shows the other projects' containers (`tohe-uat-*`) unchanged. Paste both lists.
- Finish with `pnpm stack:reset`, so nothing of this project stays running.

## Constraints

- Never touch another Compose project, container, volume or network. Never `--remove-orphans`. Never the owner's
  k3s.
- Never install anything system-wide (CA certificates, packages, `/etc/hosts`).
- Never weaken a check. Do not commit, push or open a PR: the master does.
- Do not start file watchers; inotify watches run out on this machine.

## Report

Return: the files changed; the commands run with the tails of their output; the image tags pinned and where you
checked them; every deviation from this packet and why; open questions.
