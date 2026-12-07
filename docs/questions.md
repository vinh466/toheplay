# Open questions

One entry per question. An agent may add a question and propose options; only the owner resolves one. A resolved
question keeps its entry and links to where the answer now lives (an ADR, a requirement or a plan log).

Format: `### Q-NNN: title`, then **Status** (`open` | `resolved`), **Raised** (date, by whom, source), the question,
options if any, and **Resolution**.

Q-001 to Q-008 come from v1 PRD §22 ([archive](../archive/v1/tohe-PRD.md)), raised by the extraction on 2026-12-07.

### Q-001: Who is the primary player?

- **Status:** open
- The product targets players aged 16+ (v1-ADR-0057), but most v1 games declare ages 3+ and several design rules
  target young children. Who is the primary player of the platform, and of each game?

### Q-002: Are daily streaks allowed?

- **Status:** open
- v1's Ghép Khối daily has a consecutive-day streak; Lấp Ô and Chạm Ghép say a missed day never takes anything away.
  The principle is "no streaks that punish". Which rule is the platform's?

### Q-003: Is there a UAT stage?

- **Status:** open
- The v1 spec says UAT holds real family data and gates every prod release. The owner set UAT aside on 2026-10-24 to
  test on prod while pre-launch, and the spec never recorded it. Does the rebuild keep a UAT stage?

### Q-004: Communities and invite codes

- **Status:** open
- Communities and invite codes exist in v1 (v1-ADR-0028), but joining one from an entry was never built. Keep,
  simplify or drop?

### Q-005: Status page and email subdomain

- **Status:** open
- v1 docs list the steps for `status.` and `notify.` but do not confirm they were live. Are they in the rebuild, and
  when?

### Q-006: What is the MVP?

- **Status:** open
- Which areas form the first release? A possible cut `[A]` from the extraction: (1) shelf and play, device profiles,
  offline saves, public pages, Game Contract; (2) accounts and sync; (3) rooms and boards; (4) Studio and console.

### Q-007: Which games come back?

- **Status:** open
- All seven v1 games, or a subset? Ghép Khối was the reference real game and Chạm Chấm the minimal one.

### Q-008: Where things stood in v1

- **Status:** open
- v1's "Where things stand" table in `surfaces.md` contradicts the rows above it and the surface-v2 log. The
  extraction treats ADRs and plan logs as more recent. Does anything in the rebuild depend on settling this, or can it
  be closed as historical?

### Q-009: Where does prod run?

- **Status:** resolved (2026-12-07). Prod runs on k3s, operated by the infra team. This repo delivers images and a
  Helm chart, and local dev uses Docker Compose. See ADR-0005.
- **Raised:** 2026-12-07, master, while drafting ADR-0002.
- The reference deploy can be Docker Compose with Caddy, or the k3s this machine already runs (v1 used
  Kubernetes/Helm with Caddy). Which host runs prod, and is it shared with other projects? This decides the deploy
  ADR.

### Q-010: Will third parties build games?

- **Status:** open
- **Raised:** 2026-12-07, master, while drafting ADR-0002.
- The v1 PRD names "game creators, human or AI" (§10). If people outside the owner's control can ship a game, its
  pure rules module cannot run in the API process: `node:vm` is not a security boundary `[T]`, so it would need
  process-level isolation. Until this is answered, ADR-0002 allows first-party rules only.
