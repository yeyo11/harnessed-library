## What this pull request does

<!-- One harness per pull request. Say which one, and whether it is new or a new version. -->

## Checklist

- [ ] It changes one directory under `harnesses/` and nothing else
- [ ] `version` in `harness.json` is bumped (new harnesses start at `1.0.0`)
- [ ] Everything executable (hooks, scripts, CI workflows, dependencies, `create`) is declared in `permissions.json`
- [ ] Instructions are at most 60 lines in all, and each line is a fact the model lacks or a project command
- [ ] It has fixtures it applies to, and `checks` that pass on them
