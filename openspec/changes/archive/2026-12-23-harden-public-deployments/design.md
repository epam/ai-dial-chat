## Context

`withAuthSignInDisabledDefaults` (`apps/chat-api/src/config/validation.ts`)
fills `AUTH_CALLBACK_BASE_URL` with `http://localhost:{PORT}`, and
`withCallbackBaseUrlFallback` makes it the default `CORS_ORIGIN`. `bootstrap.ts`
passes that value to `enableCors` with `credentials: true`. The SPA router in
`apps/chat-api/src/app/static-assets.ts` serves `index.html` for every path
outside `/assets` that `express.static` did not match. `createHelmetOptions`
(`apps/chat-api/src/config/csp.ts`) hard-codes `https:` in `img-src`.

## Goals / Non-Goals

**Goals:** a no-sign-in deployment sends no placeholder CORS headers, does not
answer file requests from crawlers with HTML, and can drop the wildcard image
source. **Non-goals:** changing sign-in deployments' defaults, changing the
HTML-preview sandbox policy, removing `https:` by default.

## Decisions

- **D1 CORS rule by origin equality.** `resolveCorsOrigin({ corsOrigin,
  callbackBaseUrl, signInDisabled })` returns `false` when sign-in is disabled
  and both have the same origin. With sign-in disabled the callback base is the
  placeholder or the deployment's own URL; CORS for its own origin is never
  needed. Equality also covers `CORS_ORIGIN=` rendered empty by Helm (the
  fallback makes it equal) without reading the raw environment, which the
  existing requirement forbids. `CORS_DISABLED_OPTIONS` (`origin: false,
  credentials: false`) makes the `cors` middleware skip every header, the same
  shape the MCP Apps deny path uses.
- **D2 SPA rule needs both conditions.** Extension alone would break routes
  with dots; `Accept` alone would break `curl`/probes of `/`. Requiring an
  extension and no `text/html` limits the change to file-like requests from
  non-browser clients. `next()` hands them to Nest's not-found handler, as
  missing `/assets` files already do.
- **D3 Strict boolean for the image flag.** Unset or empty means `true`
  (today's policy, and Helm's empty value); `true`/`false` only otherwise, so a
  typo fails at boot instead of silently keeping the wildcard.

## Risks / Trade-offs

- A non-browser client that relied on getting `index.html` for a dotted path
  now gets 404. None is known; the fallback exists for browser routing.
- A deployment that sets `CSP_IMG_SRC_ALLOW_HTTPS=false` but shows absolute
  icon URLs gets broken images; the README states when to use it.
