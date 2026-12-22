---
paths:
  - 'libs/chat-api-client/**'
applyTo: 'libs/chat-api-client/**'
---

# Generated chat API client

`libs/chat-api-client` (`@epam/ai-dial-chat-api-client`) is generated from the
OpenAPI document of `apps/chat-api`. Never hand-edit `src/generated/**` or
`openapi.json`: the next regeneration silently overwrites the edit.
`src/index.ts` only re-exports the generated barrel.

## Changing the client

1. Change the contract at its source: the NestJS controller, its DTOs and their
   Swagger decorators in `apps/chat-api` (`.claude/rules/nestjs-best-practices.md`,
   the `api-design` skill).
2. Regenerate: `npm run openapi` (document and client; `openapi:spec` and
   `openapi:sdk` run the halves).
3. Check: `npm run openapi:check`, then
   `npm exec nx build chat-api-client` and `npm exec nx lint chat-api-client`.
4. Commit the regenerated `openapi.json` and `src/generated/**` with the backend
   change.

`npm run openapi:check` only scans the generated `apis/` and `models/` for
`any`. Nothing in CI regenerates the client or diffs it against the backend, so
a backend change committed without step 2 leaves the client stale with every
check green.

## Names and consumers

- A generated method is named after its controller handler through
  `operationIdFactory`: handler `listModels` becomes `ModelsApi.listModels`.
  Rename the handler, not the generated method.
- Only `apps/chat` (through the `apps/chat/src/server-api` adapters) and
  `libs/chat-hooks` import this package; lint enforces it (`AGENTS.md`
  "Library isolation"). Every other lib takes data and callbacks through props.
- Never add app-specific behaviour, wrappers or helpers here; put them in the
  app adapter or, when every DIAL Core host needs them, in `libs/chat-hooks`.
