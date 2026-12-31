---
id: RES-2027-01-01-the-agents-dev-loop
title: The loop an agent develops with, from a change to the owner playing it
status: draft
date: 2027-01-01
sources:
  - docs/research/2026-12-31-two-forms-to-play-on.md
  - docs/guides/development.md
  - docs/plans/p3-mvp/packets/local-loop.md
---

# The loop an agent develops with, from a change to the owner playing it

- **Depth:** R3. A second trial of the dev form on the development machine, removed again; nothing of it is in the
  product. **Tried** was run here, with Chromium 159, while another job kept all eight cores busy (load 10 to 25), so a
  quiet machine is faster. `[A]` is the master's opinion.
- **Asked for:** the owner, 2027-01-01: "ok tốt, ở phần dev bạn hãy research và brainstorming giải pháp ổn và hiệu quả
  nhé, đay sẽ là flow mà bạn (Agent) sẽ sử dụng đẻ phát triển đó, có thể xong bạn sẽ đây rleen UAT cho tôi chơi, ổn chứ"
  (good; for the dev part, research and think up a solution that is sound and efficient, for it is the flow you, the
  agent, will develop with; when something is done you put it on UAT for me to play).

**In one line** `[A]`: nothing watches and nothing starts anew: the form builds when it is asked for a page, in a
process that stays; the agent plays in one call of many steps, with time standing still between calls; and it begins at
the scene it wants to see.

**Not known:** a game that is not built with Vite; what happens to a scene when a game changes its rules (below); the
way of drawing in CI; a phone.

## 1. Where the time goes today

An agent pays for each turn it takes, not only for seconds. Today one look costs a build by hand, a new stack and a
picture: 35 s and more ([guide](../guides/development.md#the-agents-loop)), and the picture shows the start of a game,
not wave 10. Playing needs a script written for the occasion. The trial of 2026-12-31 took 1.1 s for a single command,
and four to six commands for one thing done.

## 2. How a change is built (tried)

| | `hello` | Chạm Ghép | Thủ Thành |
| --- | --- | --- | --- |
| The `build` script through Turborepo | 1.7 s | — | 1.8 to 1.9 s |
| **Vite in a process that stays**, after the first | 0.11 to 0.13 s | 0.12 to 0.16 s | 0.48 to 0.61 s |

- **The built game loads faster than its modules one by one:** 14 files in 0.28 s against 138 files in 0.62 s from
  Vite's own dev server. So a dev server for each game would win nothing on a reload, and it would load other files than
  prod does. Swapping code in without a reload was not timed.
- The hub builds in 0.5 to 0.7 s the same way. One door can serve both, with prod's headers and CSP.
- **When asked, not when saved:** the form compares the times of the files when a page is asked for, and builds if they
  are newer. An agent can never look at an old build, and nobody has to wait for a watcher. While a person has a page
  open, the page asks three times a second. With no page open the form took 0% of a core.
- **A person sees a change** after 0.6 s in `hello` and 1.7 to 2.5 s in Thủ Thành, from saving the file to playing
  again.
- **Broken code** is on the page and in the agent's answer after 0.3 to 0.8 s, with the file, the line and the piece of
  code. The last good build goes on.

## 3. How it starts, and many at once (tried)

| | |
| --- | --- |
| The lab today, ready | 17 to 22 s |
| This form, ready for a person | 4.4 to 5.2 s |
| … with an agent's player signed in | 7 to 10 s |

- **PostgreSQL and the sign-in provider are shared** and stay up (9 s, once); each worktree has a database, a port and a
  host of its own: `<name>.toheplay.localhost`. Two forms ran side by side. One takes about 0.7 GB, its browser 0.9 GB.
- **The API takes only `https://` for the players' origin,** even on `localhost`, though it lets the sign-in provider be
  `http://` there. The same exception for both makes a certificate needless on this machine; a proxy that rewrites
  addresses did not work, for the provider compares them.

## 4. How an agent plays (tried)

**One call, many steps, and only what matters comes back:**

```text
open hex-defense     3.8 s, a changed file built on the way
tap Chơi tiếp        0.5 s
run 0.5
see                  0.03 s: "20 mạng, 150 vàng", "Nghỉ tay", "Đợt 1 trên 10"
shot                 a picture of the screen
                     6.3 s for all of it, from the changed file to the picture
```

- **The browser stays between calls:** reading the screen took 0.02 to 0.12 s, a picture 0.1 to 0.3 s, where the
  ready-made commands take 1.1 s each. The tool is ours, on Playwright's library; no new dependency.
- **Time stands still between calls,** so an agent may think as long as it likes. It moves on in steps of 50 or 100 ms,
  and the game keeps up: in 7 s of play six enemies came, one every 1.4 s, as the level says. The way tried the day
  before lost more than half of them.
- **A page loads in real time and is held only when the game is there.** Held too early, the hub's patience ran out
  before the game had loaded.
- **What a tap changed must come back by itself.** A tap on "Cung" seemed to do nothing; the game had answered "Chạm lần
  nữa để xây" (touch again to build), and nobody read it.
- **Which software draws matters:** this machine has no graphics card. 10 s of play and a picture took 25 to 27 s with
  what Chromium picks (SwiftShader) and 8 to 9 s with Mesa's (`--use-angle=gl-egl`). Our tests in browsers may gain from
  it too; not tried.

## 5. To begin where it matters: scenes (tried)

A save is the one thing a game keeps, and the platform keeps it for every game. So `keep <name>` writes the save of the
moment into a file, and `scene <game>/<name>` opens the game with it, for a new player: 5 to 7 s, most of it the
sign-in. It worked for Thủ Thành in the middle of a wave, and asks nothing of a game.

**The weak spot:** Thủ Thành drops a game under way when its rules get a new version, and its scenes with it. The tool
must say so instead of showing a title screen `[A]`; and the bots, which play without a browser, can write the scenes
anew `[A]`, not tried.

## 6. What is checked, and where

| | Costs here |
| --- | --- |
| Types, lint and the 27 quick test files of Thủ Thành (196 tests), side by side | 8 s |
| All 49 files (1,051 tests) | 305 s of work, three files take half of it |

So the quick ones run here after a change, and all of them in CI, which has 20 machines for it. Today nothing says which
are quick.

## 7. Proposal `[A]`

| Step | With | About |
| --- | --- | --- |
| 1. Change it | — | |
| 2. See it and play it | `pnpm agent dev "scene hex-defense/trum" "run 5" see shot` | 6 s |
| 3. Is it sound? | `pnpm check` | 8 s |
| 4. Everything else | push; CI | runs elsewhere |
| 5. Merge, then `pnpm uat update` | the images from `main` | 2 min |
| 6. Play it once more there, as a player | `pnpm agent uat …` | the same steps |
| 7. Tell the owner what is new and what to try | | |

**Weighed and left out:** a watcher (this machine runs out of them, and an agent has no use for one); a dev server for
each game (§2); Playwright's ready-made commands or its MCP server as the main tool (one step for each turn, and time
runs on while the agent thinks; they stay at hand for a rare case); a way for games to tell their state (a change of the
contract; nothing needed it).
