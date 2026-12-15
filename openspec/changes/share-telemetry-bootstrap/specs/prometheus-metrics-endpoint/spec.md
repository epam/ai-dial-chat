## MODIFIED Requirements

### Requirement: Prometheus host and port configuration
The application SHALL read the Prometheus listener's bind host and port from
`OTEL_EXPORTER_PROMETHEUS_HOST` and `OTEL_EXPORTER_PROMETHEUS_PORT`, defaulting to `127.0.0.1` and
`9464` respectively, since the underlying Prometheus exporter package does not read these
variables itself. The `127.0.0.1` default keeps the unauthenticated scrape endpoint off any
externally reachable interface unless an operator explicitly opts in by setting
`OTEL_EXPORTER_PROMETHEUS_HOST` (e.g. `0.0.0.0` for a sidecar/agent scraping across the pod
network). An empty `OTEL_EXPORTER_PROMETHEUS_HOST` SHALL be treated as unset. The same rule
SHALL apply to `apps/chat-api` and `apps/mcp-app-sandbox`, which share one implementation.

#### Scenario: Default host and port
- **WHEN** the Prometheus exporter is enabled with neither variable set
- **THEN** the listener binds to `127.0.0.1:9464`

#### Scenario: Empty host stays on loopback
- **WHEN** the Prometheus exporter is enabled with `OTEL_EXPORTER_PROMETHEUS_HOST` set to an empty
  string
- **THEN** the listener binds to `127.0.0.1`, not to every interface

#### Scenario: Custom port
- **WHEN** the Prometheus exporter is enabled with `OTEL_EXPORTER_PROMETHEUS_PORT=9500`
- **THEN** the listener binds to port `9500`
