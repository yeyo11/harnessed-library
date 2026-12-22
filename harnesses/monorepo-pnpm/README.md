# public/monorepo-pnpm

A pnpm workspace set up for AI-assisted work: one set of gates for the whole repository, and the
instructions a model needs to work in it.

## What it writes

At the repository root:

- `package.json` scripts `lint`, `format`, `typecheck`, `test` and `build`, and the devDependencies
  `@biomejs/biome` and `typescript`, both at exact versions. `typecheck`, `test` and `build` run the
  script of that name in every package that has one, dependencies first. `lint` is `biome check .`
  over the whole repository.
- `biome.json` and `tsconfig.base.json`, yours: each extends a base kept under
  `.harnessed/public/monorepo-pnpm/`, which updates rewrite. The tsconfig base is strict, with
  `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. Packages extend `tsconfig.base.json`.
- `.github/workflows/ci.yml`: install with a frozen lockfile, then lint, typecheck, test, build. Its
  actions are pinned by commit SHA and its token can only read.
- release-please in manifest mode: `.github/workflows/release.yml`, `release-please-config.json` and
  `.release-please-manifest.json`. It starts with the repository as one releasable package (`.`);
  add a `packages` entry for each package you release on its own. The workflow runs the
  `release-please` command line at an exact version instead of a third-party action. The repository
  must allow GitHub Actions to create pull requests (Settings, Actions, General).
- A `before-stop` hook for Claude Code: a turn that changed TypeScript cannot end while
  `pnpm typecheck` fails. It lets the turn end when the hook already blocked it once, so an error the
  model cannot fix does not loop.
- A `.gitignore` section, and `pnpm-workspace.yaml` (`apps/*`, `packages/*`) if the repository has none.
- A short `AGENTS.md` section at the root and one in each package it is applied to, with `CLAUDE.md`
  importing it.

In a package it writes only the instructions. Scripts, a `tsconfig.json` and tests are the job of the
stack harness of that package (React, NestJS and the like).

## As a starter

`harnessed new public/monorepo-pnpm <dir>` runs `pnpm init --bare --no-init-package-manager`, which
writes only a `package.json`, then applies the harness. The result is an empty workspace that lints,
typechecks, tests and builds; add packages under `apps/` or `packages/`.

## Parameters

- `nodeVersion` (default `22`): the Node.js version CI installs.

## Evals

`evals/*.json` are four cases on the `pnpm-monorepo` fixture, one per file: the `fixture`, a `setup`
command, the `prompt` for the agent, and `expect`, in the expectation kinds of Claudio's instruction
evals. They are decided by the repository's own gates (`pnpm lint`, `pnpm typecheck`, `pnpm test`)
and by which files were or were not touched. A maintainer runs them through Claudio; the report is
`evals/report.json`.
