---
id: ADR-0021
title: uat is on the internet, at the main domain, with prod's Google client and secrets
status: accepted
date: 2027-01-02
deciders: owner
supersedes: ADR-0020 in part (decision 1, `uat` with the mock provider; decision 7, a name that leads to a private address)
sources:
  - docs/decisions/0012-sign-in-with-google.md
  - docs/decisions/0020-uat-and-dev-on-this-machine.md
  - https://developers.google.com/identity/protocols/oauth2/policies
---

# ADR-0021: uat is on the internet, at the main domain, with prod's Google client and secrets

## Context

- [ADR-0020](0020-uat-and-dev-on-this-machine.md) keeps `uat` on the owner's machine, reached by the owner's devices only.
- v1 and its database were removed from the cluster on 2027-01-02. `toheplay.io.vn` is free, and there is no prod yet.
- The infrastructure can now publish a service that runs at home: the production server passes a name on, unopened, to a
  gateway at home, which holds the certificate (`vinetic-spaces/infra-fleet`, `docs/gateway.md`).
- The mock provider asks for no password: on the internet anybody could sign in as anybody.
- An account is found by the code key, the provider's address and its `sub` (ADR-0012 §4).

## Options

1. **`uat.toheplay.io.vn`, with a Google client of its own.** Apart from prod in everything; going live means new
   accounts, or moving them.
2. **`toheplay.io.vn` itself, with prod's client and secrets** (chosen). Going live changes only where it runs.

## Decision

The owner, 2027-01-01: "sẽ dùng gg oauth prod luôn (chuyển nó thành test) bởi UAT hiện tại cũng chỉ là chõ đặt server tạm,
khi có kế hoạch lên prod thì chỉ dời chỗ deploy th" (use prod's Google OAuth, switched to testing, for UAT is only a
temporary place for the server; when prod is planned, only the place it is deployed moves). And on 2027-01-02:
"Infisical prod sẽ đc dùng cho UAT này luôn nha, sẽ có biến UAT nếu cần tách" (Infisical's prod is used for this UAT too;
there will be UAT variables if something must be apart). The details are the master's `[A]`.

1. **Two stacks from one script.** `pnpm uat public` is the one on the internet. `pnpm uat` stays as it was, on this
   machine with the mock provider, for agents to play on.
2. **Its address** is `https://toheplay.io.vn`, each game at `https://game-<id>.toheplay.io.vn` (ADR-0010).
3. **Google signs in.** An invite stays the only way to a new profile.
4. **Its secrets** come from Infisical, project `tohe`, environment `prod`, at every `update`: `identity-code-key`,
   `oidc-client-id`, `oidc-client-secret`. A key `uat-<name>` goes before `<name>`. The code key never changes while there
   are accounts. The database's passwords are the stack's own.
5. **v1's service worker is taken away** by a file at its old address, `/sw.js`.
6. **Where it listens, and who may read Infisical,** is in a file on the machine, not in this repository.

## Consequences

- **Easier:** friends and phones reach it; the release, the domain and the sign-in are tried as prod will have them; at
  go-live the accounts come along with the database and the code key.
- **Harder:** the domain is down whenever the owner's home or machine is. What reaches `main` and is brought there is seen
  by players. There is no second place to try a sign-in change before it meets them.
- **At go-live** there is no UAT left at this address. Whether one is then wanted, under which name, and with a project
  of its own at Google, whose policies ask for one for each tier, is decided then.
- **What changes elsewhere:** the [guide](../guides/development.md#uat-on-the-internet), the
  [runbook](../ops/prod-cutover.md), [Q-074](../questions.md#q-074-how-does-the-owners-phone-reach-the-local-uat).
