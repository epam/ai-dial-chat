## ADDED Requirements

### Requirement: OpenTelemetry packages declared where they are imported

Every workspace project that imports an `@opentelemetry/*` package, whether as a value or as a type only, SHALL declare that package in its own `package.json`. Production source imports go in `dependencies`, and imports made only from specs go in `devDependencies`. It SHALL NOT rely on the package arriving transitively through another `@opentelemetry/*` dependency. An experimental (`0.x`) package SHALL be declared at the same `^0.<minor>.0` range as the other experimental OpenTelemetry packages in that manifest, and a stable package at the same `^<major>.<minor>.0` range as the other stable ones. A project SHALL NOT declare an `@opentelemetry/*` package that none of its files import. A package that the SDK pulls in transitively stays installed without a declaration. This applies today to `apps/chat-api/package.json` and `apps/mcp-app-sandbox/package.json`. Both import the `Instrumentation` type from `@opentelemetry/instrumentation` in `src/telemetry/otel-sdk.ts`, so both declare it in `dependencies`. `apps/chat-api` imports nothing from `@opentelemetry/sdk-trace-node`, so it does not declare it.

#### Scenario: Type-only import is declared

- **WHEN** `apps/chat-api/src/telemetry/otel-sdk.ts` or `apps/mcp-app-sandbox/src/telemetry/otel-sdk.ts` imports a type from `@opentelemetry/instrumentation`
- **THEN** the `dependencies` of that app's `package.json` list `@opentelemetry/instrumentation` at the range of the app's other experimental OpenTelemetry packages
- **AND** `npm run knip` reports no unlisted `@opentelemetry/*` import in either app

#### Scenario: Transitive-only package is not declared

- **WHEN** no file of `apps/chat-api` imports `@opentelemetry/sdk-trace-node`
- **THEN** `apps/chat-api/package.json` does not declare it
- **AND** `package-lock.json` still installs it as a dependency of `@opentelemetry/sdk-node`, so tracing behaves exactly as before
