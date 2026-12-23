# public/react-vite

A React 19 and Vite app in TypeScript, with the checks that make AI-assisted work on it reliable.
Use it to start a project or to add the checks to a create-vite app that exists already.

```sh
harnessed new public/react-vite my-app --resolve package.json#/scripts/lint=theirs
```

## What it sets up

- **Starter:** `create-vite@9.4.2` with the `react-ts` template, told not to install, ask or start
  a dev server. The harness then applies its files on top.
- **Biome** as the one linter and formatter, through a `biome.json` that is yours and extends a base
  the harness owns. The base matches create-vite's style (80 columns, single quotes, no semicolons),
  so the starter passes `pnpm lint` as it is. It checks TypeScript, JavaScript and JSON; CSS and
  Markdown are left out.
- **Strict TypeScript:** `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and more,
  in a base that `tsconfig.app.json` extends.
- **Vitest** with Testing Library, jest-dom and user-event in jsdom, and a smoke test that proves the
  setup works without touching app code. `vitest.config.ts` merges your `vite.config.ts`.
- **Scripts:** `lint`, `typecheck`, `test` and `format` in `package.json`.
- **CI:** a GitHub Actions workflow that installs and runs lint, typecheck, test and build in every
  package. `--param ci=none` skips it, for a workspace whose root already does.
- **A hook** that formats and lints each file an agent edits, and returns what is left to the agent.

## Things to know

- It expects pnpm and the create-vite layout: `tsconfig.json` referencing `tsconfig.app.json` and
  `tsconfig.node.json`, and a `vite.config.ts`.
- create-vite has no option for no linter, so it writes a `lint` script that runs Oxlint, plus
  `.oxlintrc.json` and an `oxlint` dev dependency. The engine keeps a script you already have unless
  you answer `--resolve package.json#/scripts/lint=theirs`, as above; then `pnpm lint` runs Biome and
  the two Oxlint leftovers can be deleted.
- The demo page create-vite writes breaks two Biome rules (`noBlankTarget` and
  `noAmbiguousAnchorText`). They are warnings, so the untouched starter passes; replace the demo
  and they will have nothing to report.
- The checks are `pnpm exec biome check .` (so they run Biome whichever `lint` script you keep),
  `pnpm typecheck`, `pnpm test` and `pnpm build`, run in the package.
