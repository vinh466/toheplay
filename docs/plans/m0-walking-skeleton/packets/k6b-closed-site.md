# Packet K6b: Closed site and entry page

- **Milestone:** M0, the walking skeleton.
- **Tier:** T2. Under the owner's rule of 2026-12-13 (agent guide, "Day-to-day calls"), a `reviewer` at effort high
  reads this packet with the 2026-12-13 docs change; the owner sees it in the pull request.
- **Worker:** `builder`, effort medium.
- **Depends on:** K6 (merged, PR #15); [ADR-0009](../../../decisions/0009-private-app-for-friends.md) accepted. It
  may run alongside K5a: it touches neither the lockfile nor the files K5a changes.

## Goal

Turn `apps/site` from a public, indexed Discover zone (K6) into the closed entry page of a private app for friends
(ADR-0009 §1): no page meant for search engines, no game pages, a short entry page that sends invited players to
`/play`. The privacy notice is not in this packet: the owner moved it to the last step, before the first invite
(2026-12-13; the M0 plan, "Out").

## Read first

- `AGENTS.md`, `docs/guides/development.md` (sections "Site", "Local stack").
- ADR-0009 (the closed app; decision 1), ADR-0002 (the players' host: `/` and `/play`).
- Packet K6 (`k6-site-app.md`) and the code it built: `apps/site/src/pages`, `apps/site/src/content`,
  `apps/site/scripts/check-pages.ts`, `apps/site/scripts/measure-js.ts`.

## Decisions

Proposed by the master (2026-12-13) under the owner's rule "cứ tự quyết định các giả định tốt sạch rẻ ổn định và
tự làm đi"; they follow ADR-0009.

| # | Point | Decision | Why |
| --- | --- | --- | --- |
| C1 | Pages | `/`, the entry page, only. Vietnamese only, `lang="vi"`. `/games/<id>/` pages and the game content entries are removed | ADR-0009 §1: no public game pages. The game list belongs to the hub (`/play`, K5a) |
| C2 | Entry page | A title, two or three lines on what Tò He is, a button "Vào chơi" to `/play`. The site never handles a code: invite and link-code links land on `/play/join`, with the code in the URL fragment (identity spec) | The hub runs the entry flow (K5b). The site stays static, with no JavaScript |
| C3 | No indexing | Every page has `<meta name="robots" content="noindex, nofollow">`. The build writes `robots.txt` with `User-agent: *` and `Disallow: /`. No canonical link, no Open Graph, no JSON-LD. The `X-Robots-Tag: noindex` header on every response is K9's (the chart) `[A]` | ADR-0009 §1. A header covers `/play` and the games hosts too, which the site cannot |
| C4 | Page checks | `check-pages` keeps failing the build without a title, one meta description and exactly one `<h1>`; it now also fails a page **without** the robots meta, or **with** a canonical link, Open Graph or JSON-LD. `robots.txt` must disallow everything | The checks now guard the closed app instead of SEO |
| C5 | Privacy notice | Not in this packet | The owner, 2026-12-13: it comes last, before the first invite (the M0 plan, "Out") |
| C6 | JS budget | `measure-js` stays (S4): the page ships 0 bytes of JavaScript | Unchanged from K6 |
| C7 | Base URL | `SITE_URL` goes, with the canonical and Open Graph URLs it fed | Nothing needs an absolute URL any more |
| C8 | Dependencies | `apps/site/package.json` dependencies stay as they are, even one left unused | The lockfile queue: K5a holds the lockfile's turn. An unused workspace dependency is removed in a later change |

## Scope

**In:**

- the entry page, its layout and the removal of the game pages and content entries;
- `robots.txt`;
- the new page checks and their tests.

**Out:**

- the entry flow itself (K5b), the `X-Robots-Tag` header (K9), the dev stack and the development guide (the master
  updates the guide's "Site" section after the merge);
- any change to `package.json` dependencies or the lockfile.

## Paths you may change

- `apps/site/**`, except `apps/site/package.json`'s dependency lists.

## Done when

- `pnpm verify` passes (Node 26), and `pnpm --filter @toheplay/site build` prints `check-pages: 1 page passes`.
- A page with a canonical link, or without the robots meta, fails `check-pages` (a test proves each).
- `dist/robots.txt` disallows everything; `dist/budget.json` shows 0 bytes of JavaScript for the page.
- No dev-stack run: K5a changes the Compose stack at the same time, and the owner's rule allows one worker on a
  shared stack. The master checks `/` (`200`, the entry page) and `/games/hello/` (`404`) through the stack after
  both merge.
- `git diff --stat` shows no file outside `apps/site/`, and `pnpm-lock.yaml` unchanged.

## Constraints

- No `sudo`; never touch the owner's running stacks or containers; use the repo's own `pnpm stack:*` scripts.
- Do not commit; the master reviews the diff and commits.

## Report

- Files changed, with one line each.
- Every `[A]` taken, and the check output.
