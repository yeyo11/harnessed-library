# Contributing

You publish a harness here by pull request. Nothing is published any other way.

## The rules

1. **One harness per pull request.** The pull request changes one directory under `harnesses/` and
   nothing else. CI refuses a pull request that touches two harnesses, or a harness and any other
   file. Changes to fixtures, workflows or documentation are their own pull requests.
2. **Every change is a new version.** A new harness starts at `1.0.0`. Any change to an existing one
   must raise `version` in its `harness.json` (semver). A published version never changes.
3. **The id matches the directory.** `harnesses/react-vite/` has the id `public/react-vite`.
4. **`index.json` is not yours to edit.** CI generates it on merge. The one exception is its
   `revoked` list, which is how a bad version is withdrawn: that is a pull request of its own, with
   a reason, and the maintainers review it first.
5. **No deletions.** To withdraw a harness, revoke its versions.

## What a harness looks like

A directory with `harness.json`, `permissions.json`, a `README.md` for people browsing the library,
and the trees `files/`, `intent/` and `evals/`, as in section 1 of [docs/plan.md](docs/plan.md).
Three things are checked mechanically and are worth knowing before you start:

- **Everything executable is declared** in `permissions.json`: hooks, scripts, CI workflows,
  package scripts, dependencies, a `create` command, settings keys that run things. A harness that
  writes an executable it did not declare fails validation. CI workflows ask for no more
  `permissions` than they list, and third-party actions are pinned by commit SHA.
- **Instructions are short**: at most 60 lines in all. Each line is a fact the model lacks or a
  project command. No repetition of the README, no style advice a linter already enforces.
- **`create` is pinned**: a starter names an exact version of the `create-*` tool, never `latest`
  and never a range. Dependencies use exact versions.

## What CI runs

On every pull request that changes a harness:

1. **Scope**: the rules above (one harness, a bumped version, the id).
2. **`harnessed validate`**: schema, claims, permissions completeness, hidden text, the instruction
   budget, pinned `create` and actions.
3. **Fixtures**: the harness is applied to each fixture it matches, in a scratch copy, and its own
   `checks` (lint, typecheck, test, build, format) run on the result: the `root` checks on a root
   target, the `package` checks on a package target. A scenario that runs no check fails. If the
   harness has a `create` entry, it is also run as a starter with `harnessed new` and must pass
   the same checks (each kind from `root`, else from `package`).

Fixtures live in [fixtures/](fixtures/README.md). A shared fixture applies to your harness when
every tag in the fixture's `stacks` is in your `harness.json` `stacks`, so you do not edit shared
files. If no shared fixture fits, add fixtures of your own under `harnesses/<name>/fixtures/`, with
the same `fixture.json`. A harness with no fixture to run against fails CI.

To try the same steps locally, build the engine at the commit the workflows pin (`HARNESSED_REF`),
put `harnessed` on your PATH, **commit your harness** (the engine reads it from `HEAD`, not from
the working tree, and the script refuses uncommitted changes to it) and run, from the repository
root:

```sh
node .github/scripts/cli.ts validate --harness harnesses/<name>
node .github/scripts/cli.ts fixtures --harness harnesses/<name>
```

The log lists every executable item CI accepted for each target, with its hash and its content:
read it as a reviewer would.

## Evals

A harness carries eval cases in `evals/` (three or more, decided by gates where it can). The report
`evals/report.json` is produced by a maintainer through Claudio, not by CI, so that no model
credential lives here. The report must name the harness's current tree, and review checks that it
does. If your harness needs a report, say so in the pull request and a maintainer will run it.

## Review

The owner (see [CODEOWNERS](CODEOWNERS)) or the harness's maintainer reviews every pull request and
merges it with a squash. Review is where the things a machine cannot decide are decided:

- Would you run every executable item on your own machine? Each hook, script, workflow and
  dependency is read, not skimmed.
- Is each instruction line a fact the model does not already have, or a command the project really
  uses? Lines that restate the README or contradict another harness are cut.
- Does the starter build and pass its checks from nothing?
- Is the permission list honest, and as small as it can be?

A pull request that adds or widens what a harness can execute gets the slowest review. Expect
questions, and expect to be asked to remove what is not needed.

## After merge

CI regenerates `index.json`, records `publishedAt` for the new version, and tags the merge commit
`<name>@<version>`. The engine offers a version to people seven days after `publishedAt`, so a bad
one can be revoked before anyone is offered it.

## Licence

By contributing you agree that your contribution is licensed under [Apache-2.0](LICENSE).
