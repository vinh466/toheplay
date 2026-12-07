# P2 log

Append-only. Newest last.

- **2026-12-07.** Owner asked to brainstorm and research the backbone from the whole PRD before P1 finishes: "từ PRD
  cái nhìn toàn cảnh ... research ra kiến trúc tiếp theo phù hợp để ta bắt đầu từ đầu làm xương sống vững chắc sau
  đó là mở rộng dần". Three scouts (low) ran: PRD extraction, backend web research and frontend web research. The
  backend scout came back partial because the session's worktree isolation blocked its shell. The master filled the
  gap from the npm registry and the Node release schedule. Outputs: the R2 research note and ADR-0002 (proposed).
- **2026-12-07.** Owner on PR #2: "dùng luôn Kysely nhé" → ADR-0003 (accepted). "In-app browser của Zalo/FB/Messenger
  ko cần làm" → spike S1 dropped; whether in-app support leaves the vision is noted for P1. Owner asked whether auth
  has "giải pháp ổn định và hiệu quả hơn" than Better Auth → two scouts (low) research Better Auth's fit and the
  alternatives; the master counted GitHub Security Advisories per option (better-auth: 27 since 2024-12-30, 19 in the
  last 12 months).
- **2026-12-07.** Auth research done: [auth research note](../../research/2026-12-07-auth-options.md).
  - Better Auth fits only partly: the guest id changes on upgrade, and step-up, the two session policies, discovery
    timing and rate keys are all custom code.
  - About 15 of its 27 advisories touch the parts we would use.
  - The roll-your-own primitives `arctic` and `@oslojs/crypto`/`otp`/`jwt` are deprecated on npm. The master checked
    the deprecation flags.
  - Recommendation: our own `identity` module on maintained primitives, with Better Auth as the fallback. Waiting for
    the owner's decision.
