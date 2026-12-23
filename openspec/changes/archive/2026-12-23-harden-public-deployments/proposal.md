## Why

A standalone page served by `chat-api` with `AUTH_SIGN_IN_DISABLED=true` (for
example the DIAL CLI welcome page) was scanned with Qualys WAS and OWASP ZAP.
Three of the findings come from the BFF, not from the page:

- Every response, HTML included, carries `Access-Control-Allow-Origin:
  http://localhost:5000` with `Access-Control-Allow-Credentials: true`: the
  no-sign-in placeholder for `AUTH_CALLBACK_BASE_URL` becomes the default
  `CORS_ORIGIN`.
- The SPA fallback answers `/crossdomain.xml`, `/robots.txt` and `/sitemap.xml`
  with the HTML page (Qualys QID 150789/150106 "MIME type mismatch").
- `img-src` always contains a bare `https:`, which ZAP reports as a wildcard
  source (Medium), and no setting removes it.

The fourth finding, request input echoed in 400/404 bodies, was fixed in #10419.

## What Changes

- **CORS.** With sign-in disabled, `enableCors` sends no CORS headers while
  `CORS_ORIGIN` has the same origin as `AUTH_CALLBACK_BASE_URL`. A frontend on
  another origin still gets CORS by setting `CORS_ORIGIN`. The login, logout
  and CSRF origin checks keep reading the same validated value. Sign-in
  deployments are unchanged.
- **SPA fallback.** A missing file outside `/assets/` (the last path segment
  has an extension) requested without `text/html` in `Accept` gets 404 instead
  of `index.html`. Browser navigations always list `text/html`, so client-side
  routes keep working, including routes that contain a dot.
- **`img-src`.** New `CSP_IMG_SRC_ALLOW_HTTPS` (default `true`, strict
  `true`/`false`). `false` drops the bare `https:` from `img-src` of the HTML
  policies and the global Helmet policy; Markdown image origins stay.
- **Alternatives considered:**
  1. *Decide CORS from whether `CORS_ORIGIN` was explicitly set* — rejected:
     Helm renders an unset value as an empty string, which counts as set.
  2. *404 every missing path with an extension* — rejected: a client-side route
     may contain a dot (a conversation name), and a browser opening it must
     still get the app.
  3. *Drop `https:` from `img-src` for everyone* — rejected: absolute catalog
     and model icons and OIDC pictures depend on it.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `auth-provider-env-config`: no CORS headers in no-sign-in mode while
  `CORS_ORIGIN` equals the callback base origin.
- `spa-static-asset-404`: missing files requested without HTML `Accept` get 404.
- `chat-content-security-policy`: `CSP_IMG_SRC_ALLOW_HTTPS` removes the bare
  `https:` from `img-src`.

## Impact

- `apps/chat-api/src/config/cors.ts`, `apps/chat-api/src/bootstrap.ts`,
  `apps/chat-api/src/app/static-assets.ts`, `apps/chat-api/src/config/csp.ts`,
  `apps/chat-api/src/config/env/server.env.ts`, their tests.
- `apps/chat-api/README.md`, `apps/chat-api/.env.template`.
- No frontend, API contract or client-config change. Defaults keep today's
  behaviour for sign-in deployments; a no-sign-in deployment loses only the
  placeholder CORS headers, which no page on another origin could use.
