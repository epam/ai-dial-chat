## ADDED Requirements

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
