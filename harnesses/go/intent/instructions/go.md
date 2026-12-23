## Go

Before you call a change done, run these four from the repository root. CI runs the same ones:

- `test -z "$(gofmt -l .)"`
- `go vet $(go list -m -f '{{.Dir}}/...')`
- `golangci-lint run $(go list -m -f '{{.Dir}}/...')`
- `go test -race $(go list -m -f '{{.Dir}}/...')`

- `./...` stops at a module boundary. `go list -m` names every module of a `go.work` workspace
  (just the one without it), so the commands above cover them all.
- Add a module with `go mod init` in its directory, then `go work use ./<dir>`. `go.work` is ignored
  by whoever imports your module: a module that imports a sibling still needs a `require` line.
- `.golangci.yml` is version 2 syntax (`version: "2"`, `linters.settings`, `linters.exclusions`,
  `formatters`). The v1 keys, such as `linters-settings`, fail to load. Check an edit with
  `golangci-lint config verify`.
- Fix a finding, do not silence it. When a linter is wrong for one line, write
  `//nolint:<linter> // <reason>`: one named linter and a reason, or `nolintlint` fails.
- In Claude Code, a hook runs `gofmt -s -w` on each `.go` file you edit, so the file on disk may
  differ from what you wrote. Do not hand-format.
- `-race` needs cgo and a C compiler. Install one rather than dropping the flag.
