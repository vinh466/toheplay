# Packet td-camera: a camera that goes anywhere on the land

- **Milestone:** M9 of the [P3 plan](../plan.md), stage 2; REQ-GAMES-021.
- **Tier:** T2. Decided: 52° ([Q-032](../../../questions.md#q-032-which-picture-and-camera-does-thủ-thành-take)), the
  chosen block ([Q-043](../../../questions.md#q-043-how-are-borders-and-the-chosen-block-drawn)). No new package.
- **Worker:** the master builds; a `reviewer` at effort high reads the change `[A]`.
- **Depends on:** `td-world` (the land at any size). `td-act` stands on it.
- **Asked:** the owner, 2026-12-28: "đầu tư camera di chuyển được, 3 người tự di chuyển góc nhìn mình đến chỗ mình, và
  zoom in out" (invest in a camera that moves, each of three players moving their view to their own place, zooming in
  and out); and 2026-12-29: "ok xong thì merge rồi làm tiếp td-camera nhé" (when it is done, merge, then go on with
  td-camera).

## Goal

A land of 658 cells can be played on a phone: one finger goes anywhere, a tap never builds by mistake, nothing important
happens unseen, and the chosen cell says so with its whole block.

## Read first

[Camera](../../../product/games/hex-defense.md#camera); [how it is built](../../../architecture/hex-defense.md#7-the-camera)
and [the scene](../../../architecture/hex-defense.md#6-the-scene); [what the trial
measured](../../../research/2026-12-28-large-maps-and-co-op.md#4-the-camera) and [the chosen
block](../../../research/2026-12-28-borders-campaign-and-bosses.md#2-the-chosen-block).

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| C1 | The rig | Our own: a place on the land and how wide a cell is, in the screen's points. It asks for no picture and no page, so it is tested without either. |
| C2 | Under the finger | The point of ground that was touched stays under the finger, at its own height: a hill does not slip away. 8 px tell a drag from a tap. |
| C3 | Limits | From the whole land to a cell of 130 px. The whole land is always in the middle; the nearer, the farther one may go, until the land's edge is in the middle half of the screen. |
| C4 | The start | The whole land if its cells are 40 px or wider; that is the first level on a phone, as today. Else, in a new game, the whole land for a moment, then a flight to the keep with cells of 54 px; in a game that goes on, the keep at once. The view is not kept in the save. |
| C5 | A tap from afar | Where a cell is narrower than 30 px a tap flies there, to 54 px, and chooses nothing. |
| C6 | Buttons | Nearer, farther, the whole land, home. In a row at the lower right. With the whole land in sight, what only leads there fades after a second: at once, a finger pressing "farther" again would hit the land instead. Where home is the whole land there is no home button. |
| C7 | The small map | At the lower left as soon as a part of the land is out of sight. Drawn ten times a second at most, and only while something changes. |
| C8 | The arrow | One for a player alone: enemies within six cells of the keep while the keep is out of sight. The way home is a button; an arrow for it, and for a friend in trouble, comes with `td-coop`. |
| C9 | Keys, on the map | Arrows choose cells, as today, and the view follows; W A S D moves it; + and − zoom; 0 is the whole land, H home; Esc lets go. |
| C10 | The chosen block | The one cell made again as a whole block, also by the shore, raised by about a quarter of its width, lit, with a slightly larger wall around it for the rim. The tower on it rises too. Amber: one can build; blue-grey: not enough gold for any tower; white: my tower. |
| C11 | The reach | Drawn by the ground itself: the road inside it is lit, and a thin line lies on the land where it ends, up and down hill. It costs no draw and is right to the dot, because the rules measure flat, too. |
| C12 | What follows the view | The part of the land that has shadows, a third wider than what is seen, and drawn again only when the view leaves it or is much smaller. Shadows always come from the far shapes, which looks the same and is half the work. Near shapes wherever a finger can choose a cell. Enemies off the screen are not drawn. |
| C13 | Less motion | With reduced motion nothing glides, flies or rises: it is there at once. |
| C14 | The page to try | `tools/try.ts` makes one file with the real game on every sketched land, at any hour and season, and a button that measures the phone by a fixed tour. It is no part of the game. The lands for friends are not sketched yet, so they are tried with `td-coop`. |
| C15 | Left out | Buttons at the block and the glide that makes room for them (`td-act`); red for a cell where nothing can stand (`td-act`); a flight to the boss (`td-bosses`); friends' lands and colours (`td-coop`). |

## Paths you may change

`games/hex-defense/` (not `rules/`' step or the numbers of `content/`), `apps/play/e2e`,
`docs/architecture/hex-defense.md`, `docs/product/games/hex-defense.md`, this packet, the plan, the roadmap and the log.

## Done when

- In a real page: one finger drags and builds nothing; two fingers zoom about the point between them; from afar a tap
  travels, the next one chooses; a tower is built on the far side of the valley. In Chromium by real touch events and by
  mouse; in WebKit, which lets nobody send a touch that moves, by mouse and tap.
- The ground under a finger slips by at most 1 px after the first 8, on a hill too, at every zoom.
- From any place the whole land and home are one tap away; the view never loses the land.
- By keyboard alone: any free cell of the valley can be chosen, and it is on the screen when it is.
- Enemies near the keep are announced when it is out of sight, by an arrow and to a screen reader, and by nothing else.
- What a picture costs near on the largest land stays within the budget, and so does the picture that draws the shadows
  again.
- Nothing is drawn while nothing moves.
- Each rule has been broken once in a copy, and a check failed. `pnpm verify`, conformance and the e2e pass.

## Report

Cost of a picture near and far; script size; what the owner should try on a phone, and the numbers that come back.
