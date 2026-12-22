---
paths:
  - "src/**/*.spec.ts"
  - "test/**/*.ts"
---

- Vitest globals are on (`describe`, `it`, `expect`, `vi`): do not import them, and mock with `vi.fn()`, never `jest.fn()`.
- Unit-test a provider with `Test.createTestingModule({ providers: [Service, { provide: Dependency, useValue: fake }] })`. An e2e test imports the real module, builds the app with `createNestApplication()` and `await app.init()`, and calls `await app.close()` in `afterEach`.
- Run one file with `pnpm test src/users/users.service.spec.ts`, or `pnpm test:e2e test/users.e2e-spec.ts`.
