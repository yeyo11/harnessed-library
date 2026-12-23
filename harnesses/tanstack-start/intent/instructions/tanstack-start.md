## TanStack Start

- All code is isomorphic: loaders, `beforeLoad` and components run on the server (SSR) and in the browser. Database, filesystem and secret access goes inside `createServerFn` (from `@tanstack/react-start`) and the loader calls it. There is no `"use server"` and no `getServerSideProps`.
- A server function is a public HTTP endpoint. Validate its input with `.validator(...)` (the method's name has changed between releases; read the installed types) and check auth in the handler or in middleware, because `beforeLoad` only guards navigation.
- Read `process.env` inside a handler, never at module scope. A `VITE_` prefix ships the value to the browser.
- Server-only helpers go in `*.server.ts` and the server functions that wrap them in `*.functions.ts`. Importing a `.server` file from client code fails the production build.
- Webhooks, feeds and other raw HTTP endpoints are server routes (`server: { handlers }` on `createFileRoute`). A loader calls a server function, never its own `/api` route.
- In `vite.config.ts`, `tanstackStart()` comes before the React plugin.
- `biome.json` and `tsconfig.json` extend a base in `.harnessed/public/tanstack-start/`. Never edit that folder; change the project's own file, which overrides the base.
- The installed `@tanstack/*` packages ship skills that match their version. List them from the repository root, where pnpm keeps its store even for a package of a workspace: `find node_modules/.pnpm -path '*@tanstack*/skills/*' -name SKILL.md`. Read the one for the API you touch before guessing.

## Commands

- `pnpm lint` (Biome), `pnpm format`, `pnpm typecheck`, `pnpm test` (Vitest in jsdom, files `src/**/*.test.{ts,tsx}`), `pnpm build`.
- `pnpm typecheck` runs `vite build` first: that regenerates `src/routeTree.gen.ts`, and `tsc` fails on a route the tree does not know yet.
