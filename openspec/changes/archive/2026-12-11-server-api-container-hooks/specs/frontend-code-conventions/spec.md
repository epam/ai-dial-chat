## ADDED Requirements

### Requirement: apps/chat views reach the backend through hooks

Non-test modules under `apps/chat/src/components` and `apps/chat/src/pages` SHALL NOT import a runtime value from `apps/chat/src/server-api`. Calls to `server-api` functions and configured clients SHALL live in app hooks under `apps/chat/src/hooks`, in context providers under `apps/chat/src/context`, or in `apps/chat/src/server-api` itself. Type-only imports from `server-api` remain allowed in views. `eslint.config.mjs` SHALL enforce this with `@typescript-eslint/no-restricted-imports` (`allowTypeImports: true`), excluding spec files and `tests/` folders, and `tools/module-boundaries.spec.mjs` SHALL prove both the rejection and the allowed type import.

#### Scenario: A view imports a server-api function

- **WHEN** a non-test `.tsx` file under `apps/chat/src/pages` imports `getScheduledTask` from `server-api/scheduled-tasks.api`
- **THEN** ESLint reports `@typescript-eslint/no-restricted-imports` as an error

#### Scenario: A view imports a server-api type

- **WHEN** a non-test file under `apps/chat/src/components` uses `import type` for a `server-api` type
- **THEN** ESLint reports nothing

#### Scenario: Hooks and providers call server-api

- **WHEN** a module under `apps/chat/src/hooks` or `apps/chat/src/context` imports a `server-api` function
- **THEN** ESLint reports nothing

#### Scenario: Behaviour is unchanged by the move

- **WHEN** a view's API calls move into a hook
- **THEN** the view sends the same requests in the same order, shows the same loading, error and success states, and its existing page spec passes unchanged
