# Packet td-soft: one soft world, from the title to the land

- **Milestone:** M9 of the [P3 plan](../plan.md); REQ-GAMES-020, REQ-GAMES-031.
- **Tier:** T2. Asked for by the owner after playing on `uat`; how it is done is the master's `[A]`, and the owner judges
  it there.
- **Worker:** one builder in its own worktree; a second reader; the master looks at every picture.
- **Depends on:** `dev-form`. Beside the second half of [`td-forms`](td-forms.md), which has the towers, their panel and
  `rules/`.
- **Asked:** the owner, 2027-01-01, in chat, after playing on `uat`:
  - "screen chọn đảo trông thô quá, làm mềm mại, màu sắc hài hòa, thu hút nhé" (choosing an island looks too rough: make
    it soft, its colours in harmony, attractive).
  - "chú ý các giải pháp chuyển screen hợp lý à mượt nhé" (mind how one screen leads to the next: sensible and smooth).
  - "ở main screen, có thể thêm animation nhẹ nhàng, chuyển dịch sáng tối, các mùa đc thì ngon luôn nha" (on the main
    screen, gentle animation, light turning to dark; the seasons too would be great).
  - "việc tối ưu lazyloading, hiện màn loading khuyens nghị nha, cứ làm chuyển màn , UX tốt là đc" (loading late and
    showing a loading screen are recommended; whatever makes changing screens feel good).

## Goal

The title, the islands and the land look like one place, and one never sees a cut, a jump or a frozen picture between
them.

## What is wrong today

Seen on the dev form at 390 × 780. The title stands over the real land: painted sea, a coast with a cliff, shadows, lit
windows. The islands are another game: one flat blue, hard green prisms in a chequer, no shadow, a tower of two cones,
names on thick white pills that cover the land, and the lowest island half under the plate.

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| S1 | Room first | The first script has 2.4 kB left for this packet and `td-forms`. Begin by leaving out what Three.js brings for headsets and for light from pictures, as `vite.config.ts` does with shaders; if that is not possible, say so before anything else is built. |
| S2 | The islands | They look like the lands they are: same sea, coast, colours, light and shadow. Two ways, tried on the four levels before one is taken: a picture of each real land, made by a tool from the game's own scene and kept with the hash of its level; or the likeness of today, made of the land's own materials and simplified. Judge by the picture, by the time to open on a slow phone and by what a new level costs. |
| S3 | Each in its own light | An island has the season and the hour of its level: the night land glows. What is closed lies in mist, soft and still inviting. |
| S4 | Their names | No pill over the land: the name in the sea under its island, the lamps as small lights. The chosen one alone has a plate, and nothing of an island is hidden by it. |
| S5 | The way | A soft line of light from island to island, lit as far as one has come. |
| S6 | The title lives | The view drifts slowly; clouds pass; day turns to dusk, night and morning in about 90 s, lamps and windows with it. Each night ends in another season: it changes in the dark. A few leaves, or snow, at most. |
| S7 | It costs nothing it should not | S6 comes after the first picture, in a file of its own. At most 30 pictures a second there. Reduced motion: one still hour, no drift. Hidden or paused: nothing is drawn. |
| S8 | From one screen to the next | One way for all: the view travels, and a soft veil of cloud covers what must be built meanwhile. Title to land: the view comes down and the letters leave. Islands to land: into the cloud, out of it over the land. Back: up again. |
| S9 | Waiting | The veil opens as soon as the land stands. Only if that takes more than 400 ms does it say so, with lamps that light up one by one, and never with a percentage that is made up. Between the hub and the first picture the same veil, instead of an empty page. |
| S11 | The hub's pictures of the game | `poster` and `cover` show the look of 28 December: other roofs, other monsters. Taken anew from the game as it is, by night with lamps, once this packet and the forms are in; by the master. |
| S10 | Left out | The land in play, its towers and its enemies; new sounds; the hub itself. |

## Paths you may change

`games/hex-defense/client/` but for `client/scene/{towers,looks.ts,actors.ts}`, the panel and `hud/actions.ts`;
`games/hex-defense/{vite.config.ts,tools,test}`; pictures of islands beside the levels. Not `rules/`, `content/` numbers,
`packages/`, `apps/*/src`. Pages under `docs/` are the master's.

## Done when

- **Side by side, the title, the islands and the land look like one world,** in pictures at 390 × 780, 844 × 390 and
  1280 × 800, by day and by night. The master and then the owner say so.
- No picture between two screens is empty, frozen for more than 100 ms or of another colour than the two: shown by a row
  of pictures 50 ms apart for each way from screen to screen.
- On a processor six times slower the islands open in 300 ms, and a way from the islands into a land takes at most 1.2 s
  with the veil, or says that it waits.
- The first script is within 220 kB, draw calls and triangles within the [budgets](../../../product/games/hex-defense.md#budgets).
- Keys, screen reader and reduced motion do what they did.
- `pnpm check`, conformance and the game's end-to-end tests pass.

## Report

The pictures; both ways of S2 with what each cost; script, calls and frame time before and after; what was dropped.
