## React and Vite

- Commands, from this package: `pnpm exec biome check .` (lint, format and import order; add
  `--write` to fix), `pnpm typecheck` (`tsc -b`), `pnpm test` (Vitest, one run), `pnpm build`.
  Before you finish, Biome, `pnpm typecheck` and `pnpm test` all pass.
- Biome is the only linter and formatter. `pnpm lint` runs it unless the script is still
  create-vite's `oxlint`; do not add ESLint, Prettier or Oxlint configuration.
- `biome.json` and `tsconfig.app.json` extend a base in `.harnessed/public/react-vite/`. Never edit
  that folder; change the project's own file, which overrides the base.
- Types are `strict` plus `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
  `verbatimModuleSyntax` and `erasableSyntaxOnly`: `list[i]` may be `undefined`, types come in with
  `import type`, and there is no `enum`, `namespace` or constructor parameter property.
- Local imports keep their extension (`./App.tsx`).
- In Claude Code, a hook runs `biome check --write` on each TypeScript or JSON file you edit and
  hands back what it cannot fix, so the file on disk may differ from what you wrote.
