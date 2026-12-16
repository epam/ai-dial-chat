# Proposal

## Why

Express matches routes in registration order, so a parametric or wildcard route declared after a literal one silently loses those requests, and nothing reports it today (Issue #10134). NestJS 12 can detect `duplicate` and `shadow` route conflicts at bootstrap, but both default to `'off'` in `apps/chat-api`.

A trial boot with both kinds set to `'warn'` reports one real shadow: `GET /api/v1/toolsets/folders` (`ToolsetsController#listToolsetFolders`) shadows `GET /api/v1/toolsets/:toolsetName` (`ToolsetsController#getToolset`). Toolset name validation allows `folders`, so a toolset named `folders` can never be read through `getToolset`. The order is currently kept by hand, with a code comment in `apps/chat-api/src/toolsets/toolsets.controller.ts` and a "registered before" clause in `openspec/specs/toolset-write-api/spec.md`.

## What Changes

### Problem

- A new controller route that overlaps an existing one, such as a future `/api/v1/deployments/:id/*path`, shows up only as a wrong handler in production.
- The toolsets folder listing and toolset lookup share the `/toolsets/<segment>` namespace, so the toolset name `folders` is unreachable.

### Solution

- **Bootstrap policy.** Add one shared route-conflict policy module in `apps/chat-api/src/app/`. `apps/chat-api/src/main.ts` passes `{ duplicate: 'error', shadow: 'warn' }` to `NestFactory.create`. `apps/chat-api/src/openapi-spec.ts` passes the strict policy `{ duplicate: 'error', shadow: 'error' }`.
- **Move the folder listing.** **BREAKING** (BFF-internal): `GET /api/v1/toolsets/folders` → `GET /api/v1/toolset-folders`, served by a new controller in the toolsets domain. The query, response DTO, errors, operationId `listToolsetFolders` and Swagger tag `toolsets` stay the same, so the generated `ToolsetsApi.listToolsetFolders` keeps its name and only its path changes. The old path is removed with no alias. Afterwards `GET /api/v1/toolsets/folders` reaches `getToolset` for a toolset named `folders`.
- **CI gate.** Add a `chat-api` unit spec that registers every controller reachable from `AppModule`, with mocked providers, under the strict policy. Any duplicate or shadow fails `nx test chat-api`, which runs in the PR workflow.
- **Regenerate** `libs/chat-api-client` (OpenAPI + SDK). `apps/chat/src/server-api/toolsets.ts` keeps calling `toolsetsApi.listToolsetFolders`, and no frontend call site changes.
- **Docs.** Add the route-conflict rule to `apps/chat-api/AGENTS.md`, then update the `toolset-write-api` and `chat-api-backend` specs (deltas below).

### Alternatives considered

| Option | Verdict |
| --- | --- |
| Baseline: policy `'warn'` only, keep the shadow | Rejected. A permanent warning trains people to ignore it, and new shadows get lost in the noise. |
| Reserve `folders` in toolset name validation | Rejected. Toolsets can be created directly in DIAL Core, so the name can still exist and stay unreachable. Each future literal would need another reserved word. |
| Move the item routes (`/toolsets/items/:toolsetName`) | Rejected. It changes about 9 routes plus the MCP App routes, to fix one literal. |
| Move the folder listing to `/toolset-folders` | **Picked.** One route moves, the generated method name is unchanged, and the API no longer mixes literals with user-chosen names at the same segment. This matches API-design guidance from Google AIP and the Microsoft REST guidelines. |
| `routeResolutionStrategy: 'specificity'` | Not adopted. It doesn't change this conflict (`folders` already wins), and it stops reporting the shadows it re-sorts. With CI failing on shadows, the default `'declaration'` order is enough. |
| Keep a one-release deprecated alias | Rejected by the user. The frontend and chat-api deploy together, and an alias would itself be the shadow and block the strict gate. |

### Non-goals

- `routeResolutionStrategy` stays `'declaration'` (the default).
- `shadow: 'error'` is not used at production boot, because a shadow doesn't stop requests from being served. CI enforces it instead.
- `/api/v1/applications/folders` and `/api/v1/files/folders` are not renamed. Neither one shadows a route today, and the CI gate will catch it if that changes.
- No per-route allowlist is built. The fallback, if a shadow ever has to stay, is described in `design.md`.

### Acceptance criteria

- With `duplicate: 'error'`, chat-api fails to boot on a duplicate route. Shadows are logged as warnings, and the current tree logs none.
- `GET /api/v1/toolset-folders?path=…` returns the same `ResourceFoldersResponseDto` the old route did. `GET /api/v1/toolsets/folders` is served by `getToolset`.
- The new spec fails when a test controller adds a shadowing or duplicate route, and passes on the current tree.
- `npm run openapi` succeeds under the strict policy. The regenerated client has `listToolsetFolders` at `/api/v1/toolset-folders`, and the toolset editor's folder picker still loads folders.
- `npm run validate:specs` and `npm run validate:docs` pass.

### Rollback / compatibility

- Breaking for any caller of `GET /api/v1/toolsets/folders`. The only known caller is the bundled frontend through the generated client, which ships in the same image. A tab still running an old bundle during a deploy gets a toolset lookup (`404`) for the folder list until it reloads.
- Rollback: revert the commit. The policy is code-only, with no environment variable, and removing it restores Nest's `'off'` default.

### i18n / UI

No new user-visible strings and no UI changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `chat-api-backend`: adds the bootstrap route-conflict policy and the CI route-conflict gate.
- `toolset-write-api`: "List Personal toolset folders" moves to `GET /api/v1/toolset-folders`, and the "registered before `:toolsetName`" clause is replaced.

## Impact

- **Backend**: `apps/chat-api/src/main.ts`, `apps/chat-api/src/openapi-spec.ts`, a new policy module in `apps/chat-api/src/app/`, `apps/chat-api/src/toolsets/toolsets.controller.ts`, a new toolset-folders controller and its registration in the toolsets module, `apps/chat-api/src/toolsets/tests/toolsets.controller.spec.ts`, and a new route-conflict spec.
- **Generated client**: `libs/chat-api-client/openapi.json` and `libs/chat-api-client/src/generated/src/apis/ToolsetsApi.ts` (path only).
- **Frontend**: no source change. `apps/chat/src/server-api/toolsets.ts` is verified unchanged.
- **Docs/specs**: `apps/chat-api/AGENTS.md`, plus the spec deltas above.
- **No** libs (other than the regenerated client), env vars, providers or shared contexts are touched.
