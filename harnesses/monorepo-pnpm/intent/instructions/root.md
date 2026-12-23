## pnpm workspace

- Scripts run from the root: `pnpm lint` (Biome), `pnpm format` (fixes formatting and import order),
  `pnpm typecheck`, `pnpm test`, `pnpm build`. The last three run the script of that name in every
  package that has one, dependencies first.
- One package: `pnpm --filter <name> <script>`. With its dependencies: `pnpm --filter <name>... build`.
  What changed since `origin/main` and what depends on it: `pnpm --filter "...[origin/main]" test`.
- A sibling package is a dependency as `"<name>": "workspace:*"`, imported by its name, never by a
  relative path across packages.
- Shared tooling (Biome, TypeScript) is a root devDependency: `pnpm add -Dw <dep>`.
- Commit `pnpm-lock.yaml`: CI installs with `--frozen-lockfile`.

## Configuration

- `biome.json` and `tsconfig.base.json` are the team's: change rules and compiler options there.
  Each extends a base in `.harnessed/public/monorepo-pnpm/` that updates rewrite: do not edit it,
  nor `harnessed.lock.json`.
- `tsconfig.base.json` is strict with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.
  A new package's `tsconfig.json` extends it and does not lower those options. A package whose own
  `AGENTS.md` names another base follows that one.

## Releases

- release-please computes versions and changelogs from Conventional Commits: never edit a `version`
  or a `CHANGELOG.md` by hand.
- A package released on its own needs an entry under `packages` in `release-please-config.json`
  (`"release-type": "node"`) and its path in `.release-please-manifest.json`.
