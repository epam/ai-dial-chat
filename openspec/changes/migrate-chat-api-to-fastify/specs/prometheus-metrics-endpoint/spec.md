## MODIFIED Requirements

### Requirement: Dedicated Prometheus scrape endpoint
The application SHALL expose a Prometheus-compatible metrics scrape endpoint on a dedicated HTTP
listener, independent of the main Nest application port, when the Prometheus metrics
exporter is selected.

#### Scenario: Prometheus exporter enabled
- **WHEN** the SDK is enabled with `OTEL_METRICS_EXPORTER` including `prometheus`
- **THEN** an HTTP listener starts on the configured Prometheus host/port
- **AND** a `GET /metrics` request to that listener returns a `200` response with content type
  `text/plain`

#### Scenario: Prometheus exporter not selected
- **WHEN** the SDK is enabled with `OTEL_METRICS_EXPORTER=otlp` only
- **THEN** no Prometheus HTTP listener is started

#### Scenario: SDK disabled
- **WHEN** `OTEL_SDK_DISABLED` is `true` (the default)
- **THEN** no Prometheus HTTP listener is started regardless of `OTEL_METRICS_EXPORTER`
