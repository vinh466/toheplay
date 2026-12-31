---
id: ADR-0020
title: Two forms to play on, on the owner's machine: uat and dev
status: accepted
date: 2027-01-01
deciders: owner
supersedes: none
sources:
  - docs/decisions/0005-environments-and-delivery.md
  - docs/research/2026-12-31-two-forms-to-play-on.md
  - docs/research/2027-01-01-the-agents-dev-loop.md
---

# ADR-0020: Two forms to play on, on the owner's machine: uat and dev

## Context

- [ADR-0005](0005-environments-and-delivery.md) knows dev, CI and prod, and leaves open whether there is a UAT. The
  owner answered no on 2026-12-14 ([Q-003](../questions.md#q-003-is-there-a-uat-stage)), to test on prod. Prod has since
  been put off without a date, so nothing runs what prod would run and keeps its data.
- The owner, 2026-12-31: "tôi muốn có 1 bản docker dựng như UAT, và 1 dạng dev có thể phát triển và kiểm nhanh, Agent có
  thể chơi trực tiếp trên đó hay tôi có thể thử trên đó luôn, theo hướng làm nền tảng cho mọi game luôn" (one Docker
  build set up like UAT, and one dev form for developing and checking fast, on which an agent can play directly and I
  can try too, as the platform for every game).
- Both were tried. Asked whether to build them, and to open UAT to a phone by a real domain once it stands, the owner,
  2027-01-01: "ok tốt, ở phần dev bạn hãy research và brainstorming giải pháp ổn và hiệu quả nhé, đay sẽ là flow mà bạn
  (Agent) sẽ sử dụng đẻ phát triển đó, có thể xong bạn sẽ đây rleen UAT cho tôi chơi, ổn chứ" (good; for the dev part,
  research and think up a solution that is sound and efficient, for it is the flow you, the agent, will develop with;
  when something is done you put it on UAT for me to play).

## Options

1. **`uat` and `dev`,** with one tool for agents on both.
2. **`dev` alone;** the lab stays the nearest thing to prod, and forgets everything when it stops.
3. **A UAT for the infra team,** on their cluster. Nobody asked for it, and prod itself waits.

## Decision

Option 1. The owner decided that both exist and what they are for; the rest is the master's `[A]`.

1. **`uat`** runs the release's three images, built from `main` and never from a working tree, with PostgreSQL and the
   mock sign-in provider, in a Compose project of its own. Accounts and saves stay until the owner has them removed. It
   is no gate before prod, and nothing for the infra team.
2. **`dev`** runs the API from its sources and serves the hub and the games as built from the working tree, built when
   they are asked for. Each worktree has its own, with a database of its own. Prod's headers and CSP; no service worker.
3. **A game brings only its `build`.** Neither form asks more of it, or changes the contract.
4. **One tool plays on both,** signed in, for agents; its players are its own, never the owner's.
5. **`http://` for the players' origin is allowed on `localhost` and `*.localhost` only,** as it is for the sign-in
   provider ([ADR-0012](0012-sign-in-with-google.md) §8): in the API, in the hub's addresses of games, and in the `web`
   image. Browsers treat these names as secure. Prod's host can never be one of them.
6. **Finished work goes to `uat`** after the merge, and the owner is told what is new and what to try.
7. **The phone comes next,** by a name under our domain that leads to this machine's private address, with a public
   certificate ([Q-074](../questions.md#q-074-how-does-the-owners-phone-reach-the-local-uat)). It needs a DNS record and
   a key from the owner, and has a packet of its own.

## Consequences

- **Easier:** what is merged can be played the way prod would run it; a change is seen in seconds; several agents
  develop at once.
- **Harder:** two more things to keep running on one machine, about 0.3 GB for `uat` and 1.6 GB for a `dev` with its
  browser.
- **Goes away** once both stand: `pnpm lab open`, and the steps by hand of `pnpm dev`. The lab stays for tests and
  pictures.
- **Not decided:** a UAT before go-live on the infra team's side.
