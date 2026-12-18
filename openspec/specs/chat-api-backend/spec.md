## Purpose

Define the Chat API application's bootstrap, security, validation, health,
shared in-memory cache, and theme-service requirements.

The BFF does not enforce global or per-route request-rate limits. Upstream rate-limit
responses follow the error mapping defined by each domain.

## Requirements

---

### Requirement: Environment variable validation at startup

The application SHALL validate required environment variables at bootstrap using a `class-validator`-decorated `EnvironmentVariables` class passed to `ConfigModule.forRoot({ validate })`. The application SHALL fail fast with a clear `Environment validation failed` error if a required variable — `DIAL_CORE_URL`, `AUTH_SESSION_SECRET` (a 64-character hex string), or `AUTH_CALLBACK_BASE_URL` (a URL) — is missing or invalid, or if an optional variable that is set is invalid (for example `THEMES_CONFIG_URL`, which is optional but must be a URL when present). `DIAL_API_KEY` is optional.

When `AUTH_SIGN_IN_DISABLED` is `true`, `DIAL_CORE_URL`, `AUTH_SESSION_SECRET` and `AUTH_CALLBACK_BASE_URL` SHALL NOT be required: an unset one SHALL get a placeholder (`http://dial-core.invalid`, a random per-process secret, `http://localhost:{PORT}` with `PORT` parsed as an integer). Startup SHALL still fail when `AUTH_SIGN_IN_DISABLED` is combined with an identity provider, `AUTH_ANONYMOUS_ENABLED` or `AUTH_HEADER_TOKEN_ENABLED`, or with `MANAGED_CONFIG_MODE` other than `off` and no explicit `DIAL_CORE_URL`.

#### Scenario: Valid environment starts the application

- **WHEN** all required environment variables are present and valid
- **THEN** the application bootstraps successfully

#### Scenario: Missing required variable prevents startup

- **WHEN** a required environment variable is absent
- **AND** `AUTH_SIGN_IN_DISABLED` is not `true`
- **THEN** the application throws a validation error and exits before accepting requests

#### Scenario: No-sign-in mode starts without sign-in or DIAL Core variables

- **WHEN** `AUTH_SIGN_IN_DISABLED=true` and `DIAL_CORE_URL`, `AUTH_SESSION_SECRET` and `AUTH_CALLBACK_BASE_URL` are unset
- **THEN** the application bootstraps with placeholders for them

#### Scenario: No-sign-in mode with managed config needs a DIAL Core URL

- **WHEN** `AUTH_SIGN_IN_DISABLED=true`, `MANAGED_CONFIG_MODE` is `shadow` or `active` and `DIAL_CORE_URL` is unset
- **THEN** the application throws a validation error naming `DIAL_CORE_URL` and exits before accepting requests

---

### Requirement: Icon name input validation

`GET /api/themes/icon` SHALL validate the `iconName` query parameter via a DTO (`GetThemeIconDto`) decorated with `@IsString()` and `@Matches(/^[a-zA-Z0-9_.-]+$/)`. Requests with unsafe characters (e.g. path traversal sequences) SHALL return HTTP 400.

#### Scenario: Valid icon name returns SVG

- **WHEN** `iconName` contains only alphanumeric characters, dashes, underscores, and dots (e.g. `icon-light.svg`)
- **THEN** the endpoint returns the SVG content with status 200

#### Scenario: Path traversal attempt returns 400

- **WHEN** `iconName` contains `/` (e.g. `../secret`) or other characters outside the allowlist
- **THEN** the endpoint returns HTTP 400

#### Scenario: Missing iconName returns 400

- **WHEN** the `iconName` query parameter is absent
- **THEN** the endpoint returns HTTP 400

---

### Requirement: Proper HTTP error codes from ThemeService

`ThemeService` SHALL throw typed NestJS HTTP exceptions rather than returning `null`:
- `NotFoundException` (404) when a requested icon is not found at the external service
- `ServiceUnavailableException` (503) when the external themes service is unreachable
- `BadGatewayException` (502) when the external service returns an invalid response

#### Scenario: Icon not found returns 404

- **WHEN** the external themes service returns a 404 for the requested icon
- **THEN** `GET /api/themes/icon` returns HTTP 404 to the client

#### Scenario: Themes service unavailable returns 503

- **WHEN** the external themes service is unreachable (network error or timeout)
- **THEN** `GET /api/themes` and `GET /api/themes/icon` return HTTP 503

---

### Requirement: NestJS Logger in ThemeService

`ThemeService` SHALL use a class-level NestJS `Logger` instance (`private readonly logger = new Logger(ThemeService.name)`) for all log output. `console.log` calls SHALL be replaced with structured logger calls at the appropriate log level (`debug`, `log`, `warn`, `error`).

#### Scenario: Theme fetch logged at debug level

- **WHEN** `getThemeIcon` is called
- **THEN** the fetch attempt is logged via `this.logger.debug()`, not `console.log`

---

### Requirement: Health check endpoint

The application SHALL expose `GET /api/health` returning HTTP 200 with a JSON body containing at minimum `{ "status": "ok" }`. This endpoint SHALL be exempt from authentication.

The response body SHALL additionally include a `buildId` string field: a stable identifier for the running deployment, computed once when the application process starts (no dedicated deploy-time environment variable required). When the built frontend's `index.html` is available (the `ai-dial-chat` image), `buildId` SHALL be derived by hashing that file, so it changes whenever a new deployment replaces the served frontend static assets. When no built frontend is available (the BFF-only `ai-dial-chat-bff` image, or local development running only `chat-api`), `buildId` SHALL be derived by hashing the resolved app version, the same value reported as `version`, so it changes whenever a deployment with a different version replaces the running one. In both cases `buildId` SHALL stay constant across repeated calls against the same running process, and every pod serving the same deployed image with the same configuration SHALL report the same `buildId`. This field is the mechanism the frontend uses to detect that a newer build has been deployed while a tab is open (see the `frontend-new-version-reload` capability).

The response body SHALL additionally include a `version` string field carrying the same value as
the `config.appVersion` field of the client config response: the `CHAT_VERSION` environment
variable when it is set and non-blank, otherwise the `version` field of the workspace root
`package.json` (the only manifest the release pipeline stamps). Both surfaces SHALL derive it from the shared `resolveAppVersion`
helper (`apps/chat-api/src/common/utils/app-version.ts`, see the `chat-version-display`
capability), so one deployment can never report two different versions on two endpoints.

#### Scenario: Health check returns 200

- **WHEN** `GET /api/health` is called
- **THEN** the response is HTTP 200 with `{ "status": "ok" }`

#### Scenario: Health check version matches the client config version

- **WHEN** `CHAT_VERSION=2026.08.10-a1b2c3d` is set and `GET /api/health` is called
- **THEN** the response `version` is `"2026.08.10-a1b2c3d"`, the same value `GET /api/v1/app-config`
  reports as `config.appVersion`
- **AND WHEN** `CHAT_VERSION` is unset or blank
- **THEN** `version` falls back to the `version` field of the workspace root `package.json` and is never
  an empty string or a placeholder

#### Scenario: Health check includes a stable build identifier

- **WHEN** `GET /api/health` is called twice against the same running deployment
- **THEN** both responses include the same non-empty `buildId` string, for example:
  ```json
  {
    "status": "ok",
    "timestamp": "2026-05-07T20:00:00.000Z",
    "version": "1.0.0",
    "buildId": "3f9a1c2b8e7d"
  }
  ```

#### Scenario: Build identifier changes across deployments

- **WHEN** a new version of the application is deployed with a rebuilt frontend `index.html`
- **THEN** subsequent calls to `GET /api/health` return a `buildId` different from the one returned by the previous deployment

#### Scenario: No built frontend on disk derives the build identifier from the version

- **WHEN** the backend process starts without a built frontend `dist/index.html` available (the BFF-only image, or local development running only `chat-api`)
- **THEN** `buildId` is the 12-character hex prefix of the SHA-256 of the resolved app version, is non-empty, and stays the same for the lifetime of that process without requiring any additional configuration

#### Scenario: BFF-only build identifier changes with the version

- **WHEN** a BFF-only deployment reporting `version: "1.4.0"` is replaced by one reporting `version: "1.4.1"` (via the stamped root `package.json` or `CHAT_VERSION`)
- **THEN** the `buildId` returned after the replacement differs from the one returned before it

---

### Requirement: Security headers via Helmet

The application SHALL apply `helmet()` middleware in `apps/chat-api/src/bootstrap.ts` to set standard HTTP security
headers (CSP, HSTS, X-Frame-Options, etc.) on all responses. The configured
Cross-Origin-Opener-Policy SHALL be `same-origin-allow-popups` so cross-origin OAuth provider
navigation does not sever the initiating Chat tab's popup reference; OAuth popups SHALL
independently clear their own `window.opener` before external navigation to retain
reverse-tabnabbing protection.

#### Scenario: Security headers present on API responses

- **WHEN** any API endpoint is called
- **THEN** the response includes `X-Content-Type-Options: nosniff`, and includes `X-Frame-Options` unless iframe embedding origins are allowlisted (helmet's `frameguard` is disabled in that case and the CSP `frame-ancestors` directive governs embedding)

#### Scenario: OAuth-compatible opener policy

- **WHEN** any Chat page is served through the API application
- **THEN** its `Cross-Origin-Opener-Policy` response header is
  `same-origin-allow-popups`

---

### Requirement: In-memory caching for theme configuration

`ThemeService.getThemes()` SHALL cache the result under `themes:config` using the shared
`@nestjs/cache-manager` cache and its default TTL of 5 minutes. Subsequent calls while the
entry remains present and unexpired SHALL return the cached value without making a new
external HTTP request. Expiration, capacity eviction, or explicit invalidation SHALL cause
the next call to fetch and cache a fresh result.

#### Scenario: Second call returns cached result

- **WHEN** `GET /api/themes` is called again after the first call completes, within the cache TTL
- **AND** the cached entry has not been evicted or explicitly invalidated
- **THEN** the external themes service receives only one HTTP request

#### Scenario: Evicted theme configuration is fetched again

- **WHEN** `themes:config` is evicted because the shared cache reaches its capacity
- **AND** `GET /api/themes` is called again before the original TTL would have expired
- **THEN** the external themes service receives a new HTTP request
- **AND** the successful result is cached under `themes:config`

---

### Requirement: Bounded shared application cache

`AppModule` SHALL own one global in-memory cache shared by backend services in each
application process. The cache SHALL retain at most 100 entries across all service keys
and SHALL evict the least recently used entry when adding a new entry at capacity.
Successful reads SHALL refresh an entry's recency for eviction. This limit SHALL apply
to the number of entries, regardless of their individual byte sizes.

The cache SHALL use a default TTL of 300,000 milliseconds and SHALL honor per-entry TTL
overrides in milliseconds. A TTL of zero SHALL disable time-based expiration while
leaving the entry subject to capacity eviction and explicit invalidation. Expired
entries SHALL return a cache miss on reads. A background sweep SHALL run every 60
seconds and physically remove expired entries even when their keys are never read again.

The cache SHALL preserve object references and `Buffer` values without cloning or
serialization. Explicit deletion SHALL remove the selected key, and clearing SHALL
remove all entries. When the Nest application module is destroyed, the cache SHALL
stop its cleanup timer and release its retained entries.

#### Scenario: Least recently used entry is evicted at capacity

- **WHEN** 100 distinct unexpired entries have been cached
- **AND** the oldest entry is read successfully before a 101st distinct entry is written
- **THEN** the least recently used entry is evicted and the recently read entry remains
- **AND** the new entry is present and the stored entry count is 100

#### Scenario: Expired entries are removed without further reads

- **WHEN** a cached entry expires and its key is never read again
- **THEN** the next background sweep physically removes the entry
- **AND** unexpired entries remain cached

#### Scenario: Repeated unique keys do not accumulate indefinitely

- **WHEN** successive batches of 1,000 distinct keys are written with a 20-millisecond TTL
- **THEN** the stored entry count is at most 100 after each write
- **AND** after each batch expires and a background sweep runs, none of its entries remain

#### Scenario: Default TTL and per-entry overrides are honored

- **WHEN** entries are written with no TTL override, a 30,000-millisecond TTL, and a
  600,000-millisecond TTL, respectively, without subsequent eviction or invalidation
- **THEN** reads after 30 seconds return a miss for the short-lived entry
- **AND** the default entry remains readable until its 5-minute TTL expires
- **AND** the entry with the longer override remains readable until its 10-minute TTL expires

#### Scenario: Zero TTL disables expiration

- **WHEN** an entry is written with a TTL of zero
- **THEN** elapsed time and background sweeps do not expire it
- **AND** it remains subject to capacity eviction and explicit invalidation

#### Scenario: Binary values and object references are preserved

- **WHEN** a `Buffer` containing binary icon data and a configuration object are cached
- **THEN** reads before expiration or eviction return the original `Buffer` and object references
- **AND** the binary bytes remain unchanged

#### Scenario: Explicit deletion and clearing release entries

- **WHEN** a service deletes a cached key
- **THEN** that key is physically removed and other entries remain
- **WHEN** the cache is cleared
- **THEN** no entries remain

#### Scenario: Application shutdown releases cache resources

- **WHEN** the Nest application module is destroyed
- **THEN** the background cleanup timer is stopped
- **AND** all entries retained by the cache are cleared

---

### Requirement: Supported NestJS framework version

The application SHALL run on a NestJS major version that is on the `latest` (non-`legacy`)
dist-tag for `@nestjs/core` at the time of release. `apps/chat-api`'s and
`apps/mcp-app-sandbox`'s `@nestjs/common`, `@nestjs/core`, and `@nestjs/platform-express`
dependency ranges SHALL resolve to the same NestJS major version as each other within an
application.

#### Scenario: Framework and platform-adapter majors match

- **WHEN** `apps/chat-api/package.json` is inspected
- **THEN** `@nestjs/common`, `@nestjs/core`, and `@nestjs/platform-express` all resolve to the
  same major version (`^12.0.0` or higher)

#### Scenario: Companion packages resolve to a compatible major

- **WHEN** `apps/chat-api/package.json` is inspected
- **THEN** `@nestjs/config`, `@nestjs/swagger`, and `@nestjs/cache-manager` each resolve to a
  version documented as compatible with the installed `@nestjs/core` major in that package's own
  release notes

### Requirement: Nest applications run as a native ES module bundle

`apps/chat-api` and `apps/mcp-app-sandbox` SHALL each build into an ES module application bundle,
`dist/app.mjs`, that loads every `node_modules` package and every Node built-in through `import`,
plus a CommonJS launcher, `dist/main.js`, that is the only supported entry point. The launcher
SHALL register the OpenTelemetry ESM loader hook (see the `observability-telemetry` capability,
"Telemetry initialization order") and then dynamically import `./app.mjs`. A failure while
importing `app.mjs` SHALL log the error and exit the process with a non-zero code.

Neither application's webpack configuration SHALL declare a `resolve.alias` entry that stubs out
or redirects a `node_modules` package (the former `NESTJS_RESOLVE_ALIASES` in
`apps/chat-api/webpack.shared.js`). Neither application's source `package.json` SHALL declare
`"type": "module"`. Application TypeScript SHALL compile with `module: esnext` and
`moduleResolution: bundler`, so relative imports keep omitting file extensions.

There is no state owner: this is a build and runtime contract. No endpoint, environment variable,
feature flag, cache, or user-visible string is introduced.

#### Scenario: Build emits the launcher and the ES module bundle

- **WHEN** `npm exec nx build chat-api` or `npm exec nx build mcp-app-sandbox` completes
- **THEN** the app's `dist` folder contains `main.js` and `app.mjs`
- **AND** `app.mjs` contains no `createRequire`-based external and no `require(` call for a
  `node_modules` package

#### Scenario: Entry point is unchanged for operators

- **WHEN** an operator starts an application with `node apps/<app>/dist/main.js`, as both
  Dockerfiles and `npm run start:api` do
- **THEN** the application boots and logs "Nest application successfully started"

#### Scenario: Application bundle fails to load

- **WHEN** `main.js` cannot import `app.mjs` (for example, a missing package)
- **THEN** the error is written to stderr and the process exits with a non-zero code instead of
  hanging

#### Scenario: No resolve stubs

- **WHEN** `apps/chat-api/webpack.config.js`, `apps/chat-api/webpack.hmr.config.js`, or
  `apps/mcp-app-sandbox/webpack.config.js` is inspected
- **THEN** none declares a `resolve.alias` entry for a `node_modules` package

#### Scenario: Built-in path helpers resolve in ESM

- **WHEN** `chat-api` resolves the frontend or overlay-sandbox root path in `static-assets.ts`
  without an explicit base directory
- **THEN** the base directory comes from `import.meta.dirname`, and the candidates are the same
  paths the CommonJS bundle resolved relative to `dist`

### Requirement: Global validation error response contract

`apps/chat-api` SHALL build its global `ValidationPipe` from one exported factory, used by
`apps/chat-api/src/bootstrap.ts` and by the validation contract e2e spec. The pipe options SHALL stay
`{ whitelist: true, forbidNonWhitelisted: true, transform: true }`. A rejected request SHALL get
a `400 Bad Request` whose JSON body is exactly:

```json
{
  "statusCode": 400,
  "message": ["name must be a string", "property bogus should not exist"],
  "error": "Bad Request",
  "traceparent": "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01"
}
```

- `message` SHALL be a flat `string[]` of every failed constraint message, nested properties
  included, with no parent-path prefix.
- `traceparent` SHALL be present only under the `trace-error-body-enrichment` capability's rules.
- The pipe SHALL NOT set `errorFormat`. The `message` shape `getApiErrorDetails` reads
  (`libs/chat-hooks/src/api-error/api-error.ts`) SHALL stay `string | string[]`.
- The existing warn-level `{ property, constraints }` log from the
  `external-service-authentication` capability SHALL be kept, without the submitted `value`.

#### Scenario: Missing required field

- **WHEN** a request body omits a required string field `name` of a DTO validated by the global
  pipe
- **THEN** the response is `400` with `statusCode` `400`, `error` `"Bad Request"`, and a
  `message` array that contains that field's constraint messages (for example
  `"name must be a string"`)

#### Scenario: Unknown property rejected by forbidNonWhitelisted

- **WHEN** a request body has a property `bogus` the DTO does not declare
- **THEN** the response is `400` and `message` contains `"property bogus should not exist"`

#### Scenario: Nested property failure has no path prefix

- **WHEN** a request body's nested object fails a constraint on its `name` property
- **THEN** `message` contains the constraint message without a parent-path prefix (for example
  `"name must be a string"`, not `"child.name must be a string"`)

#### Scenario: Traceparent appended to the validation body

- **WHEN** tracing is enabled, a server span is active, and a request fails validation
- **THEN** the 400 body also carries a `traceparent` property equal to the active span's W3C
  value, and `statusCode`, `message` and `error` are unchanged

#### Scenario: Specs and production share one pipe configuration

- **WHEN** the validation contract e2e spec builds its Nest application
- **THEN** it registers the same exported factory `bootstrap.ts` uses, not a hand-written
  `ValidationPipe`
