---
name: add-route
description: Add a page, a data-loading route or an HTTP endpoint to a TanStack Start app, with its test. Use when asked for a new route, page, server function or API endpoint.
---

# Add a route

1. Choose the file under `src/routes/`: `posts.tsx`, `posts/$id.tsx` for a param, `posts/index.tsx` for the index of a folder. If the route needs data, auth or an endpoint, read the installed `server-functions`, `middleware` or `server-routes` skill first (the `find` in the instructions lists them).
2. Write `export const Route = createFileRoute('/posts/$id')({ loader, component })`. A wrong path string is fixed by the plugin in step 5.
3. For data, write a server function in a `*.functions.ts` file next to the route's feature, with `createServerFn`, a validated input and the auth check in its handler. Call it from the loader. Put database or filesystem code in a `*.server.ts` file it imports.
4. For an endpoint with no page, give the route `server: { handlers: { GET: ... } }` and no `component`.
5. Test the pure logic and the component in `src/**/*.test.{ts,tsx}`, never in `src/routes` unless the file name starts with `-`.
6. Run `pnpm typecheck`, which regenerates `src/routeTree.gen.ts`, then `pnpm lint` and `pnpm test`. Fix what they report, and commit the regenerated tree with the route.
