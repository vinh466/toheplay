# P3 log

Append-only. Newest last.

- **2026-12-17.** Owner asked for the overall plan after the M0 branches and worktrees were cleaned up. Master drafted
  this plan: milestones M1–M5, the two P3 specs (`spec-play-look`, `spec-telemetry`), the T3 decision gates, and the
  `packages/game-ui` / `packages/ui` call. Awaiting owner review; no packet has started.
- **2026-12-19.** The owner, in chat, on the master's status report, word for word with an English gloss:
  - "tôi muốn toheplay sẽ phụ thuộc vào OIDC/Oauth bên ngoài luôn, chúng ta sẽ bắt buộc thiết lâp ít nhât 1 cái để
    hoạt động" (toheplay depends on an external OIDC/OAuth provider; at least one must be set up for it to work), and
    asked how to test it locally, simply;
  - "khi tôi kiểm tra ở local (do bạn làm việc) ổn thì ta sẽ "gỡ bỏ hoàn toàn toheplay cũ đi k giữ gì hết, sau đó là
    cài mới hoàn toàn toheplay stack mới này, tôi muốn mọi thứ sạch và kiểm soát tốt, k thích sự migrate rườm rà lần
    này" (once I have checked it locally, remove the old toheplay entirely, keep nothing, then install the new stack
    fresh; everything clean and under control, no cumbersome migration this time).
  - The master proposed: invite code plus OIDC, the username kept, only a MAC of `iss` and `sub` stored, scope
    `openid`, link codes and passkeys dropped, `ghcr.io/navikt/mock-oauth2-server` for local work and tests, the
    `tohe_` schema prefix kept, and a runbook for the cutover. The owner: "ok theo đề xuất của bạn hết, dùng Google,
    tiến hành đi" (ok, all as you propose; use Google; go ahead); "MVP chỉ cần Google" (the MVP needs only Google); on
    a final backup of v1's database and on v1's images and repository: "bỏ luôn, là phát triển từ đầu" (drop them; this
    is a fresh start); "tôi sẽ làm theo runbook, PR repo infra bạn đc quyền" (I will follow the runbook; you may open
    pull requests on the infra repository).
  - Recorded: [ADR-0012](../../decisions/0012-sign-in-with-google.md); the identity spec and `REQ-IDENTITY-*`
    rewritten; this plan gains M1 (sign-in, packet [identity-oidc](packets/identity-oidc.md)) and M2 (clean prod,
    packet [prod-cutover](packets/prod-cutover.md)); the earlier M1–M5 become M3–M7. ADR-0011's prefix stays, though
    the database it shared with v1 is dropped: it costs nothing and is already built. The plan is accepted by these
    words.
