# Development

How to build and check this repository locally. The stack and its versions are decided in
[ADR-0006](../decisions/0006-stack-baseline.md); the layout in [ADR-0002](../decisions/0002-architecture-backbone.md).

## Prerequisites

- **Node.js 26**, through [nvm](https://github.com/nvm-sh/nvm). The version lives in `.node-version`:

  ```sh
  nvm install 26
  nvm use 26
  ```

- **pnpm.** Any recent pnpm switches itself to the version pinned in `packageManager` in `package.json`. Check with
  `pnpm --version` inside the repository.

Then install:

```sh
pnpm install
```

CI runs `pnpm install --frozen-lockfile`: commit `pnpm-lock.yaml` with every dependency change, and never edit it by
hand.

## Layout

A pnpm workspace run by Turborepo. Packages live in `apps/*`, `packages/*` and `games/*`. Every dependency version is
pinned once, in the `catalog:` of `pnpm-workspace.yaml`; a package refers to it as `"catalog:"`.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm verify` | Everything CI runs; see below. Run it before every commit. |
| `pnpm lint` | Biome lint only. |
| `pnpm format` | Biome format, writing the changes. |
| `pnpm typecheck` | `tsc` type-check in every package (`turbo run typecheck`). |
| `pnpm test` | Vitest in every package (`turbo run test`). |
| `pnpm build` | Build every package to its `dist/` (`turbo run build`). |
| `pnpm check:docs` | The knowledge-base check of ADR-0001 (`node scripts/check-docs.ts`). |

`node scripts/check-docs.ts --fix` regenerates the ADR index, `docs/decisions/README.md`. Never edit that file by hand.

## What `verify` runs

In order, stopping at the first failure:

1. `biome check`: formatting, lint and import order for the whole repository, except `archive/`, `dist/`, `.turbo/`,
   the generated ADR index and the lockfile. Markdown is linted but not reformatted. `biome check --write` applies the
   safe fixes.
2. `turbo run typecheck test build`: in every package, in dependency order. A package's `typecheck` and `test` wait
   for the `build` of the packages it depends on.
3. `node scripts/check-docs.ts`.

CI (`.github/workflows/ci.yml`) runs `pnpm install --frozen-lockfile`, then `pnpm verify`, on every pull request and
on every push to `main`.

## TypeScript

- Every package extends `tsconfig.base.json`: strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, and
  erasable syntax only, so Node can run `.ts` files by stripping types.
- A package type-checks with its own `tsconfig.json` (`noEmit`, sources and tests) and builds with
  `tsconfig.build.json` (sources only, to `dist/`). There are no project references; Turborepo orders the packages.

## Watchers

Watchers poll: the development host runs out of inotify watches. Start every dev server or file watcher with:

```sh
CHOKIDAR_USEPOLLING=true
```
