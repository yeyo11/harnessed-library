# L8: review of the instructions of L2-L7

Review date: 2026-12-22. Scope: every file an adapter turns into instructions for a model, in the six
harnesses of section 13 of [plan.md](plan.md): `intent/instructions/*.md`, `intent/rules/*.md` and
`intent/skills/*/SKILL.md`. The READMEs, manifests and config files were read to check the claims.

## Criteria

Each line must be one of these:

1. A fact the model lacks: something it cannot see in the code, or gets wrong by habit.
2. A project command.

It must also be true in every case the harness supports: its starter, an existing project, and a
package of a monorepo. It must not repeat the README, must not contradict another harness, and must
hold no hidden characters.

Two engine facts shape the review:

- **One text for every tool.** `agents-md` writes the instructions to `AGENTS.md`, and `claude-code`
  only imports that file from `CLAUDE.md`. The engine has no Claude-only lines, so Cursor, Codex and
  any other tool that reads `AGENTS.md` see every line too.
- **The starter keeps its own scripts.** A `keys` claim on a script the starter already wrote is a
  decision whose default keeps the starter's script.

## How it was checked

- **Hidden characters.** A scan of every file under `harnesses/`, for every code point outside
  printable ASCII, and for CR and trailing spaces. Nothing found; the only finding is two TanStack
  fixture files (`.cta.json`) with no final newline, which is harmless.
- **Configuration claims.** Each claim about configuration was read against the harness's own files:
  `package.json` scripts, the `tsconfig` and Biome bases, the Vitest configs, `clippy.toml`, the hook
  scripts and the fixtures.
- **TanStack Start.** Its claims were checked against an installed `@tanstack/react-start` 1.169.5
  and the skills it ships: `.validator`, no `"use server"`, `process.env` and `VITE_`, the
  `.server`/`.functions` files, the plugin order, and the `server-functions`, `middleware` and
  `server-routes` skills. The fixtures pin 1.170.1.
- **pnpm filters.** Tested on pnpm 12.30.1 in a scratch workspace whose root `package.json` has no
  name, which is what `pnpm init --bare` writes.
- **Biome.** Nested root configurations were tested with Biome 2.6.11.
- **Engine.** Every harness was validated with the engine's `harnessed validate` (`main`, 3d087c2).
  The `monorepo-pnpm` package section was rendered with `apply --dry-run --diff` on the shared
  `pnpm-monorepo` fixture.

## Fixed in place

| Harness | File | Was | Why it was wrong | Now |
| --- | --- | --- | --- | --- |
| monorepo-pnpm | `instructions/package.md` | `pnpm --filter {{h:package.name}} <script>` | `package.name` falls back to the directory name when `package.json` has none. The starter's root has none, and pnpm then answers "No projects matched the filters" | `pnpm <script>` in the package, or `pnpm --filter ./{{h:package.path}} <script>` from the root (both tested) |
| monorepo-pnpm | `instructions/package.md` | "Its `tsconfig.json` extends `<rootRel>/tsconfig.base.json`" | The package part writes no file, so nothing makes this true. In the starter there is no `tsconfig.json`. In a react-vite, nestjs or tanstack-start package, `tsconfig` extends that harness's base, so a model could "fix" it into the root base and bring in `exactOptionalPropertyTypes` | Removed; the rule for new packages moved to `root.md` |
| monorepo-pnpm | `instructions/root.md` | "`tsconfig.base.json` is strict … a package does not lower it" | nestjs and tanstack-start packages have a base without `exactOptionalPropertyTypes`, and do not extend `tsconfig.base.json`. Read literally, the two harnesses contradicted each other | A new package extends it and does not lower it; a package whose own `AGENTS.md` names another base follows that one |
| monorepo-pnpm | `instructions/root.md` | "Only what changed since main: `--filter "...[origin/main]"`" | The leading `...` adds every dependent package, so it is more than "only what changed" | "What changed since `origin/main` and what depends on it" |
| react-vite | `instructions/react-vite.md` | `pnpm lint` (Biome) as the gate; "Do not add … Oxlint" | create-vite writes `lint: oxlint`, `.oxlintrc.json` and an `oxlint` dependency. Unless `new` gets `--resolve package.json#/scripts/lint=theirs`, `pnpm lint` runs Oxlint and Oxlint is already there | The gate is `pnpm exec biome check .` (with `--write` to fix). `pnpm lint` runs Biome unless the script is still create-vite's. Do not add ESLint, Prettier or Oxlint configuration |
| react-vite | `harness.json` `checks.package.lint`, `README.md` | `pnpm lint` | Same cause: the harness's own gate ran Oxlint on an unresolved starter, while its instructions named Biome | `pnpm exec biome check .`, as nestjs already does. The evals keep `pnpm lint`, because their fixture has no `lint` script of its own |
| react-vite | `instructions/react-vite.md` | `pnpm format` listed, the hook not mentioned | `pnpm format` (`biome format`) does not fix the import order that the lint gate checks. The after-edit hook rewrites files, which rust and go say and react-vite did not | `--write` on the Biome command. One line on the hook, worded for Claude Code only |
| nestjs | `instructions/nestjs.md`, `skills/add-module/SKILL.md` | `pnpm lint` (Biome), `pnpm format`, "Biome replaces Oxlint and Prettier: do not add them back" | The Nest CLI writes `lint` (Oxlint) and `format` (Prettier). Without two `--resolve` answers they stay, so the commands ran the wrong tools and "do not add them back" described a state that is not there. This is the same case as react-vite, and L5 raised it for L8 | `pnpm exec biome check .` and `pnpm exec biome check --write .` in the instructions and the skill (step 1, after `nest g`, and step 5), plus the same wording as react-vite on leftover scripts |
| tanstack-start | `instructions/tanstack-start.md` | `find node_modules/.pnpm …` with no directory | In a pnpm workspace `node_modules/.pnpm` exists only at the workspace root, so the command failed from `apps/web` | Run it from the repository root, which is the package itself in a single app |
| tanstack-start | `instructions/tanstack-start.md` | no line on `.harnessed/` | react-vite, nestjs and monorepo-pnpm each say not to edit the base. Editing it makes the next update merge or conflict | The same line as react-vite and nestjs |
| rust | `instructions/rust.md` | "An after-edit hook runs `cargo fmt --all` on every `.rs` file you edit" | Tools other than Claude Code read this `AGENTS.md` and run no hook. Also, the hook formats the whole workspace, not the edited file (`format.sh`) | "In Claude Code, a hook runs `cargo fmt --all` after each edit of a `.rs` file" |
| rust | `instructions/rust.md` | "Tests may `unwrap()` and `expect()`" | `expect_used` is not enabled, so `expect` is allowed everywhere. The line implied it is restricted outside tests | "Tests may `unwrap()`" |
| rust | `instructions/rust.md` | "Settings are in `rustfmt.toml`" | The file is visible at the root, so the line is not a fact the model lacks | Removed |
| go | `instructions/go.md` | "An after-edit hook runs `gofmt -s -w` …" | Only Claude Code runs it; see the first rust row | "In Claude Code, a hook runs …" |

Line counts after the fixes, against the 60 allowed per harness:

| Harness | Lines | Breakdown |
| --- | --- | --- |
| monorepo-pnpm | 30 | 27 + 3 |
| tanstack-start | 22 | 15 + 7 |
| react-vite | 24 | 15 + 9 |
| nestjs | 17 | 8 + 9 |
| rust | 22 | 18 + 4 |
| go | 25 | 21 + 4 |

`harnessed validate` passes for all six.

## Checked and kept

- **Vitest globals.** They are on in nestjs (its tests rule) and off in react-vite (its tests rule).
  Both match the harness's own Vitest config, and each rule is scoped to its own package's paths.
  A monorepo with both gets each line only in the package it is true for, so there is no
  contradiction.
- **`import type`.** react-vite says types come in with `import type` (`verbatimModuleSyntax`).
  nestjs says never to make an injected class `import type`. Each is true in its own package, and
  the nestjs line is about classes, not types.
- **Silencing a lint.** rust (`#[expect(lint, reason = …)]`) and go (`//nolint:<linter> // <reason>`)
  take the same stance: fix the cause, and if you must silence one, name the lint and give a reason.
- **"Before you finish".** The lists of required gates differ by stack: react-vite omits `build`,
  because `tsc -b` covers its types, and nestjs adds `test:e2e` for wiring changes. They differ but
  do not contradict.
- **TanStack Start facts.** These all match what the installed packages' own skills say:
  `.validator(...)`, which is the method's name in 1.169.5; no `"use server"`; `process.env` read
  inside a handler; `VITE_` shipping to the browser; the `.server`/`.functions` split;
  `tanstackStart()` before the React plugin. The skill names cited by `add-route` exist.
- **README overlap.** Lines that also appear in a README were kept only when they tell the model what
  to do. Examples are "never edit `.harnessed/`", the `typecheck` that runs `vite build` first, and
  `useImportType` being off. Lines that only described what the harness installs were not kept; the
  one found was rust's `rustfmt.toml` line.
- **Long lines.** nestjs and tanstack-start write each bullet as one line of up to about 400
  characters, so their counts understate their size against the budget. Wrapped at 100 columns,
  both would still be far under 60, so they were left as written.

## Found outside the instructions, not fixed here

These are not instruction lines, and each needs a change to a manifest or config, plus a new fixture
run. They are listed for the owner and the next task.

1. **react-vite breaks the root lint of a `monorepo-pnpm` repository.**
   - **Cause.** react-vite's Biome stub has no `root` key, so it is a root configuration.
   - **Failure.** With `monorepo-pnpm`'s root `biome.json`, Biome 2 stops with "Found a nested root
     configuration, but there's already a root configuration". This makes the root `pnpm lint` and
     the CI's lint step fail. Checked with Biome 2.6.11.
   - **Fix.** nestjs and tanstack-start solved this with the `biomeRoot` parameter (a templated
     `"root"`). react-vite needs the same.
   - **Why it was missed.** L4's note that "a plain root config did not get in the way" seems to
     come from linting inside the package, which does not load the root configuration.
2. **Two Biome versions in one workspace.**
   - **The versions.** `monorepo-pnpm` and tanstack-start pin `@biomejs/biome` 2.6.11. react-vite
     and nestjs pin 2.6.12.
   - **The effect.** The root `pnpm lint` runs the root's 2.6.11 over packages whose configurations
     declare the 2.6.12 schema.
   - **Fix.** One version across the library would remove the skew.
3. **Starter decisions the manifest cannot answer.**
   - **Which.** react-vite's `lint` script, and nestjs's `lint` and `format` scripts.
   - **The limit.** The instructions now hold either way. Still, a new project only gets Biome
     scripts if the person passes `--resolve`.
   - **Fix.** Something like `create.resolve` in the manifest, which L4 and L5 also proposed.

## Not checked

- The evals: they need Claudio and a model credential.
- A real `harnessed new` or `apply` after the fixes. Only `validate` and one dry-run were run: the
  fixes change text and one `checks` command, and that command is the same one the `lint` script
  runs.
- Whether the `.validator` method was ever renamed between TanStack releases. The instruction only
  says to check the installed types, which is right either way.
