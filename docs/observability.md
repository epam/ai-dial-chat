# Backend observability

The standalone MCP Apps sandbox proxy has its own, smaller opt-in setup (HTTP server metrics only); see the [sandbox README](../apps/mcp-app-sandbox/README.md#observability).

The backend exports OpenTelemetry metrics, traces, and logs. For environment variables and
defaults, see the [backend README](../apps/chat-api/README.md#observability).

## Enable collection

Telemetry is disabled by default. For Prometheus metrics only, restart the backend with:

```dotenv
OTEL_SDK_DISABLED=false
OTEL_METRICS_EXPORTER=prometheus
OTEL_TRACES_EXPORTER=none
OTEL_LOGS_EXPORTER=none
```

Check the separate metrics listener from inside the process or pod's network namespace:

```bash
curl http://127.0.0.1:9464/metrics
```

For an external scraper, set `OTEL_EXPORTER_PROMETHEUS_HOST=0.0.0.0` and configure scraping on
port `9464`, path `/metrics`. This listener is unauthenticated: restrict network access.
The exporter does not create a scrape target or Grafana data source.

For an existing OTLP collector:

```dotenv
OTEL_SDK_DISABLED=false
OTEL_METRICS_EXPORTER=otlp
OTEL_TRACES_EXPORTER=otlp
OTEL_LOGS_EXPORTER=otlp
OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
```

Replace the collector address. These exporters use HTTP/JSON; `OTEL_EXPORTER_OTLP_PROTOCOL`
does not switch them to protobuf or gRPC. `OTEL_METRICS_EXPORTER=otlp,prometheus` enables both
metric paths, but ingesting both copies will double-count the same process.

## Import the dashboard examples

In Grafana, open **Dashboards → New → Import**, upload a JSON file, and select the Prometheus
data source containing the backend metrics. To replace an existing dashboard, use its UID.
Maintain the version-controlled JSON directly.

| Dashboard                                                                                 | Use it for                                                                          |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| [00 — HTTP overview](examples/dashboards/00-bff-overview-http.json)                       | Arrivals, in-flight requests, outcomes, latency, route rankings, and scrape health. |
| [01 — HTTP handlers](examples/dashboards/01-bff-http-handlers.json)                       | Nest handler counts, recorded errors, and mean latency.                             |
| [02 — Conversation generations](examples/dashboards/02-bff-conversation-generations.json) | Relay outcomes, duration, and time to first text delta.                             |
| [03 — Routing and streaming](examples/dashboards/03-bff-routing-streaming.json)           | API selection, capability failures, unknown Responses events, and title delivery.   |
| [04 — Runtime diagnostics](examples/dashboards/04-runtime-diagnostics.json)               | Memory by kind, SSE operations, and retained generations.                           |
| [05 — Auth and sessions](examples/dashboards/05-bff-auth-sessions.json)                   | Login, callback, refresh, authorization, and logout.                                |
| [06 — Endpoint usage](examples/dashboards/06-bff-endpoint-traffic.json)                   | Calls per method and endpoint over a selected period.                               |
| [07 — RED overview](examples/dashboards/07-bff-red-overview.json)                         | Completed-response rate, error share, and latency, with route rankings.             |
| [08 — Request latency](examples/dashboards/08-bff-request-latency.json)                   | Whole-period slow endpoints, Core/Analytics/outside timing, and slow traces.        |

Select one workload and ingestion path. The queries expect Prometheus exporter names and
`otel_scope_name="dial-chat-api"`; adapt selectors if a collector renames them. Kubernetes labels
come from collection, not the application. Replica panels preserve `cluster`, `namespace`,
`job`, `pod`, and `instance`; aggregate panels combine the selected workload.

| Filter                               | Scope                                                                                                                                      |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Cluster, Namespace, Scrape job, Pod  | Select the backend workload; `All` can include series without that label.                                                                  |
| Method, Route / Endpoint             | Filter supported HTTP panels. In 00, arrivals and in-flight requests ignore Route.                                                         |
| Outcome                              | Filters terminal outcomes in 06.                                                                                                           |
| Generation API                       | Filters generation measurements; registry gauges include all APIs, and capability failures have no API label.                              |
| Identity provider                    | Filters login, callback, and refresh in 05; authorization and logout include all providers. Choices appear after the first login redirect. |
| Scrape health job                    | Separate exact job name for `up` in 00; defaults to `dial-chat-metrics`.                                                                   |
| Trace datasource, Trace service.name | Optional Tempo search in 00; default service is `@epam/chat-api`.                                                                          |

Dashboards 00–05 start with summaries and named sections:

- **In period:** totals or fractions over the selected range; counts are estimates rounded for display.
- **At range end:** instant gauge observations, including for historical ranges.
- **Recent rate / latency tables:** top ten at the range end over `$__rate_interval`, not period counts.
- **Legend:** `Last *` is the last non-null value; `Max` is the maximum displayed value. `Last *` can be stale.

Missing samples remain missing. Percentage axes scale from zero, and tables and legends scroll
inside their panels. Dashboard 00 shows scrape states as Up/Down and keeps trace setup collapsed.

Dashboard 07 includes completed streams and all statuses; its in-flight card ignores Route.
Summary cards and bar rankings use the selected range end. Quantiles above the last finite
60-second bucket are omitted. Use 00 for separate transport classes and aborted outcomes.

### Count requests per endpoint

Open **06 → All endpoints — requests in period**, choose a range, and sort by count. Each row
shows the method, route template, estimated count, average requests/minute, and traffic share.
Parameter values share one route row. Method, Endpoint, and Outcome filters apply to all traffic
panels. The default range is 24 hours with a five-minute refresh.

The top ten and its trend use the whole-period ranking; the full table includes every recorded
endpoint. The trend uses a symmetric logarithmic axis to keep spikes and small rates visible.
The API-area table groups routes by the first segment after `/vN/`; other matched routes are
`unversioned`.

Counts use per-series `increase(dial_chat_http_response_duration_count[...])` before aggregation.
They handle counter resets but remain scrape-based estimates, not an exact audit trail.
A request contributes when its transport **ends**: completed, aborted, and error outcomes count
by default; open SSE connections do not count yet. Unmatched requests are excluded.

Automatic loads, polling, retries, and failed attempts also count. Request volume does not measure
unique users or successful feature adoption; a missing series does not prove zero usage.

### Investigate slow requests over a day

Open **08 — Request latency**. The default is rolling **last 24 hours**, refreshing every five
minutes; select an absolute range for a calendar day. The endpoint tables show count, mean,
p95/p99, Core/Analytics/outside means, Core share, and counts/shares above duration thresholds.
Rankings by mean duration identify slow endpoints; rankings by accumulated duration identify
where requests spend the most time overall. Method and route template identify each endpoint.
All period statistics use the selected interval, including historical ranges.

The default transport is **ordinary**. Select **streaming** separately for the explicitly
classified SSE routes; long-lived subscriptions measure connection lifetime, which is not
equivalent to a slow REST response. As in the existing classifier, `/chat/completions` is
ordinary even when its payload streams. Counts and durations enter the period when a request
ends; still-open streams are absent. Counts are scrape-based estimates. Percentiles are
histogram estimates and are omitted when they fall beyond the last finite bucket (one hour);
means and slow-tail counts still cover those observations.

**Core** is wall time with at least one outgoing Core request active, including connection,
network, upload and response-body transfer. Parallel calls overlap only once. **Analytics** is
the same measure for DIAL Analytics (ADAS) requests, such as the usage history queries. Time
when Core and Analytics are both active counts in both, so the two plus the outside component
can exceed the total. **Outside Core and Analytics** is the remaining wall time: Chat work,
other dependencies such as the identity provider, scheduling and delivery waits. It is not CPU
time. Work done locally while an upstream is active is part of that upstream's interval; this
split does not prove which component caused a delay. Requests awaiting another request's
coalesced work have no separate upstream call for that wait. Measuring processing inside Core
or ADAS itself requires their own server-side traces.

Expand the optional **individual slow requests** section and select a Tempo source, service and
minimum duration. Its table shows individual timing spans and their four durations; the span
link opens the corresponding trace. Trace filters are separate from the Prometheus workload,
route and outcome filters. Results are sorted by duration **among returned matches**: sampling,
retention and search limits mean they are not guaranteed to be the globally slowest calls of
the day. Enable trace export and configure Tempo ingestion to populate this section.

Deploy the backend instrumentation before importing 08. During rolling deployment it covers
only upgraded instances, and data accumulates from deployment onward; old metrics cannot
reconstruct the split. Use one ingestion path. Do not combine the new component metrics with
old transport or handler totals, or subtract independently computed percentiles.

The existing dashboards retain distinct purposes: 00/07 show recent operational latency,
01 measures handlers including dependencies, 02 measures generation relays, 03 diagnoses
routing/streaming, 04 shows runtime state, 05 covers auth, and 06 counts endpoint traffic.
Selecting 24 hours in 00/07 does not turn their **recent** route rankings into daily rankings.

### If the scrape-health panel shows No samples

Find the backend's target in Explore and copy its `job` into **Scrape health job**:

```promql
group by (job, pod, instance) (up{namespace="<namespace>"})
```

This job can differ from the application metrics' job. If the target has no Kubernetes labels,
remove those matchers from the panel query. An OTLP/remote-write-only source may have no `up`.
For job names containing quotes, check the escaped matcher in Query Inspector.

### If every panel shows No samples

Run these in the intended data source without dashboard variables:

```promql
dial_chat_generations_active
dial_chat_generations_active{otel_scope_name="dial-chat-api"}
```

The gauge is emitted even with no generations. If both are empty, check exporter, collection,
time range, and metric names. If only the second is empty, inspect the scope label. Then narrow
the dashboard filters. Do not replace missing telemetry with zero.

## Metric contracts

Names below are from the pinned Prometheus exporter: dots become underscores, counters gain
`_total`, and histogram families have `_bucket`, `_sum`, and `_count` series. No unit suffix is
added. Histograms also carry `le`; deployment and exporter scope labels are additional.

### HTTP transport lifecycle

| Prometheus family                                     | Measurement                          | Application labels                                                                                                                   |
| ----------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `dial_chat_http_requests_started_total`               | Observed arrivals                    | `http_request_method`                                                                                                                |
| `dial_chat_http_requests_active`                      | Unsettled HTTP requests              | `http_request_method`                                                                                                                |
| `dial_chat_http_response_duration_{bucket,sum,count}` | Terminal transport duration, seconds | `http_request_method`, `http_route`, `dial_chat_http_outcome`, `dial_chat_http_transport_kind`, optional `http_response_status_code` |
| `http_server_request_duration_{bucket,sum,count}`     | Nest handler duration, seconds       | `http_request_method`, `http_route`, `http_response_status_code`                                                                     |

Transport monitoring starts on Node's `request` event after the HTTP adapter's registered listener. The `http.route` template is resolved by `resolveRouteTemplate` in `apps/chat-api/src/http/express/route-template.ts`, exported through `src/http`.
It covers guard rejections and unmatched requests, but can miss synchronous preprocessing and
traffic rejected before Node emits that event. Exact raw URLs `/api/health` and `/metrics` are
excluded; query strings and changed prefixes are not normalized. The metrics listener is separate.

Routes are matched templates or `unmatched`; unmatched is not synonymous with 404. Methods are
bounded to GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS, or `unknown`. No raw URLs or user IDs
are labels.

| Transport outcome         | Meaning                                                  |
| ------------------------- | -------------------------------------------------------- |
| `completed`               | Response emitted `finish`, including 4xx/5xx.            |
| `aborted_before_response` | Close/abort before headers; no status label.             |
| `aborted_during_response` | Close/abort after headers.                               |
| `error`                   | Request or response error settled the observation first. |

Only the first terminal event counts. Status is present only after headers; HTTP 200 can
accompany an in-band generation error. Completion does not confirm browser delivery.

`streaming` identifies five fixed `/api/v1/` routes: `conversations/completions`,
`conversations/completions/attach`, `conversations/watch`, `conversations/titles/stream`
(finite — it closes once its titles are delivered), and `client-channel/subscribe`.
Other matched routes, including `chat/completions`, are `ordinary`. A custom API prefix needs
classifier changes.

The Nest histogram starts after guards and measures handler execution, including downstream
pipeline errors. It omits guard/static responses, and its timing and error status can differ
from transport measurements. Do not merge the two populations.
See [transport instruments](../apps/chat-api/src/telemetry/http-lifecycle-metrics.ts) and the
[handler interceptor](../apps/chat-api/src/common/interceptors/metrics.interceptor.ts).

### HTTP duration sources

`http_server_request_duration` has one source, the `dial-chat-api` scope (`MetricsInterceptor`).
`@opentelemetry/instrumentation-http` always records a histogram with the same name, so the SDK
drops it with a metric view (`buildMetricViews` in `apps/chat-api/src/telemetry/otel-sdk.ts`).
That library series covered requests rejected before Nest interceptors run (unmatched routes,
guard rejections); count those with `dial_chat_http_response_duration`.

`http_client_request_duration_{bucket,sum,count}` measures outbound calls and has two disjoint
scopes. Filter on both, or on neither, for total outbound latency:

| Scope                                   | Outbound calls                                                                      | Application labels                                                                                                                          |
| --------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `@opentelemetry/instrumentation-undici` | `fetch`, which carries DIAL Core and the other first-party upstream calls           | `http_request_method`, `server_address`, `server_port`, `url_scheme`, `network_protocol_version`, `http_response_status_code`, `error_type` |
| `@opentelemetry/instrumentation-http`   | Node `http`/`https`, for example `openid-client` OIDC discovery and token exchanges | `http_request_method`, `server_address`, `server_port`, `network_protocol_version`, `http_response_status_code`, `error_type`               |

`error_type` appears only on failed calls.

### Request timing attribution

| Prometheus family                                          | Measurement / labels                                                                                                                                                                             |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `dial_chat_http_request_phase_duration_{bucket,sum,count}` | Seconds per terminal request; `dial_chat_http_phase` = `total`, `core`, `analytics`, or `chat`, plus the transport duration's method, route, outcome, transport-kind and optional status labels. |

The [timing middleware](../apps/chat-api/src/telemetry/request-timing.ts) starts before cookies,
body parsing and guards and ends at the first finish, close, abort or error. It excludes the
same exact probe URLs as other telemetry. It does not include work before that middleware,
and its population/boundary differs from the raw HTTP listener. All four phases are recorded
together, including zero Core and Analytics time for requests without such calls.
`chat = total − (Core ∪ Analytics)`: time when Core and DIAL Analytics calls overlap counts in
both `core` and `analytics` but leaves `chat` once, so `core + analytics + chat` equals `total`
only when they never overlap. Before this phase existed, DIAL Analytics wait time was part of
`chat`; compare `chat` across that release with care.

The [upstream observer](../apps/chat-api/src/telemetry/upstream-request-timing.ts) tags the shared
`DialClientService.fetchCore` transport, including SDK calls and direct Core escape hatches, and
the `DialClientService.uploadCore` transport used for streamed file uploads, as Core. It tags the
`DialAnalyticsClientService` transport, which every DIAL Analytics (ADAS) SDK call uses, as
Analytics. Undici request creation starts an interval; body completion or error ends it,
including an ADAS error body that the transport cancels unread. This includes client
queueing/connection establishment and transfer, not just the wait for headers. Failures before
request creation accrue no interval. Other native fetches (themes, OIDC/identity provider and
other dependencies) are not tagged and count as `chat`.
Each request-local union is clipped at the incoming request's terminal event. Background
generation/persistence after disconnect cannot extend the closed request's timing.

Finite bucket boundaries in seconds are `0.005, 0.01, 0.025, 0.05, 0.075, 0.1, 0.25, 0.5,
0.75, 1, 2.5, 5, 10, 30, 60, 120, 300, 600, 1800, 3600`. This is a new family; the existing
60-second transport histogram is unchanged. No URL, token, user, conversation or trace ID is
a metric label. Metrics-only collection works without trace export.

When traces are exported, an internal `request.timing METHOD route` span carries
`dial.chat.http.request.timing=true` and `dial.chat.http.duration.total`, `.core`, `.analytics`, and `.chat`
attributes in seconds, together with the bounded request attributes. It ends at the same
terminal boundary and parents the handler's downstream spans. Timing collection is inactive
when telemetry is disabled, or when both metric and trace exporters are disabled.

### Conversation generation measurements

| Prometheus family                                   | Measurement / labels                                             |
| --------------------------------------------------- | ---------------------------------------------------------------- |
| `generation_requests_total`                         | Relay terminal outcomes; `generation_api`, `outcome`.            |
| `generation_time_to_first_delta_{bucket,sum,count}` | Seconds to first visible text; `generation_api`.                 |
| `generation_stream_duration_{bucket,sum,count}`     | Upstream relay duration in seconds; `generation_api`, `outcome`. |
| `generation_capability_resolution_total`            | `outcome`; `generation_api` only when resolved.                  |
| `generation_responses_unknown_events_total`         | Unrecognized events by sanitized `event_type`.                   |
| `generation_foreground_outcomes_total`              | Stored-lock outcomes of non-background generations; `outcome`.   |

- These cover conversation generation, not the separate `/chat/completions` endpoint.
  `generation_api` is `responses` or `chat_completions`; there are no model/deployment labels.
- `generation_requests_total` records relay endings **before persistence**, excluding pre-relay
  failures. `aborted` combines stop, timeout, shutdown, and other causes. A completed relay does
  not prove a saved conversation.
- First delta starts before the upstream call, after preflight, and records at relay end only
  if nonempty text appeared. Tool-only output is excluded; this is not browser latency.
- `generation_foreground_outcomes_total` counts the `foregroundGeneration` marker's outcomes:
  `start_conflict` (a second sender refused), `expired_takeover`, `start_failed`,
  `terminal_skipped`, `terminal_conflict`, `stop_stored`, `lock_lost`, `released_before_stream`
  and `release_failed`. A rising `release_failed` or `terminal_conflict` points at storage.
- Capability failures have no API label. Unknown-event series appear only after an event;
  an empty panel is normal. Event types are truncated to 64 characters, not a finite allowlist.

Definitions: [generation metrics](../apps/chat-api/src/conversations/generation/generation-metrics.ts).
Adapter behavior: [Responses integration](responses-api-integration.md).

### Authorization and session decisions

| Prometheus family                                     | Measurement / labels                                                        |
| ----------------------------------------------------- | --------------------------------------------------------------------------- |
| `dial_chat_auth_login_started_total`                  | Login redirects issued; `dial_chat_auth_provider`.                          |
| `dial_chat_auth_callback_duration_{bucket,sum,count}` | Callback processing seconds; provider and `dial_chat_auth_outcome`.         |
| `dial_chat_auth_refresh_duration_{bucket,sum,count}`  | Actual refresh exchange seconds; provider and outcome.                      |
| `dial_chat_auth_refresh_coalesced_total`              | Callers joining an in-flight refresh; provider.                             |
| `dial_chat_auth_authorization_total`                  | Guard decisions; `dial_chat_auth_source`, outcome, `dial_chat_auth_reason`. |
| `dial_chat_auth_logout_total`                         | `dial_chat_auth_result` and `dial_chat_auth_revocation`.                    |

- Login starts are redirects, not successful sign-ins. Callback duration excludes time at the
  identity provider. Callbacks/redirects is an approximate funnel, not a success rate.
- Coalesced callers do not add refresh duration observations; coalescing is per pod.
  `race_absorbed` is a recovered rotation race, not refresh success. `session_expired` means
  the exchange finished after the session deadline.
- `SessionGuard` decisions exclude public routes and `OptionalSessionGuard`. Source is
  `cookie`, `header`, or `none`. A `bucket_unavailable` rejection means valid credentials
  with a DIAL Core failure.
- `cookie_cleared` confirms local logout only. Revocation is `success`, `failed`, or
  `not_attempted`; failed revocation does not fail logout.
- These instruments count operations, not active sessions or users. Labels exclude tokens
  and session IDs. Routine successful auth emits metrics without per-event logs.

For bounded outcomes and reasons, see [auth metrics](../apps/chat-api/src/auth/auth-metrics.ts).

### Process memory and outstanding work

| Series                         | Unit / labels                                                                                                              |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `dial_chat_process_memory`     | Bytes; `kind` = `rss`, `heap_used`, `heap_total`, `external`, `array_buffers`.                                             |
| `dial_chat_sse_active`         | Operations; `kind` = `client_channel`, `conversation_watch`, `generation_attach`, `conversation_titles`, `projects_watch`. |
| `dial_chat_generations_active` | Retained entries; `state` as below.                                                                                        |

Memory kinds overlap: array buffers are part of external memory, and heap total includes heap
used. **Do not sum or stack memory kinds.** Dashboard 04 separates them; its summary sums only
RSS across selected processes. Process RSS is not total pod memory.

SSE counts include asynchronous setup/cleanup, not just connected browsers; ordinary completion
delivery is excluded. A `conversation_titles` stream counts from admission until its owned
reads have detached, so a closed connection can remain counted briefly. Generation counts are process-local registry entries, including preflight,
with all four states emitted even at zero:

| State              | Meaning                                                                                   |
| ------------------ | ----------------------------------------------------------------------------------------- |
| `active`           | Admitted work before cancellation or terminal finalization.                               |
| `cancel_requested` | Cancellation requested; the worker still owns the entry.                                  |
| `finalizing`       | Waiting for the single terminal-save attempt.                                             |
| `settling`         | Finalization or preparation timeout expired; the entry, snapshot and pending call remain. |

State counts are disjoint and can be summed per process. Removing an entry removes its gauge
contribution; a falling count does not prove persistence.

`GENERATION_FINALIZE_TIMEOUT_MS` starts immediately before terminal save. Expiry releases
existing attachment listeners and timers but **does not cancel the write**. The retained key
still rejects another start on the same process with `409` until settlement or restart.
The timeout does not bound total generation lifetime. Preflight is bounded separately by
`GENERATION_PREPARATION_TIMEOUT_MS`, counted from registration until the SSE response opens.
On expiry the request fails with `503`, attachment listeners are released, and the entry stays
`settling` until the abandoned DIAL Core call settles. That call is not cancelled, so a
never-settling call keeps the key until restart. Each abandonment logs one `warn`,
`Abandoning generation preparation past GENERATION_PREPARATION_TIMEOUT_MS at <step>`, where
`<step>` is `hidden_model_check`, `capability_resolution`, `conversation_read` or
`start_state_save`. A late failure of that call logs `Abandoned preparation step failed`.
Once either timeout has released subscribers, a later attach to the `settling` entry
receives `404` and adds no `generation_attach` SSE subscription. Maximum duration and stale handling request cancellation
rather than releasing ownership; stale sweeping runs on registration.

There is no distributed lock or cross-pod ownership transfer. Restart clears local ownership
without confirming remote writes. To investigate retained work, inspect states and memory per
pod and read the conversation back from storage after completion, cancellation, or delayed save.
For details, see the [registry contract](../openspec/specs/generation-registry/spec.md),
[persistence contract](../openspec/specs/backend-owned-generation-persistence/spec.md), and
[runtime instruments](../apps/chat-api/src/telemetry/runtime-metrics.ts).

### Managed configuration

Emitted only when `MANAGED_CONFIG_MODE` is `shadow` or `active`
([managed configuration](./managed-config-schema.md#runtime-reading-and-activation)).
`instance` comes only from `MANAGED_CONFIG_INSTANCES` (at most 16); every other label is a fixed
value or a registry key. No payload, value, role, credential or revision ID is a label.

| Prometheus family                                              | Measurement                                         | Application labels                                                                                                              |
| -------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `dial_chat_managed_config_refresh_total`                       | Runtime reads of one instance                       | `instance`, `outcome` = `accepted`, `verified`, `not_published`, `denied`, `unavailable`, `rejected_<reason>`, `late_discarded` |
| `dial_chat_managed_config_refresh_duration_{bucket,sum,count}` | Duration of one runtime read, seconds               | `instance`, `outcome`                                                                                                           |
| `dial_chat_managed_config_snapshot_age`                        | Seconds since the active snapshot was last verified | `instance`; absent until a snapshot is accepted                                                                                 |
| `dial_chat_managed_config_state`                               | 1 for the current state, 0 for the others           | `instance`, `state` = `fresh`, `degraded`, `stale`, `unavailable`, `not_published`                                              |
| `dial_chat_managed_config_shadow_comparison_total`             | Shadow-mode comparisons of one managed key          | `instance`, `key`, `result` = `equal`, `differs`, `env_shadowed`, `absent`                                                      |

Rejection reasons are `identity_mismatch`, `malformed`, `payload_too_large`, `revision_changed`,
`unsupported_schema`, `invalid_payload`, `semantic_violation` and `integrity_mismatch`. Alert on
`state="degraded"` (the last read failed but the snapshot is still usable) before it becomes
`stale`, and on any `denied`, which means the reader key lost its Core role. Each state change is
also logged once with the instance, revision and reason. `/api/health` does not depend on managed
state, so a Config Studio outage never fails liveness or readiness.

### Completion-response termination

`dial_chat_completion_response_terminations_total` records the originating completion
controller's finalization, with `reason`:

| Reason                   | Meaning                                                   |
| ------------------------ | --------------------------------------------------------- |
| `completed`              | Handler ended the response; may include an in-band error. |
| `client_closed`          | Client close observed.                                    |
| `backpressure_ended`     | Detached response released without forced destruction.    |
| `backpressure_destroyed` | Release used forced destruction.                          |

The handler continues generation and persistence before releasing a detached response.
The 15-second release timeout bounds release only. Attach responses are excluded, and a
preflight disconnect can count as `client_closed`. This is not a successful-stream counter.
The supplied dashboards have no panel for it yet.
See [instrument](../apps/chat-api/src/conversations/streaming/completion-response-metrics.ts)
and [release helper](../apps/chat-api/src/http/express/express-sse-sink.ts).

### Conversation title delivery

`POST /api/v1/conversations/titles/stream` emits each display title as its read settles.
Three latencies are separate on purpose:

| Prometheus family                                                        | Measurement                                                                                                    |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `dial_chat_conversation_titles_first_result_duration_{bucket,sum,count}` | Seconds from stream admission to the first title frame accepted by the response writer.                        |
| `dial_chat_conversation_titles_read_duration_{bucket,sum,count}`         | Seconds per actual DIAL Core body read, once per coalesced read; `outcome` = `success`, `failed`, `cancelled`. |
| `dial_chat_conversation_titles_queue_duration_{bucket,sum,count}`        | Seconds waiting for the process-wide 25-read gate; `outcome` = `admitted`, `rejected`, `cancelled`.            |
| `dial_chat_conversation_titles_results_total`                            | Item outcome frames accepted by the writer; `outcome` = `resolved`, `unavailable`, `failed`.                   |

- **Time to first title is not response duration.** `dial_chat_http_response_duration` for the
  route measures the whole finite stream, up to its 60-second lifetime.
- A stream that delivers only unavailable or failed outcomes records no first-result sample.
- Read duration counts Core work, shared by the JSON `conversations/titles` endpoint; two
  streams sharing one read record it once. Cache hits record no read.
- The three histograms use explicit boundaries from 5 ms to 60 s, so p95 is meaningful below
  one second. Do not edit the boundaries in place; a change needs a new metric name.
- Labels never carry IDs, titles, tokens, users, or URLs. Local mocks cannot predict live Core
  latency or cache hit rate; the body reads behind cold titles still happen.

Dashboard 03 shows them in its **Conversation titles** row: first-title mean/p95, Core read
duration by outcome, the rejected/cancelled share of the read gate, and outcomes per second.
p95 is hidden when more than 5% of samples exceed the last finite (60 s) bucket. In dashboards
03 and 04, `conversation_titles` SSE operations last seconds (at most 60 s); a spike is a
history title load, not a growth in long-lived subscriptions.

See [instruments](../apps/chat-api/src/telemetry/conversation-title-metrics.ts).

## Read rates, latency, and missing data correctly

- Use `rate()` for counters and histogram sums/counts; read gauges directly. Set the Grafana
  scrape interval correctly so `$__rate_interval` includes enough samples.
- Missing series can mean no recorded event, a new process, or failed collection. Avoid
  unconditional `or vector(0)`. Ratios use zero for missing error numerators only when a total
  exists, and leave zero-traffic denominators empty.
- Mean latency is `sum(rate(duration_sum[...])) / sum(rate(duration_count[...]))`.
  Aggregate histogram buckets by `le` and the desired grouping before calculating percentiles;
  do not average per-pod percentiles.
- Transport and auth histograms end their finite buckets at 60 seconds. Tail quantiles beyond
  that boundary are suppressed; streaming panels use mean duration and the fraction above 60s.
  The matcher `le=~"60([.]0+)?"` handles Prometheus 3's numeric-label normalization.
- Handler and generation histograms use coarse default buckets, so dashboards show means.
  Keep bucket layouts stable under an existing metric name during rolling deployments.

## Traces, logs, and platform signals

HTTP and Undici instrumentation propagate trace context. Responses expose `traceparent` when
an active valid context exists. Enabled exported logs carry trace/span context when available;
console logging and `LOG_LEVEL` filtering remain. Metrics-only setup exports neither traces
nor logs.

Dashboard 00's optional Tempo link searches **service and time range**, not an exact request.
Dashboard 08 additionally searches the explicit request timing spans described above and
links their individual results to traces.
For service names containing quotes or backslashes, customize nested query/JSON escaping.
Metric route and scrape labels are not guaranteed span attributes, and the exporter provides
no exemplars. Log storage and indexed labels must be configured by the deployment.

`up` reports scrape success, not user-visible availability. Use ingress, Kubernetes readiness,
and synthetic checks for availability; those integrations are outside these dashboard examples.
