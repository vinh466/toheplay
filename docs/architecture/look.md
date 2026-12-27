---
id: ARCH-look
title: "The look: voice, themes and the Play screens"
status: accepted
date: 2026-12-19
sources:
  - docs/plans/p3-mvp/packets/spec-play-look.md
  - docs/architecture/play.md
  - docs/product/requirements/play.md
  - docs/decisions/0013-theme-settings-orientation.md
---

# The look: voice, themes and the Play screens

The spec for REQ-PLAY-009 (themes and contrast) and REQ-PLAY-010 (Vietnamese copy), and the look side of REQ-PLAY-002
(the shelf's cards), REQ-PLAY-003 (one way back) and REQ-PLAY-007 (the install how-to). Packet `play-look` builds it;
packet `spec-play-look` wrote it. Every point is the master's `[A]` unless a source says otherwise.

Prior art: v1's voice and look guide (its `docs/conventions/voice-and-look.md`), v1-ADR-0049 ("a crafted toy"),
v1-ADR-0057 ("a game shelf for 16+") and v1-ADR-0013 (themes), read on 2026-12-19 in v1's repository; they are not in
`archive/v1/` (Q-029). P3 keeps v1's voice and
palette, which players already saw, and drops what P3 does not ship: the tabs, the family register, rooms, sharing,
leaderboards, the theme picker.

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

A new package `@toheplay/ui` holds the shared look: `tokens.css` (custom properties), `fonts.css` with the font files,
and `contrast.ts` with its test. The hub and the site import the CSS; games may (packet `game-ui`). Values are v1's,
whose contrast is computed below, except `brand` in dark.

| Token | Role | Light | Dark |
| --- | --- | --- | --- |
| `--tohe-page` | page background | `#f6efe3` | `#171310` |
| `--tohe-surface` | a card, an input, a sheet | `#fffdf8` | `#221c18` |
| `--tohe-soft` | secondary buttons, quiet boxes | `#f1e3ce` | `#332820` |
| `--tohe-line` | dividers | `#e4d5c3` | `#3a2e26` |
| `--tohe-line-ink` | the 1.5 px border of a card or a button | `#201a16` | `#e9d9c6` |
| `--tohe-ink` | text | `#201a16` | `#f7ebdd` |
| `--tohe-ink-soft` | secondary text | `#6b5a4e` | `#cdb6a1` |
| `--tohe-accent` | secondary controls' text and icons | `#7a4a2e` | `#f0b38f` |
| `--tohe-brand` | the one action to take (gấc red) | `#c8402a` | `#c8402a` (v1: `#e26045`) |
| `--tohe-brand-strong` | that action, pressed | `#a62f1f` | `#a62f1f` |
| `--tohe-on-brand` | text on brand | `#ffffff` | `#ffffff` |
| `--tohe-danger` | errors, deleting | `#b91c1c` | `#fca5a5` |
| `--tohe-notice` / `--tohe-notice-ink` | a status pill | `#fef3c7` / `#78350f` | `#3a2e12` / `#fcd34d` |
| `--tohe-focus` | the focus ring | `#c8402a` | `#f08a6a` |
| `--tohe-scrim` | behind a sheet | `rgb(32 26 22 / 0.45)` | `rgb(0 0 0 / 0.6)` |

**Contrast targets** (WCAG 2.2 AA): text 4.5:1, large text (24 px, or 18.66 px bold) and UI parts 3:1. `contrast.ts`
lists every pair the screens use, and its test fails below the target. The pairs and their ratios today:

| Pair | Target | Light | Dark |
| --- | --- | --- | --- |
| ink on page, on surface | 4.5 | 15.05, 16.92 | 15.73, 14.34 |
| ink-soft on page, on surface | 4.5 | 5.75, 6.46 | 9.50, 8.66 |
| ink-soft on soft | 4.5 | 5.20 | 7.37 |
| notice-ink on page, on surface, on soft (stars) | 3 | 7.94, 8.92, 7.18 | 12.81, 11.68, 9.94 |
| accent on soft | 4.5 | 5.84 | 7.88 |
| on-brand on brand | 4.5 | 4.97 | 4.97 (v1's dark brand gave 3.50: fails) |
| danger on surface | 4.5 | 6.36 | 8.87 |
| notice-ink on notice | 4.5 | 8.15 | 9.22 |
| brand against page (a button's edge) | 3 | 4.35 | 3.71 |
| focus against page | 3 | 4.35 | 7.52 |
| line-ink against surface | 3 | 16.92 | 12.19 |

`ink-faint` and `highlight` from v1 are not carried: they failed text contrast and P3 has no use for them.

## 3. Themes

- **Follow the device**, no picker (REQ-PLAY-009): light values on `:root`, dark ones under
  `@media (prefers-color-scheme: dark)`, and `color-scheme: light dark`. No script, no cookie, no flash.
- Two `<meta name="theme-color">` tags with `media="(prefers-color-scheme: …)"`, from `page` light and dark. The web
  app manifest takes the light `page` as `theme_color` and `background_color` (one value only).
- Dark is warm charcoal, never pure black.
- A game receives the hub's theme in `init` and each change in `settings`
  ([ADR-0013](../decisions/0013-theme-settings-orientation.md)). It sets `data-theme` on its root
  (`@toheplay/game-ui` `applyTheme`), which wins over the device in `tokens.css`.

## 4. Type, shape, motion

- **Be Vietnam Pro**, self-hosted (SIL OFL 1.1, the licence file beside the fonts): weights 400 and 700, Latin and
  Vietnamese subsets, `font-display: swap`; about 67 KB, precached by the service worker. Fallback `system-ui`.
- Body 17 px, line height 1.5; headings 700, sentence case; one heading per screen.
- **Focus:** a 3 px `focus` outline with a 2 px offset on every control (`:focus-visible`). The offset leaves a strip of
  page colour, so the ring shows even around a brand button of the same red.
- **Depth is a sticker**: cards and primary buttons have a 1.5 px `line-ink` border and a hard 3 px offset shadow
  in `line-ink`; no gradients, glow or blur. Radius 12 px for cards, 10 px for buttons.
- **Touch:** every target at least 44 × 44 px, with a visible text label (icons only beside a label).
- **Motion is feedback only:** a pressed button moves down 2 px and loses its shadow; nothing animates on entry.
  `prefers-reduced-motion: reduce` turns all of it off.
- **Safe areas:** the top bar and page padding add `env(safe-area-inset-*)` (the page already sets
  `viewport-fit=cover`).

## 5. The screens

The copy below is final for the play-look packet, every screen included; a string not listed stays as it is and
already passes §1. "‹ Trò chơi" is the one label for going back to the shelf, everywhere.

### The shelf, `/play/`

- A header: the wordmark "Tò He" as the screen's heading (text, Be Vietnam Pro 700 at 24 px, brand colour: large
  text, so 3:1 applies, and it has 4.35:1 light and 3.71:1 dark; a drawn wordmark is later), and at the end a link to
  `/play/me` showing the username. The shelf no longer links to `/`.
- The install card (§6), when it applies.
- The games as a grid: `grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr))`, gap 1 rem, max width 75 rem
  (one column under about 22 rem, two on most phones, more as it widens).
- **A card** is one game: a colour band 16:9 at the top, the title (`game.title.vi`), and a full-width **Chơi** button
  in brand. The band's colour is one of four tints, the same in both themes like a printed cover, in this order:
  clay `#f3c9b8`, turmeric `#f5dba0`, leaf `#cfe0cf`, indigo `#c9d8ea`; the index is the sum of the UTF-16 code units
  of the game id, modulo 4. The band shows the title's first character, upper case, 4 rem, 700, centred, in `#201a16`
  (11.35 to 12.72:1 on the four) `[A]`. The card's
  ink border separates it from the page. A game with a `cover` (ADR-0013) shows it in the band, from its own origin;
  the band's letter stays when it has none or it does not load. A game's `hook` is one line under the title, in
  `ink-soft`.
- The install card's buttons are quiet: on the shelf, brand is for **Chơi** (§7, item 4).
- With no game: "Chưa có trò nào."
- **Loading:** the game list is built in, so it never waits; the whole hub waits for the profile from the device
  (`routes/layout.tsx`). After 300 ms of that wait, it shows "Đang tải…" centred, instead of a blank page.

### The game, `/play/<id>`

- A top bar 48 px high: a back button **"‹ Trò chơi"**, a router link to `/play/`, then the game's title, then the
  sound switch, **"Tắt tiếng"** or **"Bật tiếng"** (ADR-0013, the master's `[A]`). The back button is the one way
  back (REQ-PLAY-003). No confirmation: the game saves on the device as it plays (REQ-PLAY-004).
- The bar is not fixed: it is the first row of the full-height column, and the frame fills the rest. The title is one
  line, at most the bar's width less the button; a longer title wraps to a second line and the bar grows.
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

The install card sits on the shelf, under the header. Which one shows is decided once, on load, in this order:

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
4. One heading per screen; brand only on the action to take: one per screen, or one per card on the shelf (**Chơi**).
5. Copy passes §1. Nothing internal reaches a player.
6. No text cut in the middle of a word; long titles wrap.
7. Read it out loud in Vietnamese: would a friend say it like that?

## 8. Tests

- `packages/ui`: the contrast test over `contrast.ts`, both themes.
- `apps/play` unit: the install card's choice of row from the browser it is given; the notice clears.
- E2E (`pnpm e2e`): each game on the shelf has a card with **Chơi**; the back button returns to `/play/`; the pages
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
