## 1. CORS in no-sign-in mode

- [x] 1.1 Add `resolveCorsOrigin` and `CORS_DISABLED_OPTIONS` to `apps/chat-api/src/config/cors.ts` and use them in `apps/chat-api/src/bootstrap.ts`.
  - Verification: `apps/chat-api/src/config/tests/cors.spec.ts`
- [x] 1.2 Tests: placeholder → off; origins compared (path, trailing slash); separate frontend keeps CORS; sign-in enabled unchanged; disabled options send no headers.

## 2. SPA fallback for missing files

- [x] 2.1 In `apps/chat-api/src/app/static-assets.ts`, skip the fallback for a path whose last segment has an extension when `Accept` lacks `text/html`.
- [x] 2.2 Tests in `apps/chat-api/src/app/tests/static-assets.spec.ts`: `/crossdomain.xml`, `/robots.txt`, `/sitemap.xml`, a nested file → 404; browser navigation to a dotted route and a route without extension keep the fallback.

## 3. `CSP_IMG_SRC_ALLOW_HTTPS`

- [x] 3.1 Declare the variable in `apps/chat-api/src/config/env/server.env.ts` (strict boolean, default `true`) and list it in `apps/chat-api/src/config/tests/environment-composition.spec.ts`.
- [x] 3.2 Thread `allowAnyHttpsImages` through `createHelmetOptions`, `createFrontendMiddleware` and `bootstrap.ts`.
- [x] 3.3 Tests: parsing in `apps/chat-api/src/config/tests/validation.spec.ts`; global policy in `apps/chat-api/src/config/tests/csp.spec.ts`; every HTML policy in both modes in `apps/chat-api/src/app/tests/static-assets.spec.ts`.

## 4. Docs and verification

- [x] 4.1 `apps/chat-api/README.md` (no-sign-in mode, CORS, CSP, static serving, env table) and `apps/chat-api/.env.template`.
- [x] 4.2 `npm run validate:specs`, `npm run validate:docs`, chat-api tests, typecheck and lint.
After release, outside this change: a browser check of a no-sign-in page with `CSP_IMG_SRC_ALLOW_HTTPS=false`, and a rescan of the deployed page.
