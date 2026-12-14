# P1 log

Append-only. Newest last.

- **2026-12-07.** The master proposed running P1 alongside M0, because every milestone after M0 waits on P1's
  verdicts, and P1 changes only docs, so it never blocks the lockfile queue. The owner answered: "ok giờ bạn tự làm
  việc, chốt các giả định an toàn mang tính hiệu quả và nâng cấp lẫn ổn định, đến các quyết định chặn thì báo tôi,
  làm đi". P1 is active.
- **2026-12-07.** A `builder` at effort high, one round, filled the Proposal column for v1 PRD §1–§21, wrote
  "Proposals in detail" and "First decisions for the owner", and added options and a proposal to Q-001–Q-008 and
  Q-010. Every verdict stays `undecided` and no question changed status. The master reviewed the diff. Contradictions
  the builder found in the sources, for the owner:
  - v1's offline strip promises that a game opened once still plays offline, while v1 PB-16 forbids that promise until
    the games origin has a service worker; the rebuild does not yet say how game files are cached (first decision 5).
  - v1 §19's "tối ưu để người chơi dính hơn" conflicts with §2's "Calm" and "no dark patterns".
  - v1 §1's go/no-go test says "a child plays", while §3 targets 16+ (part of Q-001).
  - Lấp Ô lists "a streak leaderboard" (§18) beside "a missed day never removes a stamp".
  - v1's release words assumed the owner deploys; with prod run by the infra team (ADR-0005), who gives the prod word
    is open.
- **2026-12-07.** The owner accepted the five first decisions as proposed: "ok hết, merge và làm đi".
  - Q-001: option 2, 16+ players first, family as a later layer.
  - §1–§3: §1 **upgrade** (v1's vision with three edits: in-app browsers best effort, not a must; a go/no-go test
    about a player, not a child; streaks as Q-002), §2 **keep**, §3 **upgrade**. Q-002: option 2. Q-004
    (communities) stays open; §3's proposal to drop them waits for it.
  - Q-006: option 1, cut 1 is the MVP; accounts and cross-device sync are the first NEXT milestone.
  - Q-007: option 2; §18 **upgrade**.
  - §5.5: a game opened once plays offline at MVP; how it is built is decided before K5 starts.

  The other rows keep their proposals and stay `undecided`. Next in P1: `vision.md` through an ADR (§1–§2 verdicts),
  then the requirements of the MVP areas.
- **2026-12-07.** ADR-0007 (product vision) and `docs/product/vision.md` drafted for the owner, both `proposed`, by a
  `builder` at effort high, one round, from the verdicts above. The master kept "with synced saves" in the first
  go/no-go test: the verdict changed only "a child" to "a player". When the owner accepts ADR-0007, both move to
  `accepted`.
- **2026-12-13.** The owner stated the intent of the rebuild in chat: "lần này k đơn gian r 1 đợt migrate BE dotnet
  sang nodejs k, mà là đợi vừa chuyển về nâng cấp thiết kế để fullstack thiết kế mới từ đầu mạnh mẽ ổn định và mở rộng
  nhanh và tốt hơn", and asked for it in ADR-0007. ADR-0007 and `vision.md` gain "Why a rebuild": a new full-stack
  design, not a port, aiming to be robust, stable and fast to extend. "Fast to extend" read as features and games,
  not scale beyond one API instance `[A]`, for the owner to confirm.
- **2026-12-13.** The owner confirmed the reading of "mở rộng nhanh" (features and games, not scale): "ok đúng ý r
  đó, cứ tự quyết định các giả định tốt sạch rẻ ổn định và tự làm đi". The `[A]` marks on it are removed.
- **2026-12-13.** The owner accepted ADR-0007 in chat: "D7 yes", on the master's list that also asked to keep "with
  synced saves" in the first go/no-go test and to read "mở rộng nhanh" as games and features, not scale (confirmed
  earlier the same day). ADR-0007 and `vision.md` move to `accepted`; the vision now changes only through a new ADR.
  The vision keeps "offline after the first visit"; how game files play offline is Q-024, still open.
- **2026-12-13.** [ADR-0009](../../decisions/0009-private-app-for-friends.md) makes Tò He a private app for friends
  and amends the vision there and only there: the origin line, who it is for, the player's loop, principle 1, and the
  open lines on Q-004 and Q-011. Q-004 is resolved (invite codes are the only way in; no communities); Q-011 is
  dropped (one profile per person, no child profiles). The owner's words are quoted in ADR-0009.
- **2026-12-14.** The owner, in chat: "rà lại đi, nhunng theo huớng mơi hiệu quả tinh gọn nhé, lam saạch luôn"
  (triage it again, but in the new direction, effective and lean; clean it up), and "cư tiếp tục giả định hiệu quả và
  làm end-to-end đi" (keep making effective assumptions, work end to end). The same day: the first invite waits for
  two real games, "khi có Ghep Khôi Chạm Ghép" (when there are Ghép Khối and Chạm Ghép); no UAT, "không cần, từ test
  local đây prod cho tôi dùng luôn" (not needed; from local testing straight to prod for me to use); old hub builds
  are not supported. A `builder` at effort medium, one round, did the rest, as `[A]` calls under the standing rule
  ("Day-to-day calls" in the agents guide):
  - The triage gives every v1 PRD section (§5 by subsection) a verdict and who decided it. Owner verdicts stay;
    ADR-0009's cuts (public pages, SEO, previews, email, OAuth, communities, the family layer) are recorded as the
    owner's. The "Proposals in detail", "Order" and "First decisions" sections are removed: settled, and their
    reasoning lives in the vision, the ADRs and this log.
  - Tiers: MVP is what the first invite needs, plus Lấp Ô (Q-007) and error telemetry (Q-006), which the first invite
    does not need. Cross-device sync moves to MVP, since ADR-0009 put link codes in M0.
  - Fact: Q-007's "solo DOM games" premise is wrong; Ghép Khối and Chạm Ghép are Phaser 4 games that use v1 SDK
    features protocol 1 lacks (the plan, "The games"). Q-007's resolution stands.
  - Requirements for PLAY, GAMES, IDENTITY and OPS (`docs/product/requirements/`), one line each; the contract
    additions the two games need are named, not designed. A glossary (`docs/product/glossary.md`).
  - Q-008 resolved by ADR-0009; Q-005, Q-010, Q-016 and Q-020 left open deliberately, each with the trigger that
    reopens it.
  - P1 is done; P3 is next.
