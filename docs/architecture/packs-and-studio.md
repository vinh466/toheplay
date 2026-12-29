---
id: ARCH-packs-and-studio
title: Levels as packs, the Studio, and where the server keeps them
status: draft
date: 2026-12-29
sources:
  - docs/decisions/0016-levels-as-packs-and-a-studio.md
  - docs/decisions/0017-grow-by-roles-and-rooms.md
  - docs/research/2026-12-29-numbers-settings-and-growth.md
  - docs/architecture/hex-defense.md
---

# Levels as packs, the Studio, and where the server keeps them

How new content gets from the person who makes it to the people who play it. The decisions are in
[ADR-0016](../decisions/0016-levels-as-packs-and-a-studio.md) and
[ADR-0017](../decisions/0017-grow-by-roles-and-rooms.md), both proposed; until the owner accepts them, all of this page
is a proposal `[A]`. Parts not in the code name the packet that brings them, in *italics*.

## 1. The whole way

```
 Studio (the game's second page)                      phone
  draft ─► tool ─► pack ─► checks ─► machines play      ▲ from the next game on
                    │                 maker wins        │
                    ▼                                   │
        step 1: a file in the repository ─► built into the game
        step 2: hub ─► server: check again ─► keep ─► offered list ─► hub keeps it ─► game
```

## 2. A pack

| Part | What | Who reads it |
| --- | --- | --- |
| `format`, `version` | `thu-thanh/level`, a number | everyone, first |
| `rules` | The version of the rules it was made for | game, server |
| `hash` | SHA-256 of `play`, written in one fixed way | everyone |
| `play` | Cells as rows of text, roads, gates, keep, hour, season, waves, gold, lives, the map's rules and which of them are open, the strength found | rules, scene |
| `text` | Name and hint, Vietnamese and English | panels |
| `draft` | The sketch: road points, heights, brushes. Only for editing; not sent to phones | Studio |

- **The cells are the truth, not the sketch:** the tool computes with fractions, which two machines may round
  differently. Opening a pack whose sketch gives other cells says so.
- **Whole numbers only** in `play`, each with a smallest and a largest value.
- **Other kinds later:** `thu-thanh/numbers` for the table of towers and enemies. Every level is played by machines
  again after such a change.

## 3. The four parts under two pages *(td-levels, td-parts, td-studio)*

| Part | Does | Runs in |
| --- | --- | --- |
| `rules` | The game, and the trial table | page, worker, Node |
| `level` | Pack, its checks, the tool that makes land from a sketch | page, worker, Node |
| `scene` | Land in, picture out. It takes a renderer and gives everything back; no value for the whole page | page |
| `bots` | Players of three kinds, and the search for a strength | worker, Node |

The game and the Studio are two thin pages over them. The lab of the command line uses the same `bots`. They are folders
of `games/hex-defense`, not packages: only this game uses them. Loading a file never changes a number.

## 4. The Studio *(td-studio)*

| Place | On it |
| --- | --- |
| Left | Levels; brushes for land, sea and height; woods; roads and gates; the map's rules |
| Middle | The land as it will look; points to drag; what is wrong, said where it is wrong |
| Right | The waves; machines play: how often they win and at which wave they fall; "Dò độ khó" (find the strength) |
| Above | Undo, open, export, "Chơi thử" (try it) |

- **For a computer,** 1280 × 800 and more. Not for phones.
- **While something is wrong** the last good land stays, and export and playing are off.
- **A stroke is one undo.** The draft is kept as one works.
- **Not in step 1:** two views side by side, a brush for houses, sizes of enemies' groups for each gate, new towers.

## 5. On the server *(packs)*

| Table in `tohe_packs` | Holds |
| --- | --- |
| `pack` | game, hash, kind, version of the rules, the packed file, who, when. Never changed |
| `offer` | game, place in the list, hash, since when. Changing it is publishing or going back |
| `trail` | who published or took back what, and when |

| Asked by the hub | By | Gives |
| --- | --- | --- |
| The list of a game | every player | place, hash, size; answered from a kept copy when nothing changed |
| A pack by its hash | every player | the file, kept for ever |
| Keep a pack | `maker` | checked by the game's own `check`, in a worker with limits of time and memory; then its hash, or what is wrong |
| Offer, take back | `maker` | the new list |

- **The game asks through the contract:** an optional capability `packs` with `list`, `read` and, for the Studio,
  `publish`. A game without it, or without a network, plays the levels built in.
- **The hub fetches ahead** the packs of the list and keeps them with the game, so they play offline. What a save or a
  room still names is not thrown away.
- **Limits** `[A]`: 64 kB a pack, 100 levels a game, 30 packs a day for a maker.
- **Most levels cost no answer of the server at all:** a pack is a file that never changes.

## 6. When something goes wrong

| What | What happens |
| --- | --- |
| A pack does not match its name | Refused; the hub fetches it again once, then offers the built-in level |
| A pack needs newer rules | The level shows "Cần bản mới" (needs the new version); the rest plays |
| A published level turns out bad | Pointing at the older pack; games under way end with theirs |
| Two makers change one level | The second is told that the list has moved on, and decides |
| The server is away | Everything already kept plays |

## 7. Tests

- Written out and read again: the same hash and, played by a bot, the same fingerprint, in Node, Chromium and WebKit.
- A spoiled file of each kind is refused with its own reason, by the same code in the page and on the server.
- Every built-in level is a pack that passes the checks, on every commit.
- The Studio is played by script: drag, undo, export, import, try, in Chromium and WebKit.
