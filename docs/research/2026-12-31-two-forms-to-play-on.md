---
id: RES-2026-12-31-two-forms-to-play-on
title: A build that stays, like UAT, and a dev form where a change is seen at once
status: draft
date: 2026-12-31
sources:
  - docs/decisions/0005-environments-and-delivery.md
  - docs/decisions/0010-first-level-game-hosts.md
  - docs/decisions/0014-a-frame-for-many-games.md
  - docs/guides/development.md
---

# A build that stays, like UAT, and a dev form where a change is seen at once

- **Depth:** R3. Two trials on the development machine, made from what the repository has, and removed again; nothing of
  them is in the product. **Tried** was run here, in Chromium 159; `[A]` is the master's opinion.
- **Asked for:** the owner, 2026-12-31: "deep dive cho tôi về việc này, tôi muốn có 1 bản docker dựng như UAT, và 1 dạng
  dev có thể phát triển và kiểm nhanh, Agent có thể chơi trực tiếp trên đó hay tôi có thể thử trên đó luôn, theo hướng
  làm nền tảng cho mọi game luôn, bạn nghĩ sao" (a deep dive: one Docker build set up like UAT, and one dev form for
  developing and checking fast; an agent can play on them directly, or I can try there; as the platform for every game).

**In one line** `[A]`: both can be had from parts that are here already, with no change to a game, the hub or the
contract; one tool plays on both; only the phone needs something from outside.

**Not known:** a phone on either form; WebKit; a game that draws all its words on a canvas; how the forms do with 20
games.

## 1. What there is today

| | Stays up | Same images as prod | A change is seen | Data kept |
| --- | --- | --- | --- | --- |
| `pnpm dev` and the dev stack | while it runs | no | after a build by hand, and every tab closed | yes |
| `pnpm lab open` | while it runs | no | after a build and a new start | no |
| `pnpm smoke`, `pnpm cluster` | no, minutes | yes | — | no |
| The single file of Thủ Thành | a file | no hub, no account | after a new file | in that browser |

Nothing both stays and is what prod would run, and nothing shows a change by itself.

## 2. A build that stays (tried)

The three images of the release, PostgreSQL, the mock sign-in provider and one Caddy in a Compose project of its own.

| | Measured |
| --- | --- |
| To build the images: `api`, `web`, `games` | 45, 33 and 13 s, one after another, on a busy machine |
| From nothing to `/api/health/ready` | 15 s, migrations with it |
| Down and up again, volumes kept | 8 s; both saves still there |
| A new `games` image in place of the old | 3 s; accounts and saves stay |
| Memory of all six containers | about 300 MB, half of it the mock provider |

- **A new player went the whole way:** an invite made by the command in the `api` image, a name, the sign-in, the hub,
  `hello` and Thủ Thành, a save in PostgreSQL. A second browser signed in as the same person and found the save.
- **The `web` image fits any host.** The hub makes a game's address from the host it is opened on (ADR-0010), so no
  build of its own is needed. `TOHE_GAME_ORIGINS` and `TOHE_KNOWN_GAMES` are read at start: two more places that name
  each game, unless they come from one list.
- **The API must trust the certificate of the sign-in page**, by `NODE_EXTRA_CA_CERTS`. Caddy keeps its root readable
  for itself only, and the API runs as another user: the root has to be copied out.
- **The first visit after an update still plays the old build**, the second one plays the new. That is the game's worker
  as designed (Game Contract §11). On this form people look for what is new, so it must say which build is played.

## 3. A form where a change is seen (tried)

The lab's stack, whose database goes when it stops, with three things added in its front door: it looks at the games'
sources four times a second, runs the game's own `build`, and tells the page to load again. It serves the files with
prod's headers and CSP; only the service worker is taken away.

| | `hello` | Thủ Thành |
| --- | --- | --- |
| `build` through Turborepo, warm | 1.7 s | 1.8 to 1.9 s |
| From saving the file to seeing it, first and second change | 5.2 and 2.0 s | 7.9 and 4.7 s |

- To start: 17 to 22 s. A look at all sources: 23 to 42 ms, with no inotify watch, which this machine runs out of. The
  machine was busy with another lab all the while.
- **The game goes on after a change:** `hello` kept its count; Thủ Thành came back to its title with "Chơi tiếp", the
  tower standing and the wave under way.
- **Broken code breaks nothing:** the last good build stays and can be played, the error stands on the page (after 5.4
  s), and goes when it is mended (3.0 s). The trial's box covered the game's button at first, and showed a trace where
  the file and line belong.
- **Not chosen: each game's own dev server, with changes swapped in without a reload** `[A]`, not tried. It may be
  faster, but every stack has another one, and it does not load the files as prod does. The frame promises to know only
  a game's built files (ADR-0014). With builds under two seconds there is little to win; a game that grows slow may ask
  again.

## 4. An agent that plays

Playwright 1.65.2, which the repository has, brings short commands for agents (`playwright cli`): no new dependency.
[Its makers](https://playwright.dev/docs/getting-started-cli) say they cost an agent fewer tokens than their MCP server,
for pictures and page texts go to files.

- **Tried on both forms, on a phone-sized page, signed in:** about 1.1 s for a command. The page comes back as some 25
  lines of text: "20 mạng, 150 vàng", "Cung, 50 vàng", "Thổi tù và, bắt đầu đợt 1". A cell was chosen, a tower built, a
  wave called.
- **That works because Thủ Thành has real buttons with names.** On a game that draws its words, an agent has the picture
  alone. So a rule for games `[A]`: what can be pressed has a name a screen reader can say. It helps people too.
- **Time can be held, with no change to the game:** Playwright replaces the page's clock, in the game's frame too. In
  three real seconds of a held game not one pixel changed. So an agent can look, think, press, let some seconds pass,
  and look again.
  - Frame by frame is too slow here: 0.2 s of play took 0.8 s. Let the clock run in real time and hold it again.
  - The clock is the page's, not the game's. Thủ Thành takes at most 100 ms from one frame, and this machine draws
    without a graphics card: in 7 s on the clock two more enemies came, where one every 1.4 s makes five. An agent must
    read how far the game is, not count, and it cannot judge how smooth a game is.
  - Held, an ordinary click waits for ever for the button to stand still; the tool has to press in another way.
- **A game that tells its own state** as text is a known pattern among agents' tools. It would change the contract (T3),
  and nothing tried here needed it. Later, if a game does.

## 5. How the owner gets there

A game has a host of its own, and a browser asks for HTTPS off this machine (cookies, service worker).

| Way | Phone | Same image as prod | Needs |
| --- | --- | --- | --- |
| 1. `*.localhost` through a tunnel, as the lab | no | yes | the form's own certificate trusted once on that computer |
| 2. A name under our domain that leads to this machine's private address, with a public certificate | yes, with Tailscale on | yes | a DNS record, a key that may change DNS, a tool that renews the certificate (a new dependency, T3) |
| 3. Tailscale's own certificate | yes | no: one name for each machine, so a port for each game, and a hub built for that `[A]` | HTTPS turned on for the network; the machine's name goes to a [public ledger](https://tailscale.com/kb/1153/enabling-https) |
| 4. Our own certificate put on the phone | yes `[A]` | yes | a root certificate installed on each phone, and names the phone can find |

Only the first was tried, with the browser told to accept any certificate. The second is prod's shape to the letter. It
publishes a private address in DNS, which nobody outside can reach, and DNS belongs to the infra team (ADR-0005), so the
owner decides.

## 6. Proposal `[A]`

Two forms, one tool, nothing asked of a game but its `build`:

| | `pnpm uat` | `pnpm dev` |
| --- | --- | --- |
| For | trying what is merged, as a player | working on a game |
| Runs | the three images, built from `main` | the API and the hub, and each game's built files, from the working tree |
| Changes | by one command, after each merge | by itself, in seconds |
| Data | stays, until `reset` | stays, in a database of its own |
| Worker, headers, CSP | as in prod | as in prod, without the worker |
| Players | the owner, and one kept for agents | the same |

`pnpm agent <uat|dev> …` opens either, signed in, phone-sized: `see` (text), `shot` (picture), `tap`, `hold`, `run 3`.
`pnpm dev` takes the place of the steps by hand it needs today, and `pnpm lab open` goes once both stand; the lab stays
for tests and pictures.

In this order: one list of games, read from the folders (from `game-frame`, or each form adds places that name games);
`pnpm uat`; `pnpm dev`; the agent's tool; the proof: an agent that has read only the guide plays all three games on
`uat`, and mends a planted fault on `dev`. The way to the phone comes when the owner has decided
([Q-074](../questions.md#q-074-how-does-the-owners-phone-reach-the-local-uat)). `uat` is an environment ADR-0005 does
not have, so it comes with an ADR ([Q-073](../questions.md#q-073-is-there-a-uat-on-this-machine-after-all)).
