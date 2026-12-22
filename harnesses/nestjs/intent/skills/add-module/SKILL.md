---
name: add-module
description: Add a feature module (module, controller, service, validated input) to a NestJS app, with unit and e2e tests. Use when asked for a new resource, endpoint, feature or CRUD API.
---

# Add a module

1. Generate the files instead of writing them by hand. Each command runs without prompts, and `module` adds itself to the `imports` of `AppModule`:
   `pnpm exec nest g module <name>`, then `pnpm exec nest g controller <name>` and `pnpm exec nest g service <name>`. Run `pnpm exec biome check --write .` afterwards.
2. Keep the logic in the service and the HTTP in the controller. A provider another module needs goes in this module's `exports`, and the other module lists this one in `imports`; never add the provider to two modules.
3. Give every `@Body()`, `@Param()` and `@Query()` a validated shape: a schema (`@Body({ schema })`) from the validation library the project already uses, or a DTO class when it uses class-validator. If it has neither, ask which one to add before adding it. Make sure the matching pipe is registered as `APP_PIPE` (see the instructions); without it the schema does nothing.
4. Replace the generated "should be defined" specs with tests of behaviour: the service in `<name>.service.spec.ts` with its dependencies faked, and the HTTP side in `test/<name>.e2e-spec.ts`. The e2e test sends a valid body and expects the success status, and sends an invalid one and expects `400`.
5. Run `pnpm exec biome check .`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e` and `pnpm build`, and fix what they report before you say the module is done.
