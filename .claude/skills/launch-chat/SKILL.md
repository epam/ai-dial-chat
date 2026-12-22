---
name: launch-chat
description: Start AI DIAL Chat locally — the React app on :4207 and the NestJS chat-api on :5000 — check it is ready, and drive it in a browser to see a change working, take screenshots at mobile and desktop widths, or read console errors. Use when asked to run, start, serve, open or screenshot the app, or to confirm a UI change in the real app rather than only in tests.
---

# Launch AI DIAL Chat locally

`apps/chat` (Vite, `http://localhost:4207`) proxies `/api` to `apps/chat-api`
(NestJS, `http://localhost:5000/api`). Both must run for anything past the
sign-in page. Node 24+ and an `npm install`ed checkout are assumed.

## 1. Check the environment — never print it

`chat-api` reads `.env.local`, then `.env`, from the repository root. It holds
secrets: check **presence** only, and name missing variables without values.

```sh
test -f .env.local && grep -oE '^[A-Z][A-Z0-9_]*=' .env.local | sort
```

- No file → `cp apps/chat-api/.env.template .env.local` and ask the user to fill
  it. Never invent an identity-provider secret or a DIAL Core key.
- Required: `AUTH_SESSION_SECRET` (`openssl rand -hex 32`),
  `AUTH_CALLBACK_BASE_URL=http://localhost:5000`,
  `CORS_ORIGIN=http://localhost:4207`, `DIAL_CORE_URL`, and one identity
  provider (`AUTH_<PROVIDER>_CLIENT_ID` + its secret and host). Without
  `CORS_ORIGIN` it falls back to `AUTH_CALLBACK_BASE_URL`, and the CSRF origin
  check rejects every signed-in write from the `:4207` page with "Origin check
  failed".
- Plain-HTTP localhost needs `AUTH_COOKIE_SECURE=false`, or the session cookie
  is dropped and sign-in loops.
- Every variable is explained in `apps/chat-api/README.md` and
  `apps/chat-api/.env.template`. Never commit `.env.local`.

### Signing in

| Mode              | Set                                            | Use it when                                                                                   |
| ----------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Identity provider | a provider's `AUTH_*` variables                | Default. The user signs in once in the browser you opened; you cannot type their credentials. |
| Anonymous         | `AUTH_ANONYMOUS_ENABLED=true` + `DIAL_API_KEY` | Only with the user's explicit OK: every visitor shares that key's bucket, data and limits.    |
| No sign-in        | `AUTH_SIGN_IN_DISABLED=true`                   | Static and public routes only; every signed-in route answers `401`.                           |

## 2. Start

Look before you start — another session may already serve the app:

```sh
curl -sf http://localhost:5000/api/health && echo api-up
curl -sf -o /dev/null http://localhost:4207 && echo chat-up
```

Reuse what is up. Never stop a process you did not start.

```sh
npm run start:all              # both apps
npm exec nx serve chat         # frontend only, against a running API
npm run start:api              # API only
```

Run it in the background (`run_in_background`), then wait on readiness with an
until-loop (Monitor), not a fixed `sleep`: `chat-api` builds before it serves,
so the first start takes a minute or more.

```sh
until curl -sf http://localhost:5000/api/health >/dev/null && curl -sf -o /dev/null http://localhost:4207; do sleep 3; done
```

A port already in use or a boot error shows in the background task's output —
read it before retrying. A boot error naming an environment variable comes from
the env validation in `apps/chat-api/src/config/env/`.

## 3. See the change

Use the Playwright MCP tools (`browser_navigate`, `browser_snapshot`,
`browser_take_screenshot`, `browser_console_messages`):

1. `browser_navigate` to `http://localhost:4207` (route paths are listed in
   `apps/chat/README.md` "Routes"). If it lands on sign-in, ask the user to sign
   in in that browser, then continue.
2. Check both layouts — UI work is mobile-first: `browser_resize` to 375×812,
   then 1440×900, with a screenshot at each width.
3. For a directional change, also check an RTL locale (Arabic) through the
   app's language setting.
4. Read `browser_console_messages` and report errors with the step that
   triggered them.

Save screenshots in the session scratchpad, not the repository.

## 4. Stop

Stop only the background task you started (`TaskStop` with its id). Leave a
server you found already running.

## Other entry points

- Overlay sandbox: `OVERLAY_SANDBOX_ENABLED=true` (plus `OVERLAY_ENABLED=true`
  and `ALLOWED_IFRAME_ORIGINS`) serves it at `/overlay-sandbox/`; see
  `docs/chat-overlay-migration-guide.md`.
- MCP App sandbox proxy: `npm run start:mcp-app-sandbox`; see `docs/mcp-apps.md`.
- Swagger UI (development): `http://localhost:5000/api/docs`.
