## MODIFIED Requirements

### Requirement: Upload mode and OTEL exporters are string enums

`chat-api` SHALL model these value sets as string enums, not literal unions:

- `UploadMode` with `Overwrite = 'overwrite'` and `CreateOnly = 'create-only'`, in `apps/chat-api/src/files/types/upload-mode.enum.ts`;
- `SingleSignalExporter` with `Otlp = 'otlp'` and `None = 'none'`, and `MetricsExporter` with `Otlp = 'otlp'` and `Prometheus = 'prometheus'`, in `libs/server-telemetry/src/otel-config.ts`, which `chat-api` and `mcp-app-sandbox` import from `@epam/ai-dial-server-telemetry`.

Code that validates, documents or compares these values SHALL use the enum members or `Object.values(...)` of the enum rather than repeating the literals. The `uploadMode` validation message, its OpenAPI `enum` list and order, and the parsed OTEL configuration for every `OTEL_*_EXPORTER` input SHALL stay as they are.

#### Scenario: Upload mode contract is unchanged

- **WHEN** `npm run openapi` runs after the change, and a request sends `uploadMode=bogus`
- **THEN** `libs/chat-api-client/openapi.json` has no diff, and the 400 response carries the same `uploadMode must be one of the following values: overwrite, create-only` message as before

#### Scenario: OTEL parsing is unchanged

- **WHEN** `parseOtelConfig` receives `OTEL_METRICS_EXPORTER` unset, `'otlp,prometheus'`, `'none'`, or `OTEL_TRACES_EXPORTER='none'`
- **THEN** it returns the same exporter lists and modes as before: `[prometheus]`, `[otlp, prometheus]`, `[]` and `none` respectively
