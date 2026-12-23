---
paths:
  - "src/**/*.test.{ts,tsx}"
---

- Vitest globals are off: import `describe`, `it`, `expect` and `vi` from `vitest`. Cleanup after each
  test and the jest-dom matchers come from `src/test/setup.ts`; do not register them again.
- Start user interaction with `const user = userEvent.setup()` and `await user.click(...)`.
- Tests sit beside the file they cover. Run one with `pnpm test src/Thing.test.tsx`.
