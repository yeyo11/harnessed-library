# harnessed-library

The public, reviewed library of **harnesses** for [harnessed](https://github.com/yeyo11/harnessed).

A harness is a versioned package, per stack, that writes into a repository what makes AI-assisted
work there good: instructions, agents, skills, hooks, real quality checks (linter configs, a strict
`tsconfig`, tests, CI workflows), a starter, and release setup. It is plain data in git: a manifest,
a permissions manifest and a tree of files. It never runs code on its own. The format is described
in the engine's documentation; [docs/plan.md](docs/plan.md) is the design this library follows.

```
harnesses/<name>/        one harness per directory
fixtures/                sample repositories the harnesses are tested against
index.json               generated on merge, never edited by hand (except its "revoked" list)
CODEOWNERS               who reviews what
CONTRIBUTING.md          how to publish a harness
docs/                    the design plan and the research behind it
.github/                 pull request checks and index generation
```

## Using it

```sh
harnessed apply public/react-vite
```

A harness is applied by commit SHA, never by moving tag, and a new version is offered only seven
days after it was merged here. A version that turns out to be bad is revoked in `index.json`, and
the engine refuses it from then on.

## Publishing a harness

Open a pull request. [CONTRIBUTING.md](CONTRIBUTING.md) says how, and what review looks for.

## The checks, and the index

Every pull request runs the library's own tooling checks. A pull request that changes a harness also
runs `harnessed validate` on it, applies it to the matching fixtures, and runs the harness's own
`checks` on the result. When a pull request is merged, a workflow regenerates `index.json`, records
`publishedAt` for each new version, and tags it `<name>@<version>`.

The engine is not on npm yet, so the workflows install it from a git ref: set the repository
variable `HARNESSED_REF` to a full commit SHA of `yeyo11/harnessed`. This is temporary; see
`.github/actions/setup-engine/action.yml`.

### Working on this repository's tooling

Node 22.18 or later and pnpm.

```sh
pnpm install
pnpm lint
pnpm typecheck
pnpm test
```

### Settings the maintainers need

- Protect `main`: require the pull request checks, and allow squash merges only.
- Let the `github-actions[bot]` push to `main` (the index commit) and create tags. Everything else
  goes through a pull request.

## Licence

[Apache-2.0](LICENSE).
