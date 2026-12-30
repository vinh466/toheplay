# Packet whole-screen: a game may hold the whole screen

- **Milestone:** M9 of the [P3 plan](../plan.md), stage 3; REQ-GAMES-031.
- **Tier:** T3, for the Game Contract: [ADR-0018](../../../decisions/0018-a-game-may-hold-the-whole-screen.md) is
  accepted (owner, 2026-12-30), and so is
  [Q-066](../../../questions.md#q-066-what-does-the-phones-back-do-in-a-game), option 1.
- **Worker:** the master builds; a `reviewer` at effort high reads the change `[A]`.
- **Depends on:** nothing. `td-hud` stands on it.
- **Asked:** the owner, 2026-12-30: "sau khi vào game từ hub thì toàn bộ flow sẽ do game kiểm soát" (after one enters
  from the hub the whole flow is controlled by the game).

## Goal

One line in a game's `game.json`, and from "ready" on the screen is the game's: no bar, under the notch too. Leaving,
sound and "back" still work, also when the game is broken. A game that does not ask for it changes in nothing.

## Read first

[ADR-0018](../../../decisions/0018-a-game-may-hold-the-whole-screen.md); [the
contract](../../../architecture/contracts/game-contract.md), §3 to §5 and §10; [what was
tried](../../../research/2026-12-30-a-hud-before-code.md), 2 and 3.

## Who holds the screen

| From, to | Who | Way out |
| --- | --- | --- |
| A touch on the shelf, to `ready` | the hub: "Đang mở…" with its bar | the bar |
| The game runs | the game | its own "Rời game", or "back" |
| It does not answer "back" within a second | the hub's bar over the game | the bar, or "back" again |
| It failed, stopped, or is open elsewhere; the phone is held the wrong way | the hub, with its bar | the bar |
| A newer save came | the game; the hub's line over it for four seconds, as now | as above |
| `leave` | the hub: the last save is stored, then the shelf | – |

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| W1 | Schemas first | `packages/contract`, the page and the examples in one commit; then the SDK, the hub, the kit. |
| W2 | The SDK | `session.leave()`, `session.setMuted(is)`, `session.onBack(() => stay)`, `session.insets` and with `onSettings`. No game must know a message. |
| W3 | "Back" at the hub | One spare entry in the history while such a game runs, put back each time it is used, before the game answers: so a second "back" is heard as well, also in a game opened by its own address. It lives in one file with a test that needs no browser. |
| W4 | The bar over a silent game | Slides in, takes the focus and says "Trò chơi không trả lời" to a screen reader. It goes when the game answers later. |
| W5 | Insets | Read at the hub from the browser's own values, sent when they change. |
| W6 | The game that tries it | `hello`, in a second build only the tests use (`games/hello/variants/whole/`), so both ways stay tested without Thủ Thành. |
| W7 | Left out | The browser's full screen (`requestFullscreen`), locking the screen upright, `Origin-Agent-Cluster`. |

## Paths you may change

`packages/contract/`, `packages/game-sdk/`, `packages/game-kit/`, `apps/play/`, `games/hello/`,
`docs/architecture/contracts/game-contract.md`, `docs/architecture/look.md`, this packet, the plan and its log.

## Done when

- A game with `screen: "whole"` fills the window on 360 × 640, 640 × 1186, 844 × 390 and 1280 × 760 once it is ready;
  one without it looks as before, to the dot.
- `leave` stores the last save before the shelf shows, also when it was sent right after `save`.
- "Back": stays when the game says so, leaves when it does not; a game that does not answer gets the bar within 1.2
  seconds; two "backs" in a row never lead past the shelf while the game holds the screen. In Chromium and
  WebKit.
- Sound switched in the game is kept by the hub, for the next game too.
- An older game with the new hub, and a new game with the hub of today, both play.
- On the owner's phone, in the browser and as an installed app: "back" does what Q-066 says. What an iPhone does is
  written down as tried or as not tried.
- `pnpm verify`, `pnpm conformance` with its self-test, `pnpm e2e`.

## Report

What each phone did with "back"; what an iPhone does with the insets; what the change costs the hub in script.
