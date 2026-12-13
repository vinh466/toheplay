---
id: ADR-0009
title: A private app for friends: invite codes, one username per person, optional passkeys
status: accepted
date: 2026-12-13
deciders: owner
supersedes: ADR-0002 in part (the indexed Discover zone); ADR-0004 in part (guardrail 2's "no account discovery", guardrail 4's order of email, OAuth and TOTP, and the module's scope list); ADR-0007 in part (the player's loop, principle 1, who it is for); the identity model of docs/architecture/identity.md (K7)
sources:
  - docs/questions.md
  - docs/architecture/identity.md
  - docs/decisions/0002-architecture-backbone.md
  - docs/decisions/0004-identity-own-module.md
  - docs/decisions/0007-product-vision.md
  - docs/plans/m0-walking-skeleton/log.md
---

# ADR-0009: A private app for friends: invite codes, one username per person, optional passkeys

## Context

- The owner, 2026-12-13, in chat, word for word, each with an English gloss:
  - "vì lubu luật dự liệu nên tôi quyết định ko làm public page nữa, chỉ được mời và biết đên trang mới chơi th"
    (because of the data law, I decided not to make public pages any more; only people who are invited and know the
    page can play);
  - "mời mã ở API" (invite codes, at the API);
  - "với nhu cầu mới là app private nội bộ chia sẻ bạn bè thôi, nên thiết kế lại auth flow cho gọn và bỏ bớt các dư
    thừa, username là tiếu thiểu bắt buộc với mọi thiết bị vào, có thể link với account sau, hay sign in với account
    để dùng với profile. giờ 1 account chỉ 1 proect username, username là identity duy nhất" (with the new need, a
    private app shared only among friends, redesign the auth flow to be lean and drop what is redundant; a username is
    the minimum, required on every device that comes in; it can be linked to an account later, or one signs in with an
    account to use the profile; now one account has only one profile and username, and the username is the only
    identity);
  - on the master's proposal (passkeys as the account; the username rules; owner-only, single-use, 7-day invite codes;
    a privacy notice): "ok chốt , sửa sạch tài liệu, thiết kế kế hoạch, theo các giả định ổn định tiến hành triển đi"
    (ok, settled; clean up the docs, design the plan, go ahead on the stable assumptions).
- [ADR-0002](0002-architecture-backbone.md) makes `/` a Discover zone, "static, indexed", and K6 built one public game
  page with SEO metadata and JSON-LD.
- The identity spec (K7, accepted 2026-12-07) carried v1's model: up to 5 device profiles per device; accounts that
  own up to 5 profiles; moving and merging profiles; transfer codes; email codes, passwords, OAuth; profile and manage
  PINs; child profiles and an age gate; the rule that the API never reveals whether an account exists. K8 built its
  M0 part: devices, device profiles, a per-IP limit on device creation.
- What is stored today (inventory of the code on `main` at `e9b200f`, 2026-12-13): the client IP in plain text, as a
  rate-limiter key, for about an hour (`apps/api/src/platform/client-ip.ts`, `ipKey`); profile names a player types;
  save data. No request log, no user agent.
- [ADR-0004](0004-identity-own-module.md) chose our own `identity` module on widely used libraries; it lists
  `@simplewebauthn/server` for passkeys.

## Options

1. **Keep the K7 model and add an invite gate** (Q-004 option 2). Every flow of K7 stays to build, test and explain.
2. **A smaller model for a private group of friends** (chosen): one username per person, invite codes to enter,
   passkeys as an optional account.
3. **Accounts through the owner's own identity provider** (OIDC). Saves building passkey support, but ties Tò He to
   another product's availability and roadmap. Not chosen now; possible later through a new ADR.

## Decision

Option 2. The owner decided the model, and accepted the master's proposals for its details with "ok chốt", all on
2026-12-13. Points the master added later, not put to the owner, are marked `[A]`.

1. **A closed app.** No public page, no SEO.
   - Every response carries `X-Robots-Tag: noindex`, and `robots.txt` disallows everything `[A]`.
   - No game pages for search, no JSON-LD, no Open Graph.
   - `/` becomes the entry page for invited players.
   - A short privacy notice that lists what is stored comes last, before the first invite. The owner, 2026-12-13:
     "gỡ bỏ  privacy notice ,.. hiện tại, chugns ta sẽ làm nó cuối cùng để tránh phân tâm, chỉ note ở docs thôi"
     (remove the privacy notice for now; we will do it last, to avoid distraction; only note it in the docs). The
     notice will claim only what the code and the delivery prove.
2. **One person, one profile, one username.**
   - The username is the person's only identity. It is required on every device that plays.
   - 3 to 20 characters from `a-z`, `0-9`, `_` and `.`, stored in lower case, unique. It cannot be renamed at MVP.
   - The internal key stays a UUID, so saves and events keep their keys.
3. **A device holds exactly one profile at a time.** A device with no profile sees the entry flow, which needs the
   network once. After that the hub plays and saves offline, as before. One profile may be on several devices.
4. **Invite codes** are the only way to create a profile.
   - Issued only by the owner, by a command (a console later). Single use. They expire after 7 days.
   - The code travels in the URL fragment (`/play/join#invite=…`), which never reaches a server or an edge log `[A]`.
   - Redeeming one, with a free username, creates the profile on that device.
   - Codes are long and random, and failed redemptions draw from one global limit. **No limit keys on IP, so no IP
     address is stored.** The identity spec sets the numbers.
5. **Link codes** add a device to an existing profile, or recover a profile.
   - Issued by a device that holds the profile (short-lived) or by the owner for recovery. Single use. Also carried
     in the URL fragment `[A]`.
6. **An account is optional: one or more passkeys on the profile.**
   - Signing in with a passkey on a device puts that profile on it.
   - No email, no password, no OAuth.
   - Passkeys come after M0; until then link codes add a device.
7. **Switching profile on a device.** When a device that holds profile A takes profile B (an invite, a link code or,
   after M0, a passkey), the device asks first. A's unpushed local saves are set aside (the `setAside` store, never
   pushed). If A has no passkey, the device shows that A can only come back with a link code. A's server data follows
   the existing retention (90 days unused) `[A]`.
8. **Removed from the identity model:**
   - several profiles per device or per account, and device profiles apart from account profiles;
   - moving and merging profiles (Q-018);
   - transfer codes, which link codes replace;
   - email codes and passwords; OAuth;
   - profile and manage PINs; child profiles and the age gate;
   - hiding whether a username exists: usernames are not secret among invited players;
   - the per-IP limit on device creation.
9. **Kept:**
   - ADR-0004's own module and its libraries;
   - server-side credentials, stored only as hashes;
   - `__Host-` cookies;
   - the `Origin` checks;
   - the outbox;
   - saves keyed by the profile's UUID.

## Consequences

- **Easier.**
  - A much smaller identity module and spec, with fewer routes, tables, tests and open questions.
  - No IP address is stored by the app, and no email infrastructure is needed.
  - Q-004, Q-011, Q-012, Q-013, Q-014, Q-015, Q-017, Q-018, Q-019 and Q-021 are resolved or dropped by this ADR.
- **Harder.**
  - **Denial of entry.** With no limit keyed on IP, anyone who keeps sending failed redemptions keeps every invite
    and link-code redemption blocked, the owner's recovery codes included, for as long as they keep sending. Players
    who already hold a profile keep playing. The owner's lever is a command that resets the limits; a control at the
    edge is the next step if it ever happens `[A]`.
  - A player who loses their only device without a passkey needs the owner's recovery code.
  - In-app browsers may not support passkeys `[A]`; link codes cover them.
  - Two people on one device switch profiles by passkey or link code.
  - A device that never links its profile holds the username until retention frees it; a freed username can then be
    taken by someone else.
  - Every invited player can see which usernames exist (accepted for a group of friends).
  - A family layer (vision: "family later") would need a new ADR: this model has one profile per person.
- **What changes elsewhere:**
  - the identity spec is rewritten to this model (the K7 model is superseded);
  - a packet **K8b** reworks the identity module built in K8;
  - packets K5a (the device holds one profile) and K5b (the entry flow);
  - a packet **K6b** turns the site into the closed entry page; the privacy notice comes last (the M0 plan);
  - M0 goal 1;
  - the vision (`docs/product/vision.md`): its origin line, who it is for, the player's loop, principle 1 and the
    open-question lines on Q-004 and Q-011. ADR-0007 is superseded there and only there;
  - ADR-0002's indexed Discover zone, and the parts of ADR-0004 named above, are superseded by this ADR;
  - `questions.md`.
