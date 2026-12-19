# Packet game-ui: The game kit

- **Milestone:** M3 of the [P3 plan](../plan.md); REQ-GAMES-009; the canvas kit is
  [Q-026](../../../questions.md#q-026-does-phaser-4-enter-the-catalog-for-the-ports)'s answer (no Phaser).
- **Tier:** T2: a new package with no new dependency, and no contract change.
- **Worker:** the master builds; a `reviewer` at effort high reads the change.
- **Depends on:** [contract-theme-settings](contract-theme-settings.md) (theme and settings),
  [play-look](play-look.md) (the tokens). Both merged in #35.
- **Asked:** the owner, 2026-12-19, in chat: "lam di, khi merge xong bao toi test nhe".

## Goal

The pieces both board games use, written once and framework- and engine-free, so the ports in M4 and M5 rewrite
only their views: a HUD, synthesised sound, haptics, the theme, and a small canvas kit in place of the slice of
Phaser v1's games used ([research](../../../research/2026-12-19-v1-port.md) §2).

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| G1 | Package | `@toheplay/game-ui`: `.` (HUD, sound, haptics, theme, reduced motion), `./canvas` (the canvas kit), `./hud.css`. One dependency, `@toheplay/rules`, for the PRNG; built with `tsc` like the SDK. |
| G2 | Source | v1's kit (`packages/game-kit/src/sfx.ts`, `haptics.ts`, `hud.ts`, `phaser/juice.ts`, `phaser/textures.ts`), ported; the sounds, haptic patterns and shake strengths keep v1's values. |
| G3 | HUD | No Menu button: the hub's top bar is the one way back (look §5). Thousands grouped by a no-break space (look §1). The best box lights up past the old best, never on a first game. |
| G4 | Sound and haptics | Follow the hub's one sound switch: muted also keeps the phone still. The audio context starts on a tap or key, as iOS requires, and not while muted: on iOS it pauses the player's own music. |
| G5 | Theme | `applyTheme` sets `data-theme` on the game's root; `@toheplay/ui/tokens.css` now lets it win over the device, with the dark values written twice and checked equal by its test. |
| G6 | Canvas kit | Frame loop (dt capped at 0.1 s) with a play time that stands still while paused; tweens on that time, with easings and promises that say whether they finished or were cancelled; a stage at the device pixel ratio (capped at 3); a texture cache (256 pictures, least recently used goes, memory given back at once for iOS); pointer to cell; particle bursts and confetti (at most 400); shake in three strengths, from the time, not a draw per frame. |
| G7 | Randomness | Effects draw from `effectsRandom(seed)`: the rules' Mulberry32 (contract §9) on the seed mixed with a constant, so effects never draw the rules' numbers; never `Math.random` (contract §11). |
| G8 | Reduced motion | No count-up, no particles, no shake, no bump. |
| G9 | Tests | No DOM library (it would be a new dependency): small fakes in the package's tests. The DOM and the audio are proven in a real browser by `hello` in conformance and e2e. |
| G10 | First user | `hello` 0.3.0 uses the theme, sound and haptics: a pop on each tap, a fanfare and a buzz when the target is reached. |

## Paths you may change

`packages/game-ui`, `packages/ui/tokens.css` and its test, `games/hello`, `apps/play/e2e` (hello's version),
`docs/architecture/look.md`, `docs/architecture/overview.md`, `docs/product/games/hello.md`, `docs/product/requirements/games.md`, this packet, the
plan's log.

## Done when

- `@toheplay/game-ui` builds; its tests cover the HUD's count and record, every sound's tones, mute, the unlock on a
  tap, the haptic patterns and their refusals, the loop, tweens, stage, texture cache, cells, particles and shake.
- A game's `data-theme` wins over the device in `tokens.css`, and a test holds the two dark copies equal.
- `hello` 0.3.0 uses the kit and passes conformance in Chromium and WebKit.
- `pnpm verify`, `pnpm conformance` and `pnpm e2e` pass.

## Report

What was ported and what was left (the Menu button, telemetry of blocked audio, the compact score), the bundle cost on
`hello`, and what the reviewer found.
