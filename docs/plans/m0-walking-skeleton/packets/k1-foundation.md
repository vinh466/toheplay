# Packet K1: Monorepo foundation

- **Milestone:** M0, the walking skeleton.
- **Tier:** T2. The owner may read this packet; the master reviews the diff.
- **Worker:** `builder`, effort medium.

## Goal

A pnpm + Turborepo monorepo where `pnpm verify` lints, type-checks, tests and builds every package and checks the
docs, locally on Node 26 and in CI. Later packets then only add packages.

## Read first

- `AGENTS.md`.
- ADR-0006, the stack baseline: `docs/decisions/0006-stack-baseline.md`.
- ADR-0002's repository layout: `docs/decisions/0002-architecture-backbone.md`.
- `docs/architecture/overview.md`.

## Scope

**In:**

1. **Root `package.json`:**
   - `name: "toheplay"`, `private: true`, `type: "module"`;
   - `packageManager: "pnpm@12.26.0"`, `engines.node: ">=26 <27"`;
   - scripts:
     - `verify`: Biome check, then `turbo run typecheck test build`, then `node scripts/check-docs.ts`;
     - `check:docs`, `format`, `lint`, `typecheck`, `test`, `build`.
2. **`pnpm-workspace.yaml`:**
   - packages `apps/*`, `packages/*`, `games/*`;
   - a `catalog:` with **exact** versions (no `^` or `~`): `typescript` 7.0.2, `@biomejs/biome` 2.6.10, `turbo`
     2.11.14, `vitest` 5.1.2, and `@types/node` at the latest 26.x.
3. **`turbo.json`:** tasks `build` (outputs `dist/**`), `typecheck`, `test`, `lint`, with correct `dependsOn` (`^build`
   where needed).
4. **`tsconfig.base.json`:**
   - `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`;
   - `verbatimModuleSyntax`, `erasableSyntaxOnly`, `isolatedModules`;
   - `module` and `moduleResolution` `NodeNext`, `target` ES2024 or newer;
   - `skipLibCheck`.
   Use project references only if TypeScript 7 `tsc -b` works; otherwise use per-package `tsc --noEmit` and say so.
5. **`biome.json`:** 2-space indent, line width 120, single quotes. It ignores `archive/`, `dist/`, `.turbo/`, the
   generated `docs/decisions/README.md`, and the lockfile.
6. **`.node-version`** containing `26`. Add `.turbo/` and `dist/` to `.gitignore`.
7. **`packages/contract`**, a stub only, to prove the pipeline:
   - `@toheplay/contract`, private;
   - `src/index.ts` exports `export const PROTOCOL_VERSION = 1 as const;`;
   - one Vitest test;
   - `tsconfig.json` extending the base;
   - a `build` script with `tsc`, emitting `dist/`.
8. **CI:** `.github/workflows/ci.yml` replaces `docs.yml`.
   - On `pull_request` and on push to `main`.
   - Steps: checkout; `pnpm/action-setup` (version from `packageManager`); `actions/setup-node` (node-version-file
     `.node-version`, pnpm cache); `pnpm install --frozen-lockfile`; `pnpm verify`.
   - `permissions: contents: read`.
9. **Docs:**
   - `docs/guides/development.md`: prerequisites (Node 26 through nvm, pnpm), the commands, what `verify` runs,
     and "watchers poll: `CHOKIDAR_USEPOLLING=true`".
   - In `AGENTS.md`, replace the line about `node scripts/check-docs.ts` with `pnpm verify`, keeping the `--fix`
     hint, and link the development guide.
10. **Formatting:** `scripts/check-docs.ts` may be reformatted by Biome. Its behaviour must not change.

**Out:**

- Any app (`apps/*`), runtime dependencies, Docker or Compose, Helm.
- Any dependency not listed above. A new one is a stop: report it, do not add it.

## Paths you may change

- Root: `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `turbo.json`, `tsconfig.base.json`, `biome.json`,
  `.node-version`, `.gitignore`.
- `packages/contract/**`, `.github/workflows/**`, `docs/guides/development.md`, `AGENTS.md`, `scripts/check-docs.ts`
  (formatting only).

## Done when

All of these hold, run with Node 26 (`export PATH="$HOME/.nvm/versions/node/v26.13.1/bin:$PATH"`; the machine
default is Node 24):

- `pnpm install --frozen-lockfile` succeeds after a fresh install.
- `pnpm verify` passes. Paste the tail of its output.
- `node scripts/check-docs.ts` passes.
- `pnpm --version` inside the repo reports 12.x. If pnpm 11 cannot switch to 12, stop and report.
- A deliberate type error in `packages/contract` makes `pnpm verify` fail. Revert it afterwards.

## Constraints

- Never weaken a check to make it pass, and never hand-edit `pnpm-lock.yaml` or `docs/decisions/README.md`.
- Do not commit, push or open a PR. The master does.
- Do not touch any running container, database or the owner's k3s. Nothing in this packet needs them.
- Inotify watches run out on this machine: do not start file watchers.

## Report

Return:
- the files changed;
- the commands run, with the tails of their output;
- the versions actually resolved (pnpm, TypeScript, Biome, Turbo, Vitest, `@types/node`);
- every deviation from this packet and why;
- open questions.
