## 1. Transport

- [x] 1.1 Add `csrfRecovery` to `createChatStreamApi`: refresh and replay an invalid-CSRF `403` once, sign out on a `401` and on a replay that is still rejected, keep an abort silent.
- [x] 1.2 Share `replayWithFreshCsrfToken` and `readResponseBody` between `createUnauthorizedMiddleware` and `createChatStreamApi` in `api-transport/csrf-replay.ts`, with the shared callback types and the `CsrfReplayStatus` enum there.

  **Verification**

  `npm run test:file -- libs/chat-hooks/src/api-transport/tests/csrf-replay.spec.ts libs/chat-hooks/src/api-transport/tests/create-unauthorized-middleware.spec.ts libs/chat-hooks/src/conversation/tests/create-chat-stream-api.spec.ts`

## 2. App wiring

- [x] 2.1 Pass `csrfRecovery: chatStreamCsrfRecovery` in `chat-stream.api.ts` and `project-conversation-data-source.ts`.

  **Verification**

  `npm run test:file -- apps/chat/src/server-api/tests/chat-stream.api.spec.ts apps/chat/src/hooks/projects/tests/project-conversation-data-source.spec.ts`

## 3. Docs

- [x] 3.1 Update `libs/chat-hooks/README.md` and `docs/architecture.md`, and verify with `npm run validate:docs`.
