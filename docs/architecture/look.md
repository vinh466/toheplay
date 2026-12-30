---
id: ARCH-look
title: "The look: voice, themes and the Play screens"
status: accepted
date: 2026-12-28
sources:
  - docs/plans/p3-mvp/packets/spec-play-look.md
  - docs/architecture/play.md
  - docs/product/requirements/play.md
  - docs/decisions/0013-theme-settings-orientation.md
  - docs/questions.md
---

# The look: voice, themes and the Play screens

The spec for REQ-PLAY-009 (themes and contrast) and REQ-PLAY-010 (Vietnamese copy), and the look side of REQ-PLAY-002
(the shelf), REQ-PLAY-003 (one way back) and REQ-PLAY-007 (the install how-to). Packet `play-look` builds it;
packet `spec-play-look` wrote it. Every point is the master's `[A]` unless a source says otherwise.

The look is the owner's choice of 2026-12-28, "Stage" and "Cinema" read as one
([Q-031](../questions.md#q-031-which-look-does-the-hub-take)): **the hub is the dark room, the games are the show.** The hub brings no
colour, no picture and no ornament; the games' own pictures and lettering are all the colour there is. It replaces the look of
2026-12-19 (paper, ink borders, hard shadows), which came from v1. The voice (§1) stays. A game's look is its own
(REQ-GAMES-020): nothing below binds a game but the contrast and the touch sizes.

## 1. Voice

Who it talks to: **a player, 16 or older, invited by a friend**, who has used web apps before (the vision's player).
One register only; the family register is not in P3.

| Do | Don't |
| --- | --- |
| Short sentences a friend would say out loud: "Chơi một ván rồi tính." | "Chào mừng bạn đến với…", "Sẵn sàng chơi?" |
| Active voice: "Thả khối xuống cột." | Passive carried over from English: "Tiến độ được lưu…" |
| Drop "bạn" when the subject is clear: "Gõ mã mời." | "bạn" in every sentence |
| Everyday words: "mất mạng", "chưa mở được", "hiện" | System words: "ngoại tuyến", "phản hồi", "hiển thị", "thành công" |
| Say what happened and what to do next | How it works inside: "máy chủ", "hợp đồng", "đồng bộ hoá dữ liệu", SHA, "AI" |
| One idea per sentence, a full stop | "·" joining a sentence's parts; a long dash in every line |
| Sentence case | Title Case |

- **No pressure.** No streak that punishes, no countdown to come back, no guilt. Praise the play, never the time.
- **Names stay names:** *Google*, *Safari*, *Zalo*, a game's title from its manifest.
- **"·" belongs to data** (`Ghép Khối · 1 240`), never inside a sentence.
- **Numbers:** a space groups thousands (`12 480`), as Vietnamese readers expect `[A]`; scores and times use tabular
  figures.

## 2. Tokens: `packages/ui`

`@toheplay/ui` holds the look of the hub and the site: `tokens.css` (custom properties), `base.css` (type, focus, buttons,
inputs), `fonts.css` with the font files, and `contrast.ts` with its test. A game may take the font; its colours are its own
(Chạm Ghép keeps the earlier ones in `client/look.css`).

| Token | Role | Light | Dark |
| --- | --- | --- | --- |
| `--tohe-page` | page background | `#ffffff` | `#0a0c0f` |
| `--tohe-surface` | an input, a sheet | `#ffffff` | `#15181d` |
| `--tohe-soft` | quiet buttons, quiet boxes, a tile without a picture | `#eceef1` | `#21262d` |
| `--tohe-line` | dividers | `#dfe2e7` | `#2a3038` |
| `--tohe-line-ink` | an input's border | `#747b88` | `#8b93a1` |
| `--tohe-ink` | text | `#0e1116` | `#f5f7f9` |
| `--tohe-ink-soft` | secondary text | `#59606c` | `#a7afbb` |
| `--tohe-accent` | quiet buttons' text and links: ink | `#0e1116` | `#f5f7f9` |
| `--tohe-brand` | the one action to take: ink | `#0e1116` | `#f5f7f9` |
| `--tohe-brand-strong` | that action, pressed | `#2b313b` | `#cfd5dd` |
| `--tohe-on-brand` | text on it | `#ffffff` | `#0a0c0f` |
| `--tohe-danger` | errors, deleting | `#b91c1c` | `#fca5a5` |
| `--tohe-notice` | a status pill | `#0e1116` | `#f5f7f9` |
| `--tohe-notice-ink` | text on it | `#ffffff` | `#0a0c0f` |
| `--tohe-focus` | the focus ring | `#0e1116` | `#f5f7f9` |
| `--tohe-scrim` | behind a sheet | `rgb(10 12 15 / 0.5)` | `rgb(0 0 0 / 0.6)` |

**The stage** has one set for both themes: `--tohe-stage` `#0a0c0f`, `--tohe-on-stage` `#ffffff`, the header's button
`--tohe-stage-button`, and two gradients that darken a picture: `--tohe-stage-top` behind the header and `--tohe-stage-foot` behind the
words. Words never stand on less than 60% dark, so white text keeps 4.5:1 even over a white picture; `look.spec.ts`
puts a white picture there and measures it in the browser.

**Contrast targets** (WCAG 2.2 AA): text 4.5:1, large text (24 px, or 18.66 px bold) and UI parts 3:1. `contrast.ts`
lists every pair the screens use, and its test fails below the target. The pairs and their ratios today:

| Pair | Target | Light | Dark |
| --- | --- | --- | --- |
| ink on page | 4.5 | 18.91 | 18.23 |
| ink on surface | 4.5 | 18.91 | 16.57 |
| ink-soft on page | 4.5 | 6.34 | 8.85 |
| ink-soft on surface | 4.5 | 6.34 | 8.04 |
| ink-soft on soft | 4.5 | 5.45 | 6.88 |
| ink on soft | 4.5 | 16.27 | 14.17 |
| accent on soft | 4.5 | 16.27 | 14.17 |
| accent on page | 4.5 | 18.91 | 18.23 |
| accent on surface | 4.5 | 18.91 | 16.57 |
| on-brand on brand | 4.5 | 18.91 | 18.23 |
| on-brand on brand-strong | 4.5 | 13.08 | 13.26 |
| danger on surface | 4.5 | 6.47 | 9.37 |
| danger on soft | 4.5 | 5.57 | 8.02 |
| danger on page | 4.5 | 6.47 | 10.32 |
| notice-ink on notice | 4.5 | 18.91 | 18.23 |
| brand on page | 3 | 18.91 | 18.23 |
| focus on page | 3 | 18.91 | 18.23 |
| line-ink on surface | 3 | 4.26 | 5.75 |
| line-ink on page | 3 | 4.26 | 6.33 |

## 3. Themes

- **Follow the device**, no picker (REQ-PLAY-009): light values on `:root`, dark ones under
  `@media (prefers-color-scheme: dark)`, and `color-scheme: light dark`. No script, no cookie, no flash.
- Two `<meta name="theme-color">` tags with `media="(prefers-color-scheme: …)"`, from `page` light and dark. The web
  app manifest takes the light `page` as `theme_color` and `background_color` (one value only).
- Dark is near-black, never pure black.
- A game receives the hub's theme in `init` and each change in `settings`
  ([ADR-0013](../decisions/0013-theme-settings-orientation.md)). It sets `data-theme` on its root
  (`@toheplay/game-ui` `applyTheme`), which wins over the device in `tokens.css`.

## 4. Type, shape, motion

- **Be Vietnam Pro**, self-hosted (SIL OFL 1.1, the licence file beside the fonts): weights 400 and 700, Latin and
  Vietnamese subsets, `font-display: swap`; about 67 KB, precached by the service worker. Fallback `system-ui`.
- Body 17 px, line height 1.5; headings 700, sentence case; one heading per screen.
- **Focus:** a 3 px `focus` outline with a 2 px offset on every control (`:focus-visible`). The offset leaves a strip of
  page colour, so the ring shows even around a filled button of the same ink; on the stage it is white.
- **Depth** comes from the pictures. Radius 18 px for tiles, sheets and boxes, 12 px for inputs; buttons are pills.
- **Forbidden** in the hub and the site: a colour, a gradient or a corner written outside the tokens; any shadow; any blur; a border
  around a card or a button; an emoji or an icon as decoration; a second accent. `apps/play/test/look.test.ts` fails the first
  three groups it can read from the code; review keeps the rest.
- **Touch:** every target at least 44 × 44 px, with a visible text label (icons only beside a label).
- **Motion is feedback only:** a pressed button shrinks by 3%, a pressed tile by 2%; nothing animates on entry.
  `prefers-reduced-motion: reduce` turns all of it off.
- **Safe areas:** the top bar and page padding add `env(safe-area-inset-*)` (the page already sets
  `viewport-fit=cover`).

## 5. The screens

The copy below is final for the play-look packet, every screen included; a string not listed stays as it is and
already passes §1. "‹ Trò chơi" is the one label for going back to the shelf, everywhere.

### The shelf, `/play/`

- **The header** lies over the stage: "Tò He" as the screen's heading, small, and at the end a link to `/play/me` with the username.
- **The stage** is the last game played on this device (the newest save), at least 78% of the screen's height and at most 46 rem. Its
  `poster` fills it on a phone, its `cover` on a wide or sideways screen; each stands in for the other. Over the picture's
  dark foot: the game's `logo`, or its title in the hub's font; "Chơi hôm nay", "Chơi hôm qua" or "Chơi {n} ngày trước"; and one
  white button, **Chơi tiếp**.
- **For someone new** the stage holds the first game with a poster, with its `hook` and **Chơi**.
- **The install card** (§6), when it applies, is under the stage; its buttons are quiet.
- **"Trò khác":** the other games as square tiles, the last played first, the title under each. A tile is the middle of the poster;
  without a picture it is the title's first letter on `soft`. Two in a row on a phone, three from seven tiles on, more on a
  wide window. The whole tile is the link, named "Chơi {title}".
- A picture comes from the game's own origin. When it does not load (offline), the stage stays dark with the title in letters, and a
  tile shows its letter.
- With no game: "Chưa có trò nào."
- **Loading:** the game list is built in; the stage's place is kept, dark, until the device has read its saves, so nothing
  below it jumps. The order then stands still until the player leaves the page and comes back. Only on a device where nothing was
  played does it follow the saves as they arrive from the server; a pulled save keeps the time it was made. The whole hub waits for the profile from the device (`routes/layout.tsx`): after 300 ms, "Đang tải…".
- **Not built yet** (packet `shelf-continue`): kinds of game and filters from 12 games, a search from 20, pictures kept by the hub.

### The game, `/play/<id>`

- A top bar 48 px high: a back button **"‹ Trò chơi"**, a router link to `/play/`, then the game's title, then the
  sound switch, **"Tắt tiếng"** or **"Bật tiếng"** (ADR-0013, the master's `[A]`). The back button is the one way
  back (REQ-PLAY-003). No confirmation: the game saves on the device as it plays (REQ-PLAY-004).
- The bar is not fixed: it is the first row of the full-height column, and the frame fills the rest. The title is one
  line, at most the bar's width less the button; a longer title wraps to a second line and the bar grows.
- **A game may hold the whole screen** (ADR-0018). Then the bar is there only while the hub itself speaks: until the
  game is ready, in the messages below, and over a game that does not answer "back", where it slides in within 200 ms, or
  is there at once with reduced motion. The game itself then offers leaving and sound, in its own look.
- While the frame starts: "Đang mở…" after 300 ms, centred.
- Messages (centred over the frame, with **Thử lại** where it helps):

| State | Copy |
| --- | --- |
| Another tab has the game | "Trò này đang mở ở thẻ khác." |
| The game stopped | "Trò chơi đã dừng." + Thử lại |
| First open, offline | "Trò này cần mạng để mở lần đầu." + Thử lại |
| It did not start (`handshake-failed`, online) | "Chưa mở được trò này." + Thử lại |
| It crashed (`failed`) | "Trò này vừa gặp lỗi." + Thử lại |
| Restarted on a newer save (`playing` with `restarted`) | "Đã lấy bản lưu mới nhất." as a `notice` pill at the top centre of the frame, gone after 4 s |
| Held the wrong way (ADR-0013) | "Xoay dọc máy để chơi." or "Xoay ngang máy để chơi.", the game paused |

### Entering, `/play/join` and `/play/auth`

| Today (`routes/join.tsx`) | Final |
| --- | --- |
| "Về danh sách trò chơi" | "‹ Trò chơi" |
| "Máy này đang dùng hồ sơ “{name}”. Đăng nhập tài khoản khác thì hồ sơ này rời máy; muốn quay lại, đăng nhập lại bằng tài khoản của nó. {n} bản lưu chưa đồng bộ sẽ được cất riêng trên máy này." | "Máy này đang giữ hồ sơ “{name}”. Đăng nhập tài khoản khác thì hồ sơ này rời máy. Muốn quay lại, đăng nhập lại bằng tài khoản đó. {n} bản lưu chưa gửi lên sẽ nằm riêng trên máy này." |
| "Tên của bạn" (the username field) | "Tên" |

### The profile, `/play/me`

| Today (`routes/me.tsx`) | Final |
| --- | --- |
| "Hình đại diện: {avatar}" | Left out until the avatar art exists, then a picture `[A]` |
| "Máy này sẽ không còn giữ hồ sơ của bạn. Đăng nhập lại bằng tài khoản Google để quay lại." | "Máy này sẽ thôi giữ hồ sơ. Muốn quay lại, đăng nhập lại bằng Google." |
| "{n} bản lưu chưa đồng bộ sẽ được cất riêng trên máy này." | "{n} bản lưu chưa gửi lên sẽ nằm riêng trên máy này." |
| "Gõ tên của bạn để xoá hồ sơ và mọi bản lưu" | "Gõ tên để xoá hồ sơ và mọi bản lưu" |
| "Về danh sách trò chơi" | "‹ Trò chơi" |

### Not found

"Không có trang này." and a button **"‹ Trò chơi"** to `/play/` (today "Về trang chủ" to `/`).

### The entry page, `/`

Same tokens, fonts and themes as the hub (it has no dark theme today). Copy stays; the button **"Vào chơi"** uses
brand.

## 6. Installing (REQ-PLAY-007)

The install card sits on the shelf, under the stage. Which one shows is decided once, on load, in this order:

1. **Installed already** (`matchMedia('(display-mode: standalone)').matches`, or `navigator.standalone === true`), or
   the player closed the card on this device (`localStorage` key `toheplay.install.closed` is `1`): nothing.
2. **An in-app browser** (the user agent contains `Zalo`, `FBAN`, `FBAV`, `Instagram` or `Line/`): the in-app card.
3. **A `beforeinstallprompt` event arrived** (Chrome, Edge, Samsung Internet; it may come after load, and the card
   appears then): the install card.
4. **Safari on iPhone or iPad** (`iPhone` or `iPad` in the user agent, or a Mac user agent with touch, and not
   `CriOS`, `FxiOS` or `EdgiOS`): the iPhone card.
5. Anything else: nothing.

| Card | Title | Line | Buttons |
| --- | --- | --- | --- |
| Install | "Cài Tò He" | "Mở thẳng từ màn hình chính, như một app." | **Cài về máy** (calls `prompt()`; the card goes when the choice is made) and **Để sau** |
| iPhone | "Cài Tò He" | "Mở thẳng từ màn hình chính, như một app." | **Xem cách cài** (opens the steps) and **Để sau** |
| In-app | "Mở bằng trình duyệt" | "Bấm ⋯ ở góc trên, chọn mở bằng trình duyệt. Hoặc chép link rồi dán vào Chrome hay Safari." | **Chép link** (then "Đã chép" for 2 s) |

**Để sau** sets the key and hides the card. The in-app card has no close: it goes when the page opens in a browser.

The in-app card also shows on `/play/join`, above the sign-in, by the same rule (rows 1 and 2): a player who opens
an invite inside Zalo or Facebook must reach a browser before signing in with Google
([Q-030](../questions.md#q-030-show-the-open-in-a-browser-card-on-the-entry-screen-too)). There, **Chép link**
copies `/play/join` with the invite the page was opened with (`#invite=<code>`), since the page took it out of the
address as it started.

The iPhone steps open in a sheet (a `<dialog>` from the bottom, over `scrim`), v1's steps, which v1's players used.
Safari's own labels are quoted as Safari writes them:

1. "Bấm nút “Chia sẻ” của Safari: ô vuông có mũi tên chỉ lên, ở thanh dưới hoặc thanh trên tuỳ máy. Chưa thấy thì bấm
   ⋯ trước."
2. "Chọn “Thêm vào Màn hình chính”. Kéo danh sách xuống nếu chưa thấy."
3. "Bật “Mở dưới dạng ứng dụng web”, rồi bấm “Thêm”."

Under the steps: "App trên màn hình chính không thấy những gì đã chơi bên Safari. Mở app rồi đăng nhập Google một lần
nữa." Then **Đã hiểu**, which closes the sheet and sets the key.

## 7. Checklist (every pull request that changes a screen)

1. Every pair of text and background is in `contrast.ts`, and its test passes.
2. Works in light and dark, at 360 px wide, on a tablet, on a computer, and on a phone held sideways.
3. Targets at least 44 px, each with a visible label; focus visible on every control.
4. One `h1` per screen; one filled button per screen, the action to take. Nothing on the forbidden list (§4).
5. Pictures of the changed screens (`pnpm lab shots`) were looked at, light and dark.
6. Copy passes §1. Nothing internal reaches a player.
7. No text cut in the middle of a word; long titles wrap.
8. Read it out loud in Vietnamese: would a friend say it like that?

## 8. Tests

- `packages/ui`: the contrast test over `contrast.ts`, both themes, and the stage over a white picture.
- `apps/play` unit: the install card's choice of row from the browser it is given; the notice clears.
- `apps/play` unit: the order of the shelf and the line about the last play (`shelf.test.ts`); the standard (`look.test.ts`).
- E2E (`pnpm e2e`): each game on the shelf has a link **Chơi**; the back button returns to `/play/`; the pages
  render in light and dark (`colorScheme`) and every piece of text meets its target against the colour behind it
  (`apps/play/e2e/look.spec.ts`, with `contrastRatio` from `packages/ui`: axe's `color-contrast` rule would be a new
  dependency, a T3 change under ADR-0006).
- Strings that change also change where tests assert them today: `apps/play/e2e/play.spec.ts` (the restarted notice,
  the links back) and `docs/architecture/play.md` (the restarted notice).

## 9. The owner's questions

Q-030 (the in-app card on `/play/join`) was resolved by the owner on 2026-12-19, as proposed, with ADR-0013 and the
sound switch. Both earlier ones were resolved by the owner on 2026-12-19, as proposed: [Q-027](../questions.md#q-027-covers-and-hooks-on-the-shelfs-cards)
(`cover` and `hook`, built in `contract-theme-settings`) and
[Q-028](../questions.md#q-028-the-interface-font) (Be Vietnam Pro).
