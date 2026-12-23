# public/nestjs

A NestJS 12 app in TypeScript (ESM, Vitest), with the checks that make AI-assisted work on it
reliable. Use it to start a project or to add the checks to a Nest CLI app that exists already.

```sh
harnessed new public/nestjs my-api \
  --resolve package.json#/scripts/lint=theirs --resolve package.json#/scripts/format=theirs
harnessed apply public/nestjs                                   # an existing app
harnessed apply public/nestjs --target apps/api --param ci=none --param biomeRoot=false
```

## What it sets up

- **Starter:** `@nestjs/cli@12.1.0 new`, told not to install, ask, make a repository, add agent
  skills or set up observability. The harness then applies its files on top.
- **Biome** as the linter and formatter, through a `biome.json` that is yours and extends a base the
  harness owns. The base matches what Prettier wrote (single quotes, trailing commas, semicolons),
  so the untouched starter passes. It checks `src/`, `test/` and the `*.config.ts` files, turns
  `noExplicitAny`, unused imports and variables, and floating or misused promises into errors, and
  switches `useImportType` off: Nest injects by the runtime class, and an `import type` of a provider
  breaks it. Imports are not sorted, because the starter's own files are not.
- **A stricter `tsconfig.json`:** it gets an `extends` to a base with `noUncheckedIndexedAccess`,
  `noImplicitOverride`, `noImplicitReturns` and `noFallthroughCasesInSwitch`. Nest's own options stay
  yours.
- **Scripts:** `lint`, `format` and `typecheck` (`tsc --noEmit`, which also covers the specs that
  `nest build` leaves out). `test`, `test:e2e` and `build` are the Nest CLI's.
- **`.gitignore`:** a section for `node_modules`, `dist`, `coverage`, `*.tsbuildinfo` and `.env` files
  (the CLI writes none when it is told not to make a repository).
- **CI:** a GitHub Actions workflow that installs and runs lint, typecheck, test, test:e2e and build in
  every package. `--param ci=none` skips it, for a workspace whose root already does.
- **A lockfile:** one script, `pnpm install --lockfile-only`, writes `pnpm-lock.yaml` without
  installing or running anything, so the workflow's `--frozen-lockfile` works from the first commit.
- **Instructions:** a section in `AGENTS.md` and `CLAUDE.md` with the commands and the Nest facts a
  model gets wrong, a rule for the tests, and an `add-module` skill. The Nest CLI writes an
  `AGENTS.md` of its own; the harness adds its section to it and leaves the rest.

## Things to know

- **The Nest CLI already writes `lint` and `format` scripts** (Oxlint and Prettier). The engine keeps
  a script you already have unless you answer `--resolve package.json#/scripts/lint=theirs`, as
  above. If you keep them, Biome's files are there but unused; the harness's own `checks` call
  `pnpm exec biome check .` so they hold either way. After replacing the scripts, `.oxlintrc.json`,
  `.prettierrc` and the `oxlint`, `oxlint-tsgolint` and `prettier` dev dependencies can be deleted.
- **ESM and Vitest only.** That is what Nest 12 generates. A project made with `--type cjs` (Jest) is
  not detected and the rules and checks do not fit it.
- **pnpm only,** and the CI workflow installs pnpm 12.30.1 with npm. Pin `packageManager` in the
  root `package.json` to keep the versions the same everywhere.
- The checks are `pnpm exec biome check .`, `pnpm typecheck`, `pnpm test` and `pnpm build`. The CI
  workflow also runs `test:e2e`, which the library's runner does not.
- `evals/gates.json` holds four tasks whose success is lint, typecheck, test, test:e2e and build
  passing, plus a few checks on the files. `pin` is filled in when a maintainer runs them.
- Fixtures: `nest-app` is a Nest CLI app without Oxlint or Prettier, and `pnpm-monorepo-nest` a pnpm
  workspace with one in `apps/api`, versions pinned. The harness's `stacks` leave out `typescript`,
  `pnpm` and `monorepo` on purpose: they would make the library apply its shared bare fixtures,
  which cannot pass the checks of a harness that needs a real Nest app.
