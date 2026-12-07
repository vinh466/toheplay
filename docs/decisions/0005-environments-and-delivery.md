---
id: ADR-0005
title: Environments and delivery: Docker Compose for dev, a Helm chart for k3s prod
status: accepted
date: 2026-12-07
deciders: owner
supersedes: none
sources:
  - docs/research/2026-12-07-architecture-backbone.md
  - archive/v1/tohe-PRD.md
---

# ADR-0005: Environments and delivery: Docker Compose for dev, a Helm chart for k3s prod

## Context

- Q-009 asked where prod runs.
- v1 shipped prebuilt images and a chart, and the operator brought their own database and secrets (v1 PRD §16,
  L733–734).
- ADR-0002 fixes one API instance and one deployable per trust boundary.

## Decision

The owner, 2026-12-07: "local ta sẽ có docker docker compose để start dev, còn prod sẽ là k3s, chúng ta chỉ cung cấp
chart, infra team sẽ phụ trách infra".

- **Local dev runs on Docker Compose.**
  - Compose brings up the dependencies (PostgreSQL first, plus a mail catcher once email exists).
  - Apps run on the host with hot reload, or in containers when needed.
  - Constraints of the owner's machine:
    - Compose project name `toheplay`;
    - no host port 5432, which is already taken;
    - never `--remove-orphans`;
    - file watchers poll (`CHOKIDAR_USEPOLLING=true`).
- **Prod runs on k3s, operated by the infra team.** This repository delivers:
  1. **OCI images**, one per deployable: `api`, `web` (the static `site` and `play` builds), and `games` (the static
     game builds). Published to GitHub Container Registry by CI on a release tag.
  2. **One Helm chart**, `deploy/helm/toheplay`. It holds:
     - Deployments, Services, and an Ingress per host, with the class and hosts configurable;
     - a migration Job that runs before the API rolls out;
     - config through values;
     - secrets only by reference to existing Secrets.
     The API's replica count is fixed at 1 (ADR-0002).
  3. **Docs for the operator:** values, required secrets, the hosts, and the upgrade steps.
- **The infra team owns:**
  - the cluster, DNS, TLS, the ingress controller;
  - the PostgreSQL instance, backups, secrets, monitoring and alerting.
  The chart does not ship a database for prod.
- **The boundary is the chart's values and its docs.** A change to them is announced in the release notes.
- **CI:**
  - lints and templates the chart (`helm lint`, `helm template`);
  - builds the images on every PR;
  - publishes images and the chart only on a release tag.

## Not decided here

- Whether a UAT stage exists (Q-003).
- The release and versioning scheme for images and the chart. It comes with the first release packet.

## Consequences

- **Easier:**
  - A clean hand-off: infra never needs to read the code, and we never touch the cluster.
  - The same images run in CI, in a prod-like local check, and in prod.
- **Harder:**
  - Without access to prod, a deploy is "checked where it lands" only through the infra team.
  - The chart's values are a contract: change them additively.
  - We can test the chart locally on a throwaway k3d/kind cluster, never on the owner's running k3s.
