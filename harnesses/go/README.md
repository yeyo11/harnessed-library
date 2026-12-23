# public/go

Go. It makes gofmt, `go vet`, golangci-lint (version 2) and `go test -race` the gates an agent's
work has to pass, locally and in CI, in a single module or in a `go.work` workspace.

## What it writes

| Where | What | Mode |
| --- | --- | --- |
| `.golangci.yml` (root) | golangci-lint v2: the `standard` linters plus `bodyclose`, `copyloopvar`, `errorlint`, `gocritic`, `misspell`, `noctx`, `nolintlint`, `unconvert` and `usestdlibvars`; `nolintlint` needs a named linter and a reason; `gofmt` as the formatter. One file serves every module, since golangci-lint finds it by walking up from where it runs | `owned` |
| `.github/workflows/go.yml` | `gofmt -l`, `go vet`, `golangci-lint run` and `go test -race` over every workspace module (`go list -m`). Only `actions/checkout`, pinned by SHA; the runner's own Go is used and golangci-lint v2.15.0 is installed with `go install` | `owned` |
| `.gitignore` | `*.test`, `*.out`, `/bin/`, `coverage.txt` | `section` |
| `AGENTS.md`, `CLAUDE.md` | A short section at the root (the four commands and what the model cannot see from the code) and a shorter one in each module | `section` |
| `.claude/` | An `after-edit` hook that runs `gofmt -s -w` on the `.go` file just edited | `owned`, `keys` |
| `main.go`, `internal/hello/` (module) | A small program and its table-driven test, only when the `starter` parameter is on (the default) | `seed` |

## go.work

`./...` stops at a module boundary, so the commands the harness sets up list the modules with
`go list -m -f '{{.Dir}}/...'`. In a repository with a `go.work` that is every module in it; in a
single module it is that module. Apply the harness to each module of the workspace with `--target
<dir>`: the root part (`.golangci.yml`, the workflow, `.gitignore`, the hook) is written once.

## The starter

`harnessed new public/go <dir>` creates `<dir>`, runs `go mod init <module>` in it (the `module`
parameter, `example.com/app` by default) and applies the harness. It needs a Go toolchain and
golangci-lint on the PATH, and does not use the network. There is no package to pin: the `go` line
in `go.mod` is the installed toolchain's. `go mod init` writes no code, so the harness seeds a
`main.go` that calls `internal/hello`, and its test.

When you apply the harness to a module that already has code, turn the seeds off with `--param
starter=false`; an existing `main.go` is kept either way, but `internal/hello` would be added.

## Checks

`checks.root` run at the repository root, over every workspace module; `checks.package` run in one
module's directory. golangci-lint v2 has to be on the PATH (the workflow installs v2.15.0).

## Evals

`evals/gates.json` has four cases on the `go-work` fixture. Each is decided by running gofmt,
`go vet`, golangci-lint and `go test -race` on what the agent wrote, plus a grep for `nolint` and
`golangci-lint config verify`. The cases follow the shape of Claudio's instruction evals; the target
and the pinned commit are filled in when a maintainer runs them, and `evals/report.json` comes from
that run.
