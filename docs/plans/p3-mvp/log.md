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
- **2026-12-19. Packet [identity-oidc](packets/identity-oidc.md) built** (M1), on branch `identity-oidc`, stacked on
  the plan's pull request.
  - Sign-in with Google through `openid-client` 6.9.1; link codes, owner recovery and the redemption replay removed;
    migration `2026-12-19-001-sign-in` refuses to run over existing profiles (dev: `pnpm stack:reset`). The mock
    provider runs in the dev stack, the integration tests, the E2E harness and the cluster check.
  - The reviewer (effort high) found four bugs, all fixed: a provider timeout or an HTML 5xx answered
    `sign_in_failed` instead of `unavailable`; the ID token's signature was not checked (openid-client v6 checks it
    only after `enableNonRepudiationChecks`); the same account finishing twice with one code or one username was
    refused instead of signed in; the provider egress rule allowed every address when its list was empty (now
    refused, and `100.64.0.0/10` excluded). Answered by narrowing the spec: requests refused before the finish handler
    (schema, origin, body limit) leave the sign-in cookie to expire.
  - The cluster check first failed on sign-in timeouts: the k3d node inherited the development host's DNS search
    domains, and each lookup took 4 s ([lessons](../../lessons.md)). `run.sh` now drops them.
  - The master walked the dev stack by hand (invite, username, mock login, `hello`, sign-out, sign-in again: same
    profile). Slip: one early `npx biome` ran an unrelated npm package `biome@0.3.3` instead of the workspace's Biome;
    it changed nothing in the repository. Use `pnpm exec biome`.
- **2026-12-19. Packet [prod-cutover](packets/prod-cutover.md): the runbook and the infra pull requests** (M2).
  - [Runbook](../../ops/prod-cutover.md); the chart goes to `0.2.0`, the first release with sign-in, tagged by the
    owner after merge.
  - Infra drafts: [#536](https://github.com/vinetic-spaces/infra/pull/536) removes v1;
    [#537](https://github.com/vinetic-spaces/infra/pull/537), stacked on it, installs the rebuild and waits for the
    release version and the Google client id.
  - Found: infra [#514](https://github.com/vinetic-spaces/infra/pull/514), opened 2026-12-14, still open, switches prod
    to `0.1.0` in place, keeping v1's data and without sign-in. It contradicts the owner's decision of 2026-12-19; the
    runbook's step 0 asks the owner to close it unmerged. The master did not close it.
  - Waiting on the owner: everything from the runbook's step 0 on.
- **2026-12-19. M1 checked by the owner.** After the merges of #31 to #33, the owner ran the stack from `main`: "ok
  stack stack ok", then, once the dev certificate was trusted, "ok game chạy rồi, trông chạy ổn". M1's Done-when is met.
- **2026-12-19. The owner opens M3 and asks for a crew.** Quote: "ok bắt đầu spec-play-look và research-port đi,
  ngoài ra có 1 việc tôi muốn bàn là tôi muốn bạn (ClaudeCode) deep dive orchectrator phiên làm việc này, bạn đc quyền
  gọi worker claude hay opencode (deepseak flash Go model) phối hợp làm việc song song chia việc rẻ để làm, hãy dựa
  bộ tiêu chuẩn làm việc kỹ càng có thể cải thiện liên tục trong lúc làm việc, bộ được xây dựng có thể tách roif cũng
  scripts (nodejs, typescript), ... nói chúng tôi muốn bạn tận dụng cả ClaudeCode cùng Opencode trên máy này thông
  mình tự phát triển để làm việc rẻ và năng xuất hiệu quả theo điều khiển của bạn".
  - Built `tools/crew` and its standard, [Crew](../../guides/crew.md). Found while building: an opencode agent with
    `edit: deny` still changed a file through its `subagent` tool; the crew agents are now tool whitelists, and
    `pnpm crew canary` proves it for both workers.
  - First batch: five opencode scouts in parallel (four at once) read v1's three games, v1's hub look and today's
    Play UI; 8 minutes of wall time, $0 (flat-rate plan). All five accepted after the master opened their main
    citations. One lesson, a brief fault: scouts cannot measure file sizes; the guide now says so.
- **2026-12-19. Packets [research-port](packets/research-port.md) and [spec-play-look](packets/spec-play-look.md)
  written.** Results: [the port research](../../research/2026-12-19-v1-port.md) (recommends no Phaser: the owner
  decides) and [the look spec](../../architecture/look.md) (two questions for the owner). v1's repository is still
  needed until the owner's decision; runbook step 9 deletes it.
- **2026-12-19. Crew reviewed and hardened.** The `reviewer` (Claude, effort high) found the tool unsafe as first
  written; all fixed, then the canary was widened to prove it:
  - opencode scouts could read `.env` (its default `ask` becomes yes under `--auto`) and folders outside their own;
    its `grep` read `.env` even past a `read` deny, so crew agents lose `grep`. Claude workers read `.env` too, until
    deny rules; they now run `--restricted`, which drops settings, hooks and code-running tools.
  - The build gate missed git-ignored files and ran `pnpm install` and the checks before checking the scope, so a
    worker's `package.json` scripts could run; the scope is now checked first, ignored paths included. Worktrees
    moved outside the repository.
  - A timeout did not end a check's grandchildren; UTF-8 split across chunks broke Vietnamese text; a gate error lost
    the run's ledger line. Fixed, with tests.
  - An opencode `review` of the docs ($0) found the spec's gaps for a builder; the Claude reviewer found the safety
    holes; neither found the other's. The guide's routing now runs both.
  - First build through the gate: the crew's README, 36 s, gate passed, applied by the master.
- **Waiting on the owner:** Q-026 (Phaser 4), Q-027 (covers and hooks), Q-028 (the font), Q-029 (keep v1's
  repository until M6), and a read of [the look spec](../../architecture/look.md) before `play-look` starts.
- **2026-12-19. The owner accepts every proposal and merges #34.** Quote: "ok theo đề xuất hết, merge PR 34 đi". So: no Phaser, the canvas
  kit goes into `game-ui` (Q-026); `cover` and `hook` go into `contract-theme-settings` (Q-027); Be Vietnam Pro
  (Q-028); v1's repository is archived now and deleted after M6 (Q-029, runbook step 9); the look spec is accepted
  for `play-look`. The plan's M3 and M4–M6 rows changed to match.
- **2026-12-19. Packets [contract-theme-settings](packets/contract-theme-settings.md) and
  [play-look](packets/play-look.md) built** (M3), on branch `m3-theme-look`. The owner asked: "ok làm
  contract-theme-settings và play-look đi".
  - [ADR-0013](../../decisions/0013-theme-settings-orientation.md), proposed: `init.theme`, the message `settings`,
    and the optional manifest fields `orientation`, `cover` and `hook`, all inside protocol 1. Conformance gained two
    checks; `hello` 0.2.0 follows the theme and has a cover, a hook and `portrait`.
  - `packages/ui` holds the look's tokens, fonts and shared styles; the hub and the entry page use them, light and
    dark as the device is. The sound switch in the game's top bar is the master's addition to the look `[A]`, so
    `muted` can change.
  - One crew `build` (opencode, 123 s, $0) changed the entry and profile screens' copy: gate passed, the diff exact to
    the brief, applied as is.
  - The look's e2e contrast check is the suite's own, with `packages/ui`'s `contrastRatio`, not axe: a new
    dependency would be T3 (ADR-0006).
  - The `reviewer` (Claude, effort high) found no blocking bug. Fixed from its findings: the hub's `init` and
    `settings` now typed by the exact schemas, and its unit tests check every message it sends against them; tests
    for the page settings, the wrong-way query, the controller's settings wiring, and an e2e of a portrait game held
    sideways on a phone; the turn line no longer hides an error view; the restart notice's 4 s start at `ready`; a
    refused install prompt no longer leaves a dead button; every "‹ Trò chơi" link is a 44 px button; conformance
    sends `settings` while paused, and the contract says a game may get them then. Raised for the owner:
    [Q-030](../../questions.md#q-030-show-the-open-in-a-browser-card-on-the-entry-screen-too).
- **2026-12-19. The owner accepts every proposal of #35 and merges it.** Quote: "ok theo đề xuất hết, merge PR 35 đi".
  So: ADR-0013 accepted, with the sound switch; the look's e2e contrast check without axe stands; Q-030 option 1, the
  in-app card on `/play/join` too, built in the same pull request. Its **Chép link** copies the invite link again,
  since the page drops the invite from the address as it starts.
- **2026-12-19. A flaky sync test, found by #35's CI.** `sync.spec.ts` (2) failed twice in a row on CI, and 2 runs in
  20 on main locally: the reload's hidden flush sends the in-flight push again with `keepalive`, which Chromium
  sometimes lets past `page.route`, so the server could hold the push before the API "answered again". The same body
  at the same revision is the retry the test is about, so the test now accepts that body there; 30 runs in Chromium
  and 15 in WebKit passed. Not caused by #35; fixed in it so the merge is green.
- **2026-12-19. game-ui built.** Asked: "lam di, khi merge xong bao toi test nhe". `@toheplay/game-ui` holds the HUD,
  eight synthesised sounds, haptics, the theme and the canvas kit (loop, tweens, stage, texture cache, cells,
  particles, shake), ported from v1's kit with its values, no new dependency, tests on small fakes. `tokens.css` lets a
  game's `data-theme` win over the device. `hello` 0.3.0 is the first user: a pop and a buzz per tap, a fanfare at the
  target, silent and still when muted; the kit adds 1.1 kB gzipped to it. Left out of v1's kit: the Menu button (the
  hub's bar is the way back), the compact score, and the blocked-audio count (telemetry, M7).
- **2026-12-19. game-ui reviewed.** No blocking bug; the fixes are traps the ports would have hit: particles and
  shake now read reduced motion from the system; a cancelled tween resolves `false`, so a sequence stops; tweens run on
  the loop's play time, so a pause does not end them; the texture cache paints a dropped picture again and gives its
  memory back (iOS); the stage ignores its own resize; a muted game leaves the audio alone (iOS pauses the player's
  music); a lost pointer capture ends the pointer; effects use the rules' PRNG on a salted seed; the shake follows the
  time; a count-up to a fraction ends; one broken tween callback no longer drops the others. 81 tests.
- **2026-12-27. The owner puts prod off, keeps one game, and asks for a platform review.** Asked by the master for a
  local-first strategy's three choices (prod after the local MVP; two games; a way to test on a real phone), the owner,
  in chat, word for word: "dời prod ra vô hạn , tôi sẽ ra quyết định golive khi cảm thấy toàn bọ sẵn sàng, ko gấp",
  "ta chi port game chạm ghép thôi nhé", "sau khi port xong game, chúng ta sẽ tổng review UIUX (sẽ reseach và lên flow
  hiện đại hợp lý hơn với 20+ game cùng độ mở và ổn định các viecj pahts triển nhìu client game stack trên cùng nền
  tảng), kiến trúc phần mềm, refactor code nếu cần, tất cả sẽ chạy stack local toàn bộ để Agent có thể vòng lặp kiểm
  tra phát triển test" (prod is put off without a date, the owner decides go-live when everything feels ready, no hurry;
  port only Chạm Ghép; after the port, a full review of the UI/UX, with research and a more modern flow that fits 20 and
  more games and stays open and stable for many client game stacks on one platform, of the software architecture, and
  refactoring where needed; everything runs on the local stack so that an agent can loop through checking, building and
  testing).
  - The plan's order changes: M5 is the local loop and Chạm Ghép, then the new M8 (platform review), then M7. M2 is on
    hold and holds the privacy notice and the first invite. M4 and M6 are set aside; REQ-GAMES-001 and REQ-GAMES-003 go
    from MVP to LATER `[A]`.
  - Chạm Ghép keeps the scope P1 gave it: v1's 0.9.1 whole, without ranked play `[A]`.
  - Not answered: testing on a real phone against the local stack. Not planned; asked again when the game can be played.
  - Not touched: the infra pull requests. #536 and #537 stay drafts; #514 is still open and should be closed unmerged
    (runbook, step 0).
- **2026-12-27. The roadmap was behind.** It still said M1 active and M3 not started. Both are done: the owner checked M1
  on 2026-12-19, and M3's four packets merged in #34 to #36 with every item of its Done-when met. The owner has not
  said yet how M3 looks to them.
- **2026-12-27. `main` at `18ce278` checked on the owner's machine**, uncached: 860 unit and integration tests; E2E 26 in
  Chromium and 25 in WebKit; the conformance self-test, and `hello` with 38 checks. All green, but only one suite at a
  time and WebKit with 4 workers: the failures before that were the machine's ([lessons](../../lessons.md)), and are why
  M5 starts with [local-loop](packets/local-loop.md).
- **2026-12-28. The owner starts M5.** Asked by the master whether to merge the plan (#37), then build `local-loop` and
  Chạm Ghép, the owner, in chat, word for word: "dong y nha, ban cu hoan thanh , xong va revire reaseach theo y toi xong
  thi report bang excalidraw nhe, sang mai toi review" (agreed; go on and finish, then do the review and the research as I
  described, then report in Excalidraw; I review in the morning). The master merged #37. Code pull requests stay open for
  the owner.
- **2026-12-28. local-loop built.** `pnpm lab` gives an agent a throwaway stack with a signed-in player (`.dev/lab.json`),
  and `pnpm lab shots` a picture of every screen; the loop is written down in the
  [development guide](../../guides/development.md). What it costs on the owner's machine: 42 pictures of 7 screens in
  60 s; two worktrees at the same time, one of them clean, in under 2 minutes each, with the dev PostgreSQL port taken.
  - **`ERR_NETWORK_CHANGED`** (L5) was blamed on our own containers. Measured, it is `docker network create` and `rm`, by
    any project on the machine; starting and stopping containers does not cause it, and no Chromium flag was found. A lock
    inside this repository would not help, so there is none: a reporter names the failures that fall on a network change,
    and they still fail ([lessons](../../lessons.md)).
  - **Checked:** E2E three times in a row beside other heavy work (load 56, 33 and 21), 51 passed and 3 skipped each time;
    conformance with the whole self-test; `pnpm lab` ended by SIGTERM, SIGINT and a kill leaves no process or container.
    After a kill, `.dev/lab.json` and a folder in `/tmp` stay.
  - **The self-test** (L7) runs in CI, when git cannot tell what changed, or when the kit, what `hello` is built from or
    the lockfile differ from `origin/main` (`scripts/conformance-plan.ts`).
  - **The `reviewer`** (Claude, effort high) found no blocking bug; all ten findings are fixed. The two that mattered: a
    game whose build is missing now stops conformance and E2E instead of being skipped in silence, and the entry screen's
    picture now fails when the page does not open.
  - **CI's `images` job caught what no local check does:** the module both Playwright configurations share was in the
    package's `src/`, so the games image took it. It is beside the browser suite now. After a change to a package an
    image takes, build that image: `docker build -f deploy/docker/games.Dockerfile .`
  - **What an agent still cannot do here:** play on a real phone, sign in with the real Google, or hear a game's sound.
- **2026-12-28. tap-merge built: Chạm Ghép's rules and Vô Tận.** The first real game on the shelf, on the canvas kit, with
  no new dependency. [Its page](../../product/games/tap-merge.md) says what it does and what was measured.
  - **Kept from v1:** the rules and every constant (the same seed gives v1's own board, a test says so), the feel and its
    tiers, the geometry and the timings, the five palettes, the goal line, the words.
  - **Changed `[A]`:** the game opens on its board, with no title screen and no first-run dialog; two lines and a hand teach
    the first moves. v1's quick panel is one **Tuỳ chọn** sheet. Every move is kept before it is shown, so leaving in the
    middle of an animation loses nothing. The save is a new format.
  - **Dropped:** ranked runs, share links, telemetry, v1's Menu button (T8).
  - **What `game-ui` lacked:** `formatCompact` for long scores, three easings, and a texture cache that copies a picture
    pixel to pixel when it is only moved (a frame at a pixel ratio of 2.625 went from 18 to 13 ms, without a GPU). Still
    in the game, and wanted by the next one: words that float up, a queue of banners, a sheet.
  - **The rules of the other modes** came over with the file, unused and untested until tap-merge-modes.
  - **The `reviewer`** (Claude, effort high) found no blocking bug and no difference from v1's rules; its thirteen findings
    are fixed. A player would have met four: arrow keys that stopped working after a sheet, a blank frame on every
    resize, an end card that Android's Back could close, and an options button without a word.
  - **For the owner to try by hand:** the feel on a real phone, sound and vibration; none of the three can be judged here.
- **2026-12-28. tap-merge-modes built: the port is whole.** Hành Trình, Mỗi Ngày and Sổ Tay Khối, on the rules and the view
  of tap-merge; [the game's page](../../product/games/tap-merge.md) says how each one works.
  - **Kept from v1:** the 24 levels with their boards, targets and stars, the daily board and its stars, the 20 cards, the
    11 badges. A test plays every level to three stars on the ported rules, so a changed rule cannot break one unseen.
  - **Changed `[A]`:** no home screen: the game opens on the game left under way, or on Vô Tận, and the ways, the levels,
    the calendar and the notebook are sheets over the board. After a chapter's last level the end card leads into the next
    chapter. The badge for gathering many counts the block that was tapped,
    as the board says it ("Gom 9!"). Some lines were reworded for the look's voice.
  - **Dropped:** nothing of v1's three modes.
  - **The save:** 7 211 bytes at the largest, of 64 KiB.
  - **For the owner to decide:** a day is stamped only once its 120 taps are spent, whatever stars it has by then. That is
    v1's rule, kept; the game now says so when a star is earned. Stamping at the star itself would be kinder: a careful
    player has three stars at about tap 98.
  - **The `reviewer`** (Claude, effort high) found no blocking bug and nothing that loses a star, a best or a game; its
    fifteen findings are fixed, the rule above aside. The ones a player would have met: three levels shared each name, the
    goal line promised a star the next tap could not earn, a day finished after midnight was called today's, and the stars
    of an end card were not said to a screen reader.
  - **What the port taught about the flow around a game, for M8:**
    - The daily board and the next level are three taps away from the board (Tuỳ chọn, Kiểu chơi, Chơi). In a game with
      modes, choosing one is a screen of its own, and nothing says whose it is: the hub's or the game's.
    - The hub does not know what a game has to offer today. The contract has no message for it, so the shelf cannot say
      "Màn 10" or "Hôm nay chưa chơi", and every game shows the same **Chơi**.
    - Stars, a level grid, a calendar, an end card with a next step, and the sheet they sit in are about 700 lines here, and
      nothing in them is about this game. Twenty games would write them twenty times, each a little different.
    - The hub's bar, the game's HUD and its goal line take three rows above a board on a phone.
- **2026-12-28. The research of M8**, on the owner's words of the same day (above). Three notes, all drafts until the owner
  has read them: [the flow](../../research/2026-12-28-ux-20-games.md), [client
  stacks](../../research/2026-12-28-client-stacks.md) and [the
  architecture](../../research/2026-12-28-architecture-review.md). In short:
  - **The shelf** is 10.6 screens long at 20 games on a 360 px phone. Three flows are drawn; the note recommends the last
    game first, then what waits today in each.
  - **The contract** took six kinds of client stack unchanged. What a heavy engine lacks is a word between `ready` and
    playable, and a budget.
  - **The architecture** stays; what each game repeats by hand goes into the platform. Eight changes, in order.
  - Nothing is decided and nothing is built: `platform-decisions` is the owner's.
- **2026-12-28. The four pull requests of M5 and M8's research are merged** (#38 to #41), on the owner's word: "merge giúp tôi
  đi". CI is green on `main`.
- **2026-12-28. The owner decides M8 and names the next game.** On the report, word for word: "tôi đọc report r, đè xuất ổn
  nha, chọn luồng A bấy giờ ổn"; a frame for games built on their own, heavy ones loading themselves; then "game tiếp theo sẽ
  là 1 game thủ thành dùng therejs (chi tiết cần reseach branstorming thêm, cớ bản sẽ tìm stack với therejs, hình ảnh 3D goc
  nhìn từ trên xuống, hỗ trợ chới đơn (MVP, mở rộng tốt về hình ảnh, lối chơi, ...) sau đó là hỗ trợ coop 2 và 3 người nữa)".
  - [ADR-0014](../../decisions/0014-a-frame-for-many-games.md) records it and changes the vision: twenty and more games, and
    real-time co-op, which was a non-goal.
  - **Read by the master `[A]`:** "độc lập build" is a game that builds from its folder alone, still in this repository; not
    a repository for each game, and not games by strangers.
  - **Different from what the review proposed:** no `loading` or `playable` message, and no budget that fails a heavy game.
  - **The tower defense** was tried in a scratch folder: [the note](../../research/2026-12-28-tower-defense.md).
- **2026-12-28. The owner settles the tower defense's play and asks for a new look.** In chat, word for word: "chúng ta chắc chắn
  sẽ monorepo nhé, ý tôi là game có thể được tự xây dựng theo stack riêng (như therejs stack) trên framework của ta" (ADR-0014,
  decision 4, read right); "giữ trung lập, kệ tohe brand đi (cùng lắm là thêm 1 sologun nhỏ là đc)"; "cố định cho MVP, và định
  rõ từ đầu luôn là 1 ô ta sẽ làm hình lục giác"; "reseach và giả định hợp lý đi, 5-20p đều hợp lý"; "chưa cần quan tâm, tập
  trung engiene chạy đc đã". The hub's look is [Q-031](../../questions.md#q-031-which-look-does-the-hub-take).
- **2026-12-28. td-slice built: the engine on hexagons.** [Its page](../../product/games/hex-defense.md) says how it works and what
  was measured. Three.js 0.188.0 is the game's own dependency.
  - **Same game everywhere:** five bot games end with the same fingerprint in Node, Chromium and WebKit.
  - **Found on the way:** WebKit drops a click when the button's text is replaced between the press and the release, even by the
    same text; the game rewrote its speed button 20 times a second, and lost 3 presses of 12 under load. It now writes only what
    changed: 0 of 12. Any game that refreshes its labels in a loop can meet this.
  - **The review** (one `reviewer`, effort high) found no blocker and eight things to fix, all fixed: a tap on a tower's roof chose the
    cell behind it; no button led back from a chosen cell; the keys lost their place after an order; saves the player could not
    leave; far cells of 37 × 33 px on a 360 px phone (now 43 × 42, by a
    camera farther away with a narrower angle).
  - **Known, for td-content:** building only bows still wins. A pause of the player's own, in the middle of a wave, is not there.
  - **Not checked:** a real phone, a graphics chip, sound and vibration.
- **2026-12-28. `pnpm lab open` gives a link instead of a window.** The owner merged #42 and #43 ("ok merge đi") and ran it, and it
  failed: the owner works on this machine through VS Code Remote SSH, and it has no screen. The window had only been tried
  with a display that Chromium imitates. The whole stack now stands behind one plain HTTP port on `*.localhost`
  (`apps/play/e2e/front.ts`), tried in a Chromium without any flag. Safari does not open it.
- **2026-12-28. The hub and the games stop sharing a look.** The owner ran both and had #44 merged: "tôi cũng start và test r, cơ bản
  chạy đủ đó, nhưng UI hub vẫn trông slop lắm"; "hub và game k cần chúng styles đâu, hub sẽ là 1 space, các game sẽ tự quyết 1
  space". This is now REQ-GAMES-020. It narrows one consequence of ADR-0014, "the kit and the shared menu are what keeps them
  one family": what they share is behaviour, not a style `[A]`; the ADR's decision stands.
  - Four more looks for the hub are in [Q-031](../../questions.md#q-031-which-look-does-the-hub-take), and three pictures and the
    cameras of Thủ Thành in [Q-032](../../questions.md#q-032-which-picture-and-camera-does-thủ-thành-take). All were drawn in a
    scratch folder; nothing of them is in the product.
- **2026-12-28. The hub's look, the game's picture and the co-op's shape.** The owner chose: Stage and Cinema for the hub
  ([Q-031](../../questions.md#q-031-which-look-does-the-hub-take)); 52° and the lamps for Thủ Thành, by day and in variants too (Q-032). For
  co-op, zones with two gates each and each player's own economy: tried with bots in a scratch folder,
  [the note](../../research/2026-12-28-co-op-zones.md), with its open rules in Q-033.
- **2026-12-28. td-look built: lamps in every hour.** [The game's page](../../product/games/hex-defense.md) says how. A game now goes from
  day through dusk to night `[A]`. The trial's 1,800 draw calls became about 30, with glowing parts and soft light on the ground in
  place of real lamps. The far cells of the smallest phone went from 42 × 41 to 44 × 38 px: the price of 52°.
  - A review of the change found, and this fixes: a burst drawn without a time became a white disc; a disabled button looked like an
    enabled one; the mark of the chosen cell was under 3:1 on day grass; a theme change during a turn waited. Left as it is
    `[A]`: the flag of a level 3 bow in the top row loses 2 to 4 px on the smallest boards, since room for it would make the cells
    narrower than 44 px.
- **2026-12-28. hub-stage built: the last game is the hub's first screen.** [The look](../../architecture/look.md) is rewritten: no colour of
  the hub's own, the games' pictures and lettering carry it.
  - The manifest gained `poster` and `logo`, both optional, so protocol 1 stays and older games keep working. The decided "square
    picture" became the middle of the poster: one upright picture serves the stage and the tile `[A]`. The kind of game waits for
    `shelf-continue`, since nothing filters yet.
  - Chạm Ghép (0.12.0) took the earlier colours with it, in its own `client/look.css`, so it looks as before; Thủ Thành is 0.2.0.
  - The words' dark foot belongs to the words, not to the picture: on a phone held sideways a fixed gradient left the title on
    bare picture.
  - A review of the change found, and this fixes: the iPhone sheet's "Đã hiểu" was white on white; a save pulled from the server counted
    as played now, so a new device showed the wrong last game; the page jumped as the stage appeared; a picture that failed for
    one game stayed off for the next. The checks now open that sheet and measure the words over a white picture.
  - Left for `shelf-continue`, with the pictures kept by the hub: a picture that failed offline comes back only with a new visit, and
    each game's own worker keeps its poster, which the game never shows (about 125 kB for Thủ Thành).
- **2026-12-28. A pause to review, before growing.** #45, #46 and #47 are merged at the owner's word: "ok chơi ngon nha, kế hoạch #45 tốt, merge
  tất cả đi, và dừng ở đây 1 chút" (it plays well; the plan in #45 is good; merge everything, and stop here for a moment). Q-033 is settled by it.
  The owner then asked for the architecture, and ready-made engines, to be reviewed from scratch:
  [the note](../../research/2026-12-28-engines-and-growth.md) and
  [Q-034](../../questions.md#q-034-what-do-we-refactor-before-growing-and-which-packages-come-in).
  - Four changes were made for real in a scratch copy of Thủ Thành, and about thirty packages measured, those that matter under the
    games' own policy. Nothing of it is in the product.
  - Found on the way: a GLB with a picture inside loses it under our policy, since `connect-src` has no `blob:`. No game does that today.
- **2026-12-28. The whole of Thủ Thành, specified in twelve parts.** The owner: "tôi muốn hex-defene có thể tiến xa ôn
  định nên ở đây ta review và spec đầy đủ, lựa chọn thu viện, nguôn dồi dào để tạo game thu hút nhé" (I want hex-defense
  to go far and stay stable, so review it and write the full spec, choose libraries and rich sources for an attractive
  game), with a list of twelve parts from the community. Each part was tried in scratch copies of the game: [the deep
  dive](../../research/2026-12-28-hex-defense-deep-dive.md). The answers are in [the game's
  page](../../product/games/hex-defense.md) and [its architecture](../../architecture/hex-defense.md); what the owner
  chooses is in Q-034 to Q-038 and [ADR-0015](../../decisions/0015-rooms-that-only-order.md). Nothing of it is in the
  product.
  - Turned round on the way: a room that knows nothing of the game does all that the earlier trial's room did with the
    rules inside it, so the server stays out of the games. Splitting a shared material, thought to save time, saved
    none. A tower that lights one cell around it makes the rule of light worth nothing. The idea of light as a rule is
    not new, and one team dropped it.
  - Not checked: a real phone, real Safari, a mobile network, people.
- **2026-12-28. Six answers, and a round on a world larger than the screen.** The owner answered Q-034 to Q-038 and
  accepted [ADR-0015](../../decisions/0015-rooms-that-only-order.md) with three seats at most. The ground is cleared
  only when "research và branstorming xong đã" (once research and brainstorming are done). In the same message they
  asked to invest now in the whole world on Three.js, in a camera each of three players moves, in maps of many shapes,
  and in a co-op that rests on working together, where one weak player may lose the game; and what the master thinks of
  it.
  - Tried in a scratch folder, on the game's real rules: six maps from 135 to 672 cells with day, dusk, night and three
    seasons; a free camera with a small map and arrows; and 14,400 games of three by bots: [the
    note](../../research/2026-12-28-large-maps-and-co-op.md). Nothing of it is in the product.
  - Turned round by it: "the whole map fits one screen", "no minimap", "no culling", and lands kept apart. Those were
    right for one small map, not for this wish. [The game's page](../../product/games/hex-defense.md) and [its
    architecture](../../architecture/hex-defense.md) follow; what the owner chooses is Q-039 to Q-042.
  - Corrected on the way: the first far models were useless, since each corner had been doubled for its light; a road
    drawn alike for three players was 33 cells for one and 18 for another until one third was made and turned; a source
    found by search did not say what the search claimed.
  - Not checked: a real phone, real Safari, people. The trial is one file with a button that measures the phone it runs
    on.
- **2026-12-28. "Ok", and a round on borders, many levels, and large lands with bosses.** The owner accepted Q-039 to
  Q-042 as proposed ("ok mọi thứ trông ổn nha") and asked for four things more, and while it ran for a fifth: borders
  between the players' lands; a chosen block that lights up whole; many maps for playing alone, ever harder; co-op on
  truly large lands with enough gold, difficulty, many bosses, endless or finite, and achievements; and that the land of
  a missing friend becomes common. The words are in [the
  note](../../research/2026-12-28-borders-campaign-and-bosses.md).
  - Tried in the same scratch folder, on a copy of the game's rules with five bosses added: six borders, four ways to
    mark a block, sixteen lands alone, three of about 1,000 cells for friends, and some 60,000 games by bots. With
    nothing switched on, the copy plays the old games step for step. Nothing of it is in the product.
  - Turned round by it: "no bows" makes the game easier, so it is no challenge; two of the three lamps said the same;
    the gates of a missing friend stay open, not closed as Q-033 had it. What the owner chooses is Q-043 to Q-048.
  - Corrected on the way: bosses first won 30 of 35 games; three of the first drawings were redrawn, a star whose five
    short roads needed enemies as weak as paper among them; a road in snow could not be seen; on one land the shadows
    were drawn again in every picture.
  - Not checked: a real phone, real Safari, people, a network. The good bot knows three plans only, and lamps, poison
    and ghosts are not in the lab yet.
- **2026-12-29. Six answers, and a round on acting, on what a tower says, and on last forms.** The owner answered Q-043
  to Q-048 ("A1 B2 C1 D4 E1 F1 nha, tôi thấy mọi thứ tuyệt rồi đó") and in the same message asked for more: the screen
  for acting, with the actions above and below a chosen tile; an action that opens a panel of options, a form that can
  grow; a way for towers to show what they do so that a player understands; and "ultimate" forms, several, one to
  choose, once the level is enough. The words are in [the
  note](../../research/2026-12-29-acting-on-a-cell-and-last-forms.md).
  - Tried in the same scratch folder; nothing of it is in the product: four ways to place the actions of a cell, one
    card and one panel for all of them, three rows that say what a tower is good for at its very cell, nine last forms
    with rules and looks of their own, and a choice of aim. With the forms switched off, the copy of the rules still
    plays the old games step for step.
  - Found: at 927 places on three screens nothing is cut off and nothing overlaps; no way of placing the buttons is best
    at everything, the owner's own lies in the middle. All nine forms are worth their price (8 to 12%), together about a
    fifth; which one is taken hardly matters yet. "Once" and "as many as one pays for" are equally strong. With forms two
    good players and a weak one win 93 of 100 games on the lands for friends instead of 67, so every level's number must
    be found again.
  - Proposed, not decided: Q-049 to Q-054. Turned round by it: the one panel at the bottom, a choice of two forms put
    off to later, and the great crossbow as a tower of its own.
  - Corrected on the way: strength counted as damage a second said that frost is worth nothing; a line of one large
    enemy read 0; a last form was weighed against the next wave though it stays to the end; on a phone on its side the
    button that chooses had fallen off the panel, and buttons were cut off at the sides while the map glided; with the
    first numbers only four of the nine forms made the good bot clearly stronger.
  - Written: the packets `td-act` and `td-forms`; `td-screens` and `td-content` follow them.
  - Not checked: a real phone, real Safari, people, a network. No bot uses the choice of aim.
- **2026-12-29. The six choices become settings; numbers, a meter, a Studio, and how all of it grows.** The owner found
  the trial very good and asked for the choices A to F as settings by player and by map, for damage on enemies that a
  weak machine can switch off, for damage a second of towers and players, and then, since that is enough for the MVP,
  for a plan, a design and an architecture that grows, with a Studio perhaps, centred on the server. The words are in
  [the note](../../research/2026-12-29-numbers-settings-and-growth.md).
  - Tried in scratch folders; nothing of it is in the product: ten settings in one list, numbers drawn four ways,
    tallies in the state, a meter and a result with charts; a Studio in one page over twenty lands; a relay of orders
    for up to 400 rooms; whole games played again in Node.
  - Found: numbers in one draw cost 0.2 ms where page elements cost 53 to 62; hits must be added up, or 16 over 16 reads
    116; a level packs into 1.4 to 6 kB and comes back as the same game; a server can check a game of a quarter of an
    hour in 0.7 s.
  - Proposed, not decided: [ADR-0016](../../decisions/0016-levels-as-packs-and-a-studio.md) (levels are packs, a game
    brings its own Studio), [ADR-0017](../../decisions/0017-grow-by-roles-and-rooms.md) (the server grows by roles and
    rooms), Q-055 to Q-059. Turned round by it: "no map editor now", and ADR-0002's Studio as an app of its own.
  - Corrected on the way: on a phone on its side the drawer of settings covered the button that closes it, and the
    result stood 2 px above the screen.
  - Written: the packets `td-settings`, `td-numbers` and `td-studio`; `packs` waits for the owner.
  - Not checked: a real phone, real Safari, people, a network; pictures a second, since this machine had no graphics
    card; more than 400 rooms.
- **2026-12-29. Building may start.** The owner took the five proposals (Q-055 to Q-059) and with them ADR-0016 and
  ADR-0017, and asked whether anything is left to research: "ổn nha, nói là MVP k phải là nhanh mà ẩu, và cần nghiên cứu
  thiết kế triển khai đủ chắc để mở rộng nữa nhé, giờ còn gì cần research thêm k, bắt đàu được chưa" (fine; an MVP does
  not mean fast and careless, and the research, design and building must be solid enough to grow; is anything left to
  research, can we start). Nothing left stops the ground. What is still unknown stands in the plan's M9, each line with
  the packet that must find out first.
- **2026-12-29. `td-levels` built.** The rules are given a level and know no map or wave by name.
  - The first level is a file now, and plays as it did: written in the old form, its last state and every hundredth step
    have the fingerprints they had. Four moments of it, by day, dusk and night, are drawn byte for byte the same.
  - The form was tried on all twenty lands of the last trial, 125 to 1,126 cells, up to seven gates, a road that splits:
    the same cells, roads and keep after writing and reading, and a machine plays each to its end. 1.6 to 10.7 kB, 0.5
    to 1.6 kB packed. For this trial the limit of 700 cells was set to 1,150, and bosses, which the rules do not have
    yet, were left out of the waves.
  - Changed against the design: the hash is of the whole file, not only of what the rules read; the tool for sketches is
    a packet of its own, `td-sketch`.
  - Eight known games, two levels by four bots, are the same in Node, Chromium and WebKit; `pnpm conformance` checks it.
    A game changed on an unchanged level under the same version of the rules fails, and says what to do.
  - The `reviewer` found nothing that breaks today's game, and ten smaller things, all settled here. The largest: the
    test for "who is nearest" passed with the rule broken, and no known game sold a tower. Each new test was seen to fail
    with its rule broken. A wave has at most 200 enemies now, which the picture and the save can hold.
  - For later: the picture draws at most 100 towers of one kind and level, and leaves out the rest without a word. No
    level is that large yet; `td-parts` settles it with the scene.
- **2026-12-29. `td-levels` merged (#50); `td-sketch` built.** A sketch is data now, and a tool makes the cells.
  - All sixteen lands of the trial for one player are sketches, 125 to 658 cells, each drawn in 4 to 45 ms on this
    machine. The first level has a sketch that gives it back cell for cell, so its hash and the known games stand.
  - The trial's tool used sines, which two machines may round apart. This one uses only the four operations and whole
    numbers' bits, and gives the same seventeen maps in Node, Chromium and WebKit.
  - The new check for roads that touch found four of the sixteen tangled near a join or the keep (*Bốn cửa*, *Quần
    đảo*, *Thung lũng dài*, *Ngôi sao*). A few points were moved by hand, as a maker would; the tool said where. *Rừng
    rậm* had too few free cells beside its road, and got less wood.
  - A road now looks ahead to its next point: without it, it arrived facing the wrong way and curled.
  - For `td-world`: a road keeps its height until it runs straight, so it can reach the shore high; once in the sixteen
    lands, in *Thung lũng dài*. For the Studio: drawing is fast enough to follow a dragged point.
  - The `reviewer` drew some 7,700 sketches of its own and found seven kinds that were taken though their map was wrong,
    and four smaller things; all settled here. The largest: a road that split off could have a step in it, as in *Đường
    tách đôi*; roads could join or split on a bridge; and a sketch the form allowed took 31 s, now less than 2 s. The
    same drawings, made again after the change, show none of these. The test of any sketch now makes roads that share a
    part, which it did not, so it finds them by itself.
  - Painted rock lay under a road in four lands. A road now goes round what is painted; the paint was taken away there,
    so these lands have the same roads as before.
- **2026-12-29. `td-sketch` merged (#51); `td-parts` built.** The page of Thủ Thành is in parts now. Nothing new to see.
  - `view.ts` and `models.ts` became `client/scene/`, `game.ts` the flow, `client/ui/` and `frames.ts`. The largest file
    has some 220 lines, against 505.
  - The picture is the same, byte for byte, in Chromium and WebKit on this machine: eight moments by day, at dusk and at
    night, with chosen cells, all three kinds of shot, bursts, slowed enemies and the hour turning. So are the cells
    under a hundred points of the screen, and the colours of the sky.
  - A tower or an enemy without a look no longer compiles: tried with one of each.
  - The limit of 100 towers of a kind and level is gone; there is room for one on every free cell. Room for all would
    have sent more to the graphics card in every picture, so only what is in the picture is sent.
  - A level left is a level gone. Counted at WebGL while one is open: 226 things; after: 4, the renderer's own shaders
    for shadows. The first form of this test only asked that nothing grows, and let materials through that were never
    given back; now it asks for nothing.
  - Eighteen rules were broken one by one in copies: sixteen were caught at once, the two about materials after that.
  - The `reviewer` played the old page and the new one side by side in both engines, some 1,900 moments each, and found
    no difference and no fault in the running code. It found tests that passed although what they claim was broken: a
    crowd that never sends its places again, a new folder without a border, room for one shot. All settled, and each was
    seen to fail.
  - A phone loads 0.8 kB more (gzip).
  - For `td-world`: whatever a scene makes it must give back in its `dispose`, or `pnpm conformance` fails. For
    `td-settings`: the panel is told what to show, so a setting reaches it through the flow.
- **2026-12-29. `td-parts` merged (#52); `td-settings` built.** The first thing to see since the ground began: a button
  beside the speed opens "Cài đặt", with two settings, each for every map or only for this one.
  - **Two that do something:** the picture, fine or simple (no shadows, at most 1.5 dots for a point); and whether time
    slows to a fifth while one reads. The second is on from the start, as Q-050 has it, so a wave now slows while a cell
    is chosen, and a line on the map says why.
  - **Changed against the design:** the picture was to be kept on the device only. A game may keep nothing outside its
    save, and saves travel between devices, so it is kept once for touch and once for mouse.
  - **Moved:** the game's own settings (last forms, how many of each, the aim) come with `td-forms`, which brings what
    they set. Until then they would be a form that nothing reads. With them go the table of the game's precedence and
    locked rules.
  - The settings of sixteen levels, every one with values of their own for touch and mouse, take 1.3 kB; with
    every setting to come perhaps 4 kB `[A]`, so the limit is 6.
  - In both engines, inside the hub, the drawer was set by touch on a phone upright, by keys in a low, wide window, and by
    mouse on a computer.
  - The `reviewer` found one fault a player would meet: an option that is lit already could not be taken again, so what
    held for this map could not be made to hold for every map. It found, too, tests that would have passed with time not
    slowed or the simple picture not drawn, and one that failed on a busy machine; and that large words pushed the new
    button off a small screen. All settled.
  - For `game-sound`: the list knows named options side by side. How loud the music is needs steps, or a second kind of
    line.
  - A phone loads 2.5 kB more (gzip).
  - No setting needed more than a line to explain, so none went.
- **2026-12-29. `td-settings` merged (#53); `td-world` built.** The land, the keep, the arrow tower and the cannon are
  the free pack's now, with beaches, a sea that is pale by the shore, and shadows; by day, at dusk and at night.
  - **All sixteen lands of the trial are drawn whole,** with their heights, slopes, rivers and bridges, in green, autumn
    and snow, and each was looked at by eye. They are not in the game yet: `td-camera` lets one move over them,
    `td-content` makes levels of them.
  - **A picture costs** 25 draw calls for the first level and at most 50 for a whole land, of 60; at most 278,000
    triangles, of 350,000. **Over the budget:** the one picture after a tower is built, which draws the shadows again,
    has up to 101 calls, and on the two largest lands 379,000 and 405,000 triangles. Neither land is in the game yet;
    `td-camera` draws shadows around the view only. A script counts this on every pull request.
  - **The review** broke 21 things in a copy, and 18 went unseen: the tests knew a piece's name, not how it was turned
    or how high things stood on it. Now a test holds the drawn ground against the height everything stands at. It found
    at once what nobody had seen: enemies sank into slopes and bridges by up to a ninth of a cell. Shots on slopes flew
    at the wrong height too, and a shader that does not compile passed every check. All are mended. 32 things were
    broken again: 31 were caught, and the last has a test of its own now.
  - **A phone loads** 152 kB of models and 24 kB more script (gzip); 203 of 220 kB of script are used now.
  - **Three packages, not four,** bake the models, on the developer's machine only: the fourth brought an image reader.
  - **The hour belongs to the level now.** The hub's dark theme no longer turns the map to night. The first level goes
    from day to dusk at wave 5 and to night at wave 8. Its file changed, so a game under way there starts again, once.
  - **A hole was found by a test, and one was no hole:** at the foot of cliffs one saw the sea through a thin line; and a
    river turned out to be the sea seen through its bed, so a river may only lie at the sea's height. The reader of
    levels now refuses others.
  - Without the models' file a whole wave can be played, with plain shapes; if it is late, the real ones take their
    place in the game under way. Both were seen in Chromium and WebKit.
  - For `td-camera`: shadows are for the whole land; zoomed in, the square must follow the view, or they are coarse.
    Whether a cell is wide enough for near shapes is asked once for each size of the screen; it must follow the zoom.
  - For the owner's phone: the numbers are from a computer. How many pictures a second a real phone draws is still not
    measured.
- **2026-12-29. `td-world` merged (#54); `td-camera` built.** One finger moves the land, two or the wheel go nearer, and
  keys do all of it too. From afar a tap travels and builds nothing. The chosen cell rises as a whole block and lights
  up, and the ground itself shows a tower's reach.
  - **The first level looks as before on a phone:** all of it fits, so it opens whole. What is new shows when one goes
    nearer: the small map, the way home, and an arrow when enemies are close to a keep one does not see.
  - **Going nearer first cost more, not less:** up to 617,000 triangles in the picture that draws the shadows again. Now
    shadows are drawn around the view only and from the far shapes, and who is off the screen is not drawn. With cells
    of 54 px a picture has at most 270,000, and 351,000 with shadows.
  - **Still over the budget** of 350,000, only in the one picture that draws the shadows again: 370,000 and 396,000 for
    the whole of the two largest lands, and 455,000 on the largest at the width where near shapes begin. The script
    counts the whole land and cells of 54 px on every pull request, not that width.
  - **Far shapes stay for cells under 30 px.** 36 px was tried, and there one sees that trees are thinner.
  - **A phone loads** 10 kB more script (gzip): 213 of 220 kB are used now. The next packets must load later what is not
    needed at once, or the budget must be asked about again.
  - **Not tried by real touch in WebKit:** nobody can send it a finger that moves. There it was tried by mouse and by
    taps; in Chromium by real touches.
  - **Still not known:** how many pictures a second a real phone draws. A page that measures it on large lands is made
    by `pnpm --filter @toheplay/game-hex-defense try <file.html>`.
  - **The review found what no test saw.** The rig was well tested, how it is tied to the page and to the game was not: of
    twelve rules broken on purpose nine passed. Two were faults a player would meet: a win or a loss under a finger that
    drags left the view between two places, and models that came late turned the end of a drag into a choice. Both are
    mended, with nine smaller ones; one was left, for nobody sees it (the islets have no shadows). `test/wired.ts` now
    tries these ties in a real browser, and each rule was broken again to see it fail. The reviewer has not read the
    mends.
  - **Arrow keys began at the enemies' gate,** which on a large land is far from where one looks. They begin in the
    middle of the screen now.
- **2026-12-30. `td-camera` merged (#55); `td-balance` built.** `pnpm --filter @toheplay/game-hex-defense balance` lets
  three kinds of player play the first level and sixteen trial lands, finds how strong the enemies of each must be, and
  says which targets are missed. What it found is in `games/hex-defense/test/balance.json`; the targets and where they
  stand are on [the game's page](../../product/games/hex-defense.md#balance).
  - **No kind of tower is enough alone any more, and each is needed.** Before, cannons alone won every game on four lands,
    and who had frost and cannons lost nothing without bows. Now an ordinary player wins at most half as often with one
    kind as with all, and a good one holds a third less without bows or frost and 39% less without cannons.
  - **Four rules did it, not numbers alone:** a cannon hurts 60% more what frost has slowed; a cannonball falls where it
    was aimed, so what is quick has left; frost cannot hold a runner; armour is thicker. The panel says so of cannon and
    frost. Numbers alone were tried first: whatever made bows weaker alone made them useless in company. Only an enemy
    that frost and cannons cannot deal with changed that.
  - **The first level** keeps its land, waves and towers. Its enemies have 49% of their health now, since bows and
    cannons hit less hard; the ordinary bot wins it 98 times of 100, before 96.
  - **A game under way starts again, once:** the rules are version 3. Settings stay.
  - **Missed, and left;** the test holds the list and fails when it changes:
    - The weak bot at "Dễ" wins 85 of 100 on two lands only; 73 to 83 on seven, 52 to 67 on four with several roads.
      Weaker enemies hardly help who leaves a road empty `[A]`. "Dễ" is not in the game yet: `td-content` must give it
      something besides, more gold or lives perhaps `[A]`.
    - The good bot loses a third of its games on 3.2 (`bon-cua`), fewer wins than the ordinary one, and 4 of 100 on 3.4.
      3.2 has four roads and they are the shortest of all, 12 to 17 cells; whether that is why is not known.
      `td-content` must look at that land before it becomes a level.
    - A good player with bows alone wins 20 of 100 on 1.2 at "Khó". Two small lands take 4.1 and 4.9 minutes, not 5.
  - **The players were wrong twice, and it looked like the towers' fault.** The good one never sold a tower, and lost to
    the ordinary one where good places are few; now it does. The ordinary one was made worse by liking one kind too
    much, so with bows alone it won the first level more often; now it forgets a third of its gold, which weighs on
    all alike.
  - **What bots cannot say:** whether it is fun, and how hard it is for a person. The ordinary one was only set so that
    it wins the first level, as the owner had played it, 96 times of 100.
  - **The review** (one `reviewer`, effort high) found eleven things: the command could leave the known games old
    without a word, a test played other games than the lab, a level without a wish got the weakest enemies, the judge
    went below nothing for a lone enemy at a fork. All are mended. The rules added since were each broken in a copy to
    see a test fail. The reviewer has not read the mends, nor the rule about runners, nor the good bot's selling.
  - **For later packets:** `td-light` adds ghosts and lamps to the bench, `td-bosses` its bosses (`hold` is there for
    them), `td-content` turns the trial lands into levels, with their own waves; "no bows" may be a challenge again.
  - **How long it takes:** three minutes with the machine to itself (179 s), not the two the packet asked for; seven to
    eleven beside other work. The same table came out both times. `--only` and `--try` answer in less.
- **2026-12-30. A HUD of the game's own designed, nothing built.** The owner saw the real pictures of `td-camera` and
  asked for a HUD that is wholly the game's, from the way in to the way out ("tôi thấy hiện tại đang dùng header k ổn",
  the header used now is not right), and after it `td-balance`.
  - **A page that can be played** carries the design; [the note](../../research/2026-12-30-a-hud-of-its-own.md) says
    what was tried and measured. Six choices wait for the owner: Q-060 to Q-065.
  - **Two packets are proposed,** `whole-screen` (the contract) and `td-hud`. If the owner agrees, they come before
    `td-act` and `td-screens`, which would otherwise be drawn twice. `td-balance` touches neither and goes on now.
  - **Script is the tight place:** 214 of 220 kB are used, and the kit needs about 10 more.
- **2026-12-30. The owner accepted the HUD's design,** the first option of each of Q-060 to Q-065: "toi review HUD r cac
  de xuat ok nha" (I have looked through the HUD, the proposals are fine). The two packets are in the plan now, after
  `td-balance` and before `td-act`; the first, `whole-screen`, begins with an ADR for the contract.
- **2026-12-30. The owner's phone draws the valley at 60 pictures a second for 20 minutes,** and is no slower when warm:
  658 cells, 40 towers, 150 enemies, by day. So a map for one player may have 700 cells; the 1,150 of a land for friends
  is still to be measured. Two gaps of seconds were the page standing still, not slow drawing `[A]`
  ([the numbers](../../research/2026-12-30-a-hud-before-code.md#1-the-phone)).
- **2026-12-30. The HUD looked into once more before any code,** as the owner asked: "bạn review đi nếu ổn thì chuyển sang
  research thiết kế HUD trước khi code" (review them; if they are fine, go on to researching and designing the HUD before
  any code).
  - **The fear about the bar was wrong:** a game that hangs stops the hub too, so the bar never was a way out of that.
    "Back" through the hub covers the rest: [ADR-0018](../../decisions/0018-a-game-may-hold-the-whole-screen.md),
    proposed.
  - **On the owner's own phone the trial's HUD was a third too small.** It takes its size from the glass now.
  - **Written:** the pages of `whole-screen` and `td-hud`. **Waiting for the owner:** the ADR, Q-066 to Q-068, and one run
    of the trial's page on the phone, for "back" and for what the HUD costs. No product code.
- **2026-12-30. The owner accepted ADR-0018 and option 1 of Q-066 to Q-068:** "ok duyệt hết theo đề xuất, merge
  #56 rồi #58 đi" (all approved as proposed; merge #56, then #58). `whole-screen` may be built. Still to come: the
  trial's page on the owner's phone, for "back" and for what the HUD costs.
- **2026-12-30. The HUD's look settled:** soft and modern instead of roof slate, in three palettes the player chooses
  from, Sữa first ([Q-069](../../questions.md#q-069-which-look-does-the-hud-take)). The owner on the trial: "ok style ổn
  nha [...] chốt HUD nhé" (the style is fine, the HUD is settled). `whole-screen` is built next.
- **2026-12-30. A check that is not steady:** on main after #58, which changed documents only, WebKit's walk across the
  valley failed once, since a turn of the wheel did not zoom; run again it passed. `td-hud` touches the camera and
  settles it.
- **2026-12-30. `whole-screen` is built.** One line in a game's `game.json`, and the screen is the game's from "ready" on;
  a game without it looks as before, to the dot, at three sizes. No game of the shelf asks for it yet: `td-hud` does.
  - **"Back" is heard twice in a row too.** The hub puts its spare entry back at once, not after the answer. A game that
    was restarted on a newer save, or loaded again, still hears it, in both engines.
  - **What the review found** (a second reader, before the PR): leaving by the hub's bar left the game behind the shelf,
    so "back" opened it again. Mended, with a test. When the shelf is there a second "back" leaves the hub, as any page;
    the packet says "while the game holds the screen" now.
  - **What it costs:** the hub's script grows by 5.1 kB, 1.6 kB gzipped, to 155.5 kB.
  - **Tried:** in Chromium and WebKit on a computer. The insets in Chromium only, which can be given a notch; there they
    reach the game in time and follow a turn.
  - **Not tried:** "back" and the notch on a real phone. The owner's phone comes first (the page of the trial has a
    button for it), an iPhone after. A browser may pass over the spare entry when nothing was touched since the last
    "back"; then the player leaves at once, and nothing is lost.
  - **`td-hud` finds:** `session.leave()`, `session.setMuted()`, `session.onBack()` (the newest listener is asked first,
    so an open panel can listen on its own) and `session.insets`; an example in `games/hello/variants/whole/`.
- **2026-12-30. CI is cut into parts that run side by side.** The owner: "chúng ta đang có 20 runner free từ github nên
  hãy tận dụng nó để bớt gánh nặng máy local này [...] tối ưu CI để phục vụ hiệu quả nếu ổn định nha" (we have 20 free
  runners from GitHub, so use them to relieve this local machine; tune CI to serve well, if it is stable).
  - **Before:** conformance and the end-to-end suite each ran in a row on one machine, 11 and 6 minutes. **Now** four
    machines each, a change of documents alone starts no browser, and a newer commit stops the older one's checks: [what
    CI runs](../../guides/development.md#what-ci-runs).
  - **Found by it:** the self-test's sample game that needs insets passed once in WebKit. What breaks it was loaded after
    the game, so `init` could come before it listened. It is loaded first now.
- **2026-12-30. `td-hud` is built.** Thủ Thành holds the whole screen, and all one sees while playing is the game's own:
  lives and gold, the string of waves, who comes next, the camera, speed, the pause as a honeycomb, the settings, in
  three palettes. No header any more. What it weighs, hides and changed from the trial is in [the
  packet](packets/td-hud.md#report).
  - **A phone loads** 208 of 220 kB of script before the first picture, and 22 beside and after it: 230 in all, 17 more
    than before. Fonts went from 67 to 46 kB.
  - **A picture found what the tests did not:** with four kinds of enemies the last count lay under the button. The test
    knows it now.
  - **What the review found** (a second reader, on the pull request): fifteen points, all mended. Two quick taps on
    "play again" lost the game; on a low glass the camera's buttons lay on the pause; without a network just after the first
    picture there was no way to leave; two fingers on the pause zoomed the page; in English the settings ran into each
    other. The placing is tested on smaller glasses now, and its rows by their words, in both languages.
  - **The wheel that did not zoom** in WebKit's walk over the valley: not seen again; the walk was written anew for the
    HUD, and gives the browser time where it may keep a move for its next picture.
  - **Not tried:** a real phone. `pnpm --filter @toheplay/game-hex-defense try <file.html>` makes the page that measures
    with the HUD and once without, and counts how often the page was hidden.
- **2026-12-30. `td-act` is built.** #61 and #62 are merged at the owner's word: "ok tôi thấy ổn, merge #61 rồi #62 đi,
  xong làm tiếp td-act nhé" (fine by me, merge #61, then #62, then go on with td-act). At a chosen cell stand its
  buttons, above and below; the first touch shows the tower, its road and what it is worth there, the second does it.
  What it hides and changed from the trial is in [the packet](packets/td-act.md#report).
  - **Three more settings:** where the buttons stand, one touch or two, what the card says.
  - **The road in reach that is hidden:** 28% for a free cell and 30% for a tower on a phone upright, 10% and 24% on its
    side; in the trial 28 and 39, 19 and 29.
  - **Little room is left:** 216 of 220 kB before the first picture. The next packet makes some first.
  - **What the review found** (a second reader, before the pull request): eleven points. Ten are mended: the buttons went
    or stood wrong when better models came late, and after a setting was changed; a double click on a cell could build; a
    number key built what could not be seen. Each of these has a test that fails without the mending. Left as it is: the
    second click of a double click on a button may choose the cell behind it, which costs nothing.
  - **What CI found:** a tower stays chosen after it was raised, so a wave called then came at a fifth of the time all
    the way. Calling a wave now lets go of the cell `[A]`. And two checks of "two touches at once" needed a quick
    machine; now both touches come from within the page.
    The guard against double clicks also held up who pressed quickly elsewhere; now it asks for the same place too.
  - **A check that was not steady is mended:** the test of a drag that is cut short read the view while the finger's last
    move was still on its way.
- **2026-12-30. `td-art` is built.** #63 is merged at the owner's word: "ngon, tiếp đi" (nice, go on). Four monsters of
  Quaternius take the place of the plain bodies: a slime, a dinosaur, a demon with a club, a ball of spikes. They walk as
  far as they go and fall when they are beaten. What they weigh is in [the packet](packets/td-art.md#report).
  - **A phone loads** 58 kB more models, packed, and 1 kB more script: 217 of 220 kB before the first picture.
  - **Fewer triangles than before:** at most 332,000 with 150 enemies in the heaviest picture measured, for the far
    shapes are simpler than the plain bodies were. But 439,000 on the largest land at the width where near shapes begin
    (455,000 before): over the budget, and to be mended before such a land is in the game.
  - **What the review found** (a second reader, before the pull request): seven points, six mended. One monster that never
    answered kept the whole land plain; the checks in browsers were green even if no monster had loaded; who fell in the
    last game lay in the next; the brute's feet slid. Left as it is, and written down: a pause does not hold a fall.
- **2026-12-30. `game-sound` is built.** #64 is merged at the owner's word: "ok merge #64 rồi làm tiếp game-sound nhé"
  (merge #64, then go on with game-sound). The kit plays a game's own recordings and music; Thủ Thành has music for day,
  dusk and night, and a setting for it. What was decided is in [the packet](packets/game-sound.md).
  - **Not M4A but MP3,** other than the research proposed: the WebKit our tests run cannot decode M4A.
  - **A phone loads** 1.07 MB of music, kept for playing offline.
  - **What the review found** (a second reader, before the pull request): five points, all mended and tested. The touch that
    turned the sound on did not start the music; in WebKit a pause that ended at once left the game silent.
  - **Off until a player turns it on,** the owner, 2026-12-30: "ok nhưng giữ như vậy và tắt nhạc nên đi, merge #65 rồi
    làm tiếp td-feel nhé" (fine, but keep it as it is and turn the background music off; merge #65, then go on with
    td-feel). The three pieces stay.
- **2026-12-30. `td-feel` is built.** #65 is merged at the owner's word, quoted above. Towers recoil and grow, shots land
  with a ring of light, slowed enemies wear ice, and 21 sounds go with it. A slow device gets the simple picture by
  itself, if that helps it. What was decided is in [the packet](packets/td-feel.md).
  - **The sounds are Kenney's,** from copies on GitHub with their CC0 licence, for Kenney's own site asks programs not to
    fetch. They were mixed by measurement. The owner heard them on 2026-12-31
    ("ok nghe ổn đó", they sound fine) and asked for soft ones under the finger: added.
  - **A phone loads** 0.2 MB more.
  - **What the review found** (a second reader, before the pull request): seven points, all mended; they are in the
    packet.
  - **The script before the first picture is at 219.5 of 220 kB:** the next packet that adds to it must first load
    something later.
- **2026-12-31. Several build at once, and `td-apart` makes room for it.** #66 is merged at the owner's word: "ok nghe ổn
  đó, góp ý nhỏ là thêm âm thanh mềm khi tương tác HUD, âm thanh khi chọn tile đất, xong thì merge và tiếp tục các hạn
  mục đi, bạn có thể orchestrator và giao cho các sub Agent cẩn thận phối hợp làm việc nha" (it sounds fine; a small
  point: add a soft sound for touching the HUD, and one for choosing a block of land; then merge and go on with the
  items; you may orchestrate and give work to subagents, coordinating with care).
  - **The lanes** are in [the plan](plan.md), [how they work side by side](../../guides/working-with-agents.md#side-by-side)
    in the guide.
  - **`td-apart`:** the flow is now seven parts instead of one file that every packet would have changed.
    [The packet](packets/td-apart.md).
  - **What the review found** (a second reader, before the pull request): the built game had no land and no towers, and
    every check was green. Mended; the end-to-end tests of all games now fail when something could not be drawn. The
    rule from it is in [the lessons](../../lessons.md).
  - **`td-studio` is being built beside it,** from a plan the master approved before any code.
- **2026-12-31. CI answers drafts in a few minutes, so that branches at work side by side lean on it.** The owner, in
  chat: "hãy tận dụng CI trên github để hỗ trợ CI khi làm việc song song vầy nhé, chúng ta sẽ merge squash nên việc
  commit luôn để verify tôi nghĩ sẽ ổn" (use CI on GitHub when working in parallel like this; we squash at the merge,
  so committing right away to have it checked should be fine), to be looked into first and then designed for several
  branches at once; and later: "tôi vừa nâng tài khoản lên pro r nha" (I have just upgraded the account to Pro).
  - **Found:** a pull request started 15 machines and took 6 minutes; GitHub gives 20 at a time, and 40 with Pro. Squash
    merges and branches on top of each other do not go together by themselves: a plain merge of `main` runs into
    conflicts. A way without pushing over was tried in a throwaway repository and is in the guide. GitHub's own stacked
    pull requests, new since October, mend it by rebasing, which pushes over: not taken `[A]`.
  - **Found by the first runs:** Ubuntu's mirror gave the browsers' system packages, 140 MB for each machine, at under
    1 MB a second: seven minutes of standing still. They are cached now. And one test held a clock against GitHub's
    machines, which take 60 to 190 ms for the same work; it is held against waves on the same machine now.
  - **Built:** a draft is checked in what it can break, everything runs when it is ready; all open pull requests can be
    checked joined together; workers commit on branches of their own. [How](../../guides/working-with-agents.md#side-by-side).
- **2026-12-31. The Studio stands** ([`td-studio`](packets/td-studio.md)): a level is drawn, played by machines, won by
  its maker and written into the game on one page. It goes into `main` before `td-numbers` and `td-screens`, which are
  still being mended after their reviews; it touches nothing that phones load. Merged by the master: the owner, before
  going to bed, "ok bạn tự merge khi hoàn thành nhé, tôi đi ngủ đây, mai tôi xem kết quả" (merge by yourself when it is
  complete; I am going to sleep, I will look at the result tomorrow).
- **2026-12-31. Damage is seen and counted** ([`td-numbers`](packets/td-numbers.md)). A new version of the rules, 4:
  games under way are dropped with the usual line, though they would play on the same; no player is on them but the
  owner. Merged by the master under the same word as the Studio.
- **2026-12-31. One goes in, chooses an island, learns, and is told how it ended** ([`td-screens`](packets/td-screens.md)):
  title, islands, coming wave, result with the charts of `td-numbers`, lesson. The save is of version 3; older ones are
  read. Merged by the master under the same word as the Studio.
- **2026-12-31. The second island, "Hồ giữa làng",** by the master, so that the owner has more than one level to play at
  the stop. The land is the trial's, the waves are new: runners first, giants from wave 4, shells from wave 5. Three sets
  of waves were played by the machines; taken is the one where bows alone never win and every kind of tower is missed.
  Strength 82: ordinary 93 of 100, good 100, weak 94 at "Dễ"; six minutes. No person has won it yet.
- **2026-12-31. The levels after the first left the first script.** With the night and level 3 it would have come to 221
  of 220 kB, and each level costs half a kB with fourteen still to come. What it takes to wait for them costs as much as
  one level, so it pays from the third on.
- **2026-12-31. The night is a rule, and level 3 is in the game** ([`td-light`](packets/td-light.md)): an enemy in the
  dark takes 70% of a hit, lamps are towers, "Ngã ba đêm" is the first level where that decides. All three levels of the
  stop are there; what is still missing before it is the owner on a phone. Rules version 5. Script before the first
  picture 219.4 of 220 kB: the next packet that adds to it has to make room first.
- **2026-12-31. The owner has played the three islands:** "tôi choi thu r, trai nghiem tot, bat tay theo huong đó đi" (I
  have played it, the experience is good, set to work in that direction). With it Q-070 (damage numbers stay on) and
  Q-071 (music only for who wants it, ADR-0019) are settled as proposed. The word "Đèn" for two things was not spoken of
  and stays open. Stage 4 begins with two packets side by side: [`on-demand`](packets/on-demand.md) and
  [`td-bosses`](packets/td-bosses.md). Of five bosses two are built now, with the level that closes chapter 1; the
  others wait for the levels that need them `[A]`.
- **2026-12-31. The owner on lamps:** "à cơ chế đền tốt, tôi thấy nâng cấp đèn khá dễ" (the lamps work well; I find
  raising them rather easy). The rule stays. Dearer raises were tried on level 3 by the machines, 100 games each: at 30
  and 50 gold the ordinary bot wins 79, at 50 and 80 it wins 78, at 60 and 110 also 78; the weak one at "Dễ" 78, 76, 75;
  without lamps 65. So a raise can cost more without making the level harder, for bots at least, who may raise lamps
  less often than people. Proposed: 50 and 80, with `td-bosses` `[A]`.
- **2026-12-31. Raising a lamp stays at 30 and 50 for now.** The machines hardly ever raise one, so the trial of dearer
  raises said nothing; a trial that builds the wide light at once says that a raise is the worse buy already
  ([Q-072](../../questions.md#q-072-what-does-a-raised-lamp-give), open).
- **2026-12-31. `on-demand` is built** ([report](packets/on-demand.md#report)): a game may name files that are fetched
  only when wanted, and the music of Thủ Thành is the first. A first visit with the music off fetches 1,788 kB instead
  of 2,858 in Chromium. On the way: a new build under an old version could keep the old entry, so the worker fetches it
  anew and the games have new versions (Thủ Thành 0.5.0, Chạm Ghép 0.13.0, `hello` 0.5.0).
- **2026-12-31. Chapter 1 is whole:** `td-bosses` is built ([report](packets/td-bosses.md#report)). Level 4, "Vịnh móng
  ngựa", ends with Mẹ Nhầy, who calls five small ones at each quarter of her health; Đá Tảng is made and waits for his
  gorge. What a boss does is a record and one function, so the other three need no new rules of their own kind. Rules
  version 6, the game is 0.6.0: a game under way is dropped once, lamps won and settings stay. Next is `td-forms`, which
  has to make room in the first script before anything else; what a raised lamp should give (Q-072) waits for the owner.
- **2026-12-31. The owner played level 4** and answered the three things asked about it, how the boss feels, how hard
  the level is, and whether one sees her come on a phone: "3 điểm đều ổn nha" (all three points are fine). They ask
  where we are, whether the platform can grow now, and whether games can be developed, tested and tried on it by
  themselves.
- **2026-12-31. A game from outside, tried for that answer:** 13 lines of script in an empty folder, with the SDK packed
  by hand, no tool of ours. It passed conformance (38 checks, 22 s), stood on the shelf of the lab, was played, and its
  save was in the database; the hub was not changed. In the way: the lab counts games by `package.json` and the hub by
  `game.json`, so the lab failed until the folder had both; the SDK is not published, and needs `@toheplay/contract`
  beside it; no `pnpm new-game`, no guide, no quick look without Docker and a build; a release names each game by hand
  in `deploy/cluster/values.yaml`, `deploy/helm/toheplay/ci/values.yaml`, `apps/play/e2e/harness.ts` and
  `scripts/conformance.ts`. All of it belongs to `game-frame` (M8), which is not built. The game was removed again.
- **2026-12-31. The owner on what was in the way of new games:** "1. để sau, khi ổn thì hẳn làm format tạo game mới, 2.
  giả định toàn bộ làm chung repo nha, 3. deep dive cho tôi về việc này" (1. later: the form for making a new game comes
  when things are stable; 2. take it that everything is made in this one repository; 3. a deep dive on this). So
  `pnpm new-game` and its guide leave `game-frame` for later, and the SDK is not published. The third is two forms to
  play on: a Docker build like UAT, and a dev form, both for agents and for the owner.
- **2026-12-31. Both forms were tried and removed again** ([research](../../research/2026-12-31-two-forms-to-play-on.md)).
  The release's images stood in 15 s and kept accounts and saves through an update of 3 s; a changed game was seen after
  2 to 8 s with the save kept; an agent played Thủ Thành on both with Playwright's own commands and could hold time
  without any change to the game. Waits for the owner: Q-073 (which turns Q-003 round) and Q-074.
- **2027-01-01. The owner on the two forms:** "ok tốt, ở phần dev bạn hãy research và brainstorming giải pháp ổn và hiệu
  quả nhé, đay sẽ là flow mà bạn (Agent) sẽ sử dụng đẻ phát triển đó, có thể xong bạn sẽ đây rleen UAT cho tôi chơi, ổn
  chứ" (good; for the dev part, research and think up a solution that is sound and efficient, for it is the flow you,
  the agent, will develop with; when something is done you put it on UAT for me to play). Read as yes to both forms and
  to the phone by a real domain once `uat` stands: [ADR-0020](../../decisions/0020-uat-and-dev-on-this-machine.md),
  which turns Q-003 round for this machine.
- **2027-01-01. The dev form was tried a second time, as an agent's own loop**
  ([research](../../research/2027-01-01-the-agents-dev-loop.md)): built when asked for in a process that stays (0.1 to
  0.6 s instead of 1.8), ready after 5 s instead of 20, one call from a changed file to a picture in the middle of a
  wave in 6 s, time held between calls without losing any of the game's. Two packets:
  [`uat-stack`](packets/uat-stack.md) and [`dev-form`](packets/dev-form.md), side by side with `td-forms`.
- **2027-01-01. `uat` stands** (`uat-stack`, #82), on `main`, for the owner: brought up in 38 s, and an agent came in by
  an invite and opened all three games. The second reader had found six ways in which a failed update could lose the
  keys, leave nothing running or say something untrue; all were mended before the real one was made.
- **2027-01-01. The rules of the last forms are in** (`td-forms`, first half): nine records, four aims, options of a
  map, bots that choose, a lab that measures. No level opens them until they can be seen.
- **2027-01-01. The owner played on `uat`** and asked for: the name Hex Defense in every language, done with `dev-form`;
  islands that are not rough, a title that lives, soft ways between screens and a loading screen, which are the new
  packet [`td-soft`](packets/td-soft.md); a review of the picture beside all other work, now a rule of how we work; and
  the dev form improved further as agents use it ("về dev env bạn cứ cải tiến để có thể hỗ trợ Agent pháy triển hiệu quả
  nhé"). They accept Temporal and RabbitMQ where the server needs them (Q-075). Merging by the master and trying on `uat`
  afterwards stays the way: "tự merge xong thì báo tôi check trên UAT".
- **2027-01-01. An agent that had read only the guide** found a planted fault by playing and mended it in two minutes
  (`dev-form`). The nine things that held it up are mended before the merge.
- **2027-01-01. A new device got only one save in each pass.** An agent that played in the dev form read "the pull
  failed" in the console, and it was so in every browser: the hub's transactions left Dexie's own after the second
  `await`, so each write stood alone and the pass ended after the first game. The transactions are whole again, and a
  test with three games' saves on a new device holds it.
- **2027-01-01. `uat` is at #85,** and the master played there as an agent. The hub's first screen still said Thủ Thành:
  the name there is a picture (`logo`), and only a look at it told. It is drawn anew in the game's own letters by `node
  tools/logo.ts`. Its other two pictures show the game as it was on 28 December and are taken anew after `td-soft`
  (S11). The packet [`td-content`](packets/td-content.md) is written.
- **2027-01-01. The last forms are in the game**
  ([`td-forms`](packets/td-forms.md#as-built-the-second-half-2027-01-01)), with a fifth level that brings them, Đường
  tách đôi. Which level brings them was the master's choice after the lab (F7), `[A]`; the owner may change it. Its
  waves are its own from the sixth on, for with the trial's bows alone won nearly every game that all kinds won.
- **2027-01-01. One soft world** ([`td-soft`](packets/td-soft.md)): the islands are the lands themselves seen from afar,
  each at its own hour; the title goes through evening, night, morning and the year; mist covers what is built between
  two screens. The warmer evening and the amber of the lamps hold in play too. Joined with the last forms the first
  script is 209 of 220 kB. How long the mist covers all is not known on a phone: here, without a graphics card, up to
  0.75 s.
- **2027-01-01. `uat` is at #88,** with the soft world and the hub's three pictures of the game as it is now; the master
  walked through it there. An agent's pictures had shown mist that stood still: its held clock did not hold what the
  browser moves by itself. Both go together now (`apps/play/dev/player`). Three strengths (`td-content` A) begin, beside
  poison (B).
- **2027-01-01. Three strengths stand** (`td-content` A): chosen on the island's plate, found for each level by the lab,
  with a third lamp at "Khó". On the five levels the weak bot wins 85 to 94 of 100 at "Dễ", the ordinary one 15 to 21 at
  "Khó" and the good one 96 to 100. Cannons alone still win 40 on 2.3 at "Khó"; more health does not mend that.
- **2027-01-01. `uat` is at #89,** with the three strengths and the lamp for "Khó"; the master looked at the plate there.
- **2027-01-01. Poison is built** (`td-content` B), for no level yet: one enemy, through armour, one poison at a time, no
  runner. It comes to players with 2.2, which is being built with 2.1 and 2.4 (part C).
- **2027-01-01. The second chapter is whole** (`td-content` C): 2.1, 2.2 and 2.4 with Đá Tảng, eight levels in order. Each
  was also played by hand, which changed 2.1 and 2.4 more than the lab did. After the merge comes the *Stop*: the owner
  plays the first two chapters.
- **2027-01-01. The owner asked to reach `uat` from other machines by Tailscale.** By the machine's bare name it cannot
  work: each game needs a name of its own, and browsers ask for HTTPS off this machine. Proposed again is Q-074's
  option 2, a name under our domain; it waits for the owner's word and a key that may change DNS.
- **2027-01-01. `main` takes nothing that is not green.** Until now GitHub asked only for a pull request; a red one could
  be merged. With weaker agents to come the owner had the rule switched on: `ci-green` and `delivery-green`.
- **2027-01-01. The second chapter is on `main` and on `uat`** (#91). From here no new content until the base is ready for
  weaker agents and the owner has played the first two chapters.
- **2027-01-01. Strong agents build the base, weaker ones extend it** (owner; packet `easy-to-extend`). Two trials first: Haiku
  and Sonnet each made the same small game from one paragraph. Both finished; what stood in their way was ours.
- **2027-01-01. A new game is one command** (`pnpm new-game`): the template is a game that conformance checks, its shell and
  its colours are imports, and no file outside its folder names it by hand.
- **2027-01-01. An island, an enemy and a tower have a page to follow** ([`easy-to-extend`](packets/easy-to-extend.md)).
  Sonnet added an enemy for 63,000 tokens in 4 minutes and a tower for 81,000 in 10, both green at the first hand-over
  and inside their lane; neither is kept, for the stop holds. An island took it 126,000 and an hour, and three targets
  were still missed: that one is not cheap yet. What misled it is mended; whether it is enough, a next trial shows.
- **2027-01-01. A new miss of the balance is found by `pnpm check`,** no longer by CI alone. What is known and left stands
  beside the targets (`bots/targets.ts`), and only who answers for the balance writes there.
- **2027-01-01. All four things have been made by a weaker agent from one sentence:** a game, an enemy, a tower and now an
  island, the last for 109,000 tokens in 37 minutes. It was red at hand-over by one miss that was the lab's own rounding;
  with that mended the same files are green. None of the trials is kept: the stop for content holds until the owner has
  played.
- **2027-01-01. `uat` is at #95.** The master opened it there and let three last waves run for some seconds; no
  level was played through.
- **2027-01-02. v1 is gone from the cluster,** at the owner's word: the application, the namespace, the database and its role.
  The owner kept one dump. What is left of the runbook is marked there.
- **2027-01-02. `uat` goes on the internet at the main domain** ([ADR-0021](../../decisions/0021-uat-at-the-main-domain.md),
  packet [`uat-public`](packets/uat-public.md)), with prod's Google client and Infisical's prod. Built, and tried under a
  project of its own; it opens when the owner has given the keys and the DNS records.
- **2027-01-02. Nothing is public, and a friend comes in by a link** (owner;
  [ADR-0022](../../decisions/0022-a-door-for-who-is-invited.md)). Pages for everyone were drawn and turned down the same day.
  Signed out one sees the name and a button; a player the owner allows makes invites in the hub; a link to a game ends in it.
- **2027-01-02. English first** (owner; [ADR-0023](../../decisions/0023-english-first-vietnamese-in-the-game.md)): the hub and
  the site in English, every game with a switch to Vietnamese. Chạm Ghép's name as a picture now says Tap Merge.
- **2027-01-02. Tap Merge has a main menu and holds the whole screen** (0.15.0), and the hub shows nothing of its own while such a
  game opens. Every game's name is English in both languages; `pnpm new-game` takes one `--name`.
- **2027-01-02. An invite from inside a game** (owner; [ADR-0024](../../decisions/0024-an-invite-from-inside-a-game.md)): Tap Merge,
  Hex Defense and the shell of `game-ui` ask, the hub shows its sheet over the paused game.
- **2027-01-02. One invite for several people** (owner; [ADR-0025](../../decisions/0025-an-invite-for-more-than-one.md)): who makes the
  link says how many new people it lets in, 1 to 20.
