---
id: REQ-OPS
title: Operations
status: draft
date: 2026-12-14
sources:
  - archive/v1/tohe-PRD.md §16
  - docs/decisions/0005-environments-and-delivery.md
  - docs/decisions/0009-private-app-for-friends.md
  - docs/plans/p1-product-reframe/plan.md
---

# Operations

How Tò He is delivered and run, and what it promises the people it stores data about. One line each: tier, where the
detail lives, source.

### REQ-OPS-001: Tò He ships as images and a Helm chart; the infra team runs prod

MVP · [architecture: environments](../../architecture/overview.md#environments) · ADR-0005

### REQ-OPS-002: Images and the chart are published only on a release tag; no UAT stage

MVP · [ADR-0005](../../decisions/0005-environments-and-delivery.md) · owner, 2026-12-14 (Q-003)

### REQ-OPS-003: Migrations run automatically on deploy, never by hand

MVP · [architecture: data and migrations](../../architecture/overview.md#data-and-migrations) · ADR-0003; v1 PRD §16

### REQ-OPS-004: Games keep working when the API is down

MVP · [Play hub: offline](../../architecture/play.md#offline) · v1 PRD §16; vision go/no-go test

### REQ-OPS-005: Every response carries `X-Robots-Tag: noindex`, and `robots.txt` disallows everything

MVP · [ADR-0009 §1](../../decisions/0009-private-app-for-friends.md) · ADR-0009

### REQ-OPS-006: A privacy notice lists what is stored, claims only what code and delivery prove, and ships before the first invite

MVP · [M0 plan, scope](../../plans/m0-walking-skeleton/plan.md#scope) · ADR-0009 §1

### REQ-OPS-007: Tò He fits one API instance and prod's database connection budget

MVP · [architecture: data and migrations](../../architecture/overview.md#data-and-migrations) · vision non-goals; Q-022
