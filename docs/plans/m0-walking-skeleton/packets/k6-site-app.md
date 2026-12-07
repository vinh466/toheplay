# Packet K6: Site app, one game page

- **Milestone:** M0, the walking skeleton.
- **Tier:** T2. The owner reads this packet before the work starts; the master reviews the diff.
- **Worker:** `builder`, effort medium.

## Goal

`apps/site`, the Discover zone: a static Astro build with one public game page for `games/hello` that links into
`/play`, page checks that fail the build, and a measurement of the JavaScript each page ships (the budget check that
replaced spike S4, ADR-0006).

## Read first

- `AGENTS.md`, `docs/guides/development.md` (sections "Local stack" and "Watchers").
- ADR-0002 (the players' host: Discover at `/`, Play at `/play`), ADR-0006 (Astro, static output; S4 became a budget
  check in the walking skeleton).
- `docs/architecture/contracts/game-contract.md` and `packages/contract` (from K4): the game manifest.
- `archive/v1/tohe-PRD.md` §5.3 (L196–235): v1's public pages and build-time page checks. An input, not the spec.

## Decisions

Proposed by the master and accepted by the owner as written (2026-12-07, after reading PR #7: "ok hết, merge và
làm đi").

Proposed by the master (2026-12-07); the owner reads them with this packet.

| # | Point | Decision | Why |
| --- | --- | --- | --- |
| S1 | Pages in M0 | `/` (a list with the one game) and `/games/hello/`. Vietnamese only, `lang="vi"`; no `/en/` mirror | The M0 goal is one Discover page; P1 decides the page set and the languages |
| S2 | Page checks | After the build, a script fails it unless every page has a title, a description, a canonical link, Open Graph title, description and URL, exactly one `<h1>`, and valid JSON-LD | v1 PRD §5.3 [v1 LIVE]; cheap now, expensive to add once pages multiply |
| S3 | Game page content | A content entry per game in `apps/site` (hook, how to play), keyed by the game id. The build reads the game's `game.json`, validates it with `@toheplay/contract`, and fails if the entry and the manifest disagree on the id or a manifest is missing | One source for the id and the title (the manifest); where page copy finally lives is P1's call `[A]` |
| S4 | JS budget | Measure only: the build writes the JS bytes (raw and gzip) each page ships to `apps/site/dist/budget.json` and prints them. No limit until P1/P3 sets one. First paint is measured later, with Playwright in K10 `[A]` | ADR-0006: the skeleton measures; a number without a product target would be invented |
| S5 | Base URL | `SITE_URL` (Astro `site`), default `https://toheplay.localhost:8443` for dev; canonical and Open Graph URLs come from it | The same build runs behind any host the infra team picks (ADR-0005) |

## Scope

**In:**

1. **`apps/site`** (`@toheplay/site`, private): Astro 7.4, `output: 'static'`, no UI framework and no client-side
   JavaScript unless a page needs it (it should not in M0).
   - Pages: `/` and `/games/[id]/` generated from the content entries (S1, S3).
   - The game page: the title, the hook, a "Chơi ngay" link to `/play/<id>`, how to play in up to three lines.
     Vietnamese copy, short and plain; mark it `[A]` in the content entry as placeholder copy.
   - A shared layout that emits the head tags S2 checks, and JSON-LD (`VideoGame` for a game page, `WebSite` for
     `/`).
   - `scripts/check-pages.ts` (S2) and `scripts/measure-js.ts` (S4), run by `build` after `astro build`, our own
     code with no new dependency. Fixture tests for a passing and a failing page.
   - `dev`: `astro dev` on `127.0.0.1:${TOHE_SITE_PORT:-7200}` with Vite's watcher polling (no inotify). It is
     reached through Caddy at `https://toheplay.localhost:8443/`.
2. **Catalog:** `astro` 7.4.x, exact; check npm and report the version. If Astro needs another package (for example
   a TypeScript checker for `astro check`), stop and report it before adding it.
3. **Docs:** `docs/guides/development.md`, a short section "Site" (run, build, what the page checks enforce, where
   `budget.json` is). The numbers from `budget.json` go into the master's M0 log entry, not into the guide.

**Out:**

- The Play app and `/play/<id>` itself (K5); i18n beyond `lang="vi"`, design tokens, `packages/ui`.
- `robots.txt`, `llms.txt`, sitemaps, link previews per language, cover art: P1 decides them.
- Security headers and the CSP for the site: they come with the web image and the Ingress (K9).
- Any dependency other than `astro` without a report first.

## Paths you may change

`apps/site/**`, `pnpm-workspace.yaml`, `pnpm-lock.yaml` (through pnpm only), `turbo.json` (outputs only),
`docs/guides/development.md`.

## Done when

Run with Node 26 (`export PATH="$HOME/.nvm/versions/node/v26.13.1/bin:$PATH"`):

- `pnpm install --frozen-lockfile` after the change, then `pnpm verify`, pass. Paste the tail.
- `apps/site/dist/games/hello/index.html` exists, has every S2 element, and links to `/play/hello`.
- Removing the description from a fixture page makes `check-pages` fail; a manifest id that differs from its content
  entry makes the build fail.
- `budget.json` exists. Paste it.
- With the stack up (`pnpm stack:up`, `pnpm stack:ca`) and `pnpm --filter @toheplay/site dev` running:
  `curl --cacert .dev/caddy-root.crt https://toheplay.localhost:8443/games/hello/` returns 200 with the `<h1>`.
  Stop the dev server and run `pnpm stack:reset` afterwards.

## Constraints

- Never weaken a check. Do not commit, push or open a PR.
- Watchers poll; never start an inotify watcher. Only the `toheplay` Compose project, never another.

## Report

Return: the files changed; the commands run with the tails of their output; the versions resolved; `budget.json`;
every deviation from this packet and why; open questions.
