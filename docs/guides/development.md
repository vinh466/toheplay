# Development

How to build and check this repository locally. The stack and its versions are decided in
[ADR-0006](../decisions/0006-stack-baseline.md); the layout in [ADR-0002](../decisions/0002-architecture-backbone.md).

## Prerequisites

- **Node.js 26**, through [nvm](https://github.com/nvm-sh/nvm). The version lives in `.node-version` (CI) and
  `.nvmrc` (`nvm use`):

  ```sh
  nvm install
  nvm use
  ```

- **pnpm.** Any recent pnpm switches itself to the version pinned in `packageManager` in `package.json`. Check with
  `pnpm --version` inside the repository.

Then install:

```sh
pnpm install
```

CI runs `pnpm install --frozen-lockfile`: commit `pnpm-lock.yaml` with every dependency change, and never edit it by
hand.

## Layout

A pnpm workspace run by Turborepo. Packages live in `apps/*`, `packages/*` and `games/*`. Every dependency version is
pinned once, in the `catalog:` of `pnpm-workspace.yaml`; a package refers to it as `"catalog:"`.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev`, `pnpm dev new`, `pnpm dev stop` | The whole app of this worktree on one address, built as you change it; see [The agent's loop](#the-agents-loop). |
| `pnpm check-lane <recipe> <name>` | Whether all you changed is what [the recipe](recipes/) lets you touch. |
| `pnpm agent <dev \| uat> <step>...` | Look at it and play it, many steps in one call; see the same section. |
| `pnpm check` | What `verify` runs without the slow tests and the builds; what did not change comes from the cache. Run it before every commit. |
| `pnpm verify` | What CI's job `verify` runs; see [below](#what-verify-runs). |
| `pnpm lint` | Biome lint only. |
| `pnpm format` | Biome format, writing the changes. |
| `pnpm typecheck` | `tsc` type-check in every package (`turbo run typecheck`). |
| `pnpm test` | Vitest in every package (`turbo run test`). |
| `pnpm build` | Build every package to its `dist/` (`turbo run build`). |
| `pnpm check:docs` | The knowledge-base check of ADR-0001 (`node scripts/check-docs.ts`). |
| `pnpm lab studio` | Where the levels of Hex Defense are drawn, on `http://localhost:7610/` (`TOHE_STUDIO_PORT`); no Docker; see [the Studio](../architecture/packs-and-studio.md#4-the-studio) |
| `pnpm lab`, `pnpm lab shots` | The whole app on a throwaway stack, signed in, for a script; and pictures of every screen; see [Pictures and suites](#pictures-and-suites). |
| `pnpm uat <command>` | What is merged, on a stack that stays, for the owner to play; see [uat](#uat). |
| `pnpm e2e` | The Play hub's end-to-end suite; see [End-to-end tests](#end-to-end-tests). Not part of `verify`. |
| `pnpm conformance` | The browser suite of the Game Contract for every game; see [Conformance](#conformance). Not part of `verify`. |
| `pnpm check:scripts` | The tests of `scripts/` (`node --test`). |
| `pnpm check:boundaries` | The API's module boundary check (`scripts/check-boundaries.ts`), after its fixture tests. |
| `pnpm db:migrate` | Run every API module's migrations against `DATABASE_URL`; see [API](#api). |

`node scripts/check-docs.ts --fix` regenerates the ADR index, `docs/decisions/README.md`. Never edit that file by hand.

## The agent's loop

You change a file, ask once, and read what the real app says now, at the moment of the game that matters. It runs on
this machine, one per worktree, and needs Docker and Playwright's Chromium ([End-to-end tests](#end-to-end-tests)).

1. **Start the app once and leave it running,** in the background with its output in a file, for the API's own errors
   stand there: `mkdir -p .dev && pnpm dev > .dev/dev.log 2>&1`. After 5 to 10 s it says `ready` and a link for a
   person. It builds whatever you change by itself: never restart it for a change, unless an answer tells you to, nor
   run `pnpm build`. `pnpm dev stop` ends it and the agent's browser when you are done; the shared PostgreSQL and
   sign-in provider stay up for the next one.
2. **Play,** with all the steps you know in one call. Time stands still between steps and between calls, so nothing
   happens in the game while you think:

   ```sh
   node --run agent -- dev "scene hex-defense/giua-dot" "tap Chơi tiếp" "run 5" shot
   ```

   `pnpm agent dev …` is the same and a second or two slower. The first call starts a browser: 5 to 10 s more.
3. **Change the code and give the same call again.** `open` and `scene` build what changed and load it: about 3 s.
4. **Before you commit:** `pnpm check`. It takes 6 s and the tests of what you changed; a minute the first time. It
   leaves out the slow test files, those in `SLOW` of a package's `vitest.config.ts` and `*.int.test.ts`. CI runs them;
   where one is about what you changed, run it here:
   `pnpm --filter @toheplay/game-hex-defense exec vitest run test/<name>.test.ts`.
5. **After the merge** the master runs `pnpm uat update`, plays what is new there, and tells the owner what to try
   ([uat](#uat)).

| Step | What it does |
| --- | --- |
| `open <game>`, `open` | Opens a game (`hello`, `tap-merge`, `hex-defense`) where its player left it; alone, the shelf. Like `scene` it says every word there |
| `scene <game>/<name>` | Opens a game at a kept moment, a file `games/<game>/scenes/<name>.json` |
| `tap <name>` | Taps a button or link by its name on the screen, or by a part of it: `tap Cung` |
| `tap <x>,<y>` | Taps a place, in the pixels of the picture `shot` makes; for what is drawn and has no name |
| `key <key>` | Presses a key: `ArrowLeft`, `Enter`, `Escape` |
| `run <seconds>` | Lets the game go on for so long. In a wave of Hex Defense it takes about as long as that; `tap Tốc độ` twice first, and three times as much happens in it |
| `see`, `shot [name]` | Every word on the screen and what a screen reader was told last; a picture, whose path it prints: open it and look |
| `size <w>x<h>` | Makes the screen so large, from here on: `size 844x390`, `size 1280x800`. It begins as a phone, 390 by 780 |
| `keep <name>` | Writes the game's last save as a scene, for the next time, and says how old it is. A game saves when it is paused: to keep this very moment, pause it first and `run 0.5` |
| `new`, `close` | Goes on as a player without any save; closes the browser (it closes itself after 15 min) |

**Read the answer.** After `tap`, `key` and `run` it says which words went (`-`) and came (`+`). Often that is the
answer: in Hex Defense the first tap on a tower only says "Chạm lần nữa để xây", and the second one builds. No word
changes when a tap hit nothing. A step that fails ends the call and says what there was to tap. The last lines are about
the whole app, and the command then exits with 1, except for `OLD`:

- `BROKEN: <part>` does not build, with file and line. Where it says "its last good build goes on", that is what you
  see; otherwise there is nothing to see until you mend it.
- `BROKEN: dev`: what `pnpm dev` itself runs on has changed (`packages/contract`, `packages/game-kit`). Stop it and
  start it again.
- `WRONG since the last call`: errors, failed requests, what the Content Security Policy refused, with the code there.
- `WRONG: the api ended by itself`, with its last words. A new one runs already.
- `OLD: <part>` changed after this page was opened. `open` or `scene` shows the new one.

**A step always ends:** after 30 s, or 75 s for `open`, `scene` and `new`, or 30 s and five for each second of a `run`.
Then it says that something has no end, most likely a loop in your change; the browser is gone, and the next call begins
anew. Give your shell more time than that for a long `run`.

**Scenes.** Hex Defense has `dao-moi` (an untouched island), `giua-dot` (the middle of a wave), `dem-den` (a night with
lamps) and `trum-toi` (a boss about to come), and every island after the first as `<id>` (untouched) and `<id>-dot-cuoi`
(its last wave). A change of its rules makes them useless, and `scene` then fails and says so; they are made anew by
`node apps/play/dev/scenes/make.ts hex-defense`, those of one island with its id after that. `pnpm lab shots
<game>-<scene>` pictures one in three sizes, by day and night. To look at a moment nobody kept, play to it
and `keep` it.

**A person** opens the printed link and is signed in. Their page loads again by itself after each change and shows an
error over the game. From another machine, forward the port to the same number: `ssh -L 7700:127.0.0.1:7700 <host>`.

**On `uat`,** which was built from `main`, the same steps work: `node --run agent -- uat open`. Your change is not there
before its merge. The tool makes itself a player of its own there, one for each worktree, and never touches the owner's.

**When something is odd**
- `.dev/dev.json` says where the app is, `.dev/agent-dev.log` what the browser's process said.
- After `pnpm install`, stop `pnpm dev` and start it again; nothing tells you to.
- "The hub began the game with … not with this scene": the machine was too busy. Give the step again.
- A picture has one dot for each point of the page. To judge a tower or a monster go nearer as a player does: in Hex
  Defense `tap Lại gần` three times. The keys of the land (`+`, arrows, `0`) work once the land was tapped.
- **Mist in the picture after a way between two screens:** it goes with the pictures drawn, not with the time told.
  `run 1` once more, then `shot`.
- After a whole wave Hex Defense takes this clock for a weak phone and turns to its simple picture. The kept scenes are
  set to the fine one; with a player of your own choose it in the settings before you judge the looks.
- Two agents in one worktree share one page and one player, and each moves the other's game: give each a worktree. The
  database of a worktree that is gone goes at the next start of any `pnpm dev`.
- A changed database table that does not migrate from yours: `pnpm dev stop`, then `pnpm dev new` (all players go).
- It cannot show a real phone, Safari, sound, vibration, the service workers or the entry page `/`.

### Pictures and suites

What the loop does not need each time. All of it runs on throwaway stacks with free ports, so it works beside the dev
form and in several worktrees at once (packet [local-loop](../plans/p3-mvp/packets/local-loop.md)); it needs `openssl`
too.

| What for | Command | Costs about |
| --- | --- | --- |
| Every screen in both themes and three sizes | `pnpm lab shots <screen...>`, then open the pictures | 35 s; every screen, 1 min |
| A test that drives what changed | `pnpm --filter @toheplay/play e2e <file> --project chromium` | 30 s and the tests |
| A game against the contract | `pnpm conformance <game>` | 1 min per game |
| All that CI runs | `pnpm verify`, `pnpm e2e` | 1 to 3 min each |

- **`pnpm lab shots`** saves `.dev/shots/<width>x<height>-<light or dark>/<screen>.png` at 412 × 800, 360 × 640 and
  1280 × 800. Look at them: a test says that a button is there, a picture says that it looks right. The screens are one
  list, `apps/play/e2e/screens.ts`; a new page or a new state worth seeing adds its lines there; every
  game as it opens is in it by itself. A screen
  that does not open fails the command, and its picture shows what was there instead.
- **`pnpm lab`** starts the same stack and stays up: the app, the entry page, every built game and the database, with a
  player signed in. It prints the addresses and writes them to `.dev/lab.json` with the player's browser state, so a
  script opens any page already signed in:

  ```js
  const lab = JSON.parse(readFileSync('.dev/lab.json', 'utf8'));
  const context = await browser.newContext({ storageState: lab.storageState, ignoreHTTPSErrors: true });
  await (await context.newPage()).goto(lab.play);
  ```

  Stop it with Ctrl+C or `kill <pid>` (the `pid` in the file). Killed outright, it still leaves no container and no
  process, only the file and a folder in the system temp folder.
- **Workers.** E2E and conformance use 4 workers on a developer's machine and half the cores in CI.
  `TOHE_TEST_WORKERS=2` lowers it when the machine is busy. Retries stay 0: a flaky test is a bug to find.
- **`ERR_NETWORK_CHANGED`.** Chromium drops its connections when an IPv4 address appears on or leaves the machine, as
  when any project makes or removes a Docker network: `docker compose up` and `down` anywhere, and here `pnpm stack:up`,
  `stack:down`, `stack:reset` and `pnpm cluster`. The suites and the lab do not, so do not run those beside a suite. No
  suite can stop another project, so both name the failed tests during which it happened. Run those again; look into every other failure.
- **What it cannot show:** a real phone (touch, speed, Safari on iOS), sound and vibration.

## What `verify` runs

In order, stopping at the first failure:

1. `biome check`: formatting, lint and import order for the whole repository, except `archive/`, `dist/`, `.turbo/`,
   the generated ADR index and the lockfile. Markdown is linted but not reformatted. `biome check --write` applies the
   safe fixes.
2. `pnpm check:scripts`: the tests of the scripts at the root.
3. `pnpm check:boundaries`: the fixture tests of `scripts/check-boundaries.ts` (`node --test`), then the check itself
   on `apps/api/src`. The rule is in [apps/api/src/modules/README.md](../../apps/api/src/modules/README.md#the-boundary-rule).
4. `turbo run typecheck test build`: in every package, in dependency order. A package's `typecheck` and `test` wait
   for the `build` of the packages it depends on. The API's tests include its integration tests, which need Docker
   (see [API](#api)).
5. `node scripts/check-docs.ts`.

## What CI runs

Everything before a merge and on every push to `main`, and on a draft pull request what its change can break. Each suite
has a machine of its own: for a public repository they cost nothing, and as many run at once as [GitHub's
limits](https://docs.github.com/en/actions/reference/limits) give the owner's plan, 40 with Pro and 20 without. So leave
the long suites to it. Here, run what you are working on (a package's tests, one spec by name); then push, and read the
checks.

| | A draft | Ready, and `main` |
| --- | --- | --- |
| `verify`, the compose files and the Caddyfiles | always | always |
| Only one game changed | the contract's suite for it, its own checks, its end-to-end tests | everything |
| Anything else changed | all games, the whole end-to-end suite; the kit's self-test if the kit or what it stands on changed | everything |
| Images, chart, the cluster | – | always |
| Only documents changed | – | – |

| Workflow | Side by side |
| --- | --- |
| `ci.yml` | `verify`; the compose file and both Caddyfiles; conformance: the games, the self-test in each browser; each game's own checks, a machine for each of its scripts `engines:<name>`; the hub's end-to-end suite in four: each browser in two halves |
| `delivery.yml` | the images, the chart, what a release would push; then the release on a throwaway cluster |

- **Nothing comes into `main` before it is green** (owner, 2027-01-01: "ok bật quy tắc CI xanh cho main đi", switch on
  the rule of a green CI for main). GitHub's rule on `main` asks for a pull request and for two checks, `ci-green` and
  `delivery-green`, each of which says yes only when nothing in its workflow failed or was stopped. Nobody is excepted.
  A new job goes into the `needs` of one of them, or nobody waits for it.
- **Which suites a change needs** is `scripts/ci-plan.ts`; `DRAFT=true node scripts/ci-plan.ts origin/main` prints it.
- **A job that is not done after 20 minutes** is stopped and counts as failed; the longest takes 9. A machine of
  GitHub's that hangs would otherwise hold the answer for hours.
- **A newer commit** of a pull request stops the checks of the older one, and so does marking it ready. Where both came
  at once, a red `matrix.name` or `ci-green` stays in the list: the run that was stopped, not a check that failed.
  `gh run rerun <run>` mends it.
- **All open pull requests at once:** `gh workflow run ci.yml --ref main -f together=true` joins them and runs what they
  can break. What it is for: [Side by side](working-with-agents.md#side-by-side).
- **A test that is not steady:** `gh workflow run ci.yml --ref <branch> -f repeat=5` runs each end-to-end test five
  times. Retries stay 0.
- **A new slow check** becomes a part of its own, not a longer job: a script `engines:<name>` of the game, or a suite in
  `scripts/ci-plan.ts`.
- What the jobs have in common, Node, the dependencies and the browsers, is `.github/actions/setup`. GitHub's machines
  have Docker, so the integration tests run there too.

## TypeScript

- Every package extends `tsconfig.base.json`: strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, and
  erasable syntax only, so Node can run `.ts` files by stripping types.
- A package type-checks with its own `tsconfig.json` (`noEmit`, sources and tests) and builds with
  `tsconfig.build.json` (sources only, to `dist/`). There are no project references; Turborepo orders the packages.

## Local stack

The local dependencies run on Docker Compose under the project `toheplay` ([ADR-0005](../decisions/0005-environments-and-delivery.md)):
PostgreSQL, and Caddy as the HTTPS reverse proxy that serves the players' host and one host per game the way prod does
([ADR-0002](../decisions/0002-architecture-backbone.md), [ADR-0008](../decisions/0008-one-origin-per-game.md)). The files are `deploy/compose/compose.yaml` and
`deploy/compose/Caddyfile`; `scripts/stack.ts` wraps them.

### Prerequisites

- Docker with Compose v2 (`docker compose version`).
- Optional: a `.env` at the root, copied from `.env.example`. Change a port only if it clashes on your machine; without
  `.env` the same defaults apply.

### Commands

| Command | What it does |
| --- | --- |
| `pnpm stack:up` | Start the stack detached and wait until it is healthy. When another program holds one of its ports, it names the holder and the two lines of `.env` to change, and starts nothing. |
| `pnpm stack:down` | Stop and remove the containers. The volumes, and so the data, stay. |
| `pnpm stack:reset` | Stop and remove the containers and this project's volumes: an empty database and a new CA. |
| `pnpm stack:logs` | Follow the logs; add a service name (`postgres`, `caddy`) for one. |
| `pnpm stack:ps` | List the stack's containers. |
| `pnpm stack:psql` | A `psql` shell in the `postgres` container. |
| `pnpm stack:ca` | Copy Caddy's root certificate to `.dev/caddy-root.crt` (git-ignored). |

The script passes `-p toheplay` to every call and never `--remove-orphans`: Docker on a dev machine is shared, and
nothing here may touch another project.

### Hosts and ports

Everything binds to `127.0.0.1`. `*.localhost` resolves to loopback without editing `/etc/hosts`.

| URL or address | Goes to | Variable (default) |
| --- | --- | --- |
| `https://toheplay.localhost:8443/api/*`, `/ws*` | API dev server | `TOHE_API_PORT` (7100) |
| `https://toheplay.localhost:8443/play`, `/play/*` | Play dev server | `TOHE_PLAY_PORT` (7300) |
| `https://toheplay.localhost:8443/` (everything else) | Site dev server | `TOHE_SITE_PORT` (7200) |
| `https://game-<id>.toheplay.localhost:8443/<version>/` | Games server, started by the Play dev server: the game whose built `game.json` has that `id`, from `games/*/dist` ([Play](#play)) | `TOHE_GAMES_PORT` (7400) |
| `127.0.0.1:55432` | PostgreSQL, user, password and database `toheplay` | `TOHE_PG_PORT` (55432) |

The HTTPS port is `TOHE_HTTPS_PORT` (8443). `DATABASE_URL` in `.env.example` points at the database. Caddy runs on the
host network so it reaches the dev servers on `127.0.0.1`; a dev server listens on `127.0.0.1` at its port. Caddy
listens on no other port: no HTTP redirect, no admin API.

Each game has its own host, `game-<id>.toheplay.localhost`, one level below the players' host, under one wildcard
certificate (`*.toheplay.localhost`) from Caddy's CA; the exact `toheplay.localhost` site wins for the players' host.
Caddy passes the `Host` header on, and the games server picks the game from it, as the games service does in prod
([ADR-0010](../decisions/0010-first-level-game-hosts.md), decisions 1 and 4); a host not named `game-<id>` answers
`404`. Every host answers `GET /__stack` with `200 ok` from Caddy itself, so the stack can be checked
before any app runs. A route whose dev server is not running answers `502`.

```sh
pnpm stack:up
pnpm stack:ca
curl --cacert .dev/caddy-root.crt https://toheplay.localhost:8443/__stack
curl --cacert .dev/caddy-root.crt https://game-hello.toheplay.localhost:8443/__stack
```

### Why HTTPS, and trusting Caddy's root certificate

Dev runs over HTTPS because the session cookies are `__Host-` and `Secure`, which need a secure context, and the
cookie rules never relax in dev ([identity spec §5.2](../architecture/identity.md#52-cookies)). Caddy issues the
certificates from its own local CA (`tls internal`), the games' wildcard certificate included. Trust its root once per
machine; nothing in this repository
installs it for you. Run `pnpm stack:ca` first.

Linux system store (curl, Node with the system store, most tools). Debian and Ubuntu:

```sh
sudo cp .dev/caddy-root.crt /usr/local/share/ca-certificates/toheplay-dev-caddy.crt
sudo update-ca-certificates
```

Fedora: copy it to `/etc/pki/ca-trust/source/anchors/` and run `sudo update-ca-trust`.

Browsers use their own NSS database (`certutil` is in `libnss3-tools` or `nss-tools`). Chrome and Chromium:

```sh
certutil -d "sql:$HOME/.pki/nssdb" -A -t "C,," -n "toheplay dev CA" -i .dev/caddy-root.crt
```

Firefox, for each profile:

```sh
for db in "$HOME"/.mozilla/firefox/*/cert9.db; do
  certutil -d "sql:$(dirname "$db")" -A -t "C,," -n "toheplay dev CA" -i .dev/caddy-root.crt
done
```

Node alone: `NODE_EXTRA_CA_CERTS=.dev/caddy-root.crt`. The CA lives in the `caddy-data` volume: `pnpm stack:reset`
makes a new one, and you trust it again (remove the old one by its name, `toheplay dev CA`).

### PostgreSQL version

Dev and tests run prod's version: PostgreSQL 18.7, `postgres:18.7-trixie`, pinned in `deploy/compose/compose.yaml`
([Q-022](../questions.md#q-022-which-postgresql-major-does-prod-run): found by fact, open until the owner resolves
it). The image is Debian (glibc), like prod's CloudNativePG image, so text sorts the same. The API's integration tests
read the image tag from that file, so both always run the same one. When prod moves to a new minor or major, change
the tag there.

## uat

What is merged on `main`, run on this machine the way prod would run it, with accounts and saves that stay
([ADR-0020](../decisions/0020-uat-and-dev-on-this-machine.md)). Players have [one on the internet](#uat-on-the-internet).
This one is the owner's and the agents' to play on; an agent brings each merge there and says what to try. `scripts/uat.ts` wraps `deploy/compose/uat.yaml` and `uat.Caddyfile`. Compose project
`toheplay-uat`; it needs Docker, `git` and `tar`, and no Node modules.

| Command | What it does | Costs about |
| --- | --- | --- |
| `pnpm uat update` | Fetch `main`, build its three images, migrate, swap them in, prove the pages. It ends with the address and what is new. | 1 to 2 min; away for 4 s |
| `pnpm uat up`, `down` | Start what is there; remove the containers. Accounts and saves stay. | 6 to 16 s, 4 s |
| `pnpm uat status` | The commit that runs, how each service does, and what `main` has more. | seconds |
| `pnpm uat invite` | An invite for a new player, `--label <text>` for a note, `--uses <n>` for more than one person; also `list`, `revoke <id>`, `allow <username>` and `deny <username>`. | seconds |
| `pnpm uat logs` | Follow the logs; a service's name for one. | |
| `pnpm uat reset` | Remove every account and save, with keys and images. It asks for the project's name first. | 5 s |

- **Its address** is `http://uat.toheplay.localhost:7600/play/`, and `http://localhost:7600` leads there. Everything
  goes through that one port, the sign-in provider too, so a tunnel needs one: `ssh -L 7600:127.0.0.1:7600 <host>`, or
  the port that VS Code forwards. The number must be the same on both sides.
- **The port is chosen once**, at the first `update` (`TOHE_UAT_PORT`). The provider's address is part of every account,
  so on another port nobody would be found; another port is refused.
- **Its keys, releases and build logs** are in `~/.local/state/toheplay-uat/`, one place for the machine and not one for
  each worktree. Without `keys.json` nobody can sign in: when the data is there and the file is not, every command that
  starts something says so and makes no other.
- **When an update fails,** what ran before runs on or comes back, and the command says which. A migration that went
  through is not undone.
- **The way back** is `TOHE_UAT_REF=<commit> pnpm uat update`; the commit before is kept built. When a migration came
  between, it is refused until the data is put back too. Each update keeps a copy of the data from just before it,
  `releases/<commit>/before.dump` in that folder. Putting it back loses what was played since:

  ```sh
  docker compose -p toheplay-uat stop api
  docker compose -p toheplay-uat exec -T db pg_restore -U postgres --clean --create -d postgres \
    < ~/.local/state/toheplay-uat/releases/<commit>/before.dump
  TOHE_UAT_REF=<the commit before> pnpm uat update
  ```

- **The first visit after an update** still plays a game's old build, the second the new one (Game Contract §11).
- **An invite needs a terminal,** for the code is never written into a log. A script gives it one:
  `script -qec "pnpm uat invite" /dev/null`.
- **To try the script itself,** give it a stack of its own: `TOHE_UAT_PROJECT=toheplay-uat-<name>` with a port, and
  `pnpm uat reset` with the same name at the end.
- **It takes** about 280 MB of memory, and 0.9 GB of disk for each of the two commits it keeps. Building side by side
  loads every core: run `update` under the browsers' lock when suites run here (`flock /tmp/toheplay-browsers.lock`).

### uat on the internet

`https://toheplay.io.vn` is `uat` too, for players ([ADR-0021](../decisions/0021-uat-at-the-main-domain.md)). Every command
above works on it as `pnpm uat public <command>`. It is a stack of its own beside the local one: Compose project
`toheplay-uat-public`, folder `~/.local/state/toheplay-uat-public/`, port 7610.

- **Once for each machine:** `pnpm uat public setup` asks for Infisical's address and an identity that may read the project
  `tohe`, and for the address the gateway finds this machine on. It keeps them in `~/.config/toheplay/uat.env` once
  Infisical has answered. To change one, take its line out and run it again.
- **Its secrets** are read at every `update`, by the names in the ADR. After that it starts without Infisical. An `update`
  refuses another `identity-code-key` while there are accounts.
- **Google must know** the redirect `https://toheplay.io.vn/play/auth`.
- **The way in** is the infrastructure's: the gateway's list names every game's host, so **a new game needs its host there**
  (`vinetic-spaces/infra-fleet`, `inventory/host_vars/home-gw.yml`).
- **Players are on it.** Bring there what was tried on the local one first. `pnpm agent uat` plays on the local one only:
  an agent has no Google account.

### A new game

[The recipe](recipes/a-new-game.md). A folder of `games/` with a `game.json` is a game, and the folder has the game's id
as its name (`scripts/games.ts`). The hub, `uat`, the lab, conformance, the suites and CI find it by themselves. Three
files cannot read the folder, the chart's two sets of values and `.env.example`: after taking a game away, or adding one
by hand, run `node scripts/games.ts --write`.

`pnpm new-game` copies `templates/game`, a whole small game that is checked as one: by its tests, and by conformance. Its
build, its shell and its colours are not copies but imports (`@toheplay/game-kit/vite`, `@toheplay/game-ui/shell`,
`@toheplay/game-ui/soft.css`), so what is made better there reaches every game.

## API

`apps/api` (`@toheplay/api`) is the one server process ([ADR-0002](../decisions/0002-architecture-backbone.md)). How
its modules are laid out, and the boundary rule, are in
[apps/api/src/modules/README.md](../../apps/api/src/modules/README.md); how the schema is migrated is in the
architecture overview, [Data and migrations](../architecture/overview.md#data-and-migrations).

### Configuration

Read from the environment at start. The API's `dev` script and `pnpm db:migrate` load the root `.env` first when it
exists (`node --env-file-if-exists`); a variable already set in the shell wins over the file.

| Variable | Default | What |
| --- | --- | --- |
| `DATABASE_URL` | none, required | `postgres://` URL. `.env.example` has the dev stack's |
| `TOHE_API_HOST` | `127.0.0.1` | Address the server listens on |
| `TOHE_API_PORT` | `7100` | Port; Caddy proxies `/api/*` and `/ws*` to it |
| `LOG_LEVEL` | `info` | pino level: `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent` |
| `TOHE_PLAYERS_ORIGIN` | none, required by the API | The exact `Origin` a state-changing request on the players' host must carry ([identity §5.3](../architecture/identity.md#53-csrf-and-origin-checks)): `https://`, host and port, no path. Keep its port in step with `TOHE_HTTPS_PORT` |
| `TOHE_IDENTITY_CODE_KEY` | none, required by the API and the owner commands | The key of the invite codes' and accounts' MACs ([identity §3](../architecture/identity.md#3-data-model)): 32 random bytes, base64url (43 characters). `.env.example` has a public key for the local stack only: the API and the owner commands refuse it unless the host of `TOHE_PLAYERS_ORIGIN` is `localhost` or ends in `.localhost`. Every other environment gets its own from a Secret. Never logged |
| `TOHE_KNOWN_GAMES` | none, required by the API | The games the API accepts saves for until the `catalog` module exists ([save sync §5](../architecture/contracts/save-sync.md#5-limits)): a comma-separated list of `id` or `id:saveBytes`, the budget `DEFAULT_SAVE_BYTES` (64 KiB) when left out and at most 1 MiB. Give each game its manifest's budget. Dev: `hello`. The API refuses to start without at least one game |
| `TOHE_OIDC_ISSUER` | none, required by the API | The sign-in provider's issuer ([identity §4.1](../architecture/identity.md#41-sign-in-and-enter); [ADR-0012](../decisions/0012-sign-in-with-google.md)). Prod: `https://accounts.google.com`. Dev: the stack's mock, `http://localhost:7500/tohe`. `http://` is refused unless the host of `TOHE_PLAYERS_ORIGIN` is `localhost`, `*.localhost` or `127.0.0.1` |
| `TOHE_OIDC_CLIENT_ID` | none, required by the API | The provider's OAuth client id. The mock takes any |
| `TOHE_OIDC_CLIENT_SECRET` | none, required by the API | The client's secret; in prod from a Secret. The mock takes any. Never logged |

Without `DATABASE_URL` the API and the migrations refuse to start and name the variable; a bad value is refused the
same way, and no error repeats a value. The migrations read only `DATABASE_URL` and `LOG_LEVEL`, so a bad value of any
other variable never stops them. The API also refuses to start without `TOHE_PLAYERS_ORIGIN`,
`TOHE_IDENTITY_CODE_KEY` and the three `TOHE_OIDC_*`, which have no default because a wrong value is a security fault,
and without at least one game in `TOHE_KNOWN_GAMES`, since otherwise every push answers `404`. `.env.example` has the
dev values (`https://toheplay.localhost:8443`, a local key, `hello` and the mock provider): copy it to `.env` once; an
`.env` from before M1 lacks the `TOHE_OIDC_*` lines, so copy them over. The chart sets them all, the key and the client
secret from a Secret. The API reaches the provider only on the first sign-in, so it starts and answers ready without
it.

The API reads no client address: no limit keys on an IP, and `X-Forwarded-For` is ignored
([identity §6](../architecture/identity.md#6-rate-limits); [ADR-0009](../decisions/0009-private-app-for-friends.md)
§4). `TOHE_TRUSTED_PROXY_HOPS` is gone; remove it from an old `.env`.

### Run it

```sh
pnpm stack:up        # PostgreSQL, the mock sign-in provider and Caddy
pnpm build           # the workspace packages the API imports (@toheplay/contract), to their dist/
pnpm db:migrate      # every module's migrations, then exit
pnpm --filter @toheplay/api dev   # the API on 127.0.0.1:7100, behind https://toheplay.localhost:8443/api/
curl --cacert .dev/caddy-root.crt https://toheplay.localhost:8443/api/health/ready
```

- **Build the packages first.** The API imports `@toheplay/contract` from its `dist/`. Neither its `dev` script nor
  `pnpm db:migrate` builds it, so run `pnpm build` once after a fresh clone and after changing `packages/contract`.
- **The API never migrates on start.** `pnpm db:migrate` (`pnpm --filter @toheplay/api migrate`) is the only way the
  schema changes in dev, as the migration Job is in prod ([ADR-0005](../decisions/0005-environments-and-delivery.md)).
  It runs every module's migrations, then installs or upgrades pg-boss's schema `tohe_pgboss` with every job queue and
  schedule ([Events and jobs](../architecture/overview.md#events-and-jobs)). Every schema it makes is `tohe_<name>`
  ([ADR-0011](../decisions/0011-schemas-under-one-prefix.md)); a dev database migrated before that holds schemas
  without the prefix: reset it once (`pnpm stack:reset`, then `pnpm stack:up` and `pnpm db:migrate`). It exits 1 on
  any failure. The API refuses to start until it has run.
- **It does not reload.** It runs `src/main.ts` with Node's type stripping and no file watcher, because the
  development host runs out of inotify watches. Stop it (`Ctrl+C`) and start it again after a change.
- Logs are JSON lines on stdout (pino).

### Owner commands

Until a console exists, the owner lets people in and signs lost devices out with commands
([identity §4.6](../architecture/identity.md#46-owner-commands-k8b)). They read `DATABASE_URL`,
`TOHE_IDENTITY_CODE_KEY` and `TOHE_PLAYERS_ORIGIN` (from the root `.env`, like `pnpm db:migrate`) and use one
connection.

| Command | What it does |
| --- | --- |
| `invite create [--label <text>] [--uses <n>]` | Makes an invite code (7 days) for one new person, or for `n`; prints its id, its link and its expiry. The code is shown only here, once |
| `invite list` | The invites not yet used up, revoked or expired |
| `invite revoke <id>` | Revokes a live invite |
| `invite allow <username>`, `invite deny <username>` | Who may make invites in the hub, under **Invite** |
| `signout <username>` | Removes every device holding the profile, as for a lost phone; the person comes back by signing in with their Google account |
| `limits reset` | Empties the redemption buckets, to let invited players in while someone floods wrong codes |

A command that makes a code (`invite create`) prints it only when stdout is a terminal; piped or run as a
Job, it refuses and makes no code. In prod it runs by `kubectl exec -it` into the API pod, never as a Job, so a code
reaches no log pipeline (K9 ships it in the API image).

A dev invite, with the stack up and the migrations run:

```sh
pnpm --filter @toheplay/api identity invite create --label dev
```

It prints a link, `https://toheplay.localhost:8443/play/join#invite=<code>`. The code sits in the fragment, which no
server sees. Open it in a browser with the API and the Play dev server running ([Play](#play)): the hub asks for a
username, then "Tiếp tục với Google" goes to the mock provider's login page at `http://localhost:7500`. Type any name
there (it becomes the account's subject; the claims box can stay empty) and press "Sign-in": the hub creates the
profile bound to that account and opens the game list. Later, "Đăng nhập với Google" with the same name signs any
browser in to that profile, with no invite; another name is another account.

### Sign-in provider in dev

The stack's `idp` service is `ghcr.io/navikt/mock-oauth2-server` ([ADR-0012](../decisions/0012-sign-in-with-google.md)
§8) on `127.0.0.1:${TOHE_IDP_PORT:-7500}`, with an interactive login form. It names its issuer after the request's
host, so the API and the browser must both use `http://localhost:7500/tohe` (not `127.0.0.1`). Nothing in the
repository holds a Google credential, and no test calls Google; the integration tests and the E2E harness start their
own mock with Testcontainers, and the cluster check runs one in its cluster.

### Identity routes

Under `/api/identity` ([identity §4](../architecture/identity.md#4-flows); shapes in `apps/api/openapi.json`):
`POST /sign-in/start`, `POST /sign-in/finish`, `POST /usernames/check`, `GET /me`, `POST /me/sign-out` and
`POST /me/delete`. A device holds one profile; the resolver other modules call answers `404 not_found` for any
other.

### Health

| Route | Answers |
| --- | --- |
| `GET /api/health` | `200 {"status":"ok"}` while the process runs. Never touches the database |
| `GET /api/health/ready` | `200 {"status":"ok"}` when the database answers `select 1` within 2 s, otherwise `503 {"status":"unavailable"}` |

Every error is JSON, `{"error":"<code>"}`: `404 not_found` for an unknown path, `400 invalid_request` for a request
that fails a route's schema, `403 forbidden` for a state-changing request without JSON or the configured `Origin`
(identity §5.3, on every route), `413 too_large` for a body over 16 KiB (1 MiB + 4 KiB under `/api/saves/`,
[save sync §5](../architecture/contracts/save-sync.md#5-limits)), `500 internal` with no detail. Every answer
carries `Cache-Control: no-store`.

### OpenAPI document

`apps/api/openapi.json` is generated from the routes and checked in: a change to the API shows in the diff
([ADR-0002](../decisions/0002-architecture-backbone.md), rule 2). After changing a route, regenerate it:

```sh
pnpm --filter @toheplay/api openapi
```

A test fails while the checked-in file is out of date.

### Tests

`pnpm --filter @toheplay/api test` runs the unit tests (`*.test.ts`) and the integration tests (`*.int.test.ts`)
together. **The integration tests need Docker:** each file starts its own throwaway PostgreSQL through Testcontainers,
with the image `deploy/compose/compose.yaml` pins, and never uses the dev stack's database. Without Docker they fail
with a message that says so. Testcontainers finds Docker through `DOCKER_HOST` or the default socket; Turborepo passes
`DOCKER_*` and `TESTCONTAINERS_*` through to the tests.

## Site

`apps/site` (`@toheplay/site`) is the closed entry page at `/` on the players' host: a static Astro build
([ADR-0006](../decisions/0006-stack-baseline.md)) with no client-side JavaScript.
Nothing in it is indexed ([ADR-0009](../decisions/0009-private-app-for-friends.md)). Packet
[K6](../plans/m0-walking-skeleton/packets/k6-site-app.md) built it; packet
[K6b](../plans/m0-walking-skeleton/packets/k6b-closed-site.md) closed it. It handles no code: invite links land on
`/play/join`, which the hub serves.

### Run it

```sh
pnpm stack:up
pnpm --filter @toheplay/site dev    # astro dev on 127.0.0.1:7200, polling, behind https://toheplay.localhost:8443/
curl --cacert .dev/caddy-root.crt https://toheplay.localhost:8443/
```

| Variable | Default | What |
| --- | --- | --- |
| `TOHE_SITE_PORT` | `7200` | Port of the dev server; Caddy proxies everything that is not `/api`, `/ws` or `/play` to it |

Astro's telemetry is off in every script (`ASTRO_TELEMETRY_DISABLED=1`). Started from a shell that is not a terminal
(an agent, a script), `astro dev` 7 detaches and prints its pid; stop it with
`pnpm --filter @toheplay/site exec astro dev stop`.

### Build

`pnpm --filter @toheplay/site build` runs, in order:

1. `astro build` to `apps/site/dist/`, with `public/robots.txt` copied in.
2. `scripts/check-pages.ts`: fails the build unless every page has a non-empty `<title>`, one meta description,
   exactly one `<h1>` and one robots meta with `noindex` and `nofollow`, and no canonical link, Open Graph tag or
   JSON-LD; and unless `robots.txt` disallows everything for `User-agent: *`, with no `Allow` line.
3. `scripts/measure-js.ts`: writes the JavaScript each page ships (inline scripts, script files and their static
   imports; raw and gzip bytes) to `apps/site/dist/budget.json`, and prints it. The page ships none.

The `X-Robots-Tag: noindex` header on every response comes with the delivery (K9).

## Conformance

`packages/game-kit` (`@toheplay/game-kit`) checks a built game against the
[Game Contract](../architecture/contracts/game-contract.md) in real browsers, Chromium and WebKit (Playwright,
[ADR-0006](../decisions/0006-stack-baseline.md); packets
[K10](../plans/m0-walking-skeleton/packets/k10-conformance.md) and
[K5a](../plans/m0-walking-skeleton/packets/k5a-play-hub.md)). It serves the game's `dist/` at `/<version>/` on an origin
of its own (a listener per game), with the production headers, frames it in a fake hub on another origin the way the
hub does (`sandbox="allow-scripts allow-same-origin"`, `init` with a `MessagePort`), and plays one session.

```sh
pnpm --filter @toheplay/game-kit exec playwright install chromium webkit   # once per Playwright version
pnpm conformance                 # build, the kit's self-test when it is due, then every games/*/dist
pnpm conformance hello           # build, then only the games named
pnpm conformance --self-test     # the self-test whatever changed
pnpm conformance --part games    # one part alone: self-test, games or engines
```

`pnpm conformance` runs three things (`scripts/conformance.ts`):

1. `turbo run build`.
2. The self-test, `node packages/game-kit/conformance/self-test.ts`: the game checks on copies of `games/hello/dist`,
   one intact and the others broken on purpose: an inline script; requests outside the folder; a cookie, `localStorage`,
   IndexedDB and a cache entry that is not a built file, each also written and then cleaned up before the run ends; a
   call to the origin private file system; a build without its service worker; a worker that passes every request to the
   network; and a `hello` that does not match the manifest. Four more are copies of the `hello` that holds the whole
   screen: one intact, one that never answers "back", one that never lets go, and one that cannot start without insets.
   Four name a file on demand: one asks for it as it starts, one just before it sends `ready`, one has a worker that
   fetches it by itself, and one saves only once it has it. It fails unless each copy fails exactly its matching checks
   (the list is `fixtures` in the script). It takes about five minutes, so on a developer's machine it runs only when
   something it depends on differs from `origin/main`: the kit, the contract, the SDK, `hello` and the packages it is
   built from, or the lockfile. In CI it always runs.
3. The suite, `packages/game-kit/src/cli.ts`: the game checks for every game,
   and the browser checks once.

Then the checks a game brings of its own, its `engines` script. `--part self-test`, `--part games` (the suite) or
`--part engines` runs one of these alone.

The game checks, each a test per game and browser: the handshake within 10 s; the first `hello` matches the manifest;
every game message passes `exactGameMessageSchema`; a save round-trips and every save is answered on the port; `pause`
and `resume` reach the game, and a paused game does not save; no request leaves `/<version>/` on the game's origin; no
cookie; no storage outside `save()`; plays offline after one online load; no CSP violation and no uncaught error. A game
with `screen: "whole"` has three more (ADR-0018): it starts without `insets`; it answers `back` within a second, running
and paused; after three at most it lets the player go. A game with `onDemand` has three more (ADR-0019): it asks for
none of those files before `ready`; its worker fetches none of them by itself; it starts, saves and is kept for offline
from a copy of the build that lacks them.

- The cookie and storage checks record every write call in the game's frame and list its cookies and storage after
  the run, so they see only what a game does during the run (contract §11). Any call to the origin private file
  system (`navigator.storage.getDirectory()`) fails the storage check (Q-025). A Cache Storage entry passes only when
  it is one of the game's built files, byte for byte, as the SDK's worker stores them.
- The offline check (packet [K5c](../plans/m0-walking-skeleton/packets/k5c-offline.md), O7) plays the game online,
  waits up to 10 s for its service worker to be activated, goes offline (`context.setOffline(true)`) and opens the
  fake hub in a new page. The game's document must be controlled by its worker, every file of its folder must be
  answered by the worker (Playwright's `response.fromServiceWorker()`, so the HTTP cache does not count), and the
  game must finish the handshake and, with `--tap`, save. The fake hub opens offline through a worker of its own,
  `packages/game-kit/hub/sw.js`, registered for this check only.

The browser checks: the pinned Mulberry32 vectors of `packages/rules`, and probes, under the game's own origin, of
CORS, the `#hub=` fragment, self-navigation and a transferred `MessagePort`, the hub's document out of reach, a
same-origin `fetch` and a worker from the game's folder. A probe prints its findings as `[fact]` lines.

- **What makes a game save** is `"toheplay": { "savesAt": "#<id>" }` in its `package.json`: an element that the kit taps
  three times in a row, so it stays there and takes each touch, also where the second one does nothing. A game that
  declares `save` and does not say it stops the run; one that does not save when tapped fails. The kit itself is told by
  `--tap <id>=<selector>`.
- **A variant of a game** in `games/<id>/variants/<name>/`, with a `game.json` and a `dist/` of its own, is checked with
  the game. There is one, the `hello` that holds the whole screen (`TOHE_HELLO_VARIANT=whole`, in its `build` script);
  only tests use it, and no player's shelf has it.
- **Two runs at once** need a results folder each, `-- --output <folder>`: Playwright empties the folder first, so they
  would delete each other's traces and fail with `ENOENT`.
- **Arguments after `--`** go to Playwright. One game in one browser:

  ```sh
  node packages/game-kit/src/cli.ts --tap 'hello=#tap' games/hello/dist -- --project chromium
  ```

- **The production headers** of game files come from one source, `packages/game-kit/src/headers.ts`, which the games
  host reuses. Never set them anywhere else. The game's worker, `sw.js` at the top of its folder, gets the same
  headers but `Cache-Control: no-cache`.
- **A game's service worker** is written by `tohe-game-sw <dist>` (a command of `@toheplay/game-sdk`), which a game's
  `build` script runs after `vite build`; see the [Game Contract](../architecture/contracts/game-contract.md) §11.
  After pulling the change that added it, run `pnpm install` once, so pnpm links the command into each game.
- **Browsers on Linux** need system libraries. If Playwright reports missing ones, install them with your package
  manager (`playwright install-deps` needs root). CI installs them with `--with-deps`. WebKit on Linux is not Safari on
  iPhone: a pass there is evidence, not proof (packet K10, C1).
- CI runs the parts [side by side](#what-ci-runs), with the browsers and their system packages cached by Playwright
  version.
- The servers bind to `127.0.0.1` on free ports. The traces of failed tests go to `.dev/toheplay-conformance-results`,
  and in CI to the system temp folder, which the workflow uploads.

## Play

`apps/play` (`@toheplay/play`) is the Play hub at `/play` on the players' host: a Vite React SPA that frames each game
from its own origin and keeps saves on the device ([Play hub](../architecture/play.md); packet
[K5a](../plans/m0-walking-skeleton/packets/k5a-play-hub.md)).

### Run it

```sh
pnpm stack:up
pnpm stack:ca
pnpm build                          # games/*/dist must exist: the games server serves the builds
pnpm db:migrate
pnpm --filter @toheplay/api dev     # the API on 127.0.0.1:7100: the hub lets a player in and syncs saves through it
pnpm --filter @toheplay/play dev    # Vite on 127.0.0.1:7300 (base /play/, polling) and the games server on 7400
curl --cacert .dev/caddy-root.crt https://game-hello.toheplay.localhost:8443/__stack
pnpm --filter @toheplay/api identity invite create --label dev
```

Open the invite's link, take a username, then `https://toheplay.localhost:8443/play/hello`. Until the device holds its
profile on the server, every page of the hub shows `/play/join`; after that, the hub and its saves work offline, and
saves reach `tohe_saves.saves` when the API answers (`pnpm stack:psql`). The game loads from
`https://game-hello.toheplay.localhost:8443`. `dev` and `build` read the root `.env` when it exists; a variable set
in the shell wins. `dev` does not rebuild games; run `pnpm build` again after changing one. There is no Fast Refresh:
reload the page after a change.

A rebuilt game keeps its version, so the browser keeps playing the old build: the game's service worker answers from
its cache, and its new worker waits until no page of the old one is open. To see the new build, close every tab of
the hub and open it again, or tick "Update on reload" in the developer tools (Application, Service workers) for the
game's origin, or bump the game's `version` ([Game Contract](../architecture/contracts/game-contract.md) §11).

| Variable | Default | What |
| --- | --- | --- |
| `TOHE_PLAY_PORT` | `7300` | Port of the Vite dev server; Caddy proxies `/play` and `/play/*` to it |
| `TOHE_GAMES_PORT` | `7400` | Port of the games server; Caddy proxies `*.toheplay.localhost` (each `game-<id>`) to it |
| `TOHE_PLAYERS_ORIGIN` | `https://toheplay.localhost:<TOHE_HTTPS_PORT>` | The origin in the games' `frame-ancestors`; a build refuses a game origin equal to it |
| `VITE_TOHE_GAME_ORIGINS` | none | At build only: a JSON object from game id to origin, in place of `https://game-<id>.<host>`. Only the E2E build sets it |

### Build

`pnpm --filter @toheplay/play build` runs `vite build` to `apps/play/dist/`, checks that the E2E test hook is not in
the build and that the service worker `sw.js` lists every built file and nothing else (`scripts/check-dist.ts`), and
writes the JavaScript `/play/hello` ships, raw and gzip, to `apps/play/dist/budget.json` (`scripts/measure-js.ts`).
It measures only; no limit is set yet. A game manifest that does not parse fails the build. The build also writes the
web app manifest and its icons; `vite` in dev writes neither, and registers no service worker
([Play hub, Offline](../architecture/play.md#offline)).

### End-to-end tests

```sh
pnpm --filter @toheplay/play exec playwright install chromium webkit   # once per Playwright version
pnpm e2e                                                                # build, then apps/play/e2e in both browsers
pnpm --filter @toheplay/play e2e --project chromium                     # one browser, after a build
```

- **Docker is needed.** The harness (`apps/play/e2e/harness.ts`) runs its own stack (`e2e/stack.ts`, which `pnpm lab`
  shares): a throwaway PostgreSQL through
  Testcontainers, with the image `deploy/compose/compose.yaml` pins (as the API's integration tests do), the
  migrations, and the API from source on a free `127.0.0.1` port with the harness's origin, a random
  `TOHE_IDENTITY_CODE_KEY` and every built game of `games/` in `TOHE_KNOWN_GAMES`. It never uses the dev stack, its ports or its database.
- The harness needs `openssl`: it makes a self-signed certificate at start and serves the Play build and each game over
  HTTPS on `127.0.0.1`, a free port per game, so each game has its own origin, and proxies `/api/` to its API. It takes
  its ports first, then makes the E2E build (with `VITE_TOHE_GAME_ORIGINS`) in the system temp folder.
- Every test lets a new player in through `/play/join`, with an invite made by the owner's commands' logic
  (`createOwnerCommands`) on the stack's database. `e2e/sync.spec.ts` is M0's end-to-end proof
  ([Play hub, Sync](../architecture/play.md#sync)): it reads the device's data from IndexedDB directly and queries
  `tohe_saves.saves` with `pg`.
- The games are every `games/*/dist` and the fixture games of `apps/play/e2e/fixtures/`, which speak the protocol by
  hand so they can misbehave on purpose, and the `hello` that holds the whole screen (`e2e/whole-screen.spec.ts`).
- Only the E2E build exposes `window.__toheTest`, which reads and writes the device's data through the app's own
  Dexie.
- The offline tests (`e2e/offline.spec.ts`) go offline with `context.setOffline(true)`, and once by closing a
  persistent browser profile and opening it again offline. Each test has its own context or profile folder, so no
  service worker or cache passes between tests.
- Chromium runs with `--ignore-certificate-errors` (`CHROMIUM_ARGS` in `e2e/harness.ts`): with Playwright's
  `ignoreHTTPSErrors` alone, pages load but Chromium refuses to register a service worker whose script came with a
  certificate error.
- WebKit needs its system libraries, as for conformance; CI's `e2e` jobs run both browsers.
- **Against a deployed stack** (K9b; `pnpm cluster` sets these): set `TOHE_E2E_BASE_URL` (the players' origin,
  `https://...`), `TOHE_E2E_DATABASE_URL` (its database, to make codes and read `tohe_saves.saves`) and
  `TOHE_E2E_IDENTITY_CODE_KEY` (its `TOHE_IDENTITY_CODE_KEY`). The harness then starts nothing and builds nothing, and
  only `e2e/sync.spec.ts` and `e2e/csp.spec.ts` run, in Chromium only. Point them only at a throwaway stack: the tests
  make invites and profiles in that database. The base URL must be `https://` and its host `localhost` or `*.localhost`;
  a host containing `prod` is refused unless `TOHE_E2E_ALLOW_PROD=1` is set too. On port 443 (no port in the base URL),
  `TOHE_E2E_CONNECT_TO=127.0.0.1:<port>` is required: Chromium's `--host-resolver-rules` sends the players' host and
  `*.<host>` (each game's `game-<id>.<host>`) there, so the pages keep the default port the API's origin check and the
  games' `frame-ancestors` expect, and nothing else on this machine's port 443 is reached.
- **Content Security Policy.** Every test fails on any `securitypolicyviolation` event in any document or frame of its
  contexts (`watchCsp` in `e2e/support.ts`; a test watches each context it makes itself). `e2e/csp.spec.ts` loads `/`
  and `/play/` under the players' host's policy, whose `frame-src` names exactly the known games' origins (the
  harness's `hello`, `https://game-hello.<host>`); it runs only against a deployed stack, since the harness's own server
  sends no policy.
- The harness's API runs in its own process group under a small guard that stops it when the harness exits, a kill
  included; if its port was taken between the probe and the listen, the harness tries another, up to 3 times.
- The tests that cut the API with `page.route` run with `serviceWorkers: 'block'`: Playwright's route does not see
  requests that pass through a service worker in WebKit.

## Images and chart

The three images of [ADR-0005](../decisions/0005-environments-and-delivery.md), one per deployable, and the Helm chart
that runs them on k3s (packet [K9a](../plans/m0-walking-skeleton/packets/k9a-images-chart.md)). What the operator
needs (values, Secrets, hosts, upgrades) is in the chart's own
[README](../../deploy/helm/toheplay/README.md).

| Image | Dockerfile | Runs |
| --- | --- | --- |
| `api` | `deploy/docker/api.Dockerfile` | `node dist/main.js` (the API, port 7100); also `node dist/migrate.js` (the migration Job) and `node dist/identity-cli.js` (the owner's commands) |
| `web` | `deploy/docker/web.Dockerfile` | Caddy on port 8080 (`deploy/docker/web.Caddyfile`): `apps/site` at `/`, `apps/play` at `/play/`. Requires `TOHE_GAME_ORIGINS`, the known games' origins, space-separated (`https://game-hello.toheplay.io.vn`), its CSP's `frame-src`; `deploy/docker/web-start.sh` refuses to start without it or with anything but https origins |
| `games` | `deploy/docker/games.Dockerfile` | `packages/game-kit/src/serve.ts`, built, on port 8080: every `games/*` build, one host per game |

Each builds from the repository root, from source: `.dockerignore` keeps every local `node_modules` and `dist` out, so
an image never holds a stale build. The build installs the pnpm that `packageManager` names, then
`pnpm install --frozen-lockfile`. Workspace packages run from their `dist`: Node strips no types under `node_modules`.

```sh
docker build -f deploy/docker/api.Dockerfile -t toheplay-api:smoke .
pnpm smoke                       # builds the three images, then runs them; Docker, no install
node deploy/smoke.ts --no-build  # runs toheplay-{api,web,games}:smoke as they are
```

**`pnpm smoke`** (`deploy/smoke.ts`) runs each image once, locked down as the chart runs it (`--read-only`, `--cap-drop
ALL`, `no-new-privileges`, uid 1000, a `tmpfs` where the chart mounts an `emptyDir`), on a Docker network of its own
with a throwaway PostgreSQL from `deploy/compose/compose.yaml`'s image and a `tohe` role limited to 10 connections. It
runs `migrate` twice and the API with a database URL without a password plus `PGPASSWORD`, as the chart does; the
owner's command in the API's container; then checks the headers and cache rules of the players' host, `X-Robots-Tag` on
the API, the games' headers by `Host` (`game-<id>.<host>`; the old two-level shape answers `404`), that `web` refuses to
start without a valid `TOHE_GAME_ORIGINS`, that the `games` image holds no Playwright, and that every process runs as
uid 1000 with no capability. Its containers and network are named `toheplay-smoke-<random>-*`, publish only on
`127.0.0.1` at ports Docker picks, and are removed at the end. CI's `delivery` workflow builds the images with the
GitHub Actions cache, runs the smoke test, lints and templates the chart, runs the cluster check (below) and the
release's dry run; it pushes only on a release tag.

The games server outside the image, after `pnpm build`: `TOHE_PLAYERS_ORIGIN=https://toheplay.localhost:8443 node
packages/game-kit/src/serve.ts` (the Play dev server already runs one; this is the image's entry point).

| Variable | Default | What |
| --- | --- | --- |
| `TOHE_PLAYERS_ORIGIN` | none, required | The hub's origin, in every game's `frame-ancestors` |
| `TOHE_GAMES_HOST` | `127.0.0.1` | The address it listens on; the image sets `0.0.0.0` |
| `TOHE_GAMES_PORT` | `7400` | Its port; the image sets `8080` |
| `TOHE_GAMES_DIR` | `games` under the working directory | A folder of games, each built in `<folder>/dist/`; the image sets `/app/games` |

`GET /healthz` on a host that names no game answers `200 ok`, for the chart's probes; a game's host never reaches it.

The chart, without a cluster (Helm 4):

```sh
helm lint --strict deploy/helm/toheplay -f deploy/helm/toheplay/ci/values.yaml
helm template toheplay deploy/helm/toheplay -f deploy/helm/toheplay/ci/values.yaml
```

### Cluster check

The release's chart on a throwaway k3d cluster, as CI's `cluster` job runs it (packet
[K9b](../plans/m0-walking-skeleton/packets/k9b-cluster-proof.md); [ADR-0005](../decisions/0005-environments-and-delivery.md):
never the owner's running k3s):

```sh
pnpm --filter @toheplay/play exec playwright install chromium   # once per Playwright version
pnpm cluster                          # builds the three images, then the whole check (a few minutes)
bash deploy/cluster/run.sh --no-build # with images already built under the names `deploy/release.sh images` prints
```

- **Needs** Docker, `openssl`, `curl`, Node 26 and pnpm after `pnpm install`, and Playwright's Chromium; Linux on
  x86-64. It fetches k3d, kubectl and Helm at the versions pinned in `deploy/cluster/run.sh`, checked by SHA-256, into
  a folder of the run's own under the system temp folder (`TMPDIR`), which it deletes at the end. Nothing is
  installed; no `sudo`.
- **Never another cluster.** `KUBECONFIG`, Helm's folders and kubectl's cache are files of the run's own; k3d writes no
  default kubeconfig and switches no context. The cluster is `toheplay-check-<random>`; its API and its HTTPS load
  balancer listen on free ports of `127.0.0.1`, never 80, 443 or 5432. It is deleted at the end, on failure too, after
  the pods, events and logs are printed.
- **What it does:** imports the images into the cluster (never pushed) and runs PostgreSQL from `compose.yaml`'s image
  in prod's shape (`deploy/cluster/postgres.yaml`: namespace `data`, Service `postgres-rw`, a `tohe` role limited to 10
  connections). It makes a throwaway CA and one certificate for `toheplay.localhost` and `*.toheplay.localhost`, served
  by k3s's own Traefik, and installs the chart as a release packages it (`deploy/release.sh package`) with
  `deploy/cluster/values.yaml` and NetworkPolicy on, `helm install --wait`. It prints the migration Job's log, streamed
  while the Job runs, the applied migrations, and the database's schemas, failing on any schema outside `tohe_` or a
  table in `public` (ADR-0011); checks `GET /api/health/ready` through the Ingress (`curl --connect-to`),
  `https://game-hello.toheplay.localhost` answering `200` and `game-nope`, a host no Ingress names, `404`; then runs the
  E2E suite against `https://toheplay.localhost` in Chromium (below).

### Releases

`deploy/release.sh` names a release `<x.y.z>-g<sha7>` (Chart.yaml's `version`, then the commit) and packages the chart
with it; `deploy/release.sh dry-run` prints what a release would push and pushes nothing. How to cut a release, and what
it publishes, is in the chart's [README](../../deploy/helm/toheplay/README.md#releasing).

## Watchers

Watchers poll: the development host runs out of inotify watches. Start every dev server or file watcher with:

```sh
CHOKIDAR_USEPOLLING=true
```
