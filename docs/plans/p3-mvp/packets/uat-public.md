# Packet uat-public: uat on the internet, at the main domain

- **Milestone:** M8 of the [P3 plan](../plan.md).
- **Tier:** T3, decided: [ADR-0021](../../../decisions/0021-uat-at-the-main-domain.md).
- **Depends on:** [`uat-stack`](uat-stack.md); the gateway of `vinetic-spaces/infra-fleet`.
- **Asked:** the owner, 2027-01-01 and 2027-01-02, in ADR-0021.

## Goal

A friend opens `https://toheplay.io.vn` on a phone, comes in by an invite and a Google account, plays every game and finds
the saves again. Going live later changes only where it runs.

## Done when

- `pnpm uat public update` ends with the address, its secrets read from Infisical, and the local `uat` untouched.
- A new player gets in by an invite from a phone on mobile data, plays all games and saves.
- A browser that had v1 shows the rebuild after one reload.

## Needed from the owner

The redirect at Google; three keys in Infisical and an identity that may read them; the DNS records.
