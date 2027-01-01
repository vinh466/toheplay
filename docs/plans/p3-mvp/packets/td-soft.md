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

## What was wrong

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

## As built (2027-01-01)

**What a player meets.** The islands are the lands themselves, in their season and at their hour, in one sea; what is
closed lies in mist. The title lives through a day of 90 seconds. Between screens the view travels, through a soft cloud
where something is built. By night lamplight on the ground is amber and no longer lime; at dusk the grass is a warm
green and no longer olive. How it works is in the [architecture](../../../architecture/hex-defense.md#6-the-scene).

- **S1:** what Three.js brings for headsets and for light from pictures is left out, 11 kB.
- **S2, the land itself** and no picture of it: a new level costs no file and no tool, and it can stand at any hour. It
  is made in slices while the title stands.
- **S6:** the seasons go by the year from the level's own, green, autumn, snow, spring. Spring is only on the title.
- **S9, otherwise than written:** between the hub and the first picture there is no cloud. The hub's words stay until the
  game's first picture comes softly out of the same ground.
- **More than asked:** on a glass that lies, the title's land stands beside its words and no longer under them. Islets
  lie at the right of a land only, also in play, so none is under a word.

- **The second reader** found nine faults, for instance: the title lived on over the land of who pressed while a cloud
  opened, its season stayed on lamplit ground, and a game under way was seen from high above by way of the islands. All
  are mended, each has a test that was seen red with the fault put back, and no way takes longer for it.

**What it costs**, by itself. Joined with the last forms the first script is 209.0 kB, the file after it 32.5.

| | Before | After |
| --- | --- | --- |
| Script before the first picture, by `gzip -9` | 217.5 kB | 207.5 |
| Script after it: all other screens; the living title | 19.2; – | 26.6; 3.2 |
| Draw calls on the title of a land nothing is built on, budget 60 | 11 | 12 or 13; 23 in a picture that draws the shadows again |
| Triangles there, upright | 24,000 | 17,000; 33,000 with shadows |
| Draw calls on the islands, upright and lying, from every island | 9, by the game's page | 9 to 13 |
| Triangles there | not measured | 61,000 |

Play costs no more: the first level on the whole land has 33 draw calls as before, the land with the most 50, down from
58, for fewer islets stand around it. Script for a picture on the largest land, CPU 6 times slower, is 21.3 ms against
20.6 in the middle of eight runs each, which differ by more than that.

**What was missed.** Every time here is from a machine without a graphics card, where a script draws the land; it was
shared with others, and the same way differs by 100 ms and more from run to run. `node test/crossing.ts <folder> [1|6]`
films every way and tells these numbers.

CPU 6 times slower, until the cloud begins to open and until it is gone. Between the two runs the cloud was made faster;
others worked on the machine in both:

| Way | First run | The code as it is |
| --- | --- | --- |
| Title to islands | 379 ms, 1504 | 536 ms, 1321 |
| Islands to title | 458, 1354 | 326, 941 |
| Islands to a land | 701, 1494 | 679, 1456 |
| Land to islands | 409, 1580 | 338, 1190 |

As fast as the machine is, nothing but cloud:

| Way | Measured | Of that, drawing the first picture | Reckoned without it |
| --- | --- | --- | --- |
| Title to islands | 550 ms | 407 | 143 |
| Islands to title | 450 | 239 | 211 |
| Islands to a land | 467 | 267 | 200 |
| Land to islands | 750 | 610 | 140 |

- **The islands do not open in 300 ms** on the slow processor, but in 380 to 540. A land opens in 0.7 s, within 1.2 s;
  the last of its cloud is gone at 1.5.
- **Nothing but cloud should last 150 ms at most.** Measured it is three to five times that. The last column is only a
  subtraction; by it two ways of four hold. The lamps do not light meanwhile: they count what is built, not what is
  drawn. If a phone shows such a wait, they should.
- **From the title to its land** the picture stands still for 120 to 300 ms at a time here, CPU 6 times slower. As fast
  as the machine is, our own thread needs 3 to 15 ms for each of those pictures, the rest is the drawing.
- **The living title's** dearest task takes 16 ms of our thread, so about 98 on the slow processor `[A]`: reckoned, and
  just within 100.

**What is left**

- **A phone decides** the four points above: the owner's, on `uat`.
- **7.8 kB more** can leave the first script, for `td-content`: `GLTFLoader.js` asks Three.js for animation, skeletons,
  lights, lines and the standard materials, which no baked model of ours has. A transform of its list of imports with
  stand-ins that throw, as for the parts left out by S1, takes the script from 218.6 to 210.8 kB (measured before S1);
  first see which of them it touches with our files.
- **On a square window** an islet may still lie under the title.

**S11, done by the master:** `poster` and `cover` are taken from the game's own scene by `node tools/pictures.ts`: the
night level, lamps, a crowd on two roads, two last forms. To be taken again when the look changes.
