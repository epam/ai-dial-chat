# Chat API

## Scheduled task manual-run contract

`POST /api/v1/scheduled-tasks/:scheduleId/run` submits the saved Scheduler
definition without a body and returns HTTP 202 with a camelCase
`ScheduledTaskRunDto`. It does not resume paused/completed tasks, invalidate a
schedule-list cache, or precheck external sign-in. Automatic trigger exhaustion
does not prohibit this manual execution; only a deleted task is rejected with 409. The endpoint uses the existing session, feature, role, and CSRF guards.

`GET /api/v1/scheduled-tasks/:scheduleId/runs/:runId` returns the same DTO for
the caller-owned run. The DTO's optional `resultStage` is a narrow string
projection of Scheduler's `result.stage`, and the optional `errorText` is a
non-blank, trimmed `result.error_text` capped at 1000 characters; arbitrary
Scheduler result data (e.g. `credentials_response`) is not exposed. Scheduler's
run list omits `result`, so `GET /api/v1/scheduled-tasks/:scheduleId/runs`
re-reads `Error` runs through the single-run route to fill in `errorText`. The
fan-out is bounded: each resolved value (including "no error text") is cached
per run for 24 hours, so History's background refreshes do not repeat the
reads, and at most 10 uncached runs are re-read per list call (newest first).
A failed re-read is logged, not cached, and leaves that run without
`errorText`. Start and get-one responses use the same camelCase DTO fields as
run-history responses, including `conversationId` when available. A terminal
credentials stage is recorded as a run error for the client to recover through
the offline-credentials flow; it is not a failed start request and does not
trigger an automatic retry.

Rate-limited manual starts and single-run reads preserve Scheduler's valid `Retry-After` header
(delay seconds or an HTTP date) alongside the existing mapped error body.

## Scheduled task skill contract

Scheduled-task POST/PUT bodies accept optional `skillUrls: string[]`, validated
per entry as a DIAL `skills/{bucket}/{path}` resource reference. The 1024-character path
limit is measured after percent-decoding, so a saved encoded Unicode reference
remains valid on update. Raw-reference safety checks still apply. `prompt` remains a
required string; it may be empty when an effective skill exists. POST
omission or [] means no skills; null is rejected. PUT first reads authoritative
detail: omission preserves saved references, [] removes all skills, and a
nonempty array replaces the complete selection. Identical references are
deduplicated in selection order. This replaces the old single-reference field
and requires callers to migrate together with the app/BFF release.

Skill-bearing writes resolve model/agent capabilities with the session token
and bucket through DeploymentsService's lookup facade and require
`features.skillsSupported === true`. Rejections use codes
`scheduledTaskSkillUnsupported`, `scheduledTaskInstructionsOrSkillRequired`,
or `scheduledTaskDeploymentUnavailable`; failed validation never mutates a
schedule or invalidates its list cache.

The mapper encodes every resource exactly as chat and writes the array to
`properties.payload.messages[0].custom_content.skills: [{ url }]` in the
Scheduler completion payload. Detail/create/update responses expose optional
`skillUrls`; sparse list responses may omit it. There is no local Scheduler
worker. The Scheduler integration contract covers persistence, explicit removal,
and forwarding skills with optional instructions through the existing offline
execution flow, as defined in the
[scheduled tasks API spec](../../openspec/specs/scheduled-tasks-api/spec.md).

NestJS backend-for-frontend for the AI DIAL Chat platform. It terminates
authentication, brokers every call to DIAL Core, exposes a versioned REST API to
the SPA, and serves the built frontend in production.

The frontend never talks to DIAL Core directly: this service holds the session,
attaches the caller's access token upstream, and adapts DIAL Core's surface into
the endpoints `apps/chat` consumes.

## Scheduled task budgets

Everything below applies while `SCHEDULED_TASK_BUDGETS_ENABLED` is on (see the environment table); it is off by default. While
it is off, `POST` and `PUT /api/v1/scheduled-tasks` read the `X-DIAL-BUDGET` request header (validated, `400` when
malformed), store it in `properties.extra_headers` without `properties.dial`, keep the stored header when an update
has none, ignore the body `properties.dial.budget`, and the two routes below answer `403` (`ScheduledTaskBudgetsGate`). The paused state
is kept in both modes.

Two routes, declared before the `:scheduleId` routes, both `Cache-Control: private, no-store`. A task's budget is
stored in its schedule as `properties.dial = { budget }` (`budget` is a budget id, or `null` for Default; DIAL Scheduler
refuses any other key in `dial` with `422`) next to the top-level `properties.create_conversation: true`. An explicit budget is also written
as `properties.extra_headers["X-DIAL-BUDGET"]`, which the current DIAL Scheduler forwards; Default writes no such
header and leaves the choice to the Scheduler, which resolves it per run. The BFF never resolves Default itself, writes
no budget mark into `metadata` and never rewrites a schedule because a default changed. The write rules are in
`buildBudgetProperties` of `scheduled-tasks.mapper.ts`.

The create and update bodies carry the budget as `properties: { dial: { budget } }` (`ScheduledTaskPropertiesBodyDto`,
the same path the schedule stores it under). The presence of `properties.dial` alone says whether a body sets the
budget: `budget` is required whenever `dial` is present, so a top-level `budget` or `dial` and `properties: { dial: {} }`
are refused with `400`. Without `properties.dial` (no `properties`, or `properties: {}`) a new task is Default and an
update keeps the stored budget, so a field added to `properties` later does not make clients resend the budget.

Reading a task (`properties.dial.budget` of `ScheduledTaskDto`, `properties` absent on list items): an object
`properties.dial` of the schedule decides (its string `budget` is explicit, anything else is Default); without it an
`X-DIAL-BUDGET` entry of `extra_headers`, in any letter case, is the explicit budget and no entry is Default
(`readTaskBudget`). `properties.dial.budget: null` is the only Default marker. An update without `properties.dial` keeps
the stored budget (a legacy header is copied into `properties.dial.budget` and kept) and reads no DIAL Core budgets; an
explicit budget in a body is checked with `UserBudgetsService.assertBudgetsHeld` (`400` `budgetNotHeld`, `field`
`properties.dial.budget`).

- `GET /api/v1/scheduled-tasks/budgets/tasks` returns `{ tasks: [{ id, displayName, budget }] }`, one entry per live
  schedule, `budget: null` for Default. A schedule whose full read answers `404` was deleted while the list was read
  and is dropped; any other read error fails the request, with no partial list. `tasks` has each schedule id once.
- `PUT /api/v1/scheduled-tasks/budgets` takes `{ tasks: [{ id, budget }] }` (1 to 500 entries, `budget` an id or
  `null`) and rewrites only those schedules; paused ones are paused again. The answer is
  `{ updated, repauseFailed, failed }`: a task whose re-pause failed is in `updated` and `repauseFailed`, and
  `failed[].code` is `signInRequired` (Scheduler 403) or `upstreamError` (anything else, including a deleted or
  finished schedule). Without admin consent the route answers `403` `scheduledTaskAdminConsentRequired`; a budget the
  caller does not hold answers `400` `budgetNotHeld`.

"Live" means not deleted and not finished (a fired one-time task, or a recurring one whose window has closed). The
list is read in pages of 100 by offset until a bare-array answer (taken once), a `next` of `null`, `offset` plus the
page reaching `count`, or a short page, and in any case after 50 pages: that cap is logged as a warning and the
list is then truncated. A schedule listed twice counts once. Schedules are read and rewritten at most 4 at a time
(`mapWithConcurrency`), and a rewrite rebuilds the Scheduler body from the stored schedule with only the budget
fields changed, `metadata` carried over unchanged and `properties.url` removed.

## Scheduled task application consent and upstream errors

When the `SCHEDULER_SERVICE_ID` external service is `DIAL_NATIVE`, every
schedule runs under an application consent an administrator can revoke.
Create, update, and resume re-read that service's `app_level_auth_status`
from DIAL Core before calling DIAL Scheduler (never cached); `SIGNED_OUT`
rejects with `403` and code `scheduledTaskAdminConsentRequired`, and nothing
is sent upstream. Pause and delete skip the check so a user can always stop a
task. A failed consent lookup or an unreported status defers to DIAL Scheduler.

The same consent read (shared `SchedulerConsentService` in the
`external-services` domain) rides along on `GET /api/v1/offline-credentials`:
the response gains `schedulerServiceConsent` (`signed_in`/`signed_out`/
`unknown`), where `signed_out` means the consent is missing and `unknown` covers
a failed or unconfigured read — the consent read never fails the status call
itself.

When DIAL Scheduler itself rejects a request, the response keeps the generic
`message` (for example `DIAL Core returned a server error`) and adds
Scheduler's own reason and code as `upstreamMessage` and `upstreamCode`. The
message is trimmed and capped at 1000 characters; the code is kept only when it
matches `^[A-Za-z0-9_.:-]{1,128}$`. Neither field is ever added for 401, 403,
or 404 (the shared `isUpstreamTextExposable` rule), the raw upstream body is
never forwarded, and the typed `code` never comes from the upstream body.

## Completion persistence failures

The backend saves an empty assistant placeholder before streaming and attempts
one terminal save after the model finishes, stops, or fails. If that write
rejects, the completion stream emits an error with
`error.type: "conversation_save_failed"` before EOF; an attached generation
subscriber receives `type: "error"` with the same value in `errorType`. The
stream error of a completed answer also carries `error.status`, the status of
the HTTP error the write raised (`401` when DIAL Core rejected the credentials,
`502` for a storage `5xx`), and never the storage response body. A stopped,
aborted, or failed answer is reported without `status`, because its write
carries terminal markers the client does not hold.
Upstream `[DONE]` alone is not confirmation of persistence. The error uses safe
fallback text, and the original failure is logged as `Failed to save ... conversation`.
The backend performs no automatic write retry because a rejected request can
have an ambiguous commit outcome. Clients retain received output and warn that
it may be lost after reloading or leaving the page; this is not durable
recovery. The one exception is `status: 401`: the write was refused before
anything was stored, so the client that started the generation makes one
recovery save through the ordinary conversation save, which carries its own,
current session.

The terminal write uses the token captured when the completion request started.
A token expiring during generation can therefore make the terminal write fail
even though the initial save and upstream stream succeeded. The HTTP regression
in `src/conversations/tests/completion-persistence.integration.spec.ts` exercises
this path using a local Core stand-in and the installed SDK, alongside a 503
storage-failure case. See [architecture](../../docs/architecture.md#sse-streaming).

## Features

- 🚀 NestJS framework with TypeScript
- 🔐 OIDC login/logout with an encrypted session cookie, transparent token refresh, and CSRF protection
- 🪪 Optional header bearer-token authentication verified against provider JWKS
- 🔌 DIAL Core integration through `@epam/ai-dial-typescript-sdk`
- 🌊 SSE streaming for chat completions and the client channel
- 📚 Swagger/OpenAPI documentation, and a generated typed client (`libs/chat-api-client`)
- 🌐 CORS configuration
- 📦 Static file serving for the React frontend and the overlay sandbox, with the `.br`/`.gz` copies the frontend build writes sent to clients that accept them
- ⚙️ Environment validation at startup
- 🎨 Theme management endpoints
- 🏥 Health check endpoint
- ✅ Input validation with class-validator
- 🛡️ Path traversal protection
- ⏱️ Configurable request timeouts
- 📝 Comprehensive error handling
- 🗄️ In-memory caching (5-minute TTL)
- 🔒 Security headers (helmet middleware)
- 🗜️ Brotli/gzip for JSON responses of 1 KB and more; SSE streams, ranged responses, proxied files and static assets go out uncompressed
- 📊 Request metrics logging
- 🔭 OpenTelemetry traces, logs, and Prometheus-compatible metrics (opt-in, see [Observability](#observability))

## PDF citation metadata

Citation messages retain two independent selectors: `target.selector` associates
an inline `<cit data-id="...">` marker, while optional `body.selector` identifies
a PDF location. The body selector accepts an object or an array, including
`{ type: 'pdf_bbox', page: 3, x1: 0, y1: 0, x2: 0, y2: 0 }` with 1-based pages.
Raw annotation normalization preserves this field and supplied annotation indexes
through stream assembly and persistence. Later quote-only deltas retain the
earlier selector. The same optional field is part of the validated conversation
message DTO and generated OpenAPI client.

## Prerequisites

- Node.js 24+
- npm 11+
- Access to an AI DIAL Core service
- An OIDC identity provider (at least one configured — see below)
- Access to a themes configuration service (optional; theming falls back to defaults)

## Getting Started

### 1. Install Dependencies

From the root of the monorepo:

```bash
npm install
```

### 2. Environment Configuration

Create a `.env.local` file in the project root:

```bash
# Required
AUTH_SESSION_SECRET=<64-character-hex-secret>
AUTH_CALLBACK_BASE_URL=http://localhost:5000

# At least one identity provider must be configured — example for Auth0:
AUTH_AUTH0_CLIENT_ID=your-client-id
AUTH_AUTH0_SECRET=<client-secret>
AUTH_AUTH0_HOST=your-tenant.auth0.com

# Optional — CORS_ORIGIN and AUTH_POST_LOGOUT_REDIRECT_URI default to
# AUTH_CALLBACK_BASE_URL above when unset; set them explicitly only when the
# frontend origin, or the post-logout landing page, must differ from it.
PORT=5000
API_PREFIX=api
# CORS_ORIGIN=http://localhost:4207
# AUTH_POST_LOGOUT_REDIRECT_URI=http://localhost:4207
DIAL_CORE_URL=https://your-dial-service.com
DIAL_API_VERSION=2024-10-21
DIAL_API_KEY=your-secret-api-key
THEMES_CONFIG_URL=https://your-themes-service.com
THEMES_SERVICE_TIMEOUT_MS=5000
# Local HTTP smoke only. Keep true/default for HTTPS and production-like runs.
AUTH_COOKIE_SECURE=false
# Allow iframe integrations and embedding this app by allowed origins
ALLOWED_IFRAME_ORIGINS=
# Enable chat overlay runtime mode; requires ALLOWED_IFRAME_ORIGINS
OVERLAY_ENABLED=false
# Serve overlay sandbox at /overlay-sandbox/
OVERLAY_SANDBOX_ENABLED=false
```

**Note**: `.env.local` takes precedence over `.env` and is not committed to version control.

#### Environment Variables

**Required:**

| Variable                 | Description                                            | Example                     |
| ------------------------ | ------------------------------------------------------ | --------------------------- |
| `AUTH_SESSION_SECRET`    | 32-byte session encryption key encoded as 64 hex chars | `<64-character-hex-secret>` |
| `AUTH_CALLBACK_BASE_URL` | Public API base URL used for OIDC redirect URIs        | `http://localhost:5000`     |

At least one identity provider (see [Auth provider environment variables](#auth-provider-environment-variables) below) must also be configured for login to work; the application otherwise boots with no providers registered. The exceptions are [anonymous mode](#anonymous-mode-no-identity-provider) and [no-sign-in mode](#no-sign-in-mode-public-routes-only), which needs neither variable.

#### Anonymous mode (no identity provider)

For a demo or an isolated environment with no identity provider, set:

```bash
AUTH_ANONYMOUS_ENABLED=true
DIAL_API_KEY=<a DIAL Core API key>
AUTH_SESSION_SECRET=<64-character-hex-secret>   # still required: openssl rand -hex 32
AUTH_CALLBACK_BASE_URL=https://chat.example.com # the public URL of the deployment
```

A request with neither a session cookie nor a bearer token is then served as
one shared user, `anonymous`, and every DIAL Core call it makes carries
`DIAL_API_KEY` in the `Api-Key` header. The application fails to start when
`AUTH_ANONYMOUS_ENABLED=true` and `DIAL_API_KEY` is unset or blank.

> **Warning:** every visitor shares that key's DIAL Core bucket, so every
> conversation, file, prompt and project in it is visible to, and editable by,
> everyone who can reach the deployment. Every visitor also spends that key's
> limits and has its roles. Enable anonymous mode only behind a network
> boundary where that is acceptable.

Configured identity providers keep working next to it: a visitor who signs in
gets their own session, and a session cookie or bearer token always decides
the request before anonymous mode does. Anonymous requests skip the CSRF
check, because they carry no credential a forged request could borrow.

Each configured provider needs two URLs registered in its own client
configuration on the identity provider side:

| Registered in the IdP as    | Value                                                                                        |
| --------------------------- | -------------------------------------------------------------------------------------------- |
| Redirect URI / callback URL | `{AUTH_CALLBACK_BASE_URL}/api/v1/auth/callback/{providerId}`                                 |
| Post-logout redirect URI    | the value of `AUTH_POST_LOGOUT_REDIRECT_URI`, or `AUTH_CALLBACK_BASE_URL` when it is not set |

`{providerId}` is the provider's fixed id, e.g.
`http://localhost:5000/api/v1/auth/callback/keycloak`. Note that the `/api/v1`
part of the callback is the `AUTH_CALLBACK_PATH` constant
(`/api/v1/auth/callback`) in `src/auth/utils/public-base-url.util.ts` and does not
follow `API_PREFIX`, so a deployment that overrides `API_PREFIX` sends the IdP a
`redirect_uri` that no longer resolves to a route.

#### No-sign-in mode (public routes only)

For a deployment that serves only a static page and its public routes
(`/api/health`, `/api/v1/client-config`, themes), with no sign-in and no
DIAL Core calls, set:

```bash
AUTH_SIGN_IN_DISABLED=true
```

`AUTH_SESSION_SECRET`, `AUTH_CALLBACK_BASE_URL`, `CORS_ORIGIN` and
`DIAL_CORE_URL` then become optional. An unset one gets a placeholder:

| Variable                 | Placeholder                                                 |
| ------------------------ | ----------------------------------------------------------- |
| `AUTH_SESSION_SECRET`    | A random key, new on every start                            |
| `AUTH_CALLBACK_BASE_URL` | `http://localhost:{PORT}`; `CORS_ORIGIN` falls back to it   |
| `DIAL_CORE_URL`          | `http://dial-core.invalid`, which never resolves (RFC 6761) |

A value you set is used as is. Every route that needs a signed-in user answers
`401`, and a Core call fails at once.

CORS stays off in this mode while `CORS_ORIGIN` names the same origin as
`AUTH_CALLBACK_BASE_URL` (its default): responses carry no
`Access-Control-Allow-*` headers, instead of allowing the `localhost`
placeholder with credentials. Set `CORS_ORIGIN` to another origin only for a
frontend served from there. The application fails to start when
`AUTH_SIGN_IN_DISABLED=true` is combined with a configured identity provider,
`AUTH_ANONYMOUS_ENABLED` or `AUTH_HEADER_TOKEN_ENABLED`. Only `true` and
`false` are accepted, so a typo fails at boot.

With `MANAGED_CONFIG_MODE` set to `shadow` or `active`, `DIAL_CORE_URL` stays
required: managed values are read from DIAL Core, so the application fails to
start instead of polling the placeholder.

#### More than one public URL

A deployment that browsers reach on more than one URL — for example the
internal URL plus a Microsoft Entra application proxy external URL
(`https://<app>-<tenant>.msappproxy.net`) relayed to the same instance — lists
the others in `AUTH_ADDITIONAL_CALLBACK_BASE_URLS`, comma-separated, next to
`AUTH_CALLBACK_BASE_URL`. Each entry is an `http`/`https` URL without a query
or fragment; anything else fails validation at boot:

```bash
AUTH_CALLBACK_BASE_URL=https://chat.internal.example.com
AUTH_ADDITIONAL_CALLBACK_BASE_URLS=https://chat-proxy.example.com
```

Each additional URL must serve both the SPA and the API. The auth cookies are
host-only (`__Host-`), so the BFF keeps a login on the URL the browser started
it on:

- **Login.** The SPA sends `callbackUrl` from `window.location.origin`. When
  its origin is one of these URLs, the `redirect_uri` sent to the IdP is built
  on that URL, recorded in the transaction cookie, and reused for the code
  exchange. Any other allowed origin (a separately served frontend in
  `CORS_ORIGIN`) logs in through `AUTH_CALLBACK_BASE_URL`.
- **Logout.** A post-logout redirect on `AUTH_CALLBACK_BASE_URL` (the default,
  or a page under it) moves onto the URL the browser logged out from; one
  pointing elsewhere is sent as configured.
- **CSRF and logout origin checks** accept these origins next to `CORS_ORIGIN`.
- **Toolset sign-in** accepts a `redirectUri` on these origins.

Share invitation links do not follow the browser: they are always built on
`AUTH_CALLBACK_BASE_URL`, so a link shared from the example above opens the
internal URL. When every recipient must be able to open them, make the URL they
can all reach the primary one — for an Entra application proxy, the external
URL — and list the internal URL in `AUTH_ADDITIONAL_CALLBACK_BASE_URLS`.

The BFF does not read `Host` or `X-Forwarded-Host` to pick the URL — an
application proxy with "Translate URLs in headers" enabled sends the internal
host — so no proxy header configuration is needed. Register every URL with the
IdP and DIAL Core:

| Registered in            | Value for each additional URL                                                                            |
| ------------------------ | -------------------------------------------------------------------------------------------------------- |
| IdP redirect URIs        | `{url}/api/v1/auth/callback/{providerId}`                                                                |
| IdP post-logout URIs     | `{url}`, or the page under it when `AUTH_POST_LOGOUT_REDIRECT_URI` points below `AUTH_CALLBACK_BASE_URL` |
| DIAL Core redirect allow | `{url}/auth/toolset-signin` in `toolsets.security.allowedRedirectUris` (see the next section)            |

#### DIAL Core OAuth redirect allowlist

Toolset OAuth needs the public Chat callback URL to be allowed by DIAL Core.
Add `<CHAT_PUBLIC_ORIGIN>/auth/toolset-signin` to Core's
[`toolsets.security.allowedRedirectUris`](https://github.com/epam/ai-dial-core/blob/development/README.md#static-settings).
For example, the relevant part of `aidial.settings.json` is:

```json
{
  "toolsets": {
    "security": {
      "allowedRedirectUris": ["https://chat.example.com/auth/toolset-signin"]
    }
  }
}
```

Use the public origin from which users open Chat. The SPA builds this URI from
`window.location.origin`, so it is not necessarily the same as
`AUTH_CALLBACK_BASE_URL` when the frontend and API are exposed separately. Add
the Chat URI without removing entries for other clients, such as the Admin
panel. Core accepts a client-provided OAuth redirect URI only when it is in this
allowlist or equals the toolset's own `redirect_uri`; the allowlist is therefore
required when more than one client can start sign-in for the same toolset. The
setting is read at Core startup, so restart DIAL Core after changing it.

**Optional:**

| Variable                                     | Default                            | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                                       | `5000`                             | HTTP server port (integer 0–65535); an empty or non-numeric value fails startup validation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `API_PREFIX`                                 | `api`                              | Global route prefix for all API endpoints: one or more `/`-separated URL-safe segments (letters, digits, `.`, `_`, `~`, `-`, each starting with a letter or digit), without leading or trailing slashes; anything else fails startup validation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `CORS_ORIGIN`                                | `AUTH_CALLBACK_BASE_URL`           | Allowed CORS origin for the frontend. Defaults to `AUTH_CALLBACK_BASE_URL`; set explicitly when the frontend is served from a different origin.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `ALLOWED_CONNECT_ORIGINS`                    | `[]`                               | Comma-separated trusted HTTP(S) origins added to CSP `connect-src` for external document previews; supports a leading `*.` subdomain pattern. Applies to both enforced and report-only policies. Every entry must be a parseable origin with a valid host and port, or startup fails. Does not configure upstream CORS or iframe permissions. See [Content Security Policy](#content-security-policy).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `CONTENT_IMAGE_ALLOWED_ORIGINS`              | `[]`                               | Comma-separated HTTP(S) origins whose images chat content may load: Markdown, message attachments and external images in HTML files, previews and inline widgets; supports a leading `*.` subdomain pattern. Empty blocks every image that is not a DIAL file, project file or local preview. Exposed through the v1 field `config.contentImageAllowedOrigins`. Replaces `MARKDOWN_IMAGE_ALLOWED_ORIGINS`, which is no longer read. See [Content Security Policy](#content-security-policy).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `UI_IMAGE_ALLOWED_ORIGINS`                   | `[]`                               | Server-only comma-separated HTTP(S) origins the chat UI may load images from (profile pictures, icon CDNs), same format as `CONTENT_IMAGE_ALLOWED_ORIGINS`. Appended to the shell `img-src` only; never sent to the client and never authorizes a message or preview image.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `CSP_MODE`                                   | `enforce`                          | CSP mode: `enforce` blocks unapproved inline CSS; `report-only` is a compatibility rollback that keeps the earlier inline-CSS allowance and reports the strict candidate. See [CSP rollout](#content-security-policy).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `CSP_REPORT_URI`                             | —                                  | Optional HTTPS CSP reporting service URL; enables both legacy reporting and the Reporting API.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `LOG_LEVEL`                                  | Environment-dependent              | Minimum NestJS log level: `debug`, `log`, `warn`, or `error`. Defaults to `log` in production and `debug` otherwise.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `AUTH_SESSION_COOKIE_NAME`                   | `__Host-chat.sess`                 | Session cookie name                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `AUTH_SESSION_MAX_AGE_SECONDS`               | `2592000` (30 days)                | Rolling session lifetime, independent of `offline_access`. Integer seconds from 1 to 2147483647. Successful token refresh resets the deadline; configuration changes apply at login and renewal. A known refresh-token expiry, or access-token expiry when no refresh token exists, can shorten it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `AUTH_TRANSACTION_COOKIE_NAME`               | `__Host-chat.tx`                   | Login transaction cookie name                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `AUTH_COOKIE_SECURE`                         | `true`                             | Set to `false` only for local HTTP smoke testing; runtime drops `__Host-` from cookie names and disables HSTS plus CSP `upgrade-insecure-requests` when disabled                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `AUTH_LEGACY_COOKIE_NAMES`                   | —                                  | Comma-separated cookie names to actively expire (`Set-Cookie: ...; Max-Age=0`) on every request that still carries them, e.g. leftovers from a previous auth stack on the same origin. See "Legacy cookie cleanup" below.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `AUTH_ADDITIONAL_CALLBACK_BASE_URLS`         | —                                  | Comma-separated other public URLs of the same deployment, e.g. a Microsoft Entra application proxy external URL. Login, logout, the CSRF origin check and toolset sign-in follow whichever of these or `AUTH_CALLBACK_BASE_URL` the browser is on. Each needs its redirect URI registered with the IdP. See "More than one public URL" above.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `AUTH_POST_LOGOUT_REDIRECT_URI`              | `AUTH_CALLBACK_BASE_URL`           | Where the browser lands after IdP logout, applied to every configured provider. Defaults to `AUTH_CALLBACK_BASE_URL`; set explicitly when the post-logout landing page must differ from it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `ADMIN_ROLE_NAMES`                           | `admin`                            | Comma-separated fallback admin role names, used by any provider that doesn't set its own `AUTH_{PROVIDER}_ADMIN_ROLE_NAMES`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `DIAL_ROLES_FIELD`                           | `dial_roles`                       | Fallback dot-separated path to the roles claim in the ID/access token, used by any provider that doesn't set its own `AUTH_{PROVIDER}_DIAL_ROLES_FIELD`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `DIAL_CORE_URL`                              | —                                  | AI DIAL core service URL                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `DIAL_API_VERSION`                           | `2024-10-21`                       | API version query parameter sent to DIAL Core chat completion requests                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `USER_USAGE_DEPLOYMENT_TYPES`                | `model,application`                | Comma-separated deployment kinds (`model`, `application`) that `GET /api/v1/user/limits` and `GET /api/v1/user/usage` report when the request carries no `deploymentTypes`; a request value always wins. Set `model` to restore the model-only report. Validated at startup — any other value fails boot                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `DIAL_API_KEY`                               | —                                  | Server-only API key sent as `Api-Key` to DIAL Core for utility-model naming. Not used for user-scoped routes; those continue to use the session access token. Must be stored as a deployment secret.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `MODEL_CATALOG_API_KEY`                      | —                                  | Server-only API key sent as `Api-Key` to DIAL Core for `GET /api/v1/model-catalog` only. Separate from `DIAL_API_KEY`. Give it a dedicated Core role, add that role to the `userRoles` of every restricted model the catalog should show, and keep the role's limits minimal: Core has no list-only permission, so the key can also invoke those models. Must be stored as a deployment secret. Unset or blank disables the catalog: the routes answer `404` and `config.modelCatalogAvailable` is `false`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `THEMES_CONFIG_URL`                          | —                                  | Base URL for theme configuration and icons. Server-side only; often an in-cluster address, never sent to the client                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `THEMES_PUBLIC_URL`                          | —                                  | Public URL of the themes host, as absolute deployment `icon_url` values name it (e.g. `https://themes.example.com`). Exposed, without a trailing slash, as `config.themesBaseUrl` on `GET /api/v1/client-config`, so the chat loads those icons through `/api/themes/icon` under the same URL as their theme-relative form. Unset: no field, and absolute icon URLs load as listed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `THEMES_SERVICE_TIMEOUT_MS`                  | `5000`                             | Timeout for theme service requests (milliseconds)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `FILE_UPLOAD_MAX_BYTES`                      | `536870912`                        | Maximum file upload size in bytes (default 512 MB); multer rejects larger payloads with 413. Also exposed to the client as `config.maxAttachmentFileSizeBytes` via `GET /api/v1/client-config`, so the frontend can reject an oversized file before attempting to upload it, and names this limit when an upload is rejected with 413. File-manager uploads use `PUT /api/v1/files/content`, which checks the declared `Content-Length` against this limit before reading the body and streams the body to DIAL Core without staging it; only `POST /api/v1/files` (conversation attachments, transcription, import) stages each upload in the OS temp directory until it has been sent to DIAL Core, so size the container's ephemeral storage for concurrent uploads of this size through that route. Keep it at or below DIAL Core's `storage.maxUploadedFileSize` (default 512 MB): the BFF sends an exact `Content-Length`, Core rejects a larger body with 413, and the client message then quotes this value. The BFF accepts a request body for up to 30 minutes (Node `requestTimeout`); a reverse proxy in front of it (`proxy-body-size`, `proxy-read-timeout`) must allow the same size and duration.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `FILE_TRANSFER_TIMEOUT_MS`                   | `30000`                            | Timeout for DIAL Core file download, listing, delete and other file operation fetch requests (milliseconds). For `POST /api/v1/files` and `PUT /api/v1/files/content` uploads it is the maximum time the transfer may go without moving any data (a slow but progressing upload is not aborted); raise it only if DIAL Core needs longer to answer after the last byte.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `ARCHIVE_DOWNLOAD_CONCURRENCY`               | `32`                               | Concurrent DIAL Core downloads used while streaming ZIP archives; range 1–32                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `ARCHIVE_UPLOAD_MAX_BYTES`                   | `536870912`                        | Maximum size (bytes) of an uploaded ZIP archive request body for `POST /api/v1/files/upload-archive` (default 512 MB)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `ARCHIVE_UPLOAD_MAX_FILES`                   | `1000`                             | Maximum number of non-directory entries extracted from one uploaded archive                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `ARCHIVE_UPLOAD_MAX_UNCOMPRESSED_BYTES`      | `2147483648`                       | Maximum cumulative decompressed bytes across all entries of an uploaded archive, checked incrementally during extraction (default 2 GB)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `ARCHIVE_UPLOAD_TIMEOUT_MS`                  | `300000`                           | Wall-clock budget (milliseconds) for extracting and uploading an entire archive (default 5 min)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `PUBLICATION_FILTER_SOURCES`                 | `title,role,dial_roles`            | Comma-separated claim or category names offered as the `source` of a publication access rule, exposed as `config.publicationFilterSources`. Unset or empty falls back to the default; an entry longer than 200 characters fails startup validation. Used only while `ORG_UNITS_ENABLED` is off: with org units on, the publish panels offer no access rules and `GET /api/v1/publish/rules` answers 403.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `PUBLISH_ATTACHMENTS_MAX_FILES`              | `1000`                             | Maximum number of attachment files (individual files plus every file inside attached folders) published together with one conversation by `POST /api/v1/conversations/publish`; a larger conversation is rejected with 413 before DIAL Core is called                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `SKILL_UPLOAD_MAX_FILES`                     | `100`                              | Maximum files per skill, including `SKILL.md`. The editor reads this value from `config.skillUploadMaxFiles`. For 500 files, set `SKILL_UPLOAD_MAX_FILES=500` on chat-api and `aidial.complexResource.maxFiles=500` on DIAL Core. If Core defines a skill-specific override (`aidial.complexResource.types.skills.maxFiles`), set it to 500 as well. Each service enforces its own limit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `SKILL_FILE_UPLOAD_MAX_BYTES`                | `1048576`                          | Maximum size (bytes) of a single file in a whole-skill create/update, via `PUT /api/v1/skills/files`, or of a standalone `SKILL.md` uploaded to `POST /api/v1/skills/import` (default 1 MB); rejected with 413. The editor reads `config.skillFileUploadMaxBytes`. For 10 MiB per file, set this and Core's `aidial.complexResource.maxFileSizeBytes` to 10485760.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `SKILL_UPLOAD_MAX_TOTAL_BYTES`               | `16777216`                         | Maximum cumulative content size (bytes) of a whole-skill create/update, including `SKILL.md` (default 16 MB); rejected with 413. The editor reads `config.skillUploadMaxTotalBytes`. For 100 MiB total, set this and Core's `aidial.complexResource.maxTotalBytes` to 104857600.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `SKILL_TRANSFER_TIMEOUT_MS`                  | `60000`                            | Timeout for all skills-domain DIAL Core requests (milliseconds)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `SKILL_ARCHIVE_UPLOAD_MAX_BYTES`             | `20971520`                         | Maximum size (bytes) of the compressed ZIP archive accepted by `POST /api/v1/skills/import` before extraction (default 20 MB); rejected with 413. Distinct from `SKILL_UPLOAD_MAX_TOTAL_BYTES`, which bounds decompressed content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `ASR_MODEL`                                  | —                                  | Deployment ID of a dedicated speech-to-text model. When set (together with the `voice-input` feature), the mic button is always shown and recorded audio is transcribed by this model via `POST /api/v1/transcription`. When absent, the mic button is shown only for deployments whose `inputAttachmentTypes` include an audio MIME type, and transcription is handled by the selected chat deployment.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `TRANSCRIBE_SIZE_LIMIT_BYTES`                | `5242880`                          | Maximum audio file size (in bytes) accepted for transcription. The frontend applies this limit to the complete recording before upload. Default is 5 MB.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `UTILITY_MODEL`                              | —                                  | Shared deployment ID for conversation naming and AI text refinement. The ID stays server-side. Naming requires `DIAL_API_KEY` and `LLM_CONVERSATION_NAMING_ENABLED=true`. Refinement uses caller credentials independently of naming; only `config.aiTextRefinementAvailable` is exposed, and unset/blank values disable it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `ICON_GENERATION_MODEL`                      | —                                  | Optional deployment ID of an image model that generates entity icons. Setting it enables the icon action: the model is called once with a 60-second deadline and no other model is used, and it answers with an image or, when it cannot, a standalone SVG that the server sanitizes. Independent of `UTILITY_MODEL`; unset or blank means no icon action. The ID stays server-side; only `config.iconGenerationAvailable` is exposed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `LLM_CONVERSATION_NAMING_ENABLED`            | `false`                            | When `true` and `UTILITY_MODEL` is set, the backend asynchronously renames conversations after the first assistant reply using the utility model.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `UTILITY_NAMING_TIMEOUT_MS`                  | `10000`                            | Timeout in milliseconds for utility-model conversation naming requests.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `RESPONSES_API_ENABLED`                      | `false`                            | Server-only kill switch for routing eligible generations through the OpenAI Responses API. Even when a deployment reports `features.responsesApi=true`, Responses is only used when this is also `true`; otherwise Chat Completions is used. Not exposed to the frontend. Takes effect on the next service restart.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `RESPONSES_BACKGROUND_ENABLED`               | `false`                            | Server-only switch for starting eligible Responses generations as DIAL Core background jobs (`background: true`, `store: true`), so a generation survives browser disconnects and BFF restarts. Used only when `RESPONSES_API_ENABLED` is also `true`, the deployment reports `features.responsesApi=true`, and its DIAL Core `interfaces` include `openaiResponses`. Affects only new generations: in-flight background jobs stay recoverable, stoppable and finalizable when it is turned off. The first text of a background generation arrives later than on the stateless path, because the job waits in the model provider's queue first (see `docs/responses-api-integration.md`). Requires DIAL Core 0.48.0 or later. Not exposed to the frontend. Takes effect on the next service restart.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `MAX_GENERATION_DURATION_MS`                 | `1800000`                          | Milliseconds from registry admission before an entry still in `active` receives a `max_duration` cancellation request (default 30 min). The key remains owned until its worker settles; this is not a deadline for preflight (bounded by `GENERATION_PREPARATION_TIMEOUT_MS`), persistence, or an upstream call that does not settle after abort. Independent of the originating client connection.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `GENERATION_FINALIZE_TIMEOUT_MS`             | `60000`                            | Milliseconds from entering terminal finalization before existing attachment listeners are notified and removed and timers cleared. On expiry, the entry becomes `settling` and retains its registry key, assembled snapshot, pending write, and generation-gauge contribution. The write is not cancelled and its worker may remain pending; same-process admission stays blocked until settlement or restart. Later attaches to the retained entry receive `404`. See the [lifecycle limits](../../docs/observability.md#process-memory-and-outstanding-work).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `GENERATION_PREPARATION_TIMEOUT_MS`          | `30000`                            | Milliseconds from registry admission until the completion's SSE response opens, covering the hidden-model check, capability resolution, the stored-conversation read and the start-state save. On expiry the request fails with `503` before any SSE header, attachment listeners are notified and removed, and the entry becomes `settling` and retains its registry key until the abandoned DIAL Core call resolves or rejects. That call is not cancelled, and nothing else runs for the generation: no start-state save, no upstream request, no terminal save. Same-process admission stays blocked with `409` until settlement or restart. Minimum `1000`. See the [lifecycle limits](../../docs/observability.md#process-memory-and-outstanding-work).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `CUSTOM_CLIENT_VARIABLES`                    | `{}`                               | Public client-owned settings as a JSON object, exposed unchanged under `config.customVariables` in client-config. Arbitrary nested JSON values are supported; the BFF does not interpret keys or merge them into built-in config or feature flags. Unset, blank, malformed JSON and non-object roots fall back to `{}`. All allowed clients receive the same object, including before authentication.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `CLIENT_CONFIG_APP_IDS`                      | `ai-dial-chat`                     | Comma-separated application identifiers that `GET /api/v1/client-config` accepts as `appId`. Each entry must match `^[a-z0-9][a-z0-9-]{0,62}$` (lowercase, 1–63 characters, no leading hyphen; the rule Config Studio uses for an instance `appId`) or startup fails naming this variable; at most 16 entries; entries are trimmed and de-duplicated. Unset, empty or blank means `ai-dial-chat`. The former identifier `chat-ui` is a deprecated alias: it is replaced with `ai-dial-chat` here, in `MANAGED_CONFIG_INSTANCES`, and in the `appId` query parameter. A well-formed identifier that is not listed is 400 `Unknown appId`. Every listed identifier receives the same `features` and `config`, its own echoed `appId`, and its own cache entry; `FeatureGuard` and text refinement keep evaluating as `ai-dial-chat`. While a frontend switches to its own identifier, list both (for example `launchpad,ai-dial-chat`) so builds that still send `ai-dial-chat` keep working. Takes effect on restart.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `MANAGED_CONFIG_MODE`                        | `off`                              | How far published Config Studio snapshots affect this deployment. `off` reads nothing and behaves exactly as without managed configuration. `shadow` reads, verifies and compares snapshots (metrics and logs only) without changing any response. `active` applies the keys in `MANAGED_CONFIG_ACTIVE_KEYS`, adds `metadata.managed`, `metadata.nextRefreshAt` and, for other applications, `appConfig` to `GET /api/v1/client-config`. Setting `off` is the explicit rollback; failures never switch the mode. See [docs/managed-config-schema.md](../../docs/managed-config-schema.md#runtime-reading-and-activation).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `MANAGED_CONFIG_INSTANCES`                   | —                                  | Required unless the mode is `off`. Comma-separated `appId=instanceId` pairs naming the Config Studio instance each served identifier reads, for example `ai-dial-chat=chat-dev,launchpad=launchpad-dev`. Each `appId` must be listed in `CLIENT_CONFIG_APP_IDS`; neither side may repeat; at most 16 pairs. Only this mapping names an instance: no browser input can. An unmapped identifier keeps environment-only behavior.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `MANAGED_CONFIG_API_KEY`                     | —                                  | Required unless the mode is `off`. Server-only Core API key for `GET /v1/deployments/<instance>/route/v1/published`. Separate from `DIAL_API_KEY` and `MODEL_CATALOG_API_KEY`: give it a dedicated Core role and add that role to each instance's `userRoles` and `readerRoles`. Store it as a deployment secret; it is never logged or sent to browsers.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `MANAGED_CONFIG_MAX_STALENESS_SECONDS`       | — (no default)                     | Required unless the mode is `off`. How long a snapshot stays usable after its last successful verification (not after its publication). Beyond it, managed values fall back to explicit ENV or the registry default and active managed features are `false`. Integer from 3 × `MANAGED_CONFIG_REFRESH_INTERVAL_SECONDS` to 86400; an operator decision (900 is a reasonable dev starting point).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `MANAGED_CONFIG_REFRESH_INTERVAL_SECONDS`    | `60`                               | Seconds between runtime reads of each instance after a success (plus up to 10 % jitter); failures back off by doubling up to five intervals. Integer 15–3600. Core load is pods × instances ÷ interval.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `MANAGED_CONFIG_CLIENT_REFRESH_SECONDS`      | `120`                              | The interval a visible browser tab refreshes client config at, sent as `metadata.nextRefreshAt` in `active` mode (clipped to the next availability boundary and staleness expiry). Integer 30–900.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `MANAGED_CONFIG_ACTIVE_KEYS`                 | — (none)                           | Comma-separated registry keys whose managed value or policy applies in `active` mode; there each must be a managed key of the current schema, or startup fails naming it. Outside `active` the list is ignored with a startup warning, so changing only the mode rolls back. The four `ui.celebrationDelivery.*` keys are listed or removed together; in `active` mode a list with only some of them fails startup naming the missing ones, so roll them back as a set. `accountMenu.applications` and `accountMenu.resources` follow the same rule. Every other key keeps its environment behavior. An explicit ENV variable still wins for a value; remove it to let the managed value apply.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `MANAGED_CONFIG_ENVIRONMENT`                 | —                                  | Optional. When set, a snapshot whose recorded `environment` differs is rejected. Lowercase identifier.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `CUSTOM_CORE_API_CONFIG`                     | — (disabled)                       | Server-only allowlist of exact Core paths (GET, or a configured POST/PUT/DELETE) exposed through `/api/v1/custom-api/:operationId`. Unset, empty, or whitespace-only disables the bridge entirely. See [Custom Core API operations](#custom-core-api-operations).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `CONTENT_SOURCES_CONFIG`                     | — (no sources)                     | Server-only registry of GitHub/GitLab Markdown sources served through `/api/v1/content-sources/:sourceId`. Unset or empty means every id answers 404. Invalid values fail startup. See [Content sources](#content-sources).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `CONTENT_SOURCES_CREDENTIALS`                | —                                  | Secret JSON map `{"<credentialId>":"<token>"}` referenced by a source's `credentialId`. Never logged or sent to the browser.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `CONTENT_SOURCES_CACHE_TTL_MS`               | `1800000`                          | Freshness of cached content-source listings, documents, assets and dates (minimum 1000). A stale entry is served if its refresh fails.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `CONTENT_SOURCES_TIMEOUT_MS`                 | `10000`                            | Deadline of each upstream GitHub/GitLab request (minimum 1000).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `CONTENT_SOURCES_UPSTREAM_CONCURRENCY`       | `8`                                | Concurrent upstream GitHub/GitLab calls per source `baseUrl` + `credentialId` (1–64). Fresh cache hits never count. See [Content sources](#content-sources).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `CONTENT_SOURCES_UPSTREAM_QUEUE_SIZE`        | `64`                               | Upstream calls that may wait, first in first out, for a slot of one `baseUrl` + `credentialId` (0–1024). A full queue answers `429`; `0` refuses at once when every slot is busy.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `CONTENT_SOURCES_PRINCIPAL_MISS_CONCURRENCY` | `8`                                | Concurrent content-source requests per user that start upstream work (1–64); more answer `429`. Cache hits and requests that join another request's load do not count.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `DEFAULT_DEPLOYMENT_PINNED`                  | `false`                            | Client-visible feature flag. When `true`, `DEFAULT_DEPLOYMENT` takes priority over the user's persisted deployment for new conversations and is pinned to the top of the picker. When `false`, the existing user-preference precedence and alphabetical ordering remain unchanged. Takes effect on the next service restart.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `ALLOW_VISUALIZER_SEND_MESSAGES`             | `false`                            | Client-visible feature flag, exposed as `features.visualizerSendMessages`. When `true`, a custom or application visualizer iframe may post `SEND_MESSAGE` with `{ message: string }`, and its text is sent as a user message in the conversation that renders it. The message is dropped while a response streams, in read-only conversations, when an overlay host enables `disabled-send`, and from a canvas opened in another conversation. Enable it only for visualizers you trust: an opted-in visualizer can send messages as the user. Only `true`, `1` and `yes` (case-insensitive) enable it; any other value, including an empty one, leaves it off. Takes effect on the next service restart.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `INLINE_HTML_WIDGETS_ENABLED`                | `false`                            | Client-visible feature flag, exposed as `features.inlineHtmlWidgets`. When `true`, an assistant message attachment of type `text/html;profile=dial-inline` (with a `url` or `data`) is rendered inline in the message as a sandboxed widget: its HTML and scripts run in an iframe with an opaque origin, under the same Content-Security-Policy as an HTML preview in the canvas, and cannot reach the chat page or the network. When `false`, such an attachment is shown like any other `text/html` attachment. Only `true`, `1` and `yes` (trimmed, case-insensitive) enable it; any other value, including an empty one, leaves it off. Authoring rules for agents are in [Inline HTML widgets](../../docs/inline-html-widgets.md). Takes effect on the next service restart.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `ORG_UNITS_ENABLED`                          | `false`                            | Client-visible feature flag, exposed as `features.orgUnitsEnabled`. When `true`, the chat can read the org units visible to the user with their permissions (`GET /api/v1/org-units`, from Core's role assignments); the publish panels use them to block a folder in a unit the user cannot publish to, and a user with `write` in a unit saves an application, toolset, prompt or skill straight into that unit's folder (`POST /api/v1/catalog/:entityType/:entityId/copy-to-org-unit`, also gated by this flag), with no publication request. When `false` (the default), the endpoint answers 403 and no request is made, and the publish panels offer publication access rules instead (`GET /api/v1/publish/rules` and the `rules` field of the publish endpoints, which answer 403 while the flag is on). Takes effect on the next service restart.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `ORG_UNIT_EDIT_PUBLISHED_ENABLED`            | `false`                            | Client-visible feature flag, exposed as `features.orgUnitEditPublishedEnabled`. When `true` and `ORG_UNITS_ENABLED` is also on, a user with `write` in a DIAL Core org unit can edit and re-save, in place, an application, toolset, prompt or skill already published into that unit. Has no effect while `ORG_UNITS_ENABLED` is off. Takes effect on the next service restart.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `SCHEDULED_TASK_BUDGETS_ENABLED`             | `false`                            | Client-visible feature flag, exposed as `features.scheduledTaskBudgetsEnabled`, with no `_ROLES` variable. Turns on the scheduled-task budget behaviour: a budget per task, the Scheduled tasks default budget in Settings, and the per-task budgets routes (`GET /api/v1/scheduled-tasks/budgets/tasks`, `PUT /api/v1/scheduled-tasks/budgets`, `403` while off). Turn it on only with a DIAL Scheduler that resolves task budgets (`properties.dial` and `scheduler.budget` of the user config): with the current Scheduler, a task on Default runs without a budget. While it is off, create and update store the request's `X-DIAL-BUDGET` header (the Chats budget) in the task's `extra_headers` as before, the body `properties.dial.budget` is ignored and no `properties.dial` is written. Takes effect only with `SCHEDULED_TASKS_ENABLED`. Takes effect on the next service restart.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `USAGE_LIMITS_CONTROL_ENABLED`               | `false`                            | Client-visible feature flag, exposed as `features.usageLimitsControl`. When `true`, the conversation input shows the token/cost usage-limits control next to the model selector in both the new-chat composer and an open conversation. When `false` (the default), the control is not rendered and the composers show the usage banner above the input instead (see `USAGE_LIMITS_WARNING_THRESHOLD_PERCENT`). Takes effect on the next service restart. Also managed through Config Studio as the feature `features.usageLimitsControl`, with an optional availability window and role targeting, which apply without a restart. An explicit `true` here overrides a published `enabled: false`, and an explicit `false` switches the control off whatever is published; remove the variable to let the published policy apply ([details](../../docs/managed-config-schema.md#welcome-text-file-manager-and-usage-limits)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `USAGE_LIMITS_WARNING_THRESHOLD_PERCENT`     | `75`                               | Client-visible config, exposed as `config.usageLimitsWarningThresholdPercent`. Integer 1–99; a value outside that range or a non-integer fails validation at boot. The percentage of a capped day/week/month token or cost limit at which the usage banner appears above the conversation input, while `USAGE_LIMITS_CONTROL_ENABLED` is `false`. Governs the banner only: the usage dial and the Settings → Usage page keep their fixed 75% running-low mark. Also managed through Config Studio as `usageLimits.warningThresholdPercent` (the same 1–99 range); this variable, when set, wins, so remove it to let the published value apply ([details](../../docs/managed-config-schema.md#welcome-text-file-manager-and-usage-limits)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `SPENDING_LIMITS_MODE`                       | `off`                              | Client-visible config, exposed as `config.spendingLimitsMode`. One of `off`, `shadow`, `enforce`; any other value fails validation at boot. Must equal DIAL Core's `spendingLimits.mode`, which DIAL Core does not report to the caller. `off`: Settings → Usage, the usage banner and the usage dial behave as before budgets. `shadow`: Settings → Usage adds the caller's charged budgets (those in the response's `costObject`) below the aggregate cards, marked as not yet enforced; the role cost limit still drives the cards, banner and dial. `enforce`: Settings → Usage shows only the budgets; the role cost limit is not shown there and is withheld from the usage banner, the usage dial, the Overall Cost header indicators and the model rows (DIAL Core still applies it to application calls, which the page does not report). The client treats `shadow`/`enforce` as `off` while the usage response carries no `costObject` (DIAL Core with spending limits off, or older than epam/ai-dial-core#2284). The budgets on Settings → Usage are read from DIAL Core's `GET /v1/user/budgets`, which needs DIAL Core 0.51.0 or later (epam/ai-dial-core#2370): with an older DIAL Core, `shadow` and `enforce` show an error notification and no budgets section, so keep `off` there. Also managed through Config Studio as `usageLimits.spendingLimitsMode`; this variable, when set, wins. To move it to Config Studio, publish the mode first and then remove the variable: an active key with nothing published, or a stale publication, shows `off` ([details](../../docs/managed-config-schema.md#welcome-text-file-manager-and-usage-limits)).                                                                                                                                                                                                                                                                                                           |
| `UI_EVENT`                                   | —                                  | Start-page celebration module ID, exposed as `config.activeEventId` in client-config. Use `halloween` or `new-year`; unset or `none` disables celebrations. Each user can turn a set event off or on with **Seasonal celebrations** in Settings → Preferences; decides its state until they do. IDs must use lowercase kebab-case; unsupported IDs are returned unchanged and safely ignored by the frontend, so new event modules need no backend enum change. Modules replace the existing navigation/header icon and supply decorations, random click scenes, notifications, and optional secret chat phrases on `/` only. Effects clear on navigation, persist no event state, play no sound, and respect reduced motion. Takes effect on the next service restart. Also managed through Config Studio as `ui.activeEventId`, so the season can change without a restart; a published `none` also turns celebrations off. This variable, when set (including `none`), wins, so remove it to let the published event apply ([details](../../docs/managed-config-schema.md#announcements-and-celebrations)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `UI_EVENT_ENABLED_BY_DEFAULT`                | `true`                             | Client-visible config, exposed as `config.celebrationsEnabledByDefault`. The default state of the **Seasonal celebrations** switch in Settings → Preferences for users who have not saved a choice of their own; a saved choice always wins, and the default is never written to the browser, so changing it reaches everyone who never chose. Only `false`, `0` and `no` (case-insensitive) turn it off, which makes a configured `UI_EVENT` opt-in; any other value keeps it on. Has no visible effect without `UI_EVENT`. Takes effect on the next service restart. Also managed through Config Studio as `ui.celebrationsEnabledByDefault`; this variable, when set, wins ([details](../../docs/managed-config-schema.md#announcements-and-celebrations)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `UI_EVENT_DELIVERY_MODE`                     | `bundled`                          | Client-visible config, exposed as `config.celebrationDelivery.mode`. `bundled` plays only compiled celebration scenes and makes no celebration request; `prefer-external` lets the scenes in `UI_EVENT_EXTERNAL_SCENES` come from external packs served by `GET /api/v1/celebrations*` from `<THEMES_CONFIG_URL>/celebrations/`. Any other value fails startup. Events in `UI_EVENT_EXTERNAL_EVENTS` come from their pack in either mode. Roll back by unsetting it. Takes effect on the next service restart. Also managed through Config Studio as `ui.celebrationDelivery.mode`; the four delivery keys are activated together, and an explicit `bundled` here keeps every built-in scene whatever is published. The pack source, `THEMES_CONFIG_URL`, is never managed ([details](../../docs/managed-config-schema.md#announcements-and-celebrations)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `UI_EVENT_DELIVERY_REVISION`                 | `0`                                | Client-visible config, exposed as `config.celebrationDelivery.revision`. 1–64 characters of letters, digits, `.`, `_` or `-`; change it to restart a scene that is playing under the previous policy. Takes effect on the next service restart. Also managed through Config Studio as `ui.celebrationDelivery.revision`, activated with the other delivery keys; this variable, when set, wins ([details](../../docs/managed-config-schema.md#announcements-and-celebrations)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `UI_EVENT_EXTERNAL_SCENES`                   | —                                  | Client-visible config, exposed as `config.celebrationDelivery.externalScenes`. Comma-separated `eventId/sceneId` pairs of compiled events whose scene may come from a pack: a pair naming a bundled scene (`new-year/snowman-delivery`, `new-year/gift-wrapping`) replaces it, and any other pair (`new-year/bullfinch-couriers`) adds that pack scene to the event's click pool; at most 64 after trimming and de-duplication, and an invalid pair fails startup. Remove a pair to put a replaced scene back on its bundled version or to drop an added one. Has no effect while `UI_EVENT_DELIVERY_MODE` is `bundled`. Also managed through Config Studio as `ui.celebrationDelivery.externalScenes`, activated with the other delivery keys; this variable, when set, wins ([details](../../docs/managed-config-schema.md#announcements-and-celebrations)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `UI_EVENT_EXTERNAL_EVENTS`                   | —                                  | Client-visible config, exposed as `config.celebrationDelivery.externalEvents`. Comma-separated event IDs without a compiled module that may come entirely from a pack, for example `company-anniversary` together with `UI_EVENT=company-anniversary`; at most 64, and an invalid ID fails startup. Remove the ID to turn the event off. Applies in either delivery mode. Also managed through Config Studio as `ui.celebrationDelivery.externalEvents`, activated with the other delivery keys; this variable, when set, wins ([details](../../docs/managed-config-schema.md#announcements-and-celebrations)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `FEATURED_MODEL_IDS`                         | —                                  | Comma-separated list of model (or application) IDs to mark as featured in the catalog. Matching is exact and case-sensitive against the item's `id` field. Example: `chat-hub-v2,gpt-4o,dial-rag`. Takes effect on the next service restart; changing it without a restart has no effect.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `ADDITIONAL_CONTENT_LOCALES`                 | —                                  | Comma-separated BCP-47 tags (e.g. `de,fr-FR,pt-BR`) offered in the toolset and application editors' "Add locale" popup as Name/Description translation targets, exposed as `config.additionalContentLocales` in client-config. A region is optional, so `de` and `ar` are valid. Each code must be a well-formed tag (letters, digits and `-`, at most 35 characters) or startup fails. Codes are canonicalised (`de-de` → `de-DE`) and de-duplicated; the primary locale `en` is dropped by the frontend, so it may stay in the list (`en-GB` is kept). Present but empty switches the list off and also disables `AVAILABLE_LOCALES`. Reuse the codes already stored on entities: a stored translation under an unlisted code stays visible and removable but cannot be added again. Takes effect on restart.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `AVAILABLE_LOCALES`                          | —                                  | **Deprecated** 0.x name of `ADDITIONAL_CONTENT_LOCALES`, read only when that variable is absent; startup logs a deprecation warning. Brackets and quotes are stripped, so `["ar","en"]` equals `ar,en`. Same validation. It no longer selects UI languages or the primary locale.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `HIDDEN_ENTITY_TAGS`                         | `[]`                               | Comma-separated `description_keywords` tags that hide models and toolsets. Matching is exact and case-sensitive. A tagged entity is left out of the Catalog and the model selector (`/api/v1/deployments` still lists it with `isHidden: true` for the Quick App 2.0 form and existing conversations), and `/api/v1/toolsets` lists a tagged toolset with `isHidden: true` so clients can leave it out of their pickers, and a tagged model is also omitted from `GET /api/v1/models` and `GET /api/v1/model-catalog`, while `GET /api/v1/models/{modelName}` and `GET /api/v1/model-catalog/{modelName}` answer `404` for it. Completions, sharing and publishing with a hidden model are refused. Hiding is not access control: a user with Core access can still call the model with an API key. Takes effect on the next service restart. Example: `internal,experimental`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `ALLOWED_IFRAME_ORIGINS`                     | —                                  | Comma-separated list of origins allowed to frame this app and be loaded by it (added to CSP `frame-ancestors` and `frame-src`). Each entry must be an origin only (`scheme://host[:port]`, no path or query string) with an `https://` (or `http://` for local development only) scheme, and may optionally use a single leading `*.` wildcard label to allow a whole subdomain family. A host or port the URL parser rejects (for example `:65536`) fails startup. Required for chat overlay mode and iframe integrations such as Quick Apps editors, and for every origin used by `CUSTOM_VISUALIZERS` — `frame-src` draws from this list only. Examples: `https://quickapps.example.com` , `https://*.example.com` (matches `https://portal.example.com` and `https://a.b.example.com`, but not the bare `https://example.com`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `OVERLAY_ENABLED`                            | `false`                            | Enables embedded chat overlay runtime mode. Has no effect unless `ALLOWED_IFRAME_ORIGINS` also includes at least one allowed host origin.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `OVERLAY_SANDBOX_ENABLED`                    | `false`                            | Serves the overlay sandbox static app at `/overlay-sandbox/`. Intended for development/test environments only; the route is not served when disabled.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `FILE_MANAGER_AVAILABLE_TABS`                | `all,my_files,shared,organization` | Comma-separated subset of `all`, `my_files`, `shared`, `organization` controlling which File Manager tabs are shown. `all` adds a combined tab on the File storage page with one top-level folder per enabled source tab; it is shown only when at least two source tabs are enabled and is never offered in attach pickers. Unknown values (including `review`) are dropped; an unset or fully-invalid value falls back to all four ids. Only membership matters: `config.fileManagerTabs` always lists the tabs in the order All, My files, Shared, Organization, and a value with no source tab (for example only `all`) falls back to all four ids with a warning. Also managed through Config Studio as `fileManager.availableTabs` (1–4 unique ids); this variable, when it keeps a known id, wins, so remove it to let the published list apply ([details](../../docs/managed-config-schema.md#welcome-text-file-manager-and-usage-limits)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `ENABLED_UI_FEATURES`                        | —                                  | When set, becomes the complete list of enabled `OverlayFeature` values (replace semantics). Supports both positive flags (e.g. `header`, `likes`) and modifier/hide flags (e.g. `hide-new-conversation`). Unrecognized entries are dropped with a warning; if all entries are unrecognized, falls back to the compiled-in `DEFAULT_ENABLED_UI_FEATURES` baseline. A renamed value listed in `DEPRECATED_UI_FEATURE_ALIASES` (currently `custom-applications` → `schema-apps`) is accepted transitionally: it resolves to its replacement and logs a deprecation warning. When unset or empty, the compiled-in defaults apply. An overlay host that supplies its own `enabledFeatures` always overrides this server baseline. Example: `header,likes,conversations-sharing,hide-new-conversation`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `CATALOG_CREATION_ROLES`                     | —                                  | Server-only JSON policy restricting who may **create** catalog entities, by type (`custom-app`, `schema-app`, `toolset`, `prompt`, `skill`) and by exact application schema id: `{"types":{"skill":["authors"]},"schemas":{"<schema id>":["team-A"]}}`. Independent of `ENABLED_UI_FEATURES`, which it never filters; existing entities stay visible, usable and editable. Unset means unrestricted. See [Catalog creation roles](#catalog-creation-roles).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `LIVE_CHAT_INTERACTION_ENABLED`              | `false`                            | Enables the interactive toolset sign-in flow: the frontend subscribes to DIAL Core's client-channel and shows a global sign-in dialog when a completion needs mid-stream toolset credentials (`features.liveChatInteraction`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `LIVE_CHAT_INTERACTION_ENABLED_ROLES`        | —                                  | Comma-separated roles allowed to use the feature above when it is enabled. Unset or empty means unrestricted (all authenticated users).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `TOOLSET_LOGIN_ALL_ENABLED`                  | `false`                            | Offers **Log in all** in the toolset sign-in dialog: one click signs in to every pending toolset in one run, reusing one window for successive OAuth providers (`features.toolsetLoginAll`). Takes effect only where `LIVE_CHAT_INTERACTION_ENABLED` is on.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `TOOLSET_LOGIN_ALL_ENABLED_ROLES`            | —                                  | Comma-separated roles allowed to use the feature above when it is enabled. Unset or empty means unrestricted (all authenticated users).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `PROJECTS_ENABLED`                           | `false`                            | Client-visible feature flag, exposed as `features.projectsEnabled`. When `true`, the Projects page (`/projects`), the New project page (`/projects/new`), the project view and edit pages (`/projects/view/…`, `/projects/edit/…`), project share links (`/projects/shared/…`), its sidebar navigation entry, and every `/api/v1/projects` endpoint are available; when `false` (the default), the entry is hidden, the pages render Not Found, and the endpoints answer `403`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `PROJECTS_ENABLED_ROLES`                     | —                                  | Comma-separated roles allowed to use the feature above when it is enabled. Unset or empty means unrestricted (all authenticated users).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `PROJECT_CONTEXT_MAX_FILES`                  | `100`                              | Maximum context files after create or edit, including retained files. Published as `config.projectContextMaxFiles`. Exceeding the limit returns `400 too-many-files`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `PROJECT_ARCHIVE_READ_MAX_BYTES`             | `67108864`                         | Maximum ZIP bytes buffered per project snapshot. Allow space for context, manifest, conversations, artifacts and ZIP overhead. Up to four snapshot reads run concurrently per process.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `PROJECT_CONTEXT_FILE_MAX_BYTES`             | `5242880`                          | Maximum size (bytes) of one context file in `POST /api/v1/projects`, also sent to the browser as `config.projectContextFileMaxBytes`. Multer aborts a larger part mid-stream with `413` and `code: file-too-large`. The default, 5 MiB, equals DIAL Core's built-in `complexResource.types.projects.maxFileSizeBytes`. It must not exceed the value Core uses.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `PROJECT_CONTEXT_TOTAL_MAX_BYTES`            | `66060288`                         | Maximum combined size (bytes) of a project's context files — the New project form's capacity — also sent as `config.projectContextTotalMaxBytes`. Over it, create answers `413` with `code: capacity-exceeded`. Must be at least `PROJECT_CONTEXT_FILE_MAX_BYTES` and at most `PROJECT_ARCHIVE_READ_MAX_BYTES - 1048576` (1 MiB reserved for `PROJECT.md`), or boot fails. The default, 63 MiB, leaves that 1 MiB below Core's built-in `maxTotalBytes` for projects (64 MiB). It must not exceed the value Core uses.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `PROJECT_CONTEXT_ALLOWED_EXTENSIONS`         | `csv,pdf,xlsx`                     | Comma-separated context file extensions (trimmed, lower-cased, leading `.` stripped; each must match `^[a-z0-9]{1,16}$`, or boot fails), also sent as `config.projectContextAllowedExtensions`. `csv`, `pdf` and `xlsx` are also checked against their content signature; any other configured extension is checked by extension only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `SCHEDULER_APP_ID`                           | —                                  | DIAL Core application id of the DIAL Scheduler routed deployment, used to build the `/v1/deployments/applications/{id}/route/v1/schedules` upstream path for the `/api/v1/scheduled-tasks*` endpoints. Required only when `features.scheduledTasksEnabled` is used; if unset, those endpoints fail fast with `503`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `SCHEDULER_SERVICE_ID`                       | —                                  | Upstream `service_id` sent to DIAL Scheduler on schedule create/update. Required only when `features.scheduledTasksEnabled` is used; if unset, create/update fail fast with `503` (list/get are unaffected).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `SCHEDULER_SERVICE_TIMEOUT_MS`               | `10000`                            | Timeout for DIAL Scheduler proxy requests (milliseconds)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `ANALYTICS_URL`                              | —                                  | Base URL of DIAL Analytics (ADAS), for example an in-cluster `http://ai-dial-analytics:8080`. Read only by `GET /api/v1/user/usage/history`, `GET /api/v1/user/usage/totals` and `GET /api/v1/user/usage/sessions`, which forward the caller's own session token to ADAS. Unset turns the routes off: each answers `{ "available": false, "reason": "not_configured" }` and makes no outbound call. An empty value fails boot validation. Server-side only, never exposed to the browser. See [Usage history (DIAL Analytics)](#usage-history-dial-analytics) for the ADAS prerequisites.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `ANALYTICS_TIMEOUT_MS`                       | `25000`                            | Timeout of each DIAL Analytics call made for one usage-history, usage-totals or usage-sessions request, in milliseconds (minimum `1000`). Calls are never retried. Server-side only. The default is above DIAL Analytics' own query budget (`QUERY_BUDGET_TIMEOUT`, `20s`); keep it there, or ADAS keeps computing answers the BFF no longer waits for.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `ANALYTICS_BUDGET_BREAKDOWN`                 | `model`                            | How `GET /api/v1/user/usage/history` groups a history narrowed to a budget (`costObject` + `policy`): `model` names the model that served each paid call; `root` names the deployment or route the user called (`root_deployment`), with an `unattributed` entry for paid calls whose rows have no root; `root_nested` is `root` plus `servedBy`, the models behind each named root. The user's whole history ignores it. `root` and `root_nested` need DIAL Analytics 0.24 and DIAL Core with ai-dial-core#2419; on an older DIAL Analytics a budget history answers `unavailable`. An empty value reads as unset; any other value fails boot validation. Server-side only. See [Usage history (DIAL Analytics)](#usage-history-dial-analytics) for when to switch.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `WELCOME_SCREEN_DESCRIPTION`                 | —                                  | Operator-authored plain-text copy shown below the greeting heading on the new-chat start screen. Never interpreted as markup. Unset or blank hides it. Also managed through Config Studio as `welcomeScreen.description` (1–1,000 characters); this variable, when set and not blank, wins, so remove it to let the published text apply ([details](../../docs/managed-config-schema.md#welcome-text-file-manager-and-usage-limits)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `FOOTER_HTML_MESSAGE`                        | —                                  | Operator-authored HTML shown in the footer of the chat input area (desktop) and mobile user panel. Supports `%%VERSION%%` token replaced server-side with the resolved chat version (`CHAT_VERSION` when set, otherwise the workspace root `package.json` version). Sanitized server-side (allowlist: `a span strong u em br p`). Unset or empty hides the footer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `CHAT_VERSION`                               | root `package.json` version        | Version string shown in the footer's corner version label, substituted for the `%%VERSION%%` footer token, and reported as `version` by `GET /api/health`. Set from CI/CD to surface the deployed build. Blank or unset falls back to the workspace root `package.json` version — the only manifest the release pipeline stamps — so a version label is always shown. Exposed to clients as `config.appVersion`; not role-gated.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `ANNOUNCEMENT_TITLE`                         | —                                  | Bold heading of the top-of-app announcement banner. Plain text — never interpreted as markup, so `<b>` renders literally. Set this or `ANNOUNCEMENT_DESCRIPTION` to render the banner; leaving both unset hides it. Blank is treated as unset. Also managed through Config Studio as `announcement.title` (1–200 characters); this variable, when set, wins, so remove it to let the published title apply ([details](../../docs/managed-config-schema.md#announcements-and-celebrations)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `ANNOUNCEMENT_DESCRIPTION`                   | —                                  | Supporting copy shown after the banner title. Sanitized server-side (allowlist: `a b strong em br span`); non-hash anchors are forced to `target="_blank" rel="noopener noreferrer"`. Text that overruns the banner width is clipped to one line with an ellipsis; a chevron beside the close control then expands the banner so the whole message can be read. Short copy still reads best, since the collapsed line is what most users see. Blank, or markup that sanitizes away entirely, is treated as unset. Also managed through Config Studio as `announcement.description` (up to 2,000 characters, the same sanitizing); this variable, when set, wins ([details](../../docs/managed-config-schema.md#announcements-and-celebrations)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `ANNOUNCEMENTS`                              | `[]`                               | JSON array feeding the `+N announcements` popover: `[{ "title": "…", "description": "…", "link": { "label": "…", "href": "https://…" }, "severity": "warning" }]`. `description`, `link` and `severity` are optional; an entry with no link renders without a call to action. `severity` is `info` (default) or `warning`, matched case-insensitively, and is returned on every entry of `config.announcements` so clients such as Launchpad can mark maintenance or outage notices; Chat itself does not render it, and changing only an entry's severity does not re-show a dismissed banner. An unrecognized severity never drops the entry — it is returned as `info` and logged once. Clients should treat a value they do not recognize as `info`, since more levels may be added. Max 10 entries. Validation is drop-and-log and never fatal — an entry is dropped if its title is blank, or if its link is present but has a blank label or an `href` that is not an absolute `http`/`https` URL (relative paths are rejected). Malformed JSON resolves to `[]`. Rejected entries appear only in the server log. Also managed through Config Studio as `announcement.items`: at most 10 entries, `title` up to 200, `description` up to 2,000, `link.label` up to 100 and `link.href` an `http(s)://` address up to 2,048 characters, `severity` exactly `info` or `warning`. This variable, when set to a valid JSON array, wins; malformed JSON never shadows the published list ([details](../../docs/managed-config-schema.md#announcements-and-celebrations)).                                                                                                                                                                                                                                                                                                                                                                                                       |
| `ONBOARDING_HINTS`                           | `[]`                               | JSON array feeding the first-visit onboarding tour: `[{ "id": "new-chat", "target": "new-chat", "title": "…", "description": "…", "pages": ["home"] }]`. `target` is one of the anchors in [`docs/onboarding-anchors.md`](../../docs/onboarding-anchors.md) or a name listed in `ONBOARDING_HINT_EXTRA_TARGETS`; the generated client types `OnboardingHintDto.target` as `string` and still exports the built-in `OnboardingHintTarget` values. `pages` limits the hint to `home` (new chat and conversations), `projects`, `scheduled-tasks`, `catalog`, `file-manager`, `settings`, `usage` or `editors`; without it the hint is shown on `home` only, so a catalog hint needs `"pages": ["catalog"]`. Unknown page names are dropped and logged. On its page, a hint whose element is not on screen waits until the element appears. Steps follow the array order: each page runs its own tour of its unseen on-screen hints, and the card counts the hints of that page already passed, so a reload mid-tour keeps the step number. Next marks the passed hint seen at once, so reloading or leaving mid-tour keeps the progress; Done marks that page's shown hints seen; Close or Escape marks the shown hints seen and shows no more cards until the next visit; Skip marks every hint seen. Seen ids are remembered per browser in `localStorage`: a new or changed `id` shows the hint again to everyone, edited text or a new order does not. Title and description are plain text. An entry with an invalid or repeated `id` (the first wins), an unknown `target` or a blank title is dropped and logged; malformed JSON resolves to `[]`. Also managed through Config Studio as `onboarding.hints`: at most 50 hints, `title` up to 100 and `description` up to 500 characters, no `pages` yet (schema 1.0.0 predates it, so a published hint shows on `home`); this variable, when set, wins ([details](../../docs/managed-config-schema.md#the-onboarding-tour)). |
| `ONBOARDING_HINT_EXTRA_TARGETS`              | `[]`                               | Server-only JSON array of target names that `ONBOARDING_HINTS` accepts beyond the built-in anchors, for a custom chat application that finds its own elements by these names, for example `["models","models-search"]`. Each name is lowercase kebab-case (`^[a-z0-9]+(-[a-z0-9]+)*$`) of at most 64 characters, at most 100 names; entries are trimmed and de-duplicated, and repeating a built-in anchor is harmless. Unset, blank or `[]` accepts the built-in anchors only. Malformed JSON, a non-array or an invalid name stops startup with a message naming this variable. A hint whose target is in neither list is still dropped and logged, so a typo is still caught. Never sent to the browser; this chat resolves only the built-in anchors and skips a hint whose target only another application resolves. Config Studio still accepts only the built-in anchors ([details](../../docs/managed-config-schema.md#the-onboarding-tour)). Takes effect on restart.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `CUSTOM_VISUALIZERS`                         | `[]`                               | JSON array of MIME → visualizer iframe mappings: `[{ "title": "my-viz", "url": "https://viz.example.com", "contentType": "application/x-my-viz,application/x-my-viz-v2" }]`. An attachment whose MIME type matches an entry opens in the Attachment Canvas rendered by that visualizer's iframe instead of the default preview; `contentType` accepts a comma-separated MIME list. `title` is the postMessage namespace and MUST equal the `appName` passed to `ChatVisualizerConnector` inside the visualizer app — a mismatch loads the iframe but never sends it data. Registering a URL grants that origin in-app iframe privileges (downloads, popups, modals, clipboard, fullscreen), so list only vetted visualizers. Registering it here does **not** by itself let the browser load it: CSP `frame-src` is built from `ALLOWED_IFRAME_ORIGINS` alone, so each visualizer URL's origin must also be listed there or the iframe is blocked and the canvas never renders. Mind the coupling — that same list also feeds `frame-ancestors`, so adding a visualizer origin additionally permits that origin to embed this app. Unset means the feature is dark. Invalid JSON or invalid entries are dropped with an error log; boot never fails on malformed config.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `APPLICATION_VISUALIZERS`                    | `{}`                               | JSON **object** (not an array) keyed by application id — the effective deployment id of a message: `{"my-app":{"title":"my-viz","url":"https://viz.example.com","contentType":"application/x-my-viz","height":600,"mobileHeight":400}}`. Every attachment an entry claims is delivered to one iframe together via `SEND_GROUPED_VISUALIZE_DATA`, rendered inline in the message with an expand-to-canvas control, rather than one iframe per attachment. Unlike `CUSTOM_VISUALIZERS`, `contentType` is **optional**: when set it claims only those MIME types and the message's other attachments stay ordinary tiles; when omitted it claims every attachment that carries a URL. An entry **takes precedence over `CUSTOM_VISUALIZERS`** for the attachments it claims. The same `ALLOWED_IFRAME_ORIGINS` requirement and `title`/`appName` contract as `CUSTOM_VISUALIZERS` apply. Optional booleans `borderless` (drop the inline frame's border, background, and header divider) and `withoutTitle` (hide the inline header's title text) carry over from legacy Chat 0.x. `passAuthInfo` and `passExplicitToken` are accepted for parity with legacy Chat 0.x and are inert — auth is server-side and the browser holds no access token; legacy `expanded` is logged as unrecognized and ignored. Invalid JSON, a non-object value, or invalid entries are dropped with an error log; boot never fails.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

#### Catalog creation roles

`CATALOG_CREATION_ROLES` decides, per user, which catalog entities that user may
create. It is a creation policy only: browsing, using, editing, deleting,
sharing and publishing existing entities keep their existing checks, and the
global UI features (`ENABLED_UI_FEATURES`, overlay and isolated-view
overrides) are neither read nor changed by it.

```json
{
  "types": {
    "custom-app": ["developers"],
    "schema-app": ["app-authors"],
    "toolset": ["integrators"],
    "prompt": ["prompt-authors"],
    "skill": ["skill-authors"]
  },
  "schemas": {
    "https://example.test/schemas/runner-A": ["team-A"],
    "schema-B": ["team-B", "admins"]
  }
}
```

The roles and schema ids above are illustrations, not defaults.

- **`types`** — one rule per creation type. `schema-app` covers every runner
  (embedded-editor and schema-form applications alike); `custom-app` covers
  schema-less custom applications. No other key is accepted — `skills`,
  `schema-apps` or any UI-feature name fails boot.
- **`schemas`** — one rule per **exact** application schema id. The id is
  opaque: it is compared case-sensitively and as written, with no trimming,
  URL decoding, suffix or display-name matching. Copy it from the schema data
  (`GET /api/v1/application-schemas`). An id no deployment offers today is kept
  and applies once the schema appears; a typo therefore restricts nothing.
- **Rules** — a user passes a rule when they hold **any** of its roles (OR).
  Creating a schema app needs both its `schema-app` type rule **and** its exact
  schema rule (AND). A missing rule restricts nothing. Role entries are trimmed
  and deduplicated; a rule left empty restricts nothing and is reported once at
  startup with a warning that names only the type keys.
- **No implicit bypass** — administrator roles get no exception; list them in a
  rule to grant them creation.
- **Validation** — the value must be a JSON object with optional `types` and
  `schemas` objects of string arrays. Anything else (malformed JSON, arrays,
  `null`, non-string roles, unknown keys, blank schema ids) fails boot with a
  fixed message that never echoes the value or its roles.
- **Delivery** — `GET /api/v1/client-config` returns only the caller's evaluated
  `config.catalogCreationPermissions` (`allowedTypes`, `restrictedSchemaIds`),
  never the policy or role names, and caches it per user and role set like the
  rest of client config. The policy is read at startup: restart chat-api after
  changing it.
- **Enforcement** — this is a UI workflow policy. The frontend hides create
  entry points and blocks create-mode editors and skill import; DIAL Core
  remains the authority for direct API calls. Deploy a frontend that reads the
  new field together with the backend before relying on the policy, since an
  older frontend ignores it.
- **Legacy names** — neither `ENABLED_FEATURES_ROLES` nor
  `ENABLED_UI_FEATURES_ROLES` is read; see
  [the legacy migration guide](../../docs/legacy-chat-migration-guide.md) for
  translating a legacy rule.

**Role lookup.** Every role check in chat-api — admin detection, role-gated
features (`*_ENABLED_ROLES`) and this policy — reads roles through one
provider-aware reader. It reads the provider's configured roles claim
(`AUTH_{PROVIDER}_DIAL_ROLES_FIELD`, falling back to `DIAL_ROLES_FIELD`,
default `dial_roles`) for cookie sessions and header-token sessions alike,
following a dotted claim path into a header token's payload. Array entries are
converted to strings and a single string counts as one role. This corrects two
earlier behaviours, and an upgrade can therefore change who passes an existing
check:

- client-config values and `FeatureGuard` role gates read a hardcoded `roles`
  claim, ignoring the configured one, and dropped non-string entries;
- admin detection read only the flat claim key, so a header-token session
  whose roles sit under a dotted path (e.g. `realm_access.roles`) was never an
  administrator.

#### Built-in prompt overrides

These optional server-only variables replace the complete built-in instruction for their operation:

| Variable                                             | Operation                                            | Default  |
| ---------------------------------------------------- | ---------------------------------------------------- | -------- |
| `TEXT_REFINEMENT_SKILL_DESCRIPTION_PROMPT`           | Refine a skill description                           | Built-in |
| `TEXT_REFINEMENT_SKILL_INSTRUCTIONS_PROMPT`          | Refine skill instructions                            | Built-in |
| `TEXT_REFINEMENT_SCHEDULED_TASK_DESCRIPTION_PROMPT`  | Refine a scheduled task description                  | Built-in |
| `TEXT_REFINEMENT_SCHEDULED_TASK_INSTRUCTIONS_PROMPT` | Refine scheduled task instructions                   | Built-in |
| `TEXT_REFINEMENT_APPLICATION_DESCRIPTION_PROMPT`     | Refine an application description                    | Built-in |
| `TEXT_REFINEMENT_APPLICATION_NAME_PROMPT`            | Refine an application name                           | Built-in |
| `TEXT_REFINEMENT_TOOLSET_DESCRIPTION_PROMPT`         | Refine a toolset description                         | Built-in |
| `TEXT_REFINEMENT_PROMPT_DESCRIPTION_PROMPT`          | Refine a prompt description                          | Built-in |
| `TEXT_REFINEMENT_PROMPT_INSTRUCTIONS_PROMPT`         | Refine prompt instructions                           | Built-in |
| `TEXT_REFINEMENT_PROJECT_DESCRIPTION_PROMPT`         | Refine a project description                         | Built-in |
| `TEXT_REFINEMENT_PROJECT_INSTRUCTIONS_PROMPT`        | Refine project instructions                          | Built-in |
| `CONVERSATION_NAMING_SYSTEM_PROMPT`                  | Automatic naming and the Rename conversation action  | Built-in |
| `TRANSCRIPTION_PROMPT`                               | Dedicated audio transcription via `ASR_MODEL`        | None     |
| `ICON_GENERATION_PROMPT`                             | Entity icon instructions for `ICON_GENERATION_MODEL` | Built-in |

`ICON_GENERATION_PROMPT` replaces only the instructions: the rule that the entity metadata is data, and the quoted metadata itself, are always appended after it, in the same single user message. Unset, empty, and whitespace-only values retain the existing defaults; `TRANSCRIPTION_PROMPT` has no default, so the ASR request carries only the audio attachment, because dedicated transcription models reject text input. Nonblank overrides preserve their whitespace, Markdown, Unicode, and line breaks. They are not appended to the defaults, and placeholders are not interpolated. Prompt settings do not change model selection, authorization, feature availability, timeouts, or response validation. Refinement and naming still use `UTILITY_MODEL`; transcription uses `ASR_MODEL`.

Quote multiline values in `apps/chat-api/.env`, for example:

```dotenv
CONVERSATION_NAMING_SYSTEM_PROMPT="Create a concise conversation title.
Return only the title, in the language of the conversation."
```

Double-quoted `\n` escapes also produce line breaks. Restart the backend after changing a value. Remove an override and restart to restore its default. Keep the operation's expected output format in custom prompts: refinement returns only rewritten text, naming only a title, and transcription only recognized speech. These settings are consumed by the backend and are not added to browser configuration.

#### Outbound DIAL Core client identity

Every request from Chat API to DIAL Core carries
`User-Agent: ai-dial-chat/<normalized-version>`. This applies to requests made
through the shared DIAL SDK client and to the raw Core transports used for
rating, scheduled tasks, and streaming archive uploads. Requests to non-Core
services, such as the theme service, keep their own transport and identity.

The version is resolved from `CHAT_VERSION`; blank or unset values fall back to
the workspace root `package.json` version. For the header only, runs of characters outside
`A-Z`, `a-z`, `0-9`, `.`, `_`, and `-` become `-`, leading and trailing `-` are
removed, and an empty normalized value becomes `unknown`. The header is intended
only for operational diagnostics and client-version attribution. It contains no
user, tenant, authentication, conversation, or other runtime request data.

Banner dismissal is content-keyed and persists in the browser's `localStorage`: a user who closes the banner keeps it hidden across restarts, and it reappears automatically for everyone once an operator changes any of the content it renders — the title, the description, or an `ANNOUNCEMENTS` entry (its title, description or link) — with no version counter or manual reset. Note that dismissing the banner also hides the announcements popover, since the pill lives inside the banner; that is why editing the popover list alone is enough to bring the banner back.

The dismissal is keyed on content only, so redeploying with the same copy does not re-show the banner, and users who never dismissed the previous announcement are unaffected. Deployments that leave `ANNOUNCEMENTS` empty keep the signatures their users already stored, so adding the popover list to the key does not re-show the banner on its own.

| Variable                    | Default | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ANNOUNCEMENT_HTML_MESSAGE` | —       | Deprecated. Renders the legacy centered banner with the same content-keyed dismissal as the structured form. Unlike the description, it is not truncated and accepts `<p>` and `<u>` on top of the inline set (`<a>`, `<b>`, `<strong>`, `<em>`, `<br>`, `<span>`), so a multi-paragraph message renders as stacked centered lines. `style` attributes are stripped — links are underlined by the app — and `target`/`rel` are not added for you, so author them yourself. Ignored when `ANNOUNCEMENT_TITLE` or `ANNOUNCEMENT_DESCRIPTION` is set. Use the structured pair for new deployments. |

#### Session expiration and upgrade

`AUTH_SESSION_MAX_AGE_SECONDS` limits the local Chat session, independently of
provider scopes. Keycloak's positive numeric `refresh_expires_in` can shorten
that deadline; zero or missing metadata leaves the refresh-token expiry unknown.
Other providers currently use the Chat limit when a refresh token is present.
Without a refresh token the session cannot outlive its access token.

Session payload v2 enforces expiry on the server as well as in browser cookies.
After upgrading from v1, existing sessions require a new login; deploy auth
replicas together to avoid inconsistent enforcement during rollout. In-progress
OIDC transactions can still complete within their original ten-minute window.
Successful token refresh resets the deadline to the current time plus the configured
lifetime (30 days by default). Protected requests refresh within 60 seconds of access-token
or effective session expiry; optional authentication and bucket-only cookie rewrites do
not renew it. Failed refreshes do not extend it. Changing the setting affects new logins
and successful renewals; already-issued cookies retain their deadline until then.
Expiration can return the
user through an existing IdP SSO session without a password prompt; password/MFA
reauthentication is a separate IdP policy.

See [session lifetime policy](../../docs/auth/auth-bff-encrypted-cookie.md#35-session-lifetime-policy)
for provider metadata, rotation, and migration details.

#### Header bearer-token authentication

Alongside the encrypted session cookie, the BFF can optionally authenticate requests that carry an `Authorization: Bearer <token>` header, verifying the token's signature locally against the JWKS of whichever registered OIDC provider issued it. When present and valid, a header token takes precedence over the session cookie and is exempt from CSRF checks (see `docs/auth/auth-bff-encrypted-cookie.md`). The feature is off by default — enabling it widens the BFF's trust boundary from "our SPA in a browser" to "anyone holding a valid IdP token" — and requires an explicit issuer allowlist.

| Variable                                     | Default | Description                                                                                                                                  |
| -------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `AUTH_HEADER_TOKEN_ENABLED`                  | `false` | Master feature flag. When `false`, any `Authorization` header is ignored entirely and only the session cookie is used.                       |
| `AUTH_HEADER_TOKEN_ALLOWED_ISSUERS`          | —       | Comma-separated allowlist of trusted `iss` values. **Required** (application fails to boot otherwise) when `AUTH_HEADER_TOKEN_ENABLED=true`. |
| `AUTH_HEADER_TOKEN_CLOCK_TOLERANCE_SECONDS`  | `30`    | Clock-skew tolerance (seconds) applied when verifying a header token's `exp`/`nbf`.                                                          |
| `AUTH_HEADER_TOKEN_JWKS_CACHE_TTL_SECONDS`   | `600`   | How long a provider's remote JWK set is cached before being refreshed.                                                                       |
| `AUTH_HEADER_TOKEN_BUCKET_CACHE_TTL_SECONDS` | `60`    | TTL for the DIAL Core bucket resolved for a header-authenticated caller, cached by a hash of the token.                                      |

A verified token must carry a non-empty `sub` claim. One that passes issuer allowlisting, provider matching and signature/time verification but has no `sub` (or an empty one) is rejected with `401` / `AUTH_HEADER_TOKEN_INVALID`, because `sub` is the server-verified identity the BFF derives per-caller state from.

**Chat generation under header auth.** `POST /api/v1/conversations/completions`, `.../completions/stop` and `.../completions/attach` all work for a header-authenticated caller. Two consequences operators should plan for:

- **All clients of one (`providerId`, `sub`) are a single generation owner.** A bearer request carries no server-issued session artifact, so the subject is the finest identity the server can verify — distinguishing one client of a subject from another would mean trusting a client-asserted value. For one conversation path, requests reaching the same backend process share registry ownership: a second start gets `409` while any lifecycle state retains the key, and those clients can stop or attach to its running entry; the `snapshot` event of such an attach carries the entry's `generationId`, so a client that joined by path can send it to `.../completions/stop`. The registry does not coordinate ownership, stop, or attach across pods. This mirrors how multiple browser tabs of a single cookie session already behave. A different `sub`, or the same `sub` from a different `providerId`, is a different principal and gets `404` — the same answer as a path with no generation at all.
- **The token captured at generation start is used for the whole generation.** `streamCompletion` captures the access token once, at request start, and reuses it for the upstream relay _and_ the persistence writes that follow. Because the BFF performs no server-side refresh for header callers by contract, a token that expires mid-generation fails that generation. `MAX_GENERATION_DURATION_MS` requests cancellation of active work; it does not bound the later persistence wait or a request that does not settle after abort. Account for those phases when choosing token lifetime.

Ownership does not depend on the token itself — it is derived from `providerId` + `sub` — so renewing an access token mid-generation keeps the caller's ability to stop and attach to what it started.

#### Auth provider environment variables

Each identity provider is configured through its own set of discrete environment variables, following the `AUTH_{PROVIDER_TYPE}_{FIELD_NAME}` convention. A provider is registered only when its `CLIENT_ID` variable is set; an unconfigured provider is silently skipped. If `CLIENT_ID` is set but another field that provider requires is missing, the application fails to boot with an error naming the missing variable. The provider's `id` (used in `/api/v1/auth/login/<id>` and in the `/api/v1/auth/providers` response) is fixed in code and cannot be overridden. Only one instance of each provider type is supported.

Every `AUTH_{PROVIDER_TYPE}_HOST` variable (`AUTH_AUTH0_HOST`, `AUTH_GITLAB_HOST`, `AUTH_KEYCLOAK_HOST`, `AUTH_PING_ID_HOST`, `AUTH_COGNITO_HOST`) accepts either form:

- a bare host, optionally with a path — `keycloak.example.com/realms/dial` — in which case HTTPS is assumed and `https://` is prepended;
- a full URL whose scheme is used as given — `http://keycloak.internal:8080/realms/dial` — which is how a provider reachable only over plain HTTP (an in-cluster Keycloak, a local test instance) is configured.

A trailing slash is normalised away. A scheme other than `http` or `https` fails boot with an error naming the variable.

The configured host is used as the OIDC discovery location. After discovery,
Chat uses the canonical `issuer` returned by the provider metadata for callback
and token issuer validation. This allows an in-cluster discovery URL to return
the provider's externally advertised issuer without causing a false issuer
mismatch; the canonical issuer remains subject to strict validation.

**Auth0** (`id: auth0`)

| Variable                      | Required | Default                               |
| ----------------------------- | :------: | ------------------------------------- |
| `AUTH_AUTH0_CLIENT_ID`        |  Yes\*   | —                                     |
| `AUTH_AUTH0_SECRET`           |  Yes\*   | —                                     |
| `AUTH_AUTH0_HOST`             |  Yes\*   | —                                     |
| `AUTH_AUTH0_AUDIENCE`         |    No    | —                                     |
| `AUTH_AUTH0_NAME`             |    No    | `Auth0`                               |
| `AUTH_AUTH0_SCOPE`            |    No    | `openid email profile offline_access` |
| `AUTH_AUTH0_ADMIN_ROLE_NAMES` |    No    | `ADMIN_ROLE_NAMES`                    |
| `AUTH_AUTH0_DIAL_ROLES_FIELD` |    No    | `DIAL_ROLES_FIELD`                    |

**Azure AD** (`id: azure-ad`)

| Variable                         | Required | Default                                         |
| -------------------------------- | :------: | ----------------------------------------------- |
| `AUTH_AZURE_AD_CLIENT_ID`        |  Yes\*   | —                                               |
| `AUTH_AZURE_AD_SECRET`           |  Yes\*   | —                                               |
| `AUTH_AZURE_AD_TENANT_ID`        |  Yes\*   | —                                               |
| `AUTH_AZURE_AD_NAME`             |    No    | `Azure AD`                                      |
| `AUTH_AZURE_AD_SCOPE`            |    No    | `openid profile user.Read email offline_access` |
| `AUTH_AZURE_AD_ADMIN_ROLE_NAMES` |    No    | `ADMIN_ROLE_NAMES`                              |
| `AUTH_AZURE_AD_DIAL_ROLES_FIELD` |    No    | `DIAL_ROLES_FIELD`                              |

**Azure B2C** (`id: azure-b2c`)

| Variable                          | Required | Default                               |
| --------------------------------- | :------: | ------------------------------------- |
| `AUTH_AZURE_B2C_CLIENT_ID`        |  Yes\*   | —                                     |
| `AUTH_AZURE_B2C_CLIENT_SECRET`    |  Yes\*   | —                                     |
| `AUTH_AZURE_B2C_TENANT_ID`        | Yes\*\*  | —                                     |
| `AUTH_AZURE_B2C_USER_FLOW`        | Yes\*\*  | —                                     |
| `AUTH_AZURE_B2C_ISSUER`           | Yes\*\*  | —                                     |
| `AUTH_AZURE_B2C_NAME`             |    No    | `Azure B2C`                           |
| `AUTH_AZURE_B2C_SCOPE`            |    No    | `openid profile email offline_access` |
| `AUTH_AZURE_B2C_ADMIN_ROLE_NAMES` |    No    | `ADMIN_ROLE_NAMES`                    |
| `AUTH_AZURE_B2C_DIAL_ROLES_FIELD` |    No    | `DIAL_ROLES_FIELD`                    |

\*\* Either `AUTH_AZURE_B2C_ISSUER` on its own, or both `AUTH_AZURE_B2C_TENANT_ID` and `AUTH_AZURE_B2C_USER_FLOW` together. When `AUTH_AZURE_B2C_ISSUER` is not set, the issuer is derived as `https://${TENANT_ID}.b2clogin.com/${TENANT_ID}.onmicrosoft.com/${USER_FLOW}/v2.0`.

**GitLab** (`id: gitlab`)

| Variable                       | Required | Default            |
| ------------------------------ | :------: | ------------------ |
| `AUTH_GITLAB_CLIENT_ID`        |  Yes\*   | —                  |
| `AUTH_GITLAB_SECRET`           |  Yes\*   | —                  |
| `AUTH_GITLAB_HOST`             |  Yes\*   | —                  |
| `AUTH_GITLAB_NAME`             |    No    | `GitLab`           |
| `AUTH_GITLAB_SCOPE`            |    No    | `read_user`        |
| `AUTH_GITLAB_ADMIN_ROLE_NAMES` |    No    | `ADMIN_ROLE_NAMES` |
| `AUTH_GITLAB_DIAL_ROLES_FIELD` |    No    | `DIAL_ROLES_FIELD` |

**Google** (`id: google`)

| Variable                | Required | Default                               |
| ----------------------- | :------: | ------------------------------------- |
| `AUTH_GOOGLE_CLIENT_ID` |  Yes\*   | —                                     |
| `AUTH_GOOGLE_SECRET`    |  Yes\*   | —                                     |
| `AUTH_GOOGLE_NAME`      |    No    | `Google`                              |
| `AUTH_GOOGLE_SCOPE`     |    No    | `openid email profile offline_access` |

Google has no host variable (issuer is the fixed `https://accounts.google.com`) and no per-provider admin-role/roles-claim override — it always uses `ADMIN_ROLE_NAMES` / `DIAL_ROLES_FIELD`.

**Keycloak** (`id: keycloak`)

| Variable                         | Required | Default                                                             |
| -------------------------------- | :------: | ------------------------------------------------------------------- |
| `AUTH_KEYCLOAK_CLIENT_ID`        |  Yes\*   | —                                                                   |
| `AUTH_KEYCLOAK_SECRET`           |  Yes\*   | —                                                                   |
| `AUTH_KEYCLOAK_HOST`             |  Yes\*   | — (include the realm path, e.g. `keycloak.example.com/realms/dial`) |
| `AUTH_KEYCLOAK_NAME`             |    No    | `Keycloak`                                                          |
| `AUTH_KEYCLOAK_SCOPE`            |    No    | `openid email profile offline_access`                               |
| `AUTH_KEYCLOAK_ADMIN_ROLE_NAMES` |    No    | `ADMIN_ROLE_NAMES`                                                  |
| `AUTH_KEYCLOAK_DIAL_ROLES_FIELD` |    No    | `DIAL_ROLES_FIELD`                                                  |

**PingID** (`id: ping-id`)

| Variable                        | Required | Default            |
| ------------------------------- | :------: | ------------------ |
| `AUTH_PING_ID_CLIENT_ID`        |  Yes\*   | —                  |
| `AUTH_PING_ID_SECRET`           |  Yes\*   | —                  |
| `AUTH_PING_ID_HOST`             |  Yes\*   | —                  |
| `AUTH_PING_ID_NAME`             |    No    | `PingID`           |
| `AUTH_PING_ID_SCOPE`            |    No    | `offline_access`   |
| `AUTH_PING_ID_ADMIN_ROLE_NAMES` |    No    | `ADMIN_ROLE_NAMES` |
| `AUTH_PING_ID_DIAL_ROLES_FIELD` |    No    | `DIAL_ROLES_FIELD` |

**Cognito** (`id: cognito`)

| Variable                        | Required | Default                                                    |
| ------------------------------- | :------: | ---------------------------------------------------------- |
| `AUTH_COGNITO_CLIENT_ID`        |  Yes\*   | —                                                          |
| `AUTH_COGNITO_SECRET`           |  Yes\*   | —                                                          |
| `AUTH_COGNITO_HOST`             |  Yes\*   | — (e.g. `cognito-idp.{region}.amazonaws.com/{userPoolId}`) |
| `AUTH_COGNITO_NAME`             |    No    | `Cognito`                                                  |
| `AUTH_COGNITO_SCOPE`            |    No    | `openid email profile`                                     |
| `AUTH_COGNITO_ADMIN_ROLE_NAMES` |    No    | `ADMIN_ROLE_NAMES`                                         |
| `AUTH_COGNITO_DIAL_ROLES_FIELD` |    No    | `DIAL_ROLES_FIELD`                                         |

**Okta** (`id: okta`)

| Variable                     | Required | Default                                                             |
| ---------------------------- | :------: | ------------------------------------------------------------------- |
| `AUTH_OKTA_CLIENT_ID`        |  Yes\*   | —                                                                   |
| `AUTH_OKTA_CLIENT_SECRET`    |  Yes\*   | —                                                                   |
| `AUTH_OKTA_ISSUER`           |  Yes\*   | — (full issuer URL, e.g. `https://dev-123.okta.com/oauth2/default`) |
| `AUTH_OKTA_NAME`             |    No    | `Okta`                                                              |
| `AUTH_OKTA_SCOPE`            |    No    | `openid email profile`                                              |
| `AUTH_OKTA_ADMIN_ROLE_NAMES` |    No    | `ADMIN_ROLE_NAMES`                                                  |
| `AUTH_OKTA_DIAL_ROLES_FIELD` |    No    | `DIAL_ROLES_FIELD`                                                  |

\* Required only if that provider is being configured at all (signaled by its `CLIENT_ID` variable being set); the provider is skipped entirely otherwise.

##### Reusable refresh tokens

Every provider also accepts an optional `AUTH_{PROVIDER_TYPE}_REUSABLE_REFRESH_TOKEN` (`AUTH_AUTH0_REUSABLE_REFRESH_TOKEN`, `AUTH_AZURE_AD_REUSABLE_REFRESH_TOKEN`, `AUTH_AZURE_B2C_REUSABLE_REFRESH_TOKEN`, `AUTH_GITLAB_REUSABLE_REFRESH_TOKEN`, `AUTH_GOOGLE_REUSABLE_REFRESH_TOKEN`, `AUTH_KEYCLOAK_REUSABLE_REFRESH_TOKEN`, `AUTH_PING_ID_REUSABLE_REFRESH_TOKEN`, `AUTH_COGNITO_REUSABLE_REFRESH_TOKEN`, `AUTH_OKTA_REUSABLE_REFRESH_TOKEN`). It accepts `true` or `false` (case-insensitive) and defaults to `false`; any other value fails boot with an error naming the variable. On its own it never registers a provider.

`true` declares that the identity provider keeps a used refresh token valid. A long-running chat generation of such a provider's session then renews its own access token in-stream when every token it knows expires within 60 seconds. The renewal never sets the browser's cookie itself; a browser request that refreshes on the same instance during the renewal shares its exchange and stores that result as its cookie ([`docs/auth/auth-bff-encrypted-cookie.md`](../../docs/auth/auth-bff-encrypted-cookie.md) §5.2.3). Set it only when the IdP really behaves that way — Keycloak with "Revoke Refresh Token" off (its default), Entra ID (Azure AD), Google. On an IdP that rotates refresh tokens and revokes a used one (Okta, Auth0 or Cognito with rotation, Keycloak with "Revoke Refresh Token" on), the browser's next refresh fails and the user is signed out; with reuse detection the whole token family is revoked.

Without the opt-in, a generation still uses the freshest token the session's own requests bring to the same instance. Deployments that run long agents on several replicas without session affinity should either enable the opt-in for a qualifying IdP, run sticky sessions, or keep the access-token lifetime above `MAX_GENERATION_DURATION_MS`.

#### Trusting a private certificate authority

At startup, `chat-api` discovers every configured OIDC provider over HTTPS. If
an identity provider uses a certificate issued by a private CA, the Node.js
process must trust that CA before the application starts; otherwise provider
discovery fails and the application does not boot.

Mount a PEM-encoded CA bundle into the container and point
[`NODE_EXTRA_CA_CERTS`](https://nodejs.org/api/cli.html#node_extra_ca_certsfile)
to it. For example, with Docker Compose:

```yaml
services:
  chat:
    environment:
      NODE_EXTRA_CA_CERTS: /certificates/company-ca.pem
    volumes:
      - ./company-ca.pem:/certificates/company-ca.pem:ro
```

The bundle should contain the issuing root and any required intermediate CA
certificates. If the server certificate is genuinely self-signed, include that
certificate itself. The file must exist when the Node.js process starts because
`NODE_EXTRA_CA_CERTS` is read only at process launch.

`NODE_EXTRA_CA_CERTS` is a Node.js runtime variable, not an application-owned
variable validated by `chat-api`. Do not use `NODE_TLS_REJECT_UNAUTHORIZED=0`:
it disables certificate verification for every HTTPS connection made by the
process.

### Legacy cookie cleanup

If a previous deployment on the same origin set cookies this app never reads
(a prior auth stack, a renamed `AUTH_SESSION_COOKIE_NAME`/`AUTH_TRANSACTION_COOKIE_NAME`,
or a different `AUTH_COOKIE_SECURE` flipping the `__Host-` prefix), those cookies
are never sent to the browser's own expiry logic by anything in this app — the
service that originally set them is gone, so nothing will ever clear them
unless this one does. List their exact names in `AUTH_LEGACY_COOKIE_NAMES`
(comma-separated); a global middleware in `bootstrap.ts` checks every incoming
request for them and, only when one is actually present, responds with a
`Max-Age=0` `Set-Cookie` to expire it. Leave it unset once no client still
carries the old cookies.

### 3. Run the Application

**Development mode:**

```bash
npm run start:api          # same as: npm exec nx serve chat-api
```

**Development mode with webpack HMR:**

```bash
npm run start:api:dev
```

`webpack.hmr.config.js` rebuilds the ES module bundle `dist/app.mjs` on every change and restarts
the process through the same launcher `dist/main.js` that production uses.

**Start both the frontend and the API:**

```bash
npm run start:all
```

**Production build:**

```bash
npm run build && npm run build:api
```

Output lands in `apps/chat-api/dist/` (and `apps/chat/dist/` for the frontend it
serves); run it with `node apps/chat-api/dist/main.js`. `main.js` is a small CommonJS
launcher (`apps/chat-api/launcher/main.js`) that registers the OpenTelemetry ESM loader hook and
then imports the native ES module bundle `app.mjs`. `app.mjs` starts the OpenTelemetry SDK and
only then loads the application chunk `bootstrap.mjs` (`src/bootstrap.ts`), so Nest, its HTTP adapter and
the HTTP clients load after the SDK. Express and its middleware are confined to `bootstrap.ts` and
`src/http/express/`; domain code uses the `src/http/` seam. Always start `main.js`. Running `app.mjs` directly boots, and packages that load Node's
`http`/`https` through `require` are still instrumented, but packages loaded as ES modules that
import them (for example `jose`'s `node:https`) are not, so their outbound calls lose client
spans, `traceparent` and metrics. That mode is unsupported.

The API will be available at:

- **API**: `http://localhost:5000/api`
- **Swagger Docs**: `http://localhost:5000/api/docs` (development only)
- **Health Check**: `http://localhost:5000/api/health`

## API Documentation

Interactive API documentation is available at `/api/docs` when the application is running. The documentation is auto-generated from TypeScript decorators and includes:

- All available endpoints
- Request/response schemas
- Error responses
- Query parameter validation rules
- Authentication: two security schemes — `session` (the encrypted session cookie,
  `__Host-chat.sess` by default) and `bearer` (an `Authorization: Bearer` token,
  see [Header bearer-token authentication](#header-bearer-token-authentication)).
  The document requires either one on every operation; `@Public()` routes
  (health, themes, client-config, auth providers/login/callback/logout) are
  emitted with `security: []`. The opt-out is derived from `@Public()` itself by
  `createOpenApiDocument` in `src/openapi/openapi.config.ts`, so a new public
  route needs no extra Swagger decorator.

## API Endpoints

Business endpoints are URI-versioned: `bootstrap.ts` sets a global `api` prefix and
enables `VersioningType.URI`, so a controller declared as
`@Controller({ path: 'conversations', version: '1' })` resolves to
`/api/v1/conversations`. Infrastructure endpoints (health) are unversioned by
design, and so are the legacy theme passthroughs `/api/themes` and
`/api/themes/icon`, kept byte-for-byte for existing readers; the chat reads
themes from the canonical `/api/v1/themes`.

Swagger at `/api/docs` is the authoritative per-route reference — the table below
maps each backend domain to its base path.

### Infrastructure

| Method | Path                                            | Description                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------ | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/api/health`                                   | Health status: `{ status, timestamp, version, buildId }` (`version` from `CHAT_VERSION`; `buildId` — see [Docker image (BFF only)](#docker-image-bff-only))                                                                                                                                                                                                                                                            |
| `GET`  | `/api/themes`                                   | Legacy passthrough of the themes host's `config.json`, unchanged (kebab-case keys). Errors: 404, 502, 503                                                                                                                                                                                                                                                                                                              |
| `GET`  | `/api/v1/themes`                                | Canonical camelCase theme catalog (`getThemeCatalog`) normalized from `config.json`; Model Garden/admin keys dropped, malformed entries skipped, shares the 5-min `themes:config` cache. Errors: 404, 502, 503                                                                                                                                                                                                         |
| `GET`  | `/api/themes/icon`                              | Theme icon SVG by validated `iconName`. Errors: 400, 404, 502, 503                                                                                                                                                                                                                                                                                                                                                     |
| `GET`  | `/api/v1/themes/assets/{assetId}`               | Branding asset (`getThemeAsset`) registered in the catalog's `assets`: SVG or PNG, size- and SHA-256-verified, served with the registered media type, immutable, sandboxed CSP. The upstream path never leaves the server. At most 16 assets are registered. Errors: 400, 404 (unregistered ID, no asset request; or no theme configuration), 502 (upstream error, invalid configuration or verification failure), 503 |
| `GET`  | `/api/v1/celebrations`                          | Public celebration catalog from `<THEMES_CONFIG_URL>/celebrations/index.json`, cached 60 s with an `ETag`. Errors: 404, 502, 503                                                                                                                                                                                                                                                                                       |
| `GET`  | `/api/v1/celebrations/packs/{packId}/{version}` | Validated celebration pack manifest, immutable. Errors: 400, 404, 502, 503                                                                                                                                                                                                                                                                                                                                             |
| `GET`  | `/api/v1/celebrations/assets/{assetId}`         | Size- and hash-verified pack asset (Lottie JSON, SVG, PNG, WebP), immutable, `br`/`gzip` for JSON and SVG. Errors: 400, 404, 502, 503                                                                                                                                                                                                                                                                                  |

### Versioned domains (`/api/v1/...`)

| Base path             | Source folder          | Responsibility                                                            |
| --------------------- | ---------------------- | ------------------------------------------------------------------------- |
| `auth`                | `auth/`                | Provider list, login/callback, logout, session, CSRF, `me`                |
| `client-config`       | `app-config/`          | Server-resolved client configuration and feature flags                    |
| `user-config`         | `user-config/`         | Per-user persisted preferences                                            |
| `chat`                | `chat/`                | Chat completions, streamed over SSE                                       |
| `conversations`       | `conversations/`       | Conversation CRUD, plus publish operations                                |
| `models`              | `models/`              | Available models                                                          |
| `model-catalog`       | `models/`              | Deployment-wide model catalog listed with `MODEL_CATALOG_API_KEY`         |
| `deployments`         | `deployments/`         | Deployment metadata and usage limits                                      |
| `user`                | `usage-history/`       | Own usage history from DIAL Analytics (`usage/history`)                   |
| `user`                | `user-budgets/`        | Spending budgets the caller holds and the default budget (`budgets`)      |
| `applications`        | `applications/`        | Application CRUD                                                          |
| `application-schemas` | `application-schemas/` | Quick App / custom application schemas                                    |
| `toolsets`            | `toolsets/`            | Toolsets and their credential state                                       |
| `skills`              | `skills/`              | Skill CRUD, metadata lookup, and skill file transfer                      |
| `prompts`             | `prompts/`             | Prompt CRUD and folders                                                   |
| `files`               | `files/`               | Multipart/streamed upload, download, archive upload, ZIP streaming        |
| `share`               | `share/`               | Share links and recipient management                                      |
| `catalog`             | `publish/`             | Publication requests and published-resource listing                       |
| `rate`                | `rate/`                | Message rating (like/dislike) and feedback                                |
| `transcription`       | `transcription/`       | Audio transcription through the ASR model                                 |
| `scheduled-tasks`     | `scheduled-tasks/`     | DIAL Scheduler proxy — schedules and run history                          |
| `projects`            | `projects/`            | Project listing, creation, view, atomic edit/rename, downloads and delete |
| `client-channel`      | `client-channel/`      | Server-initiated interactions (mid-stream toolset sign-in), SSE           |
| `consent`             | `consent/`             | Application resource-consent status and star grants (`/api/v1/consent`)   |
| `offline-credentials` | `offline-credentials/` | Offline credential consent flow                                           |
| `external-services`   | `external-services/`   | External service registry and sign-in state                               |
| `apps`                | `app/`                 | Root application controller                                               |
| `custom-api`          | `custom-api/`          | Deployment-configured custom Core API bridge (disabled by default)        |
| `content-sources`     | `content-sources/`     | Read-only Markdown and image proxy for configured GitHub/GitLab sources   |

`libs/chat-api-client` is generated from this surface. After changing any
controller or DTO, run `npm run openapi` and `npm run openapi:check` — handler
names become the generated SDK's method names, so name them like
`listModels` / `getCurrentUser`.

### Streamed file upload

`PUT /api/v1/files/content` (`uploadFileContent`) is the file manager's upload.
The body is the file itself (`Content-Type: application/octet-stream`, required
`Content-Length`); `bucket`, `path`, optional `uploadMode` and optional
`contentType` (the file's MIME type, `type/subtype`) are query parameters. The
BFF wraps the body in the multipart envelope DIAL Core expects and pipes it to
`PUT /v1/files/{bucket}/{path}` as it arrives, with an exact `Content-Length`
and nothing written to disk. It answers `201 { url }`; `415` for another
request type, `411` without `Content-Length`, `413 File too large` above
`FILE_UPLOAD_MAX_BYTES` (before reading the body), and maps DIAL Core statuses
like `POST /api/v1/files` (`412` → `409`, `5xx` → `502`). The transfer is
bounded by `FILE_TRANSFER_TIMEOUT_MS` without data, 2 minutes for Core to
answer and a 30-minute ceiling (`503`); a browser that disconnects mid-body
aborts the Core request. When the request ends early, the response carries
`Connection: close`.

`POST /api/v1/files` (multipart, staged in the OS temp directory) is unchanged
and still serves the generated-client callers.

Ingress: an nginx ingress buffers request bodies by default
(`proxy-request-buffering: on`), spooling the whole file to the ingress pod
before the BFF sees a byte. Turn it off for `/api/v1/files/content` to stream
end to end.

### Project creation

`POST /api/v1/projects` (`createProject`) takes `multipart/form-data` — `name`,
optional `description` and `instructions`, a JSON `fileNames` array paired by
index with the repeated `files` parts — and creates the project at the root of
the session user's bucket in one create-only DIAL Core call
(`uploadProjectFolder` with `If-None-Match: *`). It is gated by
`features.projectsEnabled`.

DIAL Core gives a project no metadata and no layout, so the chat owns this
convention:

```text
projects/{bucket}/{name}/
├── PROJECT.md      # YAML frontmatter (name, description) + instructions as the body
└── context/        # the context files, at their names from `fileNames`
```

The name is the resource path. It must be 1–255 UTF-8 bytes with no
surrounding whitespace, no control characters, none of `: ; , = / \ { } % & "`,
and not `.`, `..`, `v`, `files`, `.dial-resource` or `.dial-folder`. Every domain
rejection carries a `ProjectCreateErrorCode`: `invalid-name`, `name-taken`
(`409`, Core's `412`), `invalid-file-name`, `duplicate-file-name`,
`unsupported-file-type`, `file-too-large` (`413`), `capacity-exceeded` (`413`)
or `too-many-files` (more than `PROJECT_CONTEXT_MAX_FILES` context files). Logs carry only the outcome,
the file count and the byte total.

### Project live updates

`POST /api/v1/projects/watch` (`watchProjects`) takes `{ "ids": [...] }`, 1
to 1000 unique project ids, and opens one DIAL Core resource subscription
(`POST /v1/ops/resource/subscribe`) for them. The response is an SSE stream:
each `data:` line is a `ProjectWatchEventDto`
(`{ id, action: CREATE | UPDATE | DELETE, timestamp, etag? }`), events of the
files inside a project are dropped, and a `: keepalive` comment is written
every 15 s. Closing the request closes the Core subscription. It is gated by
`features.projectsEnabled`, and Core checks READ access on every project.

Project events exist only in DIAL Core builds that contain commit `50b387b8`
(epam/ai-dial-core#2179), which is newer than the `0.49.3` release. An older
Core answers the subscribe call with `400`, a project the caller can no
longer read makes it answer `403`, and the endpoint passes either status on
before opening the stream. The Projects page then works without live
updates for the rest of the visit. During a rolling Core upgrade, pods on
the old release publish no project events.

### Project view, edit and delete

Every per-project route takes `:id`, the DIAL id `projects/{bucket}/{path}`
URL-encoded into one path segment; the bucket comes from the id, and DIAL Core
authorizes each call with the caller's token. All of them are gated by
`features.projectsEnabled`.

| Method and path                                | Handler                   | What it does                                                                                                                                                                                                                                                                                                                           |
| ---------------------------------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/projects/:id`                     | `getProject`              | Name, description, instructions, context files with sizes, `etag`, `contentVersion`, `conversationCount`, `source`, `canEdit` and `canManage`                                                                                                                                                                                          |
| `GET /api/v1/projects/:id/archive`             | `downloadProject`         | Streams Core's ZIP as an attachment                                                                                                                                                                                                                                                                                                    |
| `GET /api/v1/projects/:id/files/:fileName`     | `downloadProjectFile`     | Streams `context/{fileName}` as an attachment with `X-Content-Type-Options: nosniff`; a `text/html` file is `inline` under the sandboxed HTML-preview CSP                                                                                                                                                                              |
| `GET /api/v1/projects/:id/artifacts`           | `listProjectArtifacts`    | Lists visible files recursively under `artifacts/`, excluding dotfiles and hidden-folder contents, newest first. Basename `name` is for display; full relative `path` is for identity/downloads; any reader may call it                                                                                                                |
| `GET /api/v1/projects/:id/artifacts/:fileName` | `downloadProjectArtifact` | Streams `artifacts/{fileName}` as an attachment with `X-Content-Type-Options: nosniff` (a `text/html` output is `inline` under the sandboxed HTML-preview CSP); any reader may call it. `:fileName` is a path relative to `artifacts/` encoded into one segment (`run-1%2Fdata.csv`), and the download is named after its last segment |
| `PUT /api/v1/projects/:id`                     | `updateProject`           | One atomic save; a different `name` then moves the project                                                                                                                                                                                                                                                                             |
| `DELETE /api/v1/projects/:id`                  | `deleteProject`           | Conditional delete, then removes the caller's pin                                                                                                                                                                                                                                                                                      |

The artifact listing is flat: `name` is the file basename for display, and
`path` is its full location relative to `artifacts/` for identity/downloads.
This BFF always emits `path`; its optional client typing supports older servers
through `path ?? name`. Upgrade nested-output consumers alongside the BFF.
A file is excluded when a path segment starts with `.`, including dotfiles and
files inside hidden folders at any depth. Filtering is limited to this list:
it does not remove stored files or change explicit authorized downloads, ZIP
archive downloads, or project-save preservation.

Set `PROJECT_INSTRUCTIONS_MAX_LENGTH=100000` to allow longer project instructions. The default is 32000 Unicode code points. The API accepts integers from 1 through 100000 and publishes the value as `config.projectInstructionsMaxLength` for the create and edit forms. Restart chat-api and reload the client after changing the value. Lowering it can require shortening existing instructions on the next save.

For 500 context files, 10 MiB per file and 100 MiB of context, use these chat-api settings:

```dotenv
PROJECT_CONTEXT_MAX_FILES=500
PROJECT_CONTEXT_FILE_MAX_BYTES=10485760
PROJECT_CONTEXT_TOTAL_MAX_BYTES=104857600
PROJECT_ARCHIVE_READ_MAX_BYTES=134217728
```

Configure DIAL Core separately. For example, set `aidial.complexResource.types.projects.maxFiles=1000`, `aidial.complexResource.types.projects.maxFileSizeBytes=10485760`, `aidial.complexResource.types.projects.maxTotalBytes=125829120` (120 MiB), and `aidial.server.maxFormFields=1000`. Core counts the entire project, including `PROJECT.md`, conversations and artifacts. Saving an edit uploads them together as multipart file parts. The example leaves room above the context quota for these files and above the Core byte quota for ZIP overhead.

DIAL Core's project metadata carries no file sizes, so `getProject` and
`updateProject` read the project archive (`downloadProjectFolder`): its `ETag`
names exactly the version read, and only `PROJECT.md` and the central
directory are inflated up front. An archive above `PROJECT_ARCHIVE_READ_MAX_BYTES` (64 MiB by default) is refused with `413 project-too-large`. A project without
`PROJECT.md` reads with empty description and instructions; the name is always
the last path segment. Each BFF process downloads and parses up to four snapshots concurrently
(`PROJECT_ARCHIVE_READ_CONCURRENCY`). An edit can retain its archive after that slot
is released while it rebuilds the outgoing project. Allow memory for those buffers
in addition to active reads. A further read waits for a slot and a client disconnect ends the wait. `getProject` aborts its sibling Core read as soon as
one of its two reads fails or the client disconnects.

`PUT` takes the create fields plus `removedFileNames` (JSON) and a required
`If-Match` carrying the details' `contentVersion` — a hash of every file except
the project's conversations and its `artifacts/` — not its `etag`, which every
project chat write and every artifact an agent saves changes.
`fileNames`/`files` carry only the added files; replacing a file lists its
name in both. The BFF rebuilds `PROJECT.md` (keeping any frontmatter
key other than `name` and `description`), keeps every stored context file not
removed, adds the new ones, keeps the stored conversations (as JSON), the
agents' `artifacts/` (never added, renamed or removed by the chat) and any other
file, and makes **one** `uploadProjectFolder` conditioned on the fresh
snapshot's ETag, so an edit commits whole or not at all. A Core `412` (usually a
chat or an artifact written in between) re-reads the snapshot and, while
`contentVersion` is unchanged, rebuilds and writes again — at most three writes. `DELETE` takes the
same `contentVersion` and retries a `412` the same way; it deletes the project's
conversations and `artifacts/` with it, including an output an agent wrote
after the caller read the project.
On a rename it then calls `/v1/ops/resource/move` (after checking the
destination is free), migrates the caller's pin and reads the new ETag back.
The rename steps run under their own 30-second deadline, not the client's
connection, because the content is already saved; the response omits `etag`
when the read-back fails.

Known limitation: a save keeps every kept file's bytes but not its stored
content type, because Core's archive carries none. A kept context file is
retyped from its extension, as on create; an artifact is retyped from its
extension with `mime-types` (`text/typescript` for `.ts`, which mime-db reads
as `video/mp2t`; `application/octet-stream` for an unknown one);
any other file outside the chat's layout is re-uploaded as
`application/octet-stream`.

`PUT` saves for the owner and for a recipient the project is shared with
with `WRITE` (`canEdit`); a recipient's save changing the name is `403`
before any Core call, because only the owner renames (`canManage`). `DELETE`
acts only on a project in the caller's own bucket (`403` otherwise, before
any Core call). For a shared project the BFF reads the caller's permissions
from DIAL Core's share list (`ProjectAccessService`) — one extra call per
recipient read or write, none for the owner.

Conditional writes answer:

- `428 if-match-required` without `If-Match`, or with `*` or a list of tags
  (either would make Core's check unconditional);
- `409 project-changed` when `contentVersion` is stale, when Core still
  answers `412` after three writes, or when a rename's move fails after the
  content was saved under the old name;
- `409 name-taken` for a rename onto an existing name;
- `413 project-too-large` when the stored `PROJECT.md` exceeds the 1 MiB
  manifest limit, instead of overwriting a manifest the BFF never read;
- `400 unknown-file` for a removed name the project does not have.

Downloads (`/archive`, `/files/:fileName`, `/artifacts/:fileName`) give Core 60
seconds to answer with headers; the streamed body has no deadline and stops only when the client
disconnects.

The capacity and file-type rules are the create rules, applied to the
resulting context set.

### Project conversations

A project conversation is the file `.conversations/{name}` inside the project,
with the body and the `{deploymentKey}__{title}__{uuid}` name of a top-level
conversation (`deploymentKey` is the deployment id with `/`, `\` and `%` made
`_`, so a custom application's id stays one file name); its id is `projects/{bucket}/{projectPath}/.conversations/{name}`.
All routes are gated by `features.projectsEnabled`. Conversation writes, title
generation and completions require project ownership or shared `WRITE` access;
view-only recipients and organization projects cannot perform these operations.
Any reader may list/read chats, resolve listed titles and mark conversations
viewed. DIAL Core authorizes reads with the caller's token.

| Method and path                                              | Handler                         | What it does                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------ | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/projects/:id/conversations`                     | `listProjectConversations`      | Every conversation, newest first and not paged (Core cannot page in this order), with authors and `isUnread`; titles of the 20 newest and of cached ones, the rest `isTitlePending`; a published (organization) project reads every body instead and is ordered by the last change each body records (its stamped `updatedAt` or last message), since the copy stamps every file with the copy time |
| `POST /api/v1/projects/:id/conversations/titles`             | `getProjectConversationTitles`  | Resolves the titles and `isUnread` of up to 100 named conversations, for the client's local See more                                                                                                                                                                                                                                                                                                |
| `POST /api/v1/projects/:id/conversations`                    | `createProjectConversation`     | Creates a conversation from its first message                                                                                                                                                                                                                                                                                                                                                       |
| `GET /api/v1/projects/:id/conversations/:name`               | `getProjectConversation`        | Reads one conversation                                                                                                                                                                                                                                                                                                                                                                              |
| `PUT /api/v1/projects/:id/conversations/:name`               | `saveProjectConversation`       | Saves a body, never over a pending background answer                                                                                                                                                                                                                                                                                                                                                |
| `PATCH /api/v1/projects/:id/conversations/:name`             | `renameProjectConversation`     | Renames it; the file name does not change                                                                                                                                                                                                                                                                                                                                                           |
| `DELETE /api/v1/projects/:id/conversations/:name`            | `deleteProjectConversation`     | Deletes it                                                                                                                                                                                                                                                                                                                                                                                          |
| `PATCH /api/v1/projects/:id/conversations/:name/viewed`      | `markProjectConversationViewed` | `204`: records the conversation's current version as seen by the caller (any reader; `404` when it does not exist)                                                                                                                                                                                                                                                                                  |
| `POST /api/v1/projects/:id/conversations/completions`        | `streamProjectCompletion`       | Streams a completion, as `/api/v1/conversations/completions` does                                                                                                                                                                                                                                                                                                                                   |
| `POST /api/v1/projects/:id/conversations/completions/stop`   | `stopProjectCompletion`         | Stops it                                                                                                                                                                                                                                                                                                                                                                                            |
| `POST /api/v1/projects/:id/conversations/completions/attach` | `attachToProjectGeneration`     | Replays an active generation                                                                                                                                                                                                                                                                                                                                                                        |

The completion, stop and attach body `path` is the id without `projects/`, and
must name a conversation of `:id` (`400` otherwise). A project completion sends
`x-project-id: <project id>` (DIAL Core forwards it to the deployment) and is
otherwise identical to a top-level completion: the BFF adds no system message
and no attachment, and reads no project file before the model call. Core conditions
a project file write on the whole project's ETag, so the BFF versions a
conversation by a hash of its bytes and retries a `412` caused by another file;
a write over the project's size limits answers `413 project-storage-full`.

**Unread project chats.** Each reader keeps their own read state in
`.client_data/.viewed-conversations.json` in their own bucket, next to the
regular `conversationIds`:
`projectConversationIds: { [projectId]: { [conversationId]: version } }`, where
`version` is the content hash the store versions the conversation by. A chat is
`isUnread` when its `updatedAt` is after the shared read-before baseline and
its current hash is not the stored one, so an owner's new answer turns unread
for every reader and no write is made when a generation starts. The hash comes
from the body read that resolves the title (cached by `updatedAt`). A failed
read of the read state reports every chat read. Deleting a conversation or a
project drops the caller's entry, renaming a project re-keys it, and renaming
a chat that was read keeps it read for the renamer; other readers' files are
never written. A missing or malformed field reads as `{}`.

### Transcription availability

`POST /api/v1/transcription` maps upstream 429 and 503 responses to HTTP 503 and
forwards the upstream `Retry-After` header when present. Other upstream errors use
the shared DIAL error mapper. The frontend surfaces 429/503 immediately and
restores the editable draft with an error message. Only gateway failures
(502/504) retry recognition of the same file, at most twice with a six-second
total delay budget, respecting `Retry-After`. The backend adds no retry loop.

In the local Core implementation, `Service is not available` is produced by the
upstream balancer when all upstream states have status 429. Check Core logs for
`Upstream ... limit hit` and the ASR provider's quotas/capacity. Dictation submits one
complete recording after Stop. Raising a DIAL token limit does not increase the
provider's request quota. The configured deployment can be valid even when some
recognition requests receive this response.

### Model catalog

`GET /api/v1/model-catalog` lists the DIAL Core models visible to the server-side
`MODEL_CATALOG_API_KEY`, including models the signed-in user cannot access, so a
frontend can show the whole catalog and mark the unavailable entries by comparing
it with `GET /api/v1/models`. `GET /api/v1/model-catalog/{modelName}` returns one
entry from the same list. Both routes require a session, return `404` when the key
is not configured, and expose `config.modelCatalogAvailable` on
`GET /api/v1/client-config` so the frontend need not probe them.

- **Display data only.** `GET /api/v1/models` still decides what the user can use.
  The body is `{ data: ModelCatalogEntryDto[] }`: each Core entry is reduced to its
  display fields (`MODEL_CATALOG_ENTRY_FIELDS`), so Core's invocation settings
  (`defaults`, `responses_defaults`, `max_retry_attempts`, `tokenizer_model`),
  `catalog_schema_id` and any field Core adds later never reach the browser.
  Core's model `provider`, `deprecation_date` and `end_of_service` are copied as
  sent: free-form text and, per Core, `YYYY-MM-DD` dates, neither validated.
  `catalog_properties` goes through the same allowlist as a model's
  `GET /api/v1/deployments/details` (`mapModelCatalogProperties`): only string
  `vendor`, `license`, `knowledgeCutoffDate` and `parameters`, plus validated
  `customRoutes` (see [Model custom routes](#model-custom-routes)), are kept,
  and the field is omitted when none remains. `catalog_properties.provider` is not part of
  the allowlist on any route, so set a model's provider in Core's top-level
  `provider` field instead. Entries without a string `id` are dropped. The BFF
  adds no per-user flag.
- **Supported APIs.** Each catalog entry has optional `supportedInterfaces`,
  normalized from object-valued Core `interface_configs` descriptors; an
  `interfaces` list is not read as a declaration. Recognized names are
  `openaiChatCompletions`, `openaiEmbeddings`, `openaiResponses` and
  `anthropicMessages`, deduplicated in that order. Unknown names and malformed
  descriptors never activate an API. If declaration metadata is unavailable,
  boolean legacy `features.chat_completion`/`features.responses_api` provide
  an OpenAI-only fallback; otherwise the field is omitted. Valid empty metadata
  stays `[]`. List and cached detail expose identical values without an extra
  Core lookup. Raw `interface_configs`, defaults, headers and upstream addresses
  are not copied. The generated client calls the field `supportedInterfaces`.
- **Hidden models.** Models whose `description_keywords` contain a
  `HIDDEN_ENTITY_TAGS` tag are left out before the list is cached, with the same
  match as `isHidden` on `/api/v1/deployments`, so the catalog and the Chat
  Catalog hide the same models. The detail route answers `404` for them.
- **Cache.** One entry per BFF instance, shared by all users and kept for 5
  minutes. `ModelCatalogService` holds it itself rather than in the shared
  `CACHE_MANAGER`, whose 100-entry LRU would let per-user entries evict it early.
  Concurrent cache misses share one Core request, and failures are never cached.
  Successful responses carry `Cache-Control: private, max-age=300`.
- **Detail lookup.** The detail route reads the cached list and never calls Core
  `GET /openai/models/{name}`, which answers `403` for a model hidden from the key
  and would reveal that it exists. A model that is not in the catalog returns
  `404`.
- **Errors.** Core errors map as for `/api/v1/models`, except that a Core `401`/`403`
  for the catalog key returns `503`: it means the key is invalid, revoked or
  under-privileged, and passing `401` through would sign the user out. A Core `200`
  whose body has no `data` array returns `502` and is not cached. The key is never
  logged or returned.
- **Privacy.** Signed-in users see the names, descriptions, features, capabilities,
  attachment types, pricing and limits of models they cannot use. Enable the key
  only where that is acceptable.

### Deployment API discovery and Connect examples

`GET /api/v1/deployments/{deployment}/details` exposes optional
`modelDetails.features.anthropicMessages` (and the application equivalent)
from Core's `interface_configs.anthropicMessages`. It extends the `features`
object Core always sends; a payload without one has no features, as before.
`chatCompletion`/`responsesApi` come only from Core's
explicit booleans and are never derived from an OpenAI interface declaration,
because the completion path picks the Responses API from `responsesApi`. Missing
Messages metadata never becomes support through an `anthropic.*` ID or
provider. No raw interface settings are added to this response.

Chat's Connect tab uses the configured `dialCoreExternalUrl` plus
`/anthropic/v1/messages` and the selected deployment ID in the JSON body:

```sh
curl -X POST 'https://dial.example.com/anthropic/v1/messages' \
  -H 'Content-Type: application/json' \
  -H 'Api-Key: <key>' \
  -H 'anthropic-version: 2023-06-01' \
  -d '{"model":"selected-deployment","max_tokens":128,"messages":[{"role":"user","content":"Hello"}]}'
```

Replace the base, deployment ID and caller's DIAL API key. Do not use
`MODEL_CATALOG_API_KEY`, a provider key or `X-UPSTREAM-*` headers in this
example: Core owns upstream authentication and routing. The entry is shown
only when advertised, including Messages-only deployments; it is not a live
health/access probe. Conversation generation still uses its existing protocols.

### Model custom routes

An administrator can list extra DIAL Core paths a model is called through
(for example a global route that proxies `/v1/chat/completions` to OpenRouter,
or a WebSocket route at `/openai/realtime`) in the model's
`catalog_properties.customRoutes`. Core stores and serves the property without a
code change; the BFF validates it and forwards it as display data:

- `GET /api/v1/deployments/{deployment}/details` returns it as
  `modelDetails.catalogProperties.customRoutes` (`ModelCatalogPropertiesWithRoutesDto`).
  Applications and toolsets never carry it. `catalogProperties` is kept when the
  routes are its only content.
- Chat's catalog Connect tab lists each route after the built-in endpoints:
  an HTTP route with a cURL example, a `WEBSOCKET` route as a `ws(s)://` URL only.

Each entry is `{ name, method, path, description?, requestExample? }`
(`ModelCustomRouteDto`). The BFF keeps an entry only when:

- `name` is a non-empty string of up to 120 characters, or a locale map
  (`en`, `en-GB`, …) of such strings; invalid map entries are dropped.
- `method` is `GET`, `POST`, `PUT`, `PATCH`, `DELETE` or `WEBSOCKET`, in any
  case; it is forwarded in upper case.
- `path` starts with exactly one `/`, is at most 2048 characters, and has no
  whitespace, control character, `\`, `#`, or `.`/`..` segment (percent-encoded
  forms included) before its query. It is relative to the DIAL Core external
  URL; absolute URLs are rejected, because every Connect example sends the
  caller's DIAL key to it.

An invalid `description` (same rule, up to 500 characters) or `requestExample`
(a JSON object of at most 8192 serialized characters, kept only for `POST`,
`PUT` and `PATCH`) is omitted, and the route is kept. Deployment details and
both `/api/v1/model-catalog` routes forward no other field. At most the first 20
valid routes are forwarded, and a repeated `method` + `path` keeps the first.
`GET /api/v1/models` and `GET /api/v1/models/{modelName}` forward Core's
`catalog_properties` unfiltered, so a consumer of those routes must apply the
same rules.

`catalog_properties` is viewer-visible data: Core returns it to everyone who can
see the model, and the BFF does not treat it as secret anywhere (the raw model
record in the deployment-details debug log includes it). Never put a secret in
a path or example. Add this property to the model schema in Core's
`catalogSchemas` (it reuses the schema's `$defs.LocalizedText`). Core validates
`catalog_properties` only for a model whose `catalog_schema_id` names that
schema; for such a model the strict item schema makes Core reject a pasted
route definition, while a model without `catalog_schema_id` is not validated at
all:

```json
"customRoutes": {
  "type": "array",
  "title": "Custom routes",
  "maxItems": 20,
  "items": {
    "type": "object",
    "additionalProperties": false,
    "required": ["name", "method", "path"],
    "properties": {
      "name": { "$ref": "#/$defs/LocalizedText" },
      "method": {
        "type": "string",
        "enum": ["GET", "POST", "PUT", "PATCH", "DELETE", "WEBSOCKET"]
      },
      "path": {
        "type": "string",
        "maxLength": 2048,
        "pattern": "^/(?![/\\\\])[^\\s#\\\\]*$"
      },
      "description": { "$ref": "#/$defs/LocalizedText" },
      "requestExample": { "type": "object" }
    }
  },
  "dial:meta": { "dial:tab": "API", "dial:section": "Custom routes" }
}
```

A declared route is not a permission check: Core still decides at request time
whether the route exists and the caller may use it.

### Custom Core API operations

`/api/v1/custom-api/:operationId` is a disabled-by-default, generic bridge
to a small, explicitly allowlisted set of exact paths under `DIAL_CORE_URL`
— for example a global Route configured in Admin's Entities → Routes, such as
`/data-products`. It exists so a client application can reach a
deployment-specific Core catalog endpoint without adding its own business
controller, DTOs, or public BFF release to this repository. Each operation is
one method on one path: GET by default, or a POST/PUT/DELETE with an
allowlist of query parameter names and, for POST/PUT, a JSON body. See
`openspec/changes/archive/2026-10-02-add-configured-core-api-operations/design.md`
and `openspec/changes/extend-custom-api-operations/design.md` for the full
rationale and trust-boundary analysis; this section is the operator-facing
summary.

**Who owns what:**

- **Admin** owns the Route's path/method, `rewritePath`, upstream or static
  response, and **role policy** (`userRoles`). Admin's own `/api/v1/routes`
  management API is never called by the BFF — the BFF only ever dispatches the
  one runtime path a Route exposes, the same way any Core client would.
- **Core** matches the request against its configured routes in priority
  order, enforces the route's roles (a `null` `userRoles` permits any
  authenticated role; an empty set denies all; a non-empty set requires an
  intersection — see `RoleBasedEntity` in `ai-dial-core`), applies its own
  business rate limiting, and either returns a static JSON body or proxies to
  the configured upstream. Built-in Core controllers are matched before the
  global-route fallback, so the BFF cannot prove from a path string alone
  which controller actually serves it.
- **The upstream service behind a Route** (when not static) owns safe,
  per-user response contents. A global Route checks **roles**, not per-object
  or per-tenant permissions — if a response must be filtered per caller, that
  authorization belongs in the upstream service, not in this BFF bridge.
- **This BFF** owns exactly three things: (1) the exact allowlist of operation
  IDs it will dispatch at all (`CUSTOM_CORE_API_CONFIG`), (2) translating the
  caller's own session into the Core bearer token for that one call, and (3)
  bounded, sanitized transport (timeouts, byte/depth limits, redirect
  rejection, generic error mapping). It adds no second role check, no business
  response schema, and no field filtering — Core's role check and the
  upstream's own response safety are the only authorization layers.
- **The calling client application** owns the operation ID it chooses to call,
  and all domain decoding/validation/presentation of the opaque JSON it gets
  back. A field already present in the JSON response has already reached the
  browser; frontend validation is a correctness aid, not a confidentiality
  boundary.

**Enabling it — `CUSTOM_CORE_API_CONFIG`:**

The repository and `.env.template` ship this setting blank, so the bridge is
inert out of the box: every request to `/api/v1/custom-api/:id` returns 404
with no Core dispatch, and startup performs no network or file read related to
this feature. To enable one or more operations, set the environment variable
to a JSON object and restart the BFF (no configuration file or volume mount is
read):

```dotenv
CUSTOM_CORE_API_CONFIG='{"version":1,"operations":[{"id":"data-products","method":"GET","corePath":"/data-products"}]}'
```

The outer single quotes above are `.env` file quoting, not part of the JSON
value — a raw deployment environment variable (Kubernetes `env`, a platform's
environment-variable UI, etc.) should be set to the JSON text only, without
those quotes:

```json
{
  "version": 1,
  "operations": [
    { "id": "data-products", "method": "GET", "corePath": "/data-products" }
  ]
}
```

Rules enforced at startup, failing closed (the process does not boot on an
invalid value, and the invalid value itself is never logged):

- `version` must equal `1`; `operations` must be an array of at most 64
  entries (an empty array is valid and equivalent to leaving the variable
  unset).
- The raw environment value must be at most 16 KiB measured in UTF-8 bytes,
  checked before parsing.
- Each entry has only `id`, `method`, `corePath`, and optional `query`,
  `body`, `timeoutMs` and `maxResponseBytes` — no `access` or
  `responseSchema` field exists in this contract, and an unknown key fails
  startup.
- `method` must be one of `"GET"`, `"POST"`, `"PUT"` or `"DELETE"`. A path
  served with several methods is several entries, one per method. `id` must
  match `^[a-z][a-z0-9-]{0,63}$` and be
  unique within the registry. `corePath` must be one leading slash followed by
  nonempty, slash-separated ASCII letter/digit/underscore/hyphen/dot segments
  (an application id such as `runner__1.0.0`) — a `.` or `..` segment,
  percent-encoding, backslashes, doubled/trailing slashes, a full URL, or a
  query/fragment all fail startup.
- `query`, when set, lists at most 16 unique parameter names, each matching
  `^[a-z][a-z0-9_]{0,31}$`. Only these names are accepted from the caller and
  forwarded; without `query` the operation accepts no query at all.
- `body`, when set, must be `"json"` and is only valid on `POST`/`PUT`.
  Without it the operation accepts no request body (a bodiless write is a
  POST/PUT/DELETE without `body`).
- `timeoutMs` defaults to 10,000 ms; an entry may set it to any positive
  integer up to **300,000 ms** for a named long-running call (for example one
  that clones a repository). `maxResponseBytes` may only **lower** the hard
  ceiling of 1,048,576 decoded bytes. Both must be positive integers.

The parsed registry is immutable for the life of the process — editing the
environment variable has no effect until the BFF is restarted. Disable the
bridge again by unsetting the variable (or setting it blank/whitespace) and
restarting; this does not touch the Core Route itself, which remains active
for any other client configured to reach it.

**Request contract:** `/api/v1/custom-api/:operationId` with the operation's
configured method; any other of GET/POST/PUT/DELETE returns 405, and `HEAD`
and `PATCH` always do, without dispatching — HEAD is intentionally not served
by implicit GET fallback. Query parameters are accepted only by the names the
entry's `query` lists, each at most once, at most 2,048 bytes per value and
8 KiB in total; anything else is 400 before any Core dispatch. They are
re-encoded by the BFF and appended to the exact `corePath`, so a value can
never change the destination's origin or path. A `body: "json"` operation
requires `Content-Type: application/json` and a JSON object or array of at
most 65,536 bytes and 32 levels of nesting, forwarded re-serialized; every
other operation rejects a nonempty body with 400. POST, PUT and DELETE go
through the normal CSRF check (`X-CSRF-Token` and a matching `Origin`), so a
write without them is 403 `CSRF_INVALID` before dispatch. A syntactically valid but
unconfigured/disabled ID returns 404 after normal session authentication.
`corePath` resolves directly against `DIAL_CORE_URL` with no inserted `/v1`,
`/openai`, `/api`, or api-version segment, preserving an intentional base path
prefix if `DIAL_CORE_URL` itself has one (so a base of
`https://core.example.com/dial` plus `corePath: "/data-products"` dispatches
to exactly `https://core.example.com/dial/data-products`).

**Response contract:** a successful call returns
`200 { "data": <opaque JSON value> }` with `Content-Type: application/json`
and `Cache-Control: private, no-store`. Core `200` and `201` with JSON are
successes, and a Core `204` with no body returns `{ "data": null }`. Both an upstream JSON response
(`application/json` or `application/*+json`, parameters allowed) and an Admin
**static** Response — which may omit `Content-Type` entirely — are accepted;
any other explicit MIME type (HTML, plain text, etc.) is rejected. Upstream
400/401/403/404/409/422/429 pass through with a generic BFF message (never the
raw upstream body); redirects, unsupported statuses, upstream 5xx, and
invalid/oversized/too-deep JSON become a sanitized 502; a network failure
becomes 503; this BFF's own deadline expiry becomes 504. `Set-Cookie` and
`Location` from the upstream are never forwarded; a legitimate BFF session
refresh cookie issued during the same request is preserved.

**Concurrency and observability:** at most 32 in-flight custom-API calls per
BFF process, and at most 4 per verified provider/subject, with no wait queue —
excess calls return 429 immediately. This bounds local memory only; it is not
a cross-replica quota, and it does not replace Core's own business rate
limiting (which remains fully in effect, and may be unconfigured — size
ingress/replica-level controls accordingly for a replicated deployment).
A long-deadline operation holds its permit for as long as it runs.
Telemetry records only the configured operation ID (an unregistered/rejected
ID is recorded under a constant `unknown` label, never the raw value), the
method (`other` for anything outside GET/POST/PUT/DELETE), a bounded result
category, duration, and decoded byte count — never tokens, cookies, bodies,
query values, configuration contents, or full URLs.

**Writes and query parameters behind Core Routes:** a write operation needs a
Core Route that allows that method on that path. For a Route whose upstream
should receive the caller's query, use `rewritePath: true`, which copies the
incoming query to the upstream. Core may forward the caller's `Authorization`
to the upstream as well as its own key, and a write hands the upstream JSON the
caller chose: put only trusted upstreams behind these Routes, and let the
upstream validate every input as it would from any client. Check that Core's
Route timeout allows a long-deadline operation's `timeoutMs`.

Example — a runner's probe (GET with one parameter), a repository discovery
that may take minutes, and a write with a JSON body:

```json
{
  "version": 1,
  "operations": [
    {
      "id": "loop-probe",
      "method": "GET",
      "corePath": "/dial-loop/editor/probe",
      "query": ["url"]
    },
    {
      "id": "loop-discover-skills",
      "method": "GET",
      "corePath": "/dial-loop/editor/discover-skills",
      "query": ["host", "repo", "ref", "subpath"],
      "timeoutMs": 300000
    },
    {
      "id": "loop-teams-binding-put",
      "method": "PUT",
      "corePath": "/dial-loop/editor/teams/binding",
      "body": "json"
    }
  ]
}
```

**Generated client:** `getCustomApiOperation`, `postCustomApiOperation`,
`putCustomApiOperation` and `deleteCustomApiOperation`. The query allowlist is
per deployment, so OpenAPI declares no query parameters (a free-form object
parameter would be serialized as `params[name]=…`); a caller that passes them
builds the URL itself on the generated `Configuration`'s `fetchApi`.

**Verifying activation:** saving a Route in Admin does not, by itself, prove
it is live on the Core instance this BFF talks to — Admin's config export is
scheduled independently (`ConfigExportScheduler`), and `GET
/api/v1/custom-api/:id` returning 502/404 from Core is expected until export
and Core's own reload have both completed. Confirm the Route is actually
active in Core (and review its roles, `rewritePath` setting, and any path
overlap with a higher-priority Route or built-in controller) before assuming
this BFF-side configuration alone is sufficient.

### Content sources

`GET /api/v1/content-sources/:sourceId[/document|/asset]` lets a DIAL frontend
render Markdown documents (release notes, guides) stored in GitHub or GitLab
repositories without a browser token and without CSP changes: the browser only
talks to its own origin, and `chat-api` calls the repository host with a
server-side token. All three endpoints require a session. The feature is
inert until `CONTENT_SOURCES_CONFIG` is set; with it unset every source id
answers 404 and no outbound call is made.

| Endpoint                                   | Returns                                                                                    |
| ------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `GET …/content-sources/:id`                | `{ id, title, kind, feed, webUrl, documents: [{ path, title, date \| null }] }`            |
| `GET …/content-sources/:id/document?path=` | `{ path, title, date, markdown, webUrl }` — Markdown unchanged (the client rewrites links) |
| `GET …/content-sources/:id/asset?path=`    | Image bytes (png, jpg, jpeg, gif, webp, svg) within the source's `assetsPath`              |

**Configuration** (`.env.template` has a commented example; public examples
use `github.com/epam` and `gitlab.example.com` only):

```json
{
  "version": 1,
  "sources": [
    {
      "id": "release-notes",
      "title": "Release notes",
      "provider": "github",
      "repository": "epam/ai-dial-chat",
      "ref": "development",
      "kind": "directory",
      "path": "docs/releases",
      "sort": "name-desc",
      "date": "created",
      "credentialId": "github-docs"
    }
  ]
}
```

Fields: `id` (`^[a-z0-9][a-z0-9-]{0,63}$`), `title` (plain text), `provider`
(`github` | `gitlab`), `baseUrl` (https origin; defaults to
`https://api.github.com` for GitHub, required for GitLab), `repository`
(`owner/repo`, or a numeric id / `group/sub/project` for GitLab), `ref`, `kind`
(`file` | `directory`), `path`, optional `include` (default `**/*.md`),
`assetsPath` (default: the folder of `path`; point it higher when documents
reference `../` images), `sort` (`name-asc` default | `name-desc` | `date-desc`,
numeric-aware), `date` (`none` default | `created` | `updated`),
`feed.summaryHeading` and `credentialId`. Unknown fields, duplicate ids, a
missing credential, a non-https `baseUrl` or an unsafe path fail startup.

For a non-default GitHub host, `baseUrl` must be that host's REST API origin
(it is used as given, with no `/api/v3` prefix added). When a directory holds
more than 200 matching documents, the first 200 by name, newest names first, are
listed.

**Who can read a source.** Access is per session only: every authenticated user
can read every configured source, including a private repository reached through
the server-side token. There is no per-user or per-role filtering, so configure a
source only with content all signed-in users may see.

**Token scopes.** Prefer a read-only, single-repository token.

- GitHub: a fine-grained personal access token or app installation token with
  repository **Contents: Read** (and **Metadata: Read**, implicit). It is sent
  as `Authorization: Bearer`.
- GitLab: a project or group access token (or personal access token) with the
  **`read_api`** scope and the Reporter role or higher. It is sent as
  `PRIVATE-TOKEN`.
- Public repositories need no `credentialId`; unauthenticated GitHub requests
  are heavily rate limited.

**Egress.** `chat-api` must be able to reach each configured `baseUrl` over
HTTPS (port 443), for example `api.github.com` and your GitLab host, through
`HTTPS_PROXY` when a corporate proxy is used. Hosts come only from operator
configuration; redirects are rejected and request input never selects a host.

**Behavior and limits.** Documents are capped at 1 MiB, assets at 10 MiB and a
source at 200 documents (a truncated GitHub tree returns a partial list and logs
a warning). Results are cached per source, ref and path (documents and assets above
512 KiB are served without being cached; a listing whose title or date had to
fall back is served but not cached) for
`CONTENT_SOURCES_CACHE_TTL_MS`, concurrent identical requests share one
upstream call, and an expired entry is served if its refresh fails. Upstream
401/403 → `502` (logged as a credential problem, never with the token; a 403
that reports an exhausted rate limit is `503` instead),
upstream 404 → `404`, timeout or unreachable → `503`, oversize → `502`, and a
malformed path → `400`.

**Upstream admission.** Limits apply to upstream work, not to HTTP requests:

- A request answered from fresh cache entries never waits and never gets `429`,
  however many a user sends at once (a document with many images, several tabs).
- Every upstream call (tree or listing page, file read, commit lookup) takes a
  slot shared by all sources with the same `baseUrl` and `credentialId`:
  `CONTENT_SOURCES_UPSTREAM_CONCURRENCY` (8) at once, the rest waiting first in
  first out in a queue of `CONTENT_SOURCES_UPSTREAM_QUEUE_SIZE` (64). A call
  that finds the queue full answers `429`; one that has not started within
  `CONTENT_SOURCES_TIMEOUT_MS` answers `503`. A listing runs at most 4 calls
  at once and they count against the same slots; they wait for a slot but are
  never refused by a full queue, so a listing is not thrown away halfway.
- Each user may have `CONTENT_SOURCES_PRINCIPAL_MISS_CONCURRENCY` (8)
  concurrent requests that start upstream work; more answer `429` without an
  upstream call. Requests that join a load another request already started do
  not count.
- An expired entry whose refresh cannot start (full queue, queue wait timeout
  or the user's limit) is served stale and counted in
  `dial.chat.content_sources.stale_served`.
- When a client disconnects, a load nobody else waits for leaves the queue or
  is aborted, so an abandoned page does not hold queue positions.

Limits are per process. Concurrent upstream calls are bounded by the number of
distinct `baseUrl` + `credentialId` pairs times
`CONTENT_SOURCES_UPSTREAM_CONCURRENCY`; with many distinct credentials, lower
the concurrency. Two credential ids configured with the same token form two
pools against one upstream quota. Telemetry tells the two `429` causes apart
(`upstream_queue_full` versus `admission_rejected` in
`dial.chat.content_sources.call.duration`), and
`dial.chat.content_sources.upstream.queue.duration` records how long each
upstream call waited, by source and queue outcome.

**Clients must sanitize.** The Markdown is returned exactly as stored in the
repository. A client that renders it must sanitize the output and treat
repository content as untrusted.

### User budgets

`GET /api/v1/user/budgets` lists the DIAL Core spending budgets the signed-in user holds, and
`PUT /api/v1/user/budgets/default` sets or clears the user's default budget. Both proxy DIAL Core
(`GET` and `PUT /v1/user/budgets[/default]`) through `@epam/ai-dial-typescript-sdk` with the session
access token as the bearer; `DIAL_API_KEY` is not used.

- The `GET` body is forwarded as received: the BFF does not filter, re-order or reformat it, and `resetsAt`
  is passed through unchanged. A window `total` at or above 2^53 is DIAL Core's unlimited sentinel.
  `budgets` is empty when DIAL Core has spending limits off. The route does not read `SPENDING_LIMITS_MODE`.
  The optional top-level `costObject` is the cost object the caller's model calls are charged to, with the same meaning as the top-level `costObject` of `GET /api/v1/user/limits`. DIAL Core sends it from epam/ai-dial-core#2523 and omits it when spending limits are off; the BFF forwards it verbatim.
- The `PUT` body is `{ "budget": "<costObject>/<id>" }` or `{ "budget": null }` to clear. It is validated
  before the upstream call (1 to 256 characters, no control or surrogate characters, no extra properties,
  property required). DIAL Core's `400` message, such as "You hold no budget ...", reaches the client;
  the text of an upstream `401` or `403` is withheld.
- Both responses carry `Cache-Control: private, no-store`, and nothing is cached on the server.

#### The `X-DIAL-BUDGET` request header

The browser sends the budget ("package") the user picked as the optional request header `X-DIAL-BUDGET`, with
the exact `budget` value from `GET /api/v1/user/budgets`. The BFF validates it and forwards it to DIAL Core, so
DIAL Core pays the call from that budget. Without the header nothing is sent and DIAL Core's own rules apply.

- **Validation.** One string of at most 256 characters matching `^[A-Za-z0-9._:@\[\]()-]+/[A-Za-z0-9._:@\[\]()-]+$`:
  two path elements, ASCII only, no `%` and no space. Any other value, or the header repeated, gets
  `400 Bad Request` (`X-DIAL-BUDGET header is invalid`) before any DIAL Core call. The value is forwarded
  unchanged, with no percent-encoding. The helpers are in `src/common/utils/budget-header.ts`
  (`assertValidOptionalBudget`, `ApiBudgetHeader`) and `src/common/utils/header-value.ts` (`buildBudgetHeaders`).
- **Routes that forward it** (each declares the header in OpenAPI):

  | BFF route                                                                                                                                 | DIAL Core call that carries `X-DIAL-BUDGET`                                                                 |
  | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
  | `POST /api/v1/conversations/completions`                                                                                                  | Chat Completions, Responses, or the background Responses job start                                          |
  | `POST /api/v1/projects/:id/conversations/completions`                                                                                     | the same, for a project conversation                                                                        |
  | `POST /api/v1/chat/completions`                                                                                                           | the Chat Completions proxy                                                                                  |
  | `POST /api/v1/transcription`                                                                                                              | Chat Completions to the ASR model                                                                           |
  | `POST /api/v1/text-refinement`                                                                                                            | Chat Completions to the utility model                                                                       |
  | `POST /api/v1/metadata-generation/description`                                                                                            | Chat Completions to the utility model                                                                       |
  | `POST /api/v1/metadata-generation/icon`                                                                                                   | Chat Completions to the `ICON_GENERATION_MODEL` image model only                                            |
  | `POST /api/v1/conversations/generate-title`, `POST /api/v1/projects/:id/conversations/:conversationName/generate-title`                   | Chat Completions to the naming model                                                                        |
  | `POST /api/v1/toolsets/:toolsetName/mcp-app-tool-call`, `GET /api/v1/toolsets/mcp-apps/tools`, `GET /api/v1/toolsets/mcp-apps/tool-names` | every MCP proxy call of the request (`initialize`, `notifications/initialized`, `tools/list`, `tools/call`) |

- **Scheduled task routes read it only while `SCHEDULED_TASK_BUDGETS_ENABLED` is off.** Then `POST /api/v1/scheduled-tasks` and `PUT /api/v1/scheduled-tasks/:scheduleId` validate it and store it as `properties.extra_headers["X-DIAL-BUDGET"]`, and the paragraph below does not apply. While it is on they neither validate nor forward the header (the browser still attaches the Chats pick to every request). The task's budget is the body field `properties.dial.budget` (`null` follows Default): the BFF checks that the caller holds an explicit one (`400` `budgetNotHeld` otherwise) and stores it in the schedule's `properties.dial.budget` and `properties.extra_headers` (`{ "X-DIAL-BUDGET": "<budget>" }`); Default stores `dial.budget: null` and no header. An update without `properties` keeps the stored budget and makes no DIAL Core budgets call; an update of a paused task pauses it again (`repauseFailed: true` in the 200 body when that fails).
- **Calls that never carry it:** attach, stop, replay, cancel and delete of a background response; the MCP App
  resource read (`GET /api/v1/toolsets/:toolsetName/mcp-app-resource`); resource, file, publication and catalog
  reads; and the automatic rename after the first reply, which runs without a browser request under
  `DIAL_API_KEY`.
- The value is not logged beyond the existing request logging, and no metric is added.

### User config budgets

The user config (`.client_data/.user-config.json`, version 7) can hold two optional top-level objects: `chat.budget`
(the budget Chat's own DIAL Core calls are charged to) and `scheduler.budget` (the Scheduled tasks default, read by
DIAL Scheduler at run time; the path is a contract with the Scheduler). Chat reads only the `budget` key and keeps
every other sub-key and top-level key as stored. A missing object or key means unset, and a file without them is
never given them except to store a value. `GET /api/v1/user-config` returns each object only when it is stored.

`PATCH /api/v1/user-config/budgets` takes `{ chat?: string | null, scheduler?: string | null }`: a string sets
`budget` (it must be a budget the caller holds, checked with `UserBudgetsService.assertBudgetsHeld`, else `400`
`budgetNotHeld` with `field` `chat` or `scheduler`), `null` removes the `budget` key, an omitted field is
left alone. It answers `{ chat, scheduler }` (`null` for an unset one), does not touch DIAL Core's default budget and
reads DIAL Core budgets only when the body sets a string. `PUT /api/v1/user/budgets/default` is deprecated but kept for
other hosts.

### Usage history (DIAL Analytics)

`GET /api/v1/user/usage/history?period=today|week|month` returns the signed-in user's own spend and request history
for the current UTC day, ISO week (Monday start) or month, from the window start to the request time. With
`from=YYYY-MM-DD&to=YYYY-MM-DD` instead it covers a range of UTC dates (see "Date range" below). The data comes
from DIAL Analytics (ADAS). Root spans that reached a deployment (`parent_deployment IS NULL` and `deployment <> ''`)
are counted, so a call chain counts once with its chain-inclusive `total_price`. `daily` is zero-filled. `byModel` lists
the top 10 root deployments by spend plus an `other` remainder. Entries without spend come after every entry with
spend and never take a top 10 place from one: a real deployment named `other` that joins the remainder leaves its place
to the next deployment only when that one has spend. `byClient` is present only when the
`usage_client_identity` enrichment is visible to the caller. Money is in USD, rounded to 6 decimals.

**Date range.** `GET /api/v1/user/usage/history?from=2026-11-27&to=2026-12-03` covers whole UTC dates, both inclusive, so
a client can show the last seven days across a month boundary. A request names exactly one of `period` and the pair, and a
budget works with either. The answer has the shape and the rules of a `period` answer.

- **Bounds.** `from` is not after `to`, `to` is not after the current UTC date, `from` is not before the first day of the
  previous UTC month, and the range holds at most 31 dates. Seven dates that end today always fit. So do 30, except on
  1 March of a common year. The earliest `from` is that of `date` on the sessions route: chat-api cannot read how long
  ADAS keeps rows, and a range past that would answer zeros. The limit of 31 dates keeps every per-day query within the
  page a full month needs. Any other range is a `400` before any ADAS call.
- **Window.** It runs from 00:00:00.000Z of `from` to the midnight after `to`, or to the request time when `to` is the
  current date. `daily` lists every date of the range, zero-filled.
- **Echo.** The body has `period: { "kind": "range", "from", "to" }`, without `name`; a `period` answer has `name` and no
  `kind`. The parameter `to` is an inclusive date, while `period.to` is the exclusive end of the window, so for a past range
  it is the midnight after the last date.
- **ADAS work.** The queries, the steps and the number of calls are those of a `period` request, with other window bounds,
  on the rollup and on the usage log.
- **Older versions.** A chat-api without ranges answers `400`: its messages say that `from` and `to` should not exist, and
  that `period` must be one of its values. A `400` about a malformed budget names only `budget`, `costObject` or `policy`,
  and a well-formed budget the user does not have is not a `400`. So a client that sends a range within the bounds and a
  well-formed budget can take a `400` as "no ranges here" and ask for a `period`. It should try the range again on the
  next page load, since a client clock ahead of the server around UTC midnight gets a `400` too. Before `1.4.15` the
  `budget` parameter does not exist either, so there the request for a `period` needs `costObject` with `policy`.

**Spend per client per day.** Whenever `byClient` is present, every `daily` entry also has `byClient`: that day's spend
per client type, over the same rows. When `byClient` lists at most 10 client types, the keys are its `client` names.
When it lists more, the keys are its first 10 names other than `other`, plus `other` for the rest of the day's spend
(the day total minus the listed clients, never below zero), and the enrichment's own `other` label counts in it. The
place that label frees goes to the next client only when that one has spend, so fewer than 10 can be named. A
key with no spend and no requests that day is omitted, so a day without usage reads `{}`, and the values add up to the
day's `spend` up to rounding. `unknown` covers the rows without an enrichment value. ADAS's join gives such a row an
empty client type, never NULL; on the usage log a NULL value or a literal `unknown` label, which the recommended catalog
never produces, would count in `other` per day while the top level counts it in `unknown`. On the hourly rollup one query
reads the client types of every day, and the window's are their sums, so both count it in `unknown`, unless that query
fills its page and the client types are read as on the usage log. A client query that fails leaves out `byClient` and
every `daily[].byClient` together, with one `warn` line, and the history stays available; a malformed row makes it
`unavailable`, as any malformed row does. The response is `Cache-Control: private, no-store` and is never cached by the
BFF.

**Failed and refused calls.** DIAL Core writes analytics rows for calls that fail and for calls spending limits refuse
(`analytics.collectFailedRequests`, epam/ai-dial-core#2320), and ADAS ingests them as they are. Those rows carry no
price, and neither does a call to a model without `pricing`. A failed request is still a request the user made, so such
calls count in `requests` and add no spend and no `tokens` (the token totals test `deployment_price`):

- The whole history counts every root call that reached a deployment, refused calls included. That covers calls that
  never have a price: MCP requests to a toolset, route calls and feature calls such as `rate` or `tokenize`. A toolset
  can therefore appear in `byModel` with spend `0`. A request that reached no deployment (an unknown name, say) is not
  counted.
- A budget's history and the spend totals count every call the budget paid for, failed ones included. A refused call was
  paid by no budget and is not counted there.

A day with only such calls reads `spend: 0` with its `requests`, and its `byModel` and `byClient` keep their keys with
the value `0`. A client that counts active days by `requests` counts such a day.

**How far the figures reach.** `latestRequestAt` is the `request_time` of the latest row the response counts, in the
response's scope (the latest user request, or with a budget the latest model call it paid for, failed or not), as ISO-8601
UTC with milliseconds. It is absent when nothing is counted, and it costs no extra ADAS call: the daily totals query
selects each day's `max(request_time)`. It is the time of the latest counted request, not an ingest watermark. ADAS
stores a call about 1–11 minutes after it is made by default, and up to a day later when its poller misses a blob, so
newer calls may exist that a later request will count. ADAS exposes no ingest watermark to regular users.

**Prompt tokens.** `tokens` is `{ prompt, cached, cacheCreation }`: the window's sums of `prompt_tokens`,
`cached_prompt_tokens` and `cache_creation_tokens`, as non-negative integers. DIAL Core accounts them the OpenAI way:
`prompt` includes the cache reads (`cached`) and writes (`cacheCreation`), so `cached / prompt` is the cache hit rate.
Unlike the other figures, the sums do not come from root spans: they cover the caller's priced model rows (a
`deployment_price`) at any depth of the call chain, so the models an application called count. The price, not
`event_kind`, marks a model call, so Anthropic Messages and OpenAI Responses calls count although ADAS labels them `''`
(epam/ai-dial-analytics#12). Embedding calls add `0`: their prompt tokens are never cached and would sink the hit rate.
With a budget the sums cover that budget's priced paid calls. An application's own row, router, route and MCP rows,
failed and refused calls, and calls to a model without `pricing` have no `deployment_price` and add nothing, so an
application's own usage report is never added on top of its models', and on an installation without pricing `tokens`
reads zero. A row whose provider reported no cache counters adds its `prompt` and nothing else, so the hit rate is a
lower bound. `cacheCreation` is `0` for rows written by DIAL Core older than 0.47.

The sums come from one more single-row query, sent beside the client query once the schema read shows the columns it
names (five on the usage log, three on the hourly rollup). Like `byClient`, `tokens` never fails the history. It is absent, and one `warn` line says why, when a
column is hidden from the caller, when the schema read or the query fails, or when its row is malformed.

**ADAS work per request.** A history request makes no retries and keeps at most four ADAS calls in flight. On the hourly
rollup it makes at most four calls (five with `ANALYTICS_BUDGET_BREAKDOWN=root_nested`) in two sequential steps:

- the schema read of `user_usage_hourly`;
- together, the rows by UTC day and group (the root, or the deployment for a budget in `model`), the rows by UTC day and
  client type, the token totals and, in `root_nested`, the rows by root and deployment. The BFF adds up the daily totals,
  the ranking, the top 10 per day, `other` and `unattributed` from these rows.

Each of these row queries asks for at most 1000 rows, the most ADAS answers. When one comes back full, rows may be missing
and none of them is used: the separate queries listed below for the usage log answer for that part, with one `log` line.
That is at most twelve calls in four steps. On both sources `byClient` lists at most 100 client types.

On the usage log a request makes, after the schema read of `user_usage_hourly`, at most seven calls (eight with `root`,
nine with `root_nested`) in at most three further steps:

- the schema read of `dial_usage_log`;
- the daily totals, the ranking, the client split and the token totals;
- the per-day split of the top 10, plus, in a root breakdown, the rows without a root and, in `root_nested`, the
  models behind each root; and, once the client split has answered, the per-day split of its top 10 client types
  (at most 310 rows; not sent when the client split lists no client).

**Per budget (package).** With `costObject` and `policy` (both, taken from a `budgets` entry of
`GET /api/v1/user/limits`), every figure is narrowed to the model calls that budget paid for, and the response echoes
`budget: { costObject, policy }`. DIAL Core writes the charged budget on model rows only (ai-dial-core#2308, ADAS
columns `budget_cost_object`, `budget_policy`, `budget_outcome` from ai-dial-analytics V18), so this mode filters
`budget_outcome = 'paid'` rows of that budget instead of root spans and sums their `deployment_price`, which is what
Core charged the budget. A call that failed after the budget check keeps the `paid` outcome but has no price, so it
counts as a request and adds no spend. A call that spending limits refused has another outcome and is not counted.
`requests` then counts those model calls, and `byModel` lists the models (including
models an application called), not root deployments. On `dial_usage_log`, `byClient` classifies each paid model call from
its own request headers, so a model call made by an application may count toward that application's client rather than
the client the user called the application from. On a `user_usage_hourly` that lists `root_client_type`, it counts
under the client that started the request instead, so the same budget's `byClient` can differ between the two sources;
its sum does not. Rows written
before Core logged the budget carry none and are not counted. In `shadow` mode the paid budget is the one Core would
have charged. A budget's sessions (the sessions route) count the same paid calls, failed ones included.

**One budget instance.** A policy path does not identify a budget over time: when an administrator points an assignment
at another policy, DIAL Core's spend counter carries on, but `costObject` with `policy` finds only the calls made under
that one policy. `budget` names the budget itself: the instance id `<costObject>/<id>`, as `budget` of a `budgets` entry of
`GET /api/v1/user/budgets`. It is used alone (with `costObject` or `policy` the answer is `400`), on this route and on the
sessions route. It narrows to `budget_outcome = 'paid'` rows whose `budget_assignment` is that id, whatever their policy,
or which have no assignment and whose `budget_policy` is that id: a self-applying policy has no assignment, and its
instance id is its policy path. Everything else is as for `costObject` with `policy`. The response echoes
`budget: { budget }` (with `breakdown` on this route), without `costObject` and `policy`.

`budget_assignment` is a column of its own to grant, and has two limits:

- **It can exist and be empty.** Where ADAS sets `SYNC_SENSITIVE_COLUMNS` without it, every row holds `NULL`, and the
  figures are wrong in both directions, with `available: true` and no error. The history of an assignment is empty or
  almost empty. The history of a self-applying policy can be too high: DIAL Core also accepts an assignment of such a
  policy, and without its id that assignment's calls count as the policy's own. chat-api cannot detect either. Check the setting before granting the column (prerequisite 4 below). Without the grant the answer is
  `budget_unsupported`, and a client can fall back to `costObject` with `policy`.
- **A rollup table created before the catalog had it.** The rollups of epam/ai-dial-analytics#134 have
  `budget_assignment` (`''` for none), and a table imported from it computes every hour and day from the start of the
  log. A `user_usage_hourly` created by hand before that may lack the column, so a history by `budget` scans
  `dial_usage_log`, slow for a month, with one `debug` line naming it; or it may hold hours written before it had the
  column, which are missing from an assignment's history and can add an assignment's calls to a self-applying policy's.
  Rebuild such a table, or delete it and import it again, before granting the column (prerequisite 11 below).

**Breakdown of a budget.** `ANALYTICS_BUDGET_BREAKDOWN` (server-only, read at startup) decides how a budget's paid model
calls are grouped. The user's whole history ignores it, and every budget response echoes it as `budget.breakdown`.

- `model` (default): `byModel` and `daily[].byModel` name the model that served each call, as described above.
- `root`: they name the deployment or route the user called, DIAL Core's `root_deployment`, which every row of one
  request carries (epam/ai-dial-core#2419; the DIAL Analytics column comes from epam/ai-dial-analytics#107). Spend is
  still the sum of `deployment_price`, and `requests` counts the paid model calls under each root. `byModel` lists the
  top 10 roots, then `other`, then one `unattributed` entry for the paid calls whose rows have no root, which on
  the usage log a separate per-day query reads. `unattributed` is never folded into a named root or into `other`. In this mode a real
  root named `other` or `unattributed` is never listed by name: it counts in `other`, which then exists, so both names
  always mean the remainder and the calls without a root.
- `root_nested`: as `root`, and every named root also has `servedBy`: the models that served its paid calls, by spend
  descending, then requests descending, then name. `other` and `unattributed` have none, and `daily[].byModel` stays
  keyed by roots. Each `servedBy` spend is rounded on its own, so the exact sums equal the root's while the rounded
  values may differ from it by up to 0.0000005 per entry. On the usage log the served-by query runs after the ranking, so
  calls ingested in between can make a `servedBy` sum slightly above its root. On the hourly rollup both are read at the
  same time, so a refresh in between can also leave it slightly below. The served-by query reads at most 1000 (root, model)
  pairs for the top roots. Only when it returns that many may the lowest-spend pairs be cut: a root whose listed models
  then sum below its own figures ends its `servedBy` with an `other` entry holding the difference, into which a real
  model named `other` is folded. Below the limit every model is listed and no `other` is added.

Without `root_deployment` in the caller's ADAS schema of `dial_usage_log`, a budget history in `root` or `root_nested`
answers `unavailable` and runs no usage query. One `warn` line names the column, ADAS 0.24 and the mode. The route never falls
back to `model`.

**Switching to a root breakdown.** Rows written before DIAL Core recorded the root have none, and ADAS reads `NULL`
for rows it ingested before 0.24 until they are re-ingested. A deployment that switches early therefore shows a month
that is mostly `unattributed`, for up to a month. Keep `model` until DIAL Core with #2419 has written rows for a full
month window, then set the variable and restart chat-api. To go back, unset it or set `model` and restart.

The route answers `200` whenever the request is valid (`400` for a missing or unknown `period`, only one of
`costObject` and `policy`, `budget` with either of them, an empty or over-long one, or a repeated parameter; `401`
without a session). When ADAS
cannot answer, the body is `{ "available": false, "reason": "<reason>" }`:

| `reason`             | When                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `not_configured`     | `ANALYTICS_URL` is unset. No outbound call is made.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `forbidden`          | ADAS answered `401`/`403`/`404` to a usage query or to the schema read (the token is refused, or the caller cannot read `dial_usage_log`: ADAS answers the schema read `404` without a `get` grant), or `400` to the first usage queries: an ADAS older than 0.23.3 without query caller values, or a column policy that hides `user_hash` from the caller. Logged at `warn`.                                                                                                                                                                                                                           |
| `unavailable`        | Timeout, network error, ADAS `5xx`, or any other unexpected ADAS response. Logged at `error` with what happened: `DIAL Analytics answered <status>` (the raw ADAS status), `timed out`, `was unreachable` or `answered an unreadable body`, or `chat-api could not read the DIAL Analytics answer (<class>)` for rows it cannot map, never a status ADAS did not send; the transport line of the same call carries the cause code. Also a budget in a root breakdown whose caller's ADAS schema of `dial_usage_log` has no `root_deployment`: no usage query is run, and the cause is logged at `warn`. |
| `budget_unsupported` | A budget was requested, but the caller's ADAS schema of `dial_usage_log` has no budget columns: an ADAS without them, or a `*` grant without the `sensitive` clearance, which hides `budget_policy`. For `budget`: the schema lacks `budget_assignment`, `budget_policy` or `budget_outcome`; the `warn` names which. For the totals route: the schema lacks `budget_outcome` or `deployment_price`. No usage query is run. Logged at `warn`.                                                                                                                                                           |

**Spend totals.** `GET /api/v1/user/usage/totals?period=today|week|month` is a light companion route for a page
that needs two numbers: what the caller's budgets paid in the current UTC day, ISO week or month (`current`, from its
start to the request time), and what they paid over the same elapsed time of the previous one (`previous`). On
20 October 14:05 that is 1 October to 20 October 14:05 against 1 September to 20 September 14:05. The previous window
is cut at its own end, so on 31 March it is all of February. Exactly at a period's start both windows are empty and
both totals are zero. `period` is the only parameter (`400` for any other, `costObject`, `policy` and `budget`
included).

It counts every model call a budget paid for, across all of the caller's budgets: rows with
`budget_outcome = 'paid'`, whatever their cost object and policy. `spend` is the sum of their `deployment_price`, and
`requests` is their number. A paid call that failed after the budget check has no price: it counts as a request and
adds no spend. A call that spending limits refused is not counted. Application and router rows carry no outcome and Core charges each call to
one budget, so nothing is counted twice. These are budget totals, not all spend: calls charged to no budget are not
counted, so `current.spend` can differ from the history's `totals.spend`, which sums root spans' `total_price`. Rows
written before DIAL Core logged the charged budget carry no outcome and are not counted either, so on a deployment
that enabled budget logging recently `previous` reads low. In `shadow` mode the paid budget is the one Core would have
charged. Money is exact in transit and rounded once to 6 decimals per window.

One call costs one schema read and then two single-row aggregate queries sent together (`POST /v1/queries/execute`,
each with the own-rows filter), three ADAS requests in two steps on the hourly rollup ("ADAS work per request" above has
those of a history). The response is `Cache-Control: private, no-store`. Its unavailable reasons
are those of the table above: `not_configured`, `budget_unsupported` when the caller's schema lacks `budget_outcome` or
`deployment_price`, `forbidden` and `unavailable`. If either window fails, the whole answer is unavailable; it is never
partial. The route reads no other budget column, so it does not need `budget_policy`, which ADAS marks sensitive: it
answers on a deployment whose `*` grant has no `sensitive` clearance.

**Sessions.** `GET /api/v1/user/usage/sessions?period=today|week|month` lists the caller's own sessions of the current
UTC day, ISO week or month, with the optional budget of the history route (`costObject` with `policy`, or `budget`);
`?date=YYYY-MM-DD` lists
those of one UTC date instead (see "One date" below). A session is a chat
conversation or a coding-agent session: every counted row of the window that shares one
`usage_client_identity.client_session_id`, the id the recommended catalog's enrichment normalises (the DIAL
conversation id, else the Claude Code, Codex or OpenCode session header). Its `source` and `client` are the largest
values over its rows, as the ADAS `sessions` rollup takes them. A row counts when it has a non-empty session id and is
a model call, at any depth of the call chain, by the rule of the recommended catalog's `user_sessions_daily`: it has a
`deployment_price` or a budget outcome (paid or refused), or it is a chat-completions, Messages, Responses or embedding
call (`event_kind` `llm_call` or `embedding`) that failed outside `applications/`. That last branch reads `event_kind`,
`success` and `deployment`. When the caller's schema of `dial_usage_log` lacks one of them or `budget_outcome`, the log
keeps only a `deployment_price` or a budget outcome (the price alone without `budget_outcome`): a failed call without a
price is not counted, nor, without `budget_outcome`, a refused one, and one `warn` names the missing columns. With a
budget it must be that budget's paid row, failed ones included, as in its history.
Every priced row counts, so Anthropic Messages and OpenAI
Responses calls that ADAS ingested before it labelled them `llm_call` (epam/ai-dial-analytics#111) count too. An
application's own row, an MCP request, a route call and a `count_tokens` call are not model calls. Each session has `firstRequestAt`,
`lastRequestAt`, `turns` (distinct `trace_id`), `requests` and `spend`. These differ from the history: a request to an
application counts once there with its chain-inclusive `total_price`, while here each model call it made counts with
its own price. When the caller's schema lists `prompt_tokens`, `cached_prompt_tokens` and `event_kind`, each session
also has `promptTokens` and `cachedPromptTokens`: the sums over its priced rows other than embedding calls (tokens a
failed call reported are not added), so
`cachedPromptTokens / promptTokens` is the session's cache hit rate, Messages and Responses calls included. Their rows
carry a price and application rows do not, so an application's own usage report is not added on top of its models'.
When the schema lists `event_kind` and `mcp_method`, each listed session also has `mcpCalls`: the caller's own MCP
tool calls through DIAL in the window that carried its session id (`event_kind = 'mcp'` and `mcp_method =
'tools/call'`, the JSON-RPC method ADAS reads from the request). MCP protocol requests such as `initialize`,
`tools/list` and notifications are hops of their own and are not counted. MCP rows carry no price and no budget, so
`mcpCalls` is never narrowed to a budget: a budget's session can show tool calls that no budget paid for. A failed MCP
count drops `mcpCalls` and logs one `warn`; the list stays available. A schema that hides a column of an optional
field drops that field from every session and logs one `warn` naming each missing column once.

`sort` orders the sessions of the whole window before the page is cut: `latest_desc` (by `lastRequestAt`, the default),
`latest_asc`, `spend_desc`, `spend_asc`, `requests_desc` or `requests_asc`. Sessions with equal keys are ordered by `id`,
ascending, in every sort, and a session without a priced call ranks with spend `0`. At most `limit` sessions are listed
(1 to 200, 100 by default), and `truncated` says whether more exist after them. A `limit` outside that range or an
unknown `sort` is a `400` before any ADAS call. There is no duration sort, because ADAS cannot subtract two timestamps
(the BFF adds up the day spans of `durationMs` itself), and no title search, because neither the usage log nor the
rollup holds a session title: the title belongs to the client. `totals` (`sessions`, `turns`, `requests`, `spend`) and the zero-filled `daily`
(distinct sessions per UTC date) always cover every session. Each `daily` entry also has `durationMs`, the time in
sessions that date: for each session counted on that date, the milliseconds from its first to its last counted request
on that date, pauses included, summed over those sessions. It counts the same rows as `sessions`, covers unlisted
sessions too, and splits a session active across midnight into its span on each date, never counting the gap. `withoutSession` holds the `requests` and `spend` of the
counted rows that have no session id: calls from clients that send none, model calls an application made below a
coding-agent session (DIAL Core passes only `X-CONVERSATION-ID` on to the calls an application makes, not the harness
headers), and rows ingested in the last minute or so, which the enrichment has not reached yet. On an installation
without `pricing` and spending budgets no successful call has a price or a budget outcome, so only failed calls count.

**Paging.** A truncated page carries `nextCursor`. Send it back as `cursor`, with the same `period` or `date`, budget and
`sort`, to read the page after it; `limit` may change between pages. Keep following `nextCursor` until a page has none,
and the walk reaches every session of a window that no longer changes (see below for one that does). The cursor is opaque base64url and holds no authority: it names the
last listed session (its sort key and id), the source and optional fields of the first page, its narrowed model-call
rule on the log when it had one, and the first page's window end. Every later page reads `[from, that end)`, so its
`period.to` is the first page's. A later page leaves out
`totals`, `withoutSession` and `daily`, which the first page returned once for the whole window. It reads no schema
and costs one ADAS query, or two when the first page read the MCP count (one for the page's `mcpCalls`), behind the
same limit of four in flight. The next page is found by a `having` condition on the sort key and the session id (a
keyset), never by an offset, so new sessions do not move the others between pages, and a session the sort places
before the cursor is never listed again. A cursor sent with another `period` or `date`, budget or `sort`, or after the
week or month has rolled over, is a `400`, as is a malformed one, before any ADAS call. The cursor can be decoded: it
holds only one of the caller's own session ids and its key, which the previous response already held. It is never
logged. While calls still arrive, a walk on the log reads only rows before the first page's end; on the rollup the
current day's row keeps growing (it cannot be cut inside a day), so a later page can count a session's calls after
`period.to`, and a session active after the first page can move: in
a descending sort it moves in front of the cursor and is not listed again in that walk, and in an ascending sort it can
be listed twice. Clients key sessions by `id`, and read the first page again when a walk must be complete. A page
has no `nextCursor`, though `truncated` is `true`, when the cursor would exceed 8192 characters, which takes a session id
of about 6000 bytes of UTF-8 (fewer where JSON escapes a character); one `warn` says so.

**Two sources.** A request first reads the caller's schema of the recommended catalog's `user_sessions_daily` (prerequisite
12). When it lists the request's columns, every figure comes from that rollup; otherwise from `dial_usage_log` as below,
with the same response. On the rollup a month is 5 ADAS requests in 3 steps: the schema read; the page, the totals and
the first and last request of every (date, session) pair of the window, together; then the MCP count. The pairs give
both the daily series and `durationMs`. When they fill their page of 1000 rows, they are not used: the daily series is
read beside the MCP count, and the ranges it plans after it, as on the log (one `log` line). The rollup counts the same
calls as the log, with three differences:

- A session's `firstRequestAt`, `lastRequestAt` and `durationMs` cover every call other than MCP calls of the rollup
  rows it counts, such as an application's own call that shares its row with a model call, so a session can start a
  little earlier or last a little longer.
- A session's `client` is the client that started its chain (`root_client_type`): a nested call with a conversation id
  reads `chat`.
- The rollup counts a call without a budget outcome among its model calls only when `event_kind` is `llm_call` or
  `embedding`. Messages and Responses calls ingested before ADAS 0.24.0 have `''` there, so a session of such calls
  without a budget is not listed from the rollup; one that shares a row with a counted call adds their spend but not
  their requests and turns.

On the log, one request costs the rollup's schema read and its own, then three aggregate queries sent together (the
page, the window totals grouped by whether a row has a session id, and the daily series), then, together, the MCP
count of the listed sessions and the day bounds: the first and last request of every (date, session) pair, read one range of whole UTC dates at a time.
The daily series plans the ranges: consecutive dates are packed while a range holds at most 999 pairs, from the first
date with a session, at most five ranges, none without a session. Each range is read whole by its own date bounds,
never by offset, so a pair ingested between two reads is never read twice or pushed out of a read. That is at most
eleven ADAS requests in four steps on either source, at most four of them in flight at once, each with the own-rows
filter; an ordinary month of sessions needs one range. ADAS
cannot subtract timestamps, so the BFF adds up the spans. A date with 1000 or more sessions, a window that needs more
than five ranges, a range that comes back full (rows ingested between the reads) or a failed read answers
`unavailable` with one `error` line, never a partial `durationMs`. The figures lag real use by the ingest delay plus about a
minute of enrichment, and up to 5 more minutes on the rollup. The response is `Cache-Control: private, no-store`. Without the session columns in the caller's
schema of `dial_usage_log` the answer is `sessions_unsupported` and no query runs; the other unavailable reasons are
those of the history, and the answer is never partial. ADAS's own Sessions tab reads the `sessions` rollup instead,
which sums tokens over every hop and lags up to 15 minutes, so its figures can differ.

**One date.** `GET /api/v1/user/usage/sessions?date=YYYY-MM-DD` lists the sessions of one UTC calendar date, so a
client can open a day of the activity calendar or daily chart it draws from the UTC-keyed `daily` series. A request
names exactly one of `period` and `date`; `date` works with or without a budget. It must be a real calendar
date from the first day of the previous UTC month through the current UTC date (on 9 December, 1 November to
9 December), so every date a `week` or `month` response lists stays reachable after a week or month rollover. Both,
neither, a malformed, impossible, future or older date, or a repeated one is a `400` before any ADAS call. The window
runs from that date's 00:00:00.000Z to the next midnight, or to the request time for the current date (the window of
`period=today`). A session is listed when it has a counted row that date, and every figure is that date's only: each
session's first and latest request, turns, requests, spend, token sums and MCP calls, the totals, `withoutSession` and
the single `daily` entry. So, unless `truncated` is `true`, the listed sessions add up to `totals`, and `durationMs`
is the sum of their `lastRequestAt − firstRequestAt`. `sort`, `limit`, `truncated` and paging apply as for a period. The
queries are the period's with the date's bounds, so a date needs at most one day-bounds range and seven ADAS requests;
a date with 1000 or more sessions answers `unavailable`, as it does in a period. The body echoes the window as
`period: { date, from, to }` instead of `{ name, from, to }`.

**Security model.** The BFF forwards the caller's own session access token as `Authorization: Bearer` and holds no
ADAS credential, service account or hashing salt. Two mechanisms confine the rows to the caller: the ADAS row policies
of the caller's read, and an own-rows filter in every query, `user_hash = caller.user_hash`
(`{"type": "param", "name": "caller.user_hash"}`, ai-dial-analytics#86). ADAS resolves that caller value from the same
token on every execution, so the BFF never computes or sees a user hash. An ADAS administrator, whose role reads every
row, therefore sees only their own history. The browser's only inputs are `period` (or, on the sessions route, `date`)
and the optional budget, which is validated and sent only as string literals of a fixed structured query
(`POST /v1/queries/execute`), never as SQL or a query document. No query is ever sent without the own-rows filter: an ADAS that rejects it gets `forbidden`, never
an unfiltered retry. Because every query is confined, the BFF does not pre-check the caller's table permissions; a
caller who cannot read the table is refused by the queries themselves.

**Transport.** chat-api calls ADAS through the typed DIAL Analytics client of `@epam/ai-dial-typescript-sdk`, one
instance per process (`DialAnalyticsClientService` in `src/dial/`). Every call carries only the caller's bearer token
and `User-Agent: ai-dial-chat/<version>`, never follows a redirect, and is aborted after `ANALYTICS_TIMEOUT_MS`
(response body included) or when the caller cancels it. An ADAS error body is discarded unread, so it is never
logged or returned; a 2xx JSON body is read by the transport itself. Each call writes one outcome line,
`DIAL Analytics <METHOD> <path> …`: `answered <status> in <ms>ms` (`debug` for a readable 2xx or for a status the
call names in its `X-Chat-Expected-Status` header, such as the `404` of the `user_usage_hourly` schema read; `warn`
otherwise; the header is removed before the call),
`failed after <ms>ms: <error> [cause=<code>: …]` for a refused, reset or otherwise failed connection,
`timed out after <ms>ms`, `aborted by the caller after <ms>ms` (`debug`), `answered <status> but its body timed
out|failed after <ms>ms` when a 2xx body breaks off, and `answered <status> with an unreadable body in <ms>ms
(Content-Type <type>, <n> bytes)` for an empty, non-JSON or `null` 2xx body, such as a proxy page served with `200`.
A `204`, `205` or `HEAD` answer has no body to read and logs `answered <status>` at `debug`.
No line carries the token, the query document or any body.

**ADAS prerequisites** (configured in ADAS, not in chat-api):

1. ADAS 0.23.3 or later, the first release with query caller values (epam/ai-dial-analytics#94, the 0.23 backport of
   epam/ai-dial-analytics#86). ADAS 0.23.2 and older answer every usage query with `400`, so every user, administrator
   or not, gets `forbidden`.
2. `SECURITY_MODE=oidc`, with `providers.<name>` entries for the same identity providers chat-api signs users in
   with: `issuer` and `jwk-set-uri` (JWT) or `user-info-endpoint` (opaque), and `audiences` that accept chat-api's
   access tokens.
3. `providers.<name>.logging-key` and `logging-salt` (and `obfuscate-user-email`) equal to DIAL Core's
   `loggingKey`/`loggingSalt` for that provider. Symptom of a mismatch: every user sees `available: true` with zero
   usage.
4. A grant on `dial_usage_log` for `*`. Without budget features (the whole history, `byClient`, `tokens`, the totals
   route and sessions without a budget):

   ```json
   {
     "privileges": ["get", "read"],
     "rows": { "where": "user_hash = caller.user_hash()" }
   }
   ```

   The routes need `read`; their own queries do not depend on the `rows` policy, but it is still the least-privilege
   grant: it keeps every other ADAS read of a regular user confined to their own rows. Never grant `read` to `*`
   without `rows`: that gives every caller every row. ADAS also accepts the older spelling `caller.user_hash` without
   the parentheses.

   With budget features (a budget's history or sessions page), add the `sensitive` clearance and a `columns`
   allowlist ([Columns each feature reads](#columns-each-feature-reads)):

   ```json
   {
     "privileges": ["get", "read", "sensitive"],
     "rows": { "where": "user_hash = caller.user_hash()" },
     "columns": [
       "user_hash",
       "request_time",
       "…the columns of the features you enable…"
     ]
   }
   ```

   ADAS marks `budget_policy` sensitive (its Postgres migration `V59`), and a caller without the clearance does not
   see it. Without `sensitive`, every budget history and every budget sessions page answers `budget_unsupported`;
   the totals route does not need it. With the own-rows `rows`, `sensitive` exposes only the caller's own values, but
   it clears every sensitive column of the table and its enrichments: `budget_assignment` on the table, and all five
   columns of the `dial_usage_log_payload` enrichment, `request_body`, `response_body`, `assembled_response` (the
   model's answer), `jwt_claims` and `request_tags` (request headers). The allowlist keeps the
   clearance to `budget_policy`, because a sensitive column needs both the allowlist entry and the clearance. If ADAS
   sets `SYNC_SENSITIVE_COLUMNS`, it must include `budget_policy`; otherwise ingest stores `NULL` there and a budget's
   history counts nothing.

   Leave `budget_assignment` out of the allowlist unless clients name a budget by `budget`. Before you add it, check that
   `SYNC_SENSITIVE_COLUMNS` is unset, is `*`, or includes `budget_assignment`. Otherwise an assignment's history reads
   as almost no usage, and a self-applying policy's can be too high, instead of `budget_unsupported`. Rows ingested before the setting included the column keep `NULL`
   until they are ingested again.

5. `user_hash` visible to every caller: no column policy may hide it. ADAS answers a query over a hidden column as
   over a column the table does not have (`400`), so every user would get `forbidden`. The same holds for every
   column a route requires; see [Columns each feature reads](#columns-each-feature-reads).
6. For `byClient`: the recommended catalog's `usage_client_identity` enrichment, with its `usage-client-identity-live`
   pipeline armed.
7. Network access from chat-api to `ANALYTICS_URL` (honours `HTTP(S)_PROXY`/`NO_PROXY`).
8. For `ANALYTICS_BUDGET_BREAKDOWN=root` (or `root_nested`): ADAS 0.24 (`0.24.0-rc.1` or later; 0.24.0 has no stable
   release as of 2026-12-04), with ClickHouse `V19` and Postgres `V60` applied together (and the `root_deployment`
   entry copied into a custom `SYNC_MAPPING_FILE`), and DIAL Core with epam/ai-dial-core#2419 (0.51 once its backport
   ships). A catalog that lists the column while ClickHouse lacks it fails the ranking query.
9. For `tokens`: its columns visible to the caller. They are in the default catalog. A `*` grant whose `columns`
   allowlist leaves any of them out gets no `tokens`, and each history request logs one `warn` naming the missing
   columns, until they are added.
10. For `GET /api/v1/user/usage/sessions`: the recommended catalog's `usage_client_identity` enrichment, with its
    `usage-client-identity-live` pipeline armed, so the caller's schema of `dial_usage_log` lists its session columns.
    The enrichment follows the `dial_usage_log` grants, so no new grant is needed. A `columns` allowlist on the `*`
    grant must list the sessions route's columns. Without any of them the route answers `sessions_unsupported` and
    logs one `warn` naming the missing columns. The per-session `promptTokens` and `cachedPromptTokens` and
    `mcpCalls` need their own columns too, and failed calls without a price count only with the columns of the
    model-call rule (`event_kind`, `success`, `deployment`, `budget_outcome`).

11. For the hourly rollup: the recommended catalog's `user_usage_hourly` table and its `user_usage_rollup` pipeline.
    The history and totals routes read it instead of `dial_usage_log` whenever the caller's schema of it lists the
    columns of the request
    ([Columns each feature reads in `user_usage_hourly`](#columns-each-feature-reads-in-user_usage_hourly)), and
    `dial_usage_log` otherwise, so an environment works before and after the import. Grant `*` on it as on
    `dial_usage_log`: `get` and `read` with `rows` `user_hash = caller.user_hash()`, and for budget histories the
    `sensitive` clearance with a `columns` allowlist (ADAS marks `budget_cost_object` and `budget_policy` sensitive
    there; if ADAS sets `SYNC_SENSITIVE_COLUMNS`, it must include both). Give both tables the same grants: a caller
    who reads its whole history from the rollup but a budget's history from the log (a column hidden on the rollup)
    sees figures counted two ways on one page. A caller without the table, or without a grant on it, gets ADAS `404`
    to the schema read, which chat-api logs at `debug` and answers from `dial_usage_log`. Grant it only once the table
    holds the current and the previous month: chat-api cannot tell an unfilled table from no usage, and answers
    `available: true` with zeros. The table of epam/ai-dial-analytics#134 has `budget_assignment` from its first
    refresh, and it is sensitive there too; a table created by hand before that must be rebuilt before the column is added
    to this allowlist, since the grant is what makes a history by `budget` read the rollup. Without an allowlist the
    `sensitive` clearance shows the column as soon as it exists. The rollup refreshes every 5 minutes, so its figures lag
    by up to that.
12. For the sessions rollup: the recommended catalog's `user_sessions_daily` table and its `user_sessions_rollup`
    pipeline (epam/ai-dial-analytics#134), enabled after `usage-client-identity-live`. The sessions route reads it
    instead of `dial_usage_log` whenever the caller's schema of it lists the columns of the request
    ([Columns each feature reads in `user_sessions_daily`](#columns-each-feature-reads-in-user_sessions_daily)), and
    `dial_usage_log` otherwise. Grant `*` on it as on the other two tables: `get` and `read` with `rows`
    `user_hash = caller.user_hash()`, and for a budget's sessions the `sensitive` clearance with a `columns` allowlist:
    `budget_cost_object`, `budget_policy` and `budget_assignment` are all sensitive there. A caller without the table, or
    without a grant on it, gets ADAS `404` to the schema read, which chat-api logs at `debug` and answers from
    `dial_usage_log`. The pipeline starts without a cursor and computes every day from the start of `dial_usage_log`,
    so grant the table only once it has caught up with the current and the previous month: chat-api cannot tell an
    unfilled table from no sessions. It refreshes every 5 minutes, so its figures lag by up to that.

ADAS with `SECURITY_MODE=none` fails every authorization check open and resolves no user hash, so every user gets
`available: true` with zero usage, the same symptom as a `logging-*` mismatch. Use it only to exercise query mapping.
Verify the token, own-rows and row-policy path against an `oidc` ADAS.

#### Columns each feature reads

The `dial_usage_log` columns the usage routes read, for a deployment that narrows the `*` grant with a `columns`
allowlist. Each row is what that feature adds; list the union of the rows for the features you enable. "Every usage
query" applies to all of them.
`apps/chat-api/src/usage-history/tests/usage-analytics-columns.spec.ts` checks this table against the queries.

| Feature                                       | Columns                                                                                                                                                       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every usage query                             | `user_hash`, `request_time`                                                                                                                                   |
| Whole history (`daily`, `byModel`, `totals`)  | `parent_deployment`, `total_price`, `deployment`                                                                                                              |
| `byClient`                                    | `usage_client_identity.client_type`                                                                                                                           |
| `tokens`                                      | `prompt_tokens`, `cached_prompt_tokens`, `cache_creation_tokens`, `event_kind`, `deployment_price`                                                            |
| Budget history, `model`                       | `budget_cost_object`, `budget_policy`, `budget_outcome`, `deployment_price`, `deployment`                                                                     |
| Budget history, `root`                        | `budget_cost_object`, `budget_policy`, `budget_outcome`, `deployment_price`, `root_deployment`                                                                |
| Budget history, `root_nested`                 | `budget_cost_object`, `budget_policy`, `budget_outcome`, `deployment_price`, `root_deployment`, `deployment`                                                  |
| Totals route                                  | `budget_outcome`, `deployment_price`                                                                                                                          |
| Sessions route                                | `usage_client_identity.client_session_id`, `usage_client_identity.client_session_source`, `usage_client_identity.client_type`, `trace_id`, `deployment_price` |
| Sessions without a budget                     | `event_kind`, `success`, `deployment`, `budget_outcome`                                                                                                       |
| Sessions `promptTokens`, `cachedPromptTokens` | `prompt_tokens`, `cached_prompt_tokens`, `event_kind`                                                                                                         |
| Sessions `mcpCalls`                           | `event_kind`, `mcp_method`                                                                                                                                    |
| Sessions with a budget                        | `budget_cost_object`, `budget_policy`, `budget_outcome`                                                                                                       |
| Budget named by `budget`                      | `budget_assignment`                                                                                                                                           |

- **A budget named by `budget`.** Its row comes on top of the budget history or sessions row. Such a request does not read
  `budget_cost_object`: the instance id starts with the cost object.
- **Sessions without a budget** read the columns of the model-call rule. They are optional: a schema that hides one of
  them still lists the sessions, but counts only calls with a `deployment_price` or a budget outcome, so failed calls
  without a price are not counted. Without `budget_outcome` only priced calls count, so refused calls are not counted
  either. One `warn` per first page names the missing columns. A budget's sessions do not read them: its paid outcome
  already selects the model calls.
- **A missing column.** A required column of the history that is missing makes it unavailable: `forbidden`,
  `budget_unsupported` for a budget column, or `unavailable` for `root_deployment` in a root mode. The totals route
  answers `budget_unsupported`. A missing column of the "Sessions route" row answers `sessions_unsupported`, and a
  missing budget column on a budget's sessions page `budget_unsupported`. A missing column of an optional field
  (`byClient`, `tokens`, the session token sums, `mcpCalls`) drops that field, and a missing column of "Sessions without
  a budget" narrows what a session counts, each with one `warn`.
- **Version and catalog.** ADAS refuses (`422`) an allowlist that names a column it does not store. List
  `root_deployment` only on ADAS 0.24 or later, and the `usage_client_identity.*` columns only once the recommended
  catalog's enrichment is imported.
- **Other roles.** A caller who also reads through a role with a row policy (an analyst group, say) sees only the
  columns on this list: ADAS shows a column when a role without a row policy allows it, or when every role the caller
  reads through allows it. Add that role's columns here too, or leave `*` without `columns`. Administrators whose
  global read has no row policy are not affected.
- **Every feature.** The union of the table, on ADAS 0.24 with the enrichment imported, without `budget_assignment`, which
  needs the check of prerequisite 4 first:

  ```json
  [
    "user_hash",
    "request_time",
    "parent_deployment",
    "total_price",
    "deployment",
    "deployment_price",
    "root_deployment",
    "budget_cost_object",
    "budget_policy",
    "budget_outcome",
    "prompt_tokens",
    "cached_prompt_tokens",
    "cache_creation_tokens",
    "event_kind",
    "trace_id",
    "success",
    "mcp_method",
    "usage_client_identity.client_type",
    "usage_client_identity.client_session_id",
    "usage_client_identity.client_session_source"
  ]
  ```

#### Columns each feature reads in `user_usage_hourly`

The `user_usage_hourly` columns the history and totals routes read from the rollup, for a deployment that narrows the
`*` grant on it with a `columns` allowlist. Read it like the table above. A request reads the rollup only when every
column of its rows is listed, and otherwise reads `dial_usage_log` (one `warn` names the missing columns, or a `debug` line when only
`budget_assignment` is missing).
`apps/chat-api/src/usage-history/tests/usage-analytics-columns.spec.ts` checks this table against the rollup
queries.

| Feature                                      | Columns                                                                                                    |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Every usage query                            | `user_hash`, `hour`                                                                                        |
| Whole history (`daily`, `byModel`, `totals`) | `root_deployment`, `deployment`, `spend`, `requests`                                                       |
| `byClient`                                   | `client_type`, or `root_client_type` where the table has it                                                |
| `tokens`                                     | `prompt_tokens`, `cached_prompt_tokens`, `cache_creation_tokens`                                           |
| Budget history, `model`                      | `budget_cost_object`, `budget_policy`, `budget_outcome`, `spend`, `calls`, `deployment`                    |
| Budget history, `root`                       | `budget_cost_object`, `budget_policy`, `budget_outcome`, `spend`, `calls`, `root_deployment`               |
| Budget history, `root_nested`                | `budget_cost_object`, `budget_policy`, `budget_outcome`, `spend`, `calls`, `root_deployment`, `deployment` |
| Totals route                                 | `budget_outcome`, `spend`, `calls`                                                                         |
| Budget named by `budget`                     | `budget_assignment`                                                                                        |

- **A budget named by `budget`.** Its row comes on top of the budget history row, without `budget_cost_object`. The table
  of epam/ai-dial-analytics#134 has `budget_assignment`; on a table created by hand before that, grant it only after
  the table is rebuilt (prerequisite 11).
- **Figures on the rollup.** Spend is the sum of `deployment_price` in every scope (the whole history included, where
  the log sums each root span's `total_price`). The whole history also holds the spend of calls no budget paid for and
  of budgets the caller no longer has, so it can be above the sum of the listed budgets. The whole history
  groups `byModel` by the root the user called and lists rows without one as `unattributed`. The rollup has no request
  times, so a history read from it has no `latestRequestAt`, and the totals' previous window counts its last hour
  whole, up to an hour past its `to`: early in a day, `period=today` compares a few minutes with a full hour.
- **`byClient` on the rollup.** Where the caller's schema lists `root_client_type` (the table of
  epam/ai-dial-analytics#134), each call counts under the client that started its request, as on the log: a root call
  under its own client type, a nested call with a conversation id under `chat` (or `scheduler`). Otherwise each call
  counts under the client type of its own row, so a nested call can move to another client. The sum does not change.
- **Calls without a price on the rollup.** `requests` (the whole history) and `calls` (budget histories and the totals
  route) include failed calls and calls to a model without `pricing`, so the counts equal the log's. Only `tokens` is
  narrowed to rows with a `spend`. A row groups one hour's calls of one root, deployment, client and budget, so tokens a
  failed call reported are added only when it shares its row with a priced one. The whole history leaves out rows with an
  empty `deployment`: requests that reached no deployment, which the log leaves out too.
- **Optional columns.** `byClient` and `tokens` depend only on their own columns: without both `client_type` and
  `root_client_type`, `byClient` is left out; without a token column, `tokens` is left out with one `warn`. Neither sends
  the request to `dial_usage_log`.

#### Columns each feature reads in `user_sessions_daily`

The `user_sessions_daily` columns the sessions route reads from the rollup, for a deployment that narrows the `*` grant
on it with a `columns` allowlist. Read it like the tables above. A request reads the rollup only when every column of its
rows is listed, and otherwise reads `dial_usage_log` with one `warn` naming the missing columns.
`apps/chat-api/src/usage-history/tests/usage-analytics-columns.spec.ts` checks this table against the rollup queries.

| Feature                                       | Columns                                                                                                                                      |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Every usage query                             | `user_hash`, `day`                                                                                                                           |
| Sessions route                                | `client_session_id`, `client_session_source`, `root_client_type`, `first_request_at`, `last_request_at`, `model_calls`, `spend`, `trace_ids` |
| Sessions `promptTokens`, `cachedPromptTokens` | `prompt_tokens`, `cached_prompt_tokens`                                                                                                      |
| Sessions `mcpCalls`                           | `mcp_tool_calls`                                                                                                                             |
| Sessions with a budget                        | `budget_cost_object`, `budget_policy`, `budget_outcome`                                                                                      |
| Budget named by `budget`                      | `budget_assignment`                                                                                                                          |

- **A budget named by `budget`.** Its row comes on top of the sessions with a budget row, without `budget_cost_object`.
- **Sensitive columns.** `budget_cost_object`, `budget_policy` and `budget_assignment` are sensitive on this table, so a
  budget's sessions need the `sensitive` clearance; the allowlist keeps it to the budget columns.
- **`trace_ids`** is a `heavy` column: ADAS leaves it out of a `*` projection, but the route names it, so it must be
  listed.
- **Optional columns.** Without a token column the sessions have no `promptTokens` or `cachedPromptTokens`, and without
  `mcp_tool_calls` no `mcpCalls`, each with one `warn`. Neither sends the request to `dial_usage_log`.

## Project Structure

```
apps/chat-api/src/
├── app/                     # Root module, DIAL Core service, static-asset wiring
├── auth/                    # OIDC providers, session cookie, refresh, CSRF, guards
├── common/                  # Shared filters, interceptors, utilities
├── config/                  # environment.config.ts (validated env schema) + validation
├── constants/               # Shared constants
├── dial/                    # DIAL Core and DIAL Analytics modules and shared SDK clients
├── models/                  # Shared backend models
├── openapi/                 # OpenAPI generation helpers
├── telemetry/               # OpenTelemetry bootstrap, logger bridge, metrics, traceparent
├── health/                  # Health check endpoint
├── themes/                  # Theme configuration and icon proxy
├── <domain>/                # One folder per domain from the table above, each with
│                            #   *.controller.ts, *.service.ts, *.module.ts, dto/, *.spec.ts
├── openapi-spec.ts          # Spec emission entry point
├── managed-config-schema.ts # Config Studio schema generator entry point
├── main.ts                  # Entry: starts OpenTelemetry, then imports bootstrap.ts
└── bootstrap.ts             # Application bootstrap
```

Each domain folder follows the same NestJS layout: a thin controller carrying
`@ApiTags` / `@ApiOperation` / `@ApiResponse`, a service holding the
logic with `Logger` and `ConfigService` injected, DTO classes with
`class-validator` and `@ApiProperty` metadata, and co-located `*.spec.ts` tests.

## Error Handling

The API returns appropriate HTTP status codes:

| Status | Description                                                         |
| ------ | ------------------------------------------------------------------- |
| `200`  | Success                                                             |
| `400`  | Bad Request (validation error)                                      |
| `401`  | Unauthorized (no valid session or header token)                     |
| `403`  | Forbidden (authenticated but not permitted, or CSRF rejection)      |
| `404`  | Resource Not Found                                                  |
| `413`  | Payload Too Large (upload exceeds the configured byte limit)        |
| `422`  | Unprocessable Entity (archive/skill upload fails entry limits)      |
| `429`  | Too Many Requests (DIAL Core quota, or a full bounded local queue)  |
| `502`  | Bad Gateway (external service error)                                |
| `503`  | Service Unavailable (timeout, unreachable, or unconfigured feature) |

All errors include descriptive messages to help with debugging. When
OpenTelemetry tracing is enabled, JSON error bodies also carry a `traceparent`
property so a client failure can be correlated with server traces and logs.

## Security & Performance Features

### Content Security Policy

External PDF and Office previews fetch document bytes directly from the browser.
Set `ALLOWED_CONNECT_ORIGINS` to a comma-separated list of trusted document origins,
for example `https://documents.example.com,https://*.reports.example.com`.
Each entry must be an HTTP(S) origin with an optional port, without a path, query,
fragment, or credentials. Use HTTP only for local development. The default is an
empty list, allowing only same-origin and `blob:` connections. The list extends
`connect-src` in both the enforced and report-only policies, including chat and
overlay sandbox HTML; it does not grant script loading or iframe privileges.
CSP cannot scope these connection permissions to a single viewer: all scripts in
the document can connect to the listed origins. The remote server must still
allow the chat origin through CORS and authorize the document request. Include
any trusted redirect destinations as well. Restart the backend and reload the
chat document (the iframe in overlay mode) after changing this setting. Reverse
proxies adding their own CSP must also permit these origins.

PDF previews also use browser-managed credentials for external HTTP(S) URLs
matching `ALLOWED_CONNECT_ORIGINS`. The existing list is exposed as
`config.allowedConnectOrigins` in `GET /api/v1/client-config`; no additional
environment variable is needed. Same-origin and blob requests keep their default
credential scope. Credentialed external PDF requests reject redirects: the URL
must return the document directly. This prevents credentials from being used at
an unchecked redirect destination and prevents a login redirect from being
treated as a PDF.

The document server must return `Access-Control-Allow-Origin` with the exact
chat origin and `Access-Control-Allow-Credentials: true`, including for public
PDFs loaded through this credentialed path. A wildcard CORS origin is not
compatible with credentialed fetch. For overlay mode, the origin is the chat
iframe's origin. Existing login sessions, cookie `SameSite` attributes, and
browser restrictions on third-party cookies still govern whether cookies are
sent. This setting does not create a session or forward DIAL access tokens.

Use HTTPS outside local development. An allowed HTTP origin can receive
non-Secure cookies over an unencrypted connection. CORS controls access to the
response; it does not protect cookies in transit or prevent a simple GET request
from sending them before the response headers are checked.

Chat content loads a same-origin image only from the chat's own image endpoints:
DIAL files (`/api/v1/files/download`), project files, theme assets and icons, and
the built frontend's static files. Other same-origin routes are refused, because
some of them, such as `/api/v1/deployment-route/…`, forward the request to an
application or MCP server. Any other image, from Markdown syntax, raw HTML or a
message attachment (stages, Sources, the message editor, Canvas, citation previews
and the image URLs sent to application visualizer frames), is replaced by a
placeholder and never fetched, so text a model was tricked into putting in an image
URL cannot reach another server. To allow specific image hosts, set
`CONTENT_IMAGE_ALLOWED_ORIGINS` to a comma-separated list in the same origin format
as `ALLOWED_CONNECT_ORIGINS`, for example
`https://img.example.com,https://*.cdn.example.com`. The default is an empty list;
a malformed entry (a path, an out-of-range port, a bad scheme) fails startup. The
list is exposed as `config.contentImageAllowedOrigins` in `GET /api/v1/client-config`.
The chat matches image origins against this list.
With no accepted response, or an invalid list, every external message image is
denied, and a failed background refresh keeps the last accepted list.

The BFF ignores the former `CSP_IMG_SRC_ALLOW_HTTPS` and
`MARKDOWN_IMAGE_ALLOWED_ORIGINS` settings. Move trusted hosts to the appropriate list below.

The shell's `img-src` is `'self' data: blob:` plus the deduplicated union of
`CONTENT_IMAGE_ALLOWED_ORIGINS` and `UI_IMAGE_ALLOWED_ORIGINS`, in both the enforced
and report-only policies; blanket `https:` is gone. Put a host that only the UI needs
(an OIDC profile-picture host, a catalog icon CDN) in `UI_IMAGE_ALLOWED_ORIGINS`: it
stays server-only and cannot authorize an image a message or an HTML preview
supplies. HTML files, in-memory previews and inline widgets get their own policy:
images only from `data:`, `blob:` and `CONTENT_IMAGE_ALLOWED_ORIGINS`; no network
stylesheets, fonts, media or scripts. Inventory OIDC pictures, catalog icons and
branding before rollout, prefer assets the BFF already serves, and reload open tabs
after a deploy (CSP changes apply on the next document load). Rolling back to the
previous frontend and BFF builds reopens the original exposure. `CSP_REPORT_URI`,
when set, also receives violation reports from preview documents; reports can
contain document URLs, so use a collector with restricted access and retention.
List only hosts you control: a host that forwards or logs the requested URL reopens
the leak for its images.

`CSP_ALLOW_STYLE_ATTRIBUTES` (default `false`) adds `style-src-attr 'unsafe-inline'`
to the enforced policy of the HTML shell. Set it to `true` when the served frontend
bundles Monaco (for example the Quick Apps JSON editor): Monaco writes inline `style`
attributes, which cannot carry a nonce, so under the default `style-src-attr 'none'`
its lines lose their positions. It does not touch `style-src` (`<style>` elements stay
nonce-only) or `script-src`, so inline scripts and event handlers remain blocked.

`CSP_MODE` accepts `enforce` (default) or `report-only`. Report-only mode keeps
the existing HTML policy enforced and adds the stricter candidate in
`Content-Security-Policy-Report-Only`. It still permits inline CSS in the enforced
policy, so this mode does **not** close an unsafe-inline finding. Enforce mode
removes that allowance and blocks inline style attributes, inline JavaScript,
inline event handlers, and JavaScript `eval()`.

Nonce-aware chat and overlay sandbox HTML receive a fresh 32-byte cryptographic nonce for
approved style elements. Their templates are cached in server memory, but HTML
responses use `Cache-Control: no-store` and do not return ETags or conditional
304s. In `enforce` mode, an existing frontend build without the nonce marker is
rejected at startup. Reverse proxies must preserve these
headers and must not cache or rewrite the nonce-bearing HTML. Static assets keep
their normal caching behavior.

For a legacy frontend without `__DIAL_CSP_NONCE__`, set `CSP_MODE=report-only`
explicitly. The backend starts, logs one warning per legacy template, and serves
that HTML unchanged with the existing enforced policy and the strict report-only
candidate. Inline CSS remains permitted by the enforced policy; missing nonces
can produce reports for legitimate styles. Inline JavaScript and JavaScript
`eval()` remain blocked. This also applies to the enabled overlay sandbox.
Rebuild the affected frontend with the nonce integration before switching to
`enforce`. The compatibility behavior requires an updated backend image; setting
the variable on an older backend with an unconditional marker check cannot fix it.

Set optional `CSP_REPORT_URI` to your reporting service's HTTPS URL. The shell
uses both `report-uri` and the Reporting API (`report-to` / `Reporting-Endpoints`).
Sandboxed HTML previews use `report-uri` alone because Chrome did not deliver
Reporting API reports from opaque origins in the browser test. The collector
must accept both `application/csp-report` objects and `application/reports+json`
batches.
Credentials, fragments, and header/directive delimiters are rejected. No report
collector is hosted by this app. Configure access and retention at your collector;
reports can contain document URLs. Without a destination, inspect browser CSP
console messages during validation.

Strict enforcement is the default. A deployment validating a new frontend first
can set `CSP_MODE=report-only`, exercise login, chat, files, all document
previews, themes, and embedding, review violations, then remove the override and
rescan the deployed site. Returning to `report-only` is a compatibility rollback
that restores the earlier inline-CSS allowance.

`'wasm-unsafe-eval'` appears only on chat HTML and the bundled PDF-worker script
response. Ordinary APIs/assets and overlay sandbox HTML omit it. The exception
allows WebAssembly, not JavaScript evaluation. OOXML uses the chat document and
blob workers that inherit its policy, so putting the permission only on a file
download or `.wasm` endpoint would break previews. Removing it from chat HTML
requires a separately isolated viewer document; client-side SPA navigation does
not replace the document's CSP. The separately deployed MCP sandbox has its own
policy and is not changed by `CSP_MODE`.

`GET /api/v1/files/download` overwrites its own `Content-Security-Policy`
header — built by `createHtmlPreviewCspHeader()` — whenever the downloaded
file's `content-type` starts with `text/html`, and strips any
`Content-Security-Policy-Report-Only` header from that response defensively
(today's forwarded-header allowlist never includes it, but this holds even if
that allowlist widens later). Every other download keeps the app's normal
enforced/report-only policy unmodified. This lets the chat app
preview an HTML attachment by loading this route's response directly into an
iframe (`src=`, not `srcdoc`) without the previewed file's own inline
`<script>`/`<style>` being blocked by the strict policy the chat document
enforces for itself — an arbitrary previewed HTML file cannot be expected to
carry a nonce or avoid inline styles. `frame-ancestors` is `'self'` plus
`ALLOWED_IFRAME_ORIGINS`, the same as the rest of this section: `frame-ancestors`
validates the whole ancestor chain, so when this app is itself embedded in an
overlay host, the host's origin has to be listed too, not just this app's own.
As with the WebAssembly exception above, this relaxation is scoped to one
response and never substitutes for document policy: the property that
actually stops a previewed HTML file from reading this app's cookies,
session, or APIs is the CSP `sandbox="allow-scripts"` directive baked into
`createHtmlPreviewCspHeader()` itself, which holds regardless of how the
response is loaded — directly in a new tab or inside the preview iframe. The
iframe's own `sandbox="allow-scripts"` attribute (no `allow-same-origin`) the
chat frontend sets is additional defense-in-depth on top of that, not the
primary control.

HTML with no file URL — an attachment carried inline as `data` in a message —
cannot go through `/download`. For that case `GET /api/v1/files/html-preview-frame`
returns a static bootstrap document under the same `createHtmlPreviewCspHeader()`
policy (and `Cache-Control: no-cache`). The chat frontend loads it into the
preview iframe via `src=` and posts it the HTML
(`{ type: 'dial-html-preview:render', html }`); the document accepts that one
message only from its parent window and replaces itself with the HTML through
`document.write`, which keeps the same document and therefore the same
sandboxed, preview-scoped policy. Rendering that HTML via `srcdoc` instead
would inherit the chat document's enforced CSP and refuse its inline
`<script>`/`<style>`.

The render message may also carry `reportSize: true` (only the boolean `true`
counts). The bootstrap then writes its own fixed measuring script after the
HTML: it observes the document element with a `ResizeObserver` and posts
`{ type: 'dial-html-preview:size', height }` (`height` is the document
element's `offsetHeight`) to the parent window, at most once per animation
frame. No value from the render message is placed in that script, and the
response headers and CSP are the same with or without it. The script runs under
the preview CSP's `script-src 'unsafe-inline'`, like the HTML itself. Because it
comes after the agent's HTML, markup that swallows it (an unclosed `<script>`,
`<style>`, `<textarea>` or `<!--`) means no size is ever reported. The parent
treats `height` as untrusted: script inside the HTML can post the same message,
so the chat accepts it only from its own iframe's window and clamps it.

### Security

- **Environment Variable Validation**: Required variables are validated at startup using class-validator
- **Input Validation**: A global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`) plus per-endpoint DTOs with validation decorators
- **Path Traversal Protection**: Any string reaching a path, URL, or log line is constrained by an allowlist regex
- **Session Security**: Encrypted session cookie, `HttpOnly` + `Secure` + `SameSite=Lax`, `__Host-` prefixed when host-scoped, with CSRF protection on state-changing requests
- **Security Headers**: Helmet middleware with CSP, HSTS, and other security headers; `script-src` permits WebAssembly compilation for the OOXML attachment viewer without permitting JavaScript `eval`, and both `frame-ancestors` and `frame-src` are driven by `ALLOWED_IFRAME_ORIGINS`. `Referrer-Policy` is set to `strict-origin-when-cross-origin` (Helmet's `no-referrer` default is overridden) so that origins the chat app embeds in an iframe — e.g. the MCP app sandbox — still receive a `Referer` header to validate against their own host allowlist. Local HTTP smoke mode (`AUTH_COOKIE_SECURE=false`) disables HSTS and CSP `upgrade-insecure-requests`
- **CORS Configuration**: Restricted to configured origin with credentials support
- **Rate Limiting**: chat-api applies none of its own. DIAL Core's limits apply and surface as `429`; only a few bounded local queues, such as content sources, answer `429` themselves
- **Secret Hygiene**: Tokens, refresh tokens, and cookie payloads are never logged

### Performance

- **Caching**: One in-memory LRU cache per backend process, limited to 100 entries across services. The default TTL is 5 minutes; service-specific TTLs override it. Expired entries are removed on access and swept every 60 seconds even if never accessed again. The sweep timer and cached values are released when the application closes. Values retain their original types and references, including binary theme icons; the limit counts entries, not bytes.
- **Cache-Control Headers**: HTTP caching directives for browser/CDN caching
- **Request Timeouts**: Configurable timeouts for external service calls with AbortController
- **Metrics Logging**: Request duration and status tracking for monitoring
- **SSE stream lifecycle**: All four SSE-writing handlers write through `SseSink` (`common/utils/sse.ts`), which each controller builds from its `@Res()` with `createSseSink` from `http/index.ts` (Express implementation: `http/express/express-sse-sink.ts`). `sink.write()` reports backpressure and `sink.waitForDrain()` waits it out, instead of ignoring `res.write()`'s return value.
  - `client-channel/subscribe` and `conversations/watch` relay an upstream DIAL Core stream. Each constructs its `AbortController` and registers `sink.onClose(...)` **before** the first `await` of upstream setup, so a browser disconnect during that await aborts the pending upstream call immediately instead of only being observed once it resolves. While relaying, a `sink.write()` that reports `needsDrain` pauses further upstream reads until `'drain'`, the response closing, an upstream error, or `SSE_DRAIN_TIMEOUT_MS` (5000ms) elapses — whichever comes first. If the timeout elapses first, the connection is treated as stalled: the upstream reader is cancelled and the response ends, the same as an explicit disconnect.
  - `conversations/completions` (`streamCompletion`) and `conversations/completions/attach` (`attachToGeneration`) never pause or abort their backend-owned generation for a slow client. After each write, if the response's buffered bytes (`res.writableLength`) exceed `SSE_COMPLETION_MAX_BUFFERED_BYTES` / `SSE_ATTACH_MAX_BUFFERED_BYTES` (1 MiB each), the handler stops writing to that one response while the generation keeps running and attempts terminal persistence — see [generation lifecycle limits](../../docs/observability.md#process-memory-and-outstanding-work).
  - `attachToGeneration` skips the background lookup if the response has already closed. If the client disconnects during the lookup, the handler aborts that subscriber's replay signal and starts neither a DIAL Core replay nor a local registry subscription. The generation continues.
  - `streamCompletion` tracks that response through the four states of `SseResponseState`, because the two non-streaming ones owe opposite cleanup. A `client_closed` response was already destroyed by Node and is never written to, ended, or destroyed again. A `backpressure_detached` one is still open, so the handler owns terminating it: once the generator has returned — and therefore after its terminal save and registry release have run — `sink.release()` calls `res.end()` and destroys the response only if `'finish'`/`'close'` has not arrived within `SSE_RELEASE_TIMEOUT_MS` (15000ms). `attachToGeneration`'s `cleanup()` releases a detached subscriber the same way, without awaiting it. The consuming `for await` always `continue`s and never `break`s: abandoning the generator would trigger its own cleanup and abort the generation's `AbortController`.
  - The bound is what actually reclaims memory, not `res.end()` alone. On a real `http.ServerResponse` whose peer has stopped reading, `end()` sets `writableEnded` but leaves `writableFinished` false and `writableLength` unchanged indefinitely, because `'finish'` only fires once the queue drains. Graceful termination is still tried first: a client that resumes reading receives everything already queued and a clean end of stream rather than an aborted socket.

## Testing

```bash
# Run tests for chat-api only
npm exec nx test chat-api

# Run tests with coverage
npm exec nx test chat-api --coverage

# Lint
npm exec nx lint chat-api

# Build (when bundling or Nest startup is affected)
npm exec nx build chat-api

# After an endpoint contract change
npm run openapi && npm run openapi:check

# After a managed registry entry change (Nx target chat-api:managed-config-schema)
npm run managed-config-schema
```

`npm run managed-config-schema` regenerates the Config Studio schema of the
current managed-config version in `managed-config-schema/` (next to `src/`) and
its `index.json`. It reads only `CONFIG_DEFINITIONS` and the
`app-config/managed-config/` modules, never the environment.
`app-config/tests/managed-config/managed-config-artifact.spec.ts` fails when the
committed files differ from the registry; see
[Managed configuration schema](../../docs/managed-config-schema.md) for the
classification, versioning and upload-verification rules.

Tests are co-located as `*.spec.ts` next to the source — `@nestjs/testing` for
units, `supertest` for e2e. A domain's tests cover the happy path, every thrown
exception, and validation rejections (including path traversal).

A test that depends on an environment variable stubs it with `vi.stubEnv` in a
scoped `describe` whose `afterEach` calls `vi.unstubAllEnvs()`: NestJS
`ConfigService` resolves `process.env` before the config passed to its
constructor, so a developer's shell or local env file otherwise leaks into the
seeded test — `app-config`'s `aiTextRefinementAvailable` cases against
`UTILITY_MODEL` are the reference.

## CORS Configuration

The API is configured to accept requests from the React application. The allowed origin is configured via the `CORS_ORIGIN` environment variable.

Default CORS settings:

- Origin: the value of `AUTH_CALLBACK_BASE_URL` when `CORS_ORIGIN` is not set — set `CORS_ORIGIN` explicitly when the frontend is served from a different origin (e.g. `http://localhost:4207` for local dev with a separately-hosted React app)
- Credentials: `true`
- With `AUTH_SIGN_IN_DISABLED=true`, CORS is off (`origin: false`, `credentials: false`) while `CORS_ORIGIN` has the same origin as `AUTH_CALLBACK_BASE_URL`; see "No-sign-in mode".

`config/cors.ts` overrides that policy for
`/api/v{N}/toolsets/:id/mcp-app-resource` and
`/api/v{N}/toolsets/:id/mcp-app-tool-call`: the delegate sets `origin: false`
and `credentials: false`, so these responses receive no CORS permission headers.
The chat host fetches resources and forwards tool calls through its same-origin
BFF. This does not replace authentication, CSRF validation or sandbox isolation.
The current matchers hardcode `/api`; changing the global prefix requires
reviewing these matchers too.

## Corporate proxy support

Outbound HTTP(S) calls this app makes to the internet — OIDC discovery,
token exchange/refresh, userinfo, revocation, and JWKS requests to identity
providers; the themes service
(`THEMES_CONFIG_URL`); and an externally-reachable DIAL Core — honor the
standard `HTTP_PROXY`, `HTTPS_PROXY`, and `NO_PROXY` environment variables
(lowercase variants are also read). Set them when the deployment can only
reach the internet through a corporate proxy:

```
HTTP_PROXY=http://proxy.example.com:8080
HTTPS_PROXY=http://proxy.example.com:8080
NO_PROXY=localhost,127.0.0.1,.internal
```

When neither `HTTP_PROXY` nor `HTTPS_PROXY` is set, no proxy agent is
installed and requests go out directly, as before. `NO_PROXY` is only
consulted when a proxy variable is set, and excludes matching hosts from
proxying. `src/net/proxy-agent.setup.ts` configures the global fetch dispatcher
and OIDC discovery hook. `ProviderRegistryService` also applies that hook to
each discovered issuer and client instance: `openid-client` v5 does not
inherit the discovery hook for subsequent requests.

## MCP Apps Configuration

The BFF exposes these values through `GET /api/v1/client-config`. They configure
the chat host; the sandbox is a separate deployment on a distinct origin.

| Variable              | Client behavior when unset     | Purpose                                                                                            |
| --------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------- |
| `MCP_APP_SANDBOX_URL` | MCP App opening is unavailable | Base URL of the separately deployed sandbox proxy.                                                 |
| `MCP_APP_THEME`       | Use the active chat theme      | Optional `light` or `dark` override for `hostContext.theme`.                                       |
| `MCP_APP_USER_AGENT`  | Browser `navigator.userAgent`  | Identifier supplied as `hostContext.userAgent`.                                                    |
| `MCP_APP_HOST_NAME`   | `ai-dial-chat`                 | Identifier supplied as `hostInfo.name` during `ui/initialize`; exposed as `config.mcpAppHostName`. |

Unset optional values are represented as `null` in client config; the client
applies the fallbacks above. Configure the sandbox's embedding allowlist using
`MCP_APP_SANDBOX_ALLOWED_HOST_ORIGINS` in that app's environment. See the
[sandbox deployment guide](../mcp-app-sandbox/README.md).

## Static File Serving

The API also serves the built React application. Static files are served from:

```
apps/chat/dist
```

All routes except those prefixed with `/api/*` or `/overlay-sandbox/*` serve
the React application's `index.html`. This enables SPA routing for frontend
routes such as `/catalog` and `/conversations/:id` while API endpoints continue
to be handled by NestJS. Two kinds of request get `404` instead: a missing file
under `/assets/`, and a missing file elsewhere (the last path segment has an
extension, such as `/robots.txt` or `/crossdomain.xml`) when the `Accept` header
does not list `text/html`. A browser navigation always lists it, so a client-side
route that contains a dot still opens the app.

When `OVERLAY_SANDBOX_ENABLED=true`, the API also serves the built overlay
sandbox from:

```
apps/chat-overlay-sandbox/dist
```

The sandbox is mounted at `/overlay-sandbox/`. The main React application's SPA
fallback excludes `/overlay-sandbox/*`, so disabled or missing sandbox routes do
not fall through to the chat UI.

## Docker image (BFF only)

`apps/chat-api/Dockerfile` builds the BFF without any frontend bundle, for
deployments that host the React application (or their own shell) elsewhere.
The Release Workflow publishes it as `epam/ai-dial-chat-bff` and
`ghcr.io/epam/ai-dial-chat-bff` in the same run and with the same tags as
`ai-dial-chat` (`development`, `<version>`, `latest`). Every pull request
builds it without pushing.

```sh
docker build -f apps/chat-api/Dockerfile -t ai-dial-chat-bff .
docker run --rm -p 5000:5000 --env-file apps/chat-api/.env ai-dial-chat-bff
```

The build context is the repository root. Compared with the root `Dockerfile`:

- `apps/chat/dist` and `apps/chat-overlay-sandbox/dist` are not built or copied.
  Non-API routes such as `/` return `404` instead of the SPA, and
  `/overlay-sandbox/*` returns `404` even with `OVERLAY_SANDBOX_ENABLED=true`.
- The environment contract is unchanged: the image reads exactly the
  [variables](#2-environment-configuration) the full image reads, and no
  variable switches static serving off.
- `GET /api/health` `buildId` is the hash of the frontend `index.html` when one
  is bundled. Without it, `buildId` is the hash of the resolved `version`
  (`CHAT_VERSION`, otherwise the stamped root `package.json` version), so it
  changes with every release. If several `development` deployments share one
  version, set `CHAT_VERSION` (for example `<version>-<commit>`) so that open
  tabs still detect each new deployment.

The image keeps the same base image, pinned npm and hardening as the root
image. Keep its `node-base`/`deps` stages in sync with the root `Dockerfile`
and `apps/mcp-app-sandbox/Dockerfile`.

## Logging

The application uses NestJS Logger with contextual logging:

- **Debug**: Development logging (fetch operations, flow tracking)
- **Log**: General information
- **Warn**: Non-critical issues (external service errors)
- **Error**: Critical errors with stack traces

Set `LOG_LEVEL` to control the minimum emitted level independently from
`NODE_ENV`. For example, `LOG_LEVEL=debug` enables debug logs in a production
container without enabling development-only features such as Swagger.

## Observability

See the [Observability guide](../../docs/observability.md) for the current metric contracts,
signal boundaries, troubleshooting, and [Grafana dashboard examples](../../docs/examples/dashboards/).
This README owns the full telemetry environment-variable reference below.

`apps/chat-api` ships OpenTelemetry-based distributed tracing, log export, and Prometheus-
compatible metrics, entirely **off by default**. With no `OTEL_*` environment variable set, the
application behaves byte-identically to a build without OpenTelemetry: no exporters, no
processors, no additional listening port, and no outbound network calls for telemetry.

### Architecture

- **Bootstrap**: `apps/chat-api/src/telemetry/otel-sdk.ts` builds and starts an
  `@opentelemetry/sdk-node` `NodeSDK` instance. It is the only static import of
  `main.ts`, which loads `bootstrap.ts` (`reflect-metadata`, NestJS, `cookie-parser`, `helmet`, and
  the DIAL SDK) with a dynamic `import()` only after the SDK has started, so
  `HttpInstrumentation`/`UndiciInstrumentation` patch Node's `http`/`https`/`undici` modules
  before anything else loads them. A metric view (`buildMetricViews`) drops the
  `http.server.request.duration` histogram that `HttpInstrumentation` always records, so
  `MetricsInterceptor` stays its only source; the instrumentation's spans, `traceparent`
  propagation and `http.client.request.duration` are kept. Requests rejected before Nest
  interceptors run (unmatched routes, guard rejections) are counted by
  `dial.chat.http.response.duration`.
- **Traces**: automatic server spans for inbound HTTP requests and automatic W3C trace-context
  propagation into outbound calls (DIAL Core, `fetch`), with `GET /api/health` and
  `GET /metrics` excluded from span creation. A `traceparent` response header (W3C format) is set
  on every traced response — success or error — and exposed to browser callers via
  `Access-Control-Expose-Headers`. `apps/chat-api/src/common/filters/traceparent-error.filter.ts`
  (a global exception filter registered in `bootstrap.ts`) mirrors that same value onto JSON error
  response bodies as a `traceparent` property, so a client can correlate a failure with server
  traces/logs without reading response headers; it never alters `statusCode`/`message`/`error`,
  and adds nothing when no valid trace is active or the response isn't a fresh JSON error body
  (streaming/file/redirect responses, or one whose headers were already sent).
  An internal request timing span additionally carries total, Core-active, Analytics-active and
  outside-upstream durations for [individual slow-request investigation](../../docs/observability.md#investigate-slow-requests-over-a-day).
- **Logs**: `apps/chat-api/src/telemetry/nestjs-otel-logger.ts`'s `NestOtelLogger` subclasses the
  standard NestJS `ConsoleLogger`. Console output and `LOG_LEVEL` gating are unchanged; when
  enabled, the same call is additionally exported through the OpenTelemetry Logs API with a
  mapped severity and, when a trace is active, correlated `trace_id`/`span_id`.
  Every argument reaches `ConsoleLogger` unchanged; the exported record takes its `logger.name`
  only from a trailing string context. An `Error` argument, or a stack string passed to `error`,
  becomes `exception.type`, `exception.message` and `exception.stacktrace` in one shape (the type
  and message of the error itself, up to 4096 characters, line breaks kept), with JWTs and
  `Bearer` credentials redacted; no other property of the error, and no other argument such as a
  plain object, is exported.
  Application code never passes an error object or an upstream error body to the logger at all:
  a failure line is one string ending in a summary from `src/common/utils/log-safe.ts`
  (`describeErrorForLog`, `describeUpstreamErrorBodyForLog`, `describeUpstreamFailureForLog`),
  which reads only name, message, code, type, status and the code and message of an error's
  `cause` (the reason of undici's `fetch failed`), redacts JWTs and `Bearer` credentials and caps
  the length. A stack is passed only as `redactStackForLog(err)`, and an `error`-level line that
  describes a caught value with `describeErrorForLog` passes one. A `no-restricted-syntax` guard in `eslint.config.mjs` rejects a logger call
  that reads `.message`/`.stack`, logs `String(err)` or an interpolated error, or passes anything
  else after the message.
  As a backstop, the bridge sets `ConsoleLogger`'s `redact` option to `LOG_REDACT_KEYS`
  (`authorization`, `cookie`, `set-cookie`, `api-key`, access/refresh/ID tokens, `client_secret`,
  `password`, `jwt`, the session keys `at`/`rt`/`it`/`csrf`, the PKCE `codeVerifier`/`code_verifier`
  and their variants): wherever such a property occurs in an object, error, error `cause` or
  `Headers` the console prints, it is printed as `[REDACTED]`, without mutating the logged value.
  The redactor sees only property keys, so it does not mask string messages and stacks, the
  headers of a fetch `Request` or `Response` (held in internal slots), or values in positional
  arrays such as `IncomingMessage.rawHeaders`; the rule above still applies to all of them.
  OpenTelemetry SDK-internal diagnostics are never routed back through this bridge.
- **Metrics**: `MetricsInterceptor` records handler observations on
  `http.server.request.duration`, attributed by method, matched route template, and status.
  It runs after guards and does not represent every incoming request or the full downstream
  response lifetime. Separate HTTP lifecycle instruments record observed arrivals, in-flight
  requests, and terminal transport outcomes. Generation instruments cover upstream relay
  outcomes and timing. Auth instruments cover login redirects issued, OIDC callback processing,
  real refresh-token exchanges and the callers that coalesced onto them, `SessionGuard`
  authorization decisions with bounded rejection reasons, and logout results — none of them is
  an active-session count, since the BFF holds no session state. Runtime gauges report the
  serving Node.js process's memory, outstanding SSE operations, and generation registry size.
  Request timing middleware records total duration and, separately, the union of overlapping
  Core calls and the union of overlapping DIAL Analytics (ADAS) calls, including body transfer,
  with the time outside both reported as `chat` (not CPU time).
  See [request timing attribution](../../docs/observability.md#request-timing-attribution).
  See the
  [metric contracts](../../docs/observability.md#metric-contracts) and
  [Runtime memory diagnostics](#runtime-memory-diagnostics).
- **Prometheus endpoint**: when the `prometheus` metrics exporter is selected, a dedicated,
  unauthenticated HTTP listener starts (default `127.0.0.1:9464`, path `/metrics`), entirely
  independent of the main application port — no new business-API route, no interaction with
  `helmet`/CORS. The listener defaults to loopback-only since it has no
  authentication of its own; a scrape agent running in the same pod/container (e.g. a sidecar)
  reaches it via `localhost`, not the pod's external IP. Set `OTEL_EXPORTER_PROMETHEUS_HOST=0.0.0.0`
  only when the scraper genuinely runs outside the container's network namespace, and rely on a
  firewall/NetworkPolicy to keep the port from being reachable externally.
- **Shutdown**: `bootstrap.ts` calls `app.enableShutdownHooks()`; `TelemetryShutdownService` (a Nest
  `OnApplicationShutdown` provider) flushes and shuts down all telemetry processors, bounded by
  an internal timeout (default 5s) so a hung exporter or unreachable collector can never block
  container termination. Runtime metric collection callbacks are removed on shutdown.
- **Failure mode**: an unreachable OTLP collector never crashes the process, blocks a response,
  or fails a request — it surfaces only as exporter-level warning logs from the OpenTelemetry
  SDK's own retry/backoff logic.

### Environment variables

All variables below are standard OpenTelemetry names, consumed either by this application's own
telemetry bootstrap or directly by the underlying `@opentelemetry/*` SDK/exporter packages. They
are **not** declared on `EnvironmentVariables` (`config/environment.config.ts`) — that class-
validator schema only covers application-owned configuration; these are read in
`telemetry/otel-config.ts`/`telemetry/otel-sdk.ts`, which run before Nest's `ConfigModule` exists.

| Variable                                                                                    | Consumed by                                          | Default (when SDK enabled) | Notes                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `OTEL_SDK_DISABLED`                                                                         | our bootstrap                                        | `true`                     | Set to `false` (or any of `false`/`0`/`no`) to enable telemetry. Unset or `true` = fully off.                                                                                              |
| `OTEL_SERVICE_NAME`                                                                         | our bootstrap                                        | `package.json` name        | Falls back to `package.json`'s `name`, then the literal `chat-api`.                                                                                                                        |
| `OTEL_RESOURCE_ATTRIBUTES`                                                                  | `NodeSDK`'s built-in env resource detector, natively | unset                      | e.g. `deployment.environment=staging`. Passes through untouched alongside our `service.name`/`service.version`.                                                                            |
| `OTEL_TRACES_EXPORTER`                                                                      | our bootstrap                                        | `otlp`                     | `otlp` \| `none`.                                                                                                                                                                          |
| `OTEL_METRICS_EXPORTER`                                                                     | our bootstrap                                        | `prometheus`               | Comma-separated subset of `otlp`, `prometheus`, `none` (e.g. `otlp,prometheus` runs both). Deliberate deviation from the OTel spec's `otlp` default.                                       |
| `OTEL_LOGS_EXPORTER`                                                                        | our bootstrap                                        | `otlp`                     | `otlp` \| `none`.                                                                                                                                                                          |
| `OTEL_EXPORTER_OTLP_ENDPOINT`                                                               | `@opentelemetry/exporter-*-otlp-http`, natively      | `http://localhost:4318`    | Collector endpoint for all signals unless overridden per-signal below.                                                                                                                     |
| `OTEL_EXPORTER_OTLP_{TRACES,METRICS,LOGS}_ENDPOINT`                                         | same exporter packages, natively                     | unset                      | Per-signal override of the endpoint above.                                                                                                                                                 |
| `OTEL_EXPORTER_OTLP_HEADERS`                                                                | same exporter packages, natively                     | unset                      | May carry collector auth secrets — never logged by application code.                                                                                                                       |
| `OTEL_EXPORTER_PROMETHEUS_HOST`                                                             | our bootstrap, passed to `PrometheusExporter`        | `127.0.0.1`                | Not auto-read by the exporter package itself. Loopback-only by default since the endpoint has no auth; override to `0.0.0.0` only for a scraper outside the container's network namespace. |
| `OTEL_EXPORTER_PROMETHEUS_PORT`                                                             | our bootstrap, passed to `PrometheusExporter`        | `9464`                     | Same as above.                                                                                                                                                                             |
| `OTEL_BSP_*` / `OTEL_BLRP_*` / `OTEL_METRIC_EXPORT_INTERVAL` / `OTEL_METRIC_EXPORT_TIMEOUT` | batch processors / periodic reader, natively         | SDK defaults               | Standard batching/interval tuning, read natively by the underlying SDK classes.                                                                                                            |
| `OTEL_TRACES_SAMPLER` / `OTEL_TRACES_SAMPLER_ARG`                                           | `NodeSDK`, natively                                  | `parentbased_always_on`    | We do not override the sampler in code.                                                                                                                                                    |

**Not supported**: `OTEL_EXPORTER_OTLP_PROTOCOL` (and per-signal variants) is not read — the
protocol is fixed to `http/json` by the selected `*-otlp-http` exporter packages
(`Content-Type: application/json`).

### Runtime memory diagnostics

To collect memory and active-operation metrics without enabling trace or log export, set these
existing environment variables on the backend process and restart it:

```dotenv
OTEL_SDK_DISABLED=false
OTEL_METRICS_EXPORTER=prometheus
OTEL_TRACES_EXPORTER=none
OTEL_LOGS_EXPORTER=none
```

Scrape the existing `http://127.0.0.1:9464/metrics` listener from the pod's network namespace.
For a Prometheus scraper outside the pod, also set `OTEL_EXPORTER_PROMETHEUS_HOST=0.0.0.0`,
configure its scrape target for port `9464`, path `/metrics`, and restrict access with the
deployment's NetworkPolicy. This unauthenticated listener remains separate from the application
port. Metrics can also be sent through the existing `otlp` exporter configuration.

| OpenTelemetry instrument                                         | Prometheus series                                  | Meaning                                                                                                                                                                       |
| ---------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dial.chat.process.memory` (unit `B`)                            | `dial_chat_process_memory`                         | Bytes from one `process.memoryUsage()` call in the Node.js process serving Nest requests, once per metric collection. Each memory `kind` is a separate series.                |
| `dial.chat.sse.active`                                           | `dial_chat_sse_active`                             | Outstanding SSE operations for each `kind`, including setup and cleanup as described below.                                                                                   |
| `dial.chat.generations.active`                                   | `dial_chat_generations_active`                     | Process-local retained generation entries by `state`: `active`, `cancel_requested`, `finalizing`, `settling`. Every state is emitted, including zero.                         |
| `dial.chat.completion.response.terminations` (unit `{response}`) | `dial_chat_completion_response_terminations_total` | Originating completion-response finalization by bounded `reason`; ordinary pre-stream rejections are excluded, but an observed close during failing preflight can contribute. |

Memory `kind` values are `rss`, `heap_used`, `heap_total`, `external`, and `array_buffers`,
corresponding to Node.js's `rss`, `heapUsed`, `heapTotal`, `external`, and `arrayBuffers` fields.
`heap_used` measures used JavaScript heap; `heap_total` measures allocated
JavaScript heap; `external` includes native memory associated with JavaScript objects;
`array_buffers` includes `ArrayBuffer`/`SharedArrayBuffer` allocations and Node.js `Buffer`
storage. **`array_buffers` is already included in `external`**. RSS describes resident memory
for the whole process, and these series overlap: do not sum them into a total. A pod memory
panel may also include other containers or memory outside this process.

`client_channel` and `conversation_watch` start counting before the asynchronous subscribe/watch
setup and stop when the handler settles. If the client has already disconnected but upstream
work has not finished, the operation remains counted. `generation_attach` counts the attached
subscription until its cleanup runs, even after its handler returns. These counts are not a
count of open browser connections. Ordinary completion-response delivery is not part of the
SSE gauge; registered generations have their own gauge. On application shutdown, entries whose
terminal cleanup has not already run emit a stopped event for existing attachments. The late-attach
limitation after finalization timeout is described below.

The completion-termination counter's only label is `reason`, a fixed four-value set:
`completed` (ended by the handler once the generator finished), `client_closed` (the browser
disconnected, so the response was left untouched), `backpressure_ended` (detached after a
buffer threshold or write failure, then released without the helper's forced-destroy outcome),
and `backpressure_destroyed` (the release helper took its forced-destroy fallback).
An already-terminal response or a close during release can contribute to `backpressure_ended`;
that reason does not prove a successful flush. Ordinary pre-stream rejections are not counted,
but `client_closed` can be recorded if a disconnect was observed during a failing preflight.
A non-trivial `backpressure_destroyed`
rate shows that forced release is being used; investigate slow or stalled clients and the
transport before changing the bound. That rate alone does not establish a leak or an
incorrect timeout. Recording and detached-response release happen in controller finalization,
after generation and its terminal persistence attempt; the release bound does not limit
generation or persistence duration. These reasons do not establish successful persistence.
Completion delivery still does not contribute to `dial_chat_sse_active`, whose `kind` values
remain `client_channel`, `conversation_watch`, and `generation_attach`. There is deliberately
no gauge of open completion responses — `dial_chat_http_requests_active` already counts one for
as long as it stays unfinished — and no aggregate of their buffered `writableLength`, which
would require instrumentation to retain live response objects.

The generation gauge reports retained entries by lifecycle `state`. Cancellation moves an entry
to `cancel_requested`; entering the terminal-save attempt moves it to `finalizing`; exceeding
`GENERATION_FINALIZE_TIMEOUT_MS` moves it to `settling` without dropping its gauge count or
registry key. Only key release removes the contribution. Stale and maximum-duration handling
request cancellation rather than evicting or replacing entries. Finalization timeout releases
existing subscribers and timers, not the pending write, assembled snapshot, or worker. Shutdown
releases local keys without proving that pending writes succeeded.

These controls apply within one process; they provide no cross-pod lock or storage-side fencing.
A retained `settling` entry can still accept a late attachment after its terminal notification,
so that new subscription is not bounded by the already-fired timer. See the
[published lifecycle limits](../../docs/observability.md#process-memory-and-outstanding-work).
Neither operation gauge includes user, conversation, or deployment identifiers, and a falling
generation count is not proof of successful persistence.

Runtime collection callbacks are registered after SDK startup only when a metrics exporter is
enabled, and removed on shutdown. They sample during exporter collection rather than starting
another sampling timer. Disabling the SDK or setting `OTEL_METRICS_EXPORTER=none` disables these
runtime observations. These metrics help correlate retained memory with active work; adding
them does not itself fix memory leaks.

For Grafana, the following PromQL keeps each pod and memory kind separate. These examples
assume the Prometheus scrape configuration adds a `pod` label and the dashboard has a `$pod`
variable; the application does not add Kubernetes labels. Add your deployment's `job`,
`namespace`, or `cluster` selectors as needed.

```promql
dial_chat_process_memory{pod=~"$pod"}
```

Use the panel's bytes unit and legend `{{pod}} {{kind}}`. Compare it with two count panels:

```promql
dial_chat_sse_active{pod=~"$pod"}
```

```promql
dial_chat_generations_active{pod=~"$pod"}
```

Use legends `{{pod}} {{kind}}` and `{{pod}} {{state}}`, respectively. Growing `heap_used` with stable
operation counts directs investigation toward retained JavaScript objects; growing `external`
or `array_buffers` directs it toward buffers. A rising RSS alone cannot establish a JavaScript
heap leak.

### HTTP transport lifecycle metrics

The main HTTP server has a request listener for observed arrivals, in-flight requests, and
terminal response duration. A shared settlement guard records the first observed terminal event
and releases that request's active contribution. Route, transport kind, outcome, and the status
code (only if headers were sent) are recorded at settlement. These signals coexist with the
Nest handler histogram; transport completion does not establish generation or persistence success.

The listener is registered with `server.on('request', ...)` after Nest has created the HTTP
server. Its start time therefore does **not** guarantee coverage before all synchronous adapter
middleware or routing work. The exact raw URLs `/api/health` and `/metrics` are excluded; query
strings and custom prefixes are not normalized by this listener's exclusion check.

See [HTTP transport lifecycle](../../docs/observability.md#http-transport-lifecycle) for the
instrument names, attributes, outcomes, streaming-route classification, fixed histogram buckets,
and timing limitations. The [Overview / HTTP dashboard](../../docs/examples/dashboards/00-bff-overview-http.json)
uses these instruments and keeps ordinary-response latency separate from streaming duration.

The dashboard's `up` panel requires an explicit Prometheus scrape job and reports target scrape
health. Kubernetes readiness, ingress traffic, and synthetic availability require external
platform telemetry. Optional Tempo links search the configured service over the dashboard's time
range; they do not filter by route or identify an exact request. See
[Import the dashboard examples](../../docs/observability.md#import-the-dashboard-examples).

### Local verification

Run a collector (e.g. the [OpenTelemetry Collector](https://github.com/open-telemetry/opentelemetry-collector) with a `debug` exporter) and point the app at it:

```bash
docker run --rm -p 4318:4318 -v "$PWD/otel-collector-config.yaml":/etc/otelcol/config.yaml \
  otel/opentelemetry-collector:latest
```

```bash
OTEL_SDK_DISABLED=false \
OTEL_TRACES_EXPORTER=otlp \
OTEL_LOGS_EXPORTER=otlp \
OTEL_METRICS_EXPORTER=otlp,prometheus \
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 \
npx nx serve chat-api
```

Scrape the Prometheus endpoint directly:

```bash
curl http://localhost:9464/metrics
```

**Production smoke test** (build the real bundle, run it standalone with no live collector, using
only the local Prometheus listener):

```bash
npm exec nx build chat-api

PORT=5000 \
NODE_ENV=production \
DIAL_CORE_URL=http://localhost:9999 \
AUTH_SESSION_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))") \
AUTH_CALLBACK_BASE_URL=http://localhost:5000 \
OTEL_SDK_DISABLED=false \
OTEL_TRACES_EXPORTER=none \
OTEL_LOGS_EXPORTER=none \
OTEL_METRICS_EXPORTER=prometheus \
node apps/chat-api/dist/main.js &

curl http://localhost:5000/api/health          # expect 200
curl -i http://localhost:9464/metrics          # expect 200, content-type: text/plain

kill -TERM %1                                  # should exit cleanly within a few seconds
```

## Troubleshooting

### Application won't start

- **Check environment variables**: Ensure all required variables are set
- **Validation errors**: The application validates environment variables at startup and will fail with clear error messages if configuration is invalid
- **Self-signed certificate error**: Mount the private CA bundle and configure
  `NODE_EXTRA_CA_CERTS` as described in
  [Trusting a private certificate authority](#trusting-a-private-certificate-authority)

### Theme endpoints returning errors

- **404 Not Found**: Theme configuration or icon doesn't exist on the external service
- **503 Service Unavailable**: Theme service is down or request timed out
- **502 Bad Gateway**: Theme service returned an error response

Check the logs for detailed error messages including the external service URL and response status.

### Timeout errors

Adjust the `THEMES_SERVICE_TIMEOUT_MS` environment variable if the external theme service is slow to respond.

### Login does nothing / no providers offered

`GET /api/v1/auth/providers` returns an empty list when no provider's
`CLIENT_ID` variable is set. A provider whose `CLIENT_ID` is set but is missing
another required field fails the boot with an error naming that variable.

### `503` from a feature endpoint

Feature-gated domains fail fast rather than silently degrading. Scheduled tasks
need `SCHEDULER_APP_ID` (and `SCHEDULER_SERVICE_ID` for create/update); check
the relevant variables in the table above.

### `openapi:check` fails in CI

The committed client in `libs/chat-api-client` drifted from the current spec.
Run `npm run openapi`, then build and lint `chat-api-client`, and commit the
regenerated output — never hand-edit generated files.

## Related Documentation

- [Architecture](../../docs/architecture.md)
- [Authentication (BFF, encrypted cookie)](../../docs/auth/auth-bff-encrypted-cookie.md)
- [Auth Diagrams](../../docs/auth/auth-diagrams/README.md)
- [Testing the Auth Implementation](../../docs/auth/testing-current-auth-implementation.md)
- [Legacy Chat Migration Guide](../../docs/legacy-chat-migration-guide.md) — what happens to a legacy deployment's variables
- [Theme Customization](../../docs/theme-customization.md)
- [Responses API Integration](../../docs/responses-api-integration.md)
- [Managed configuration schema](../../docs/managed-config-schema.md) — the Config Studio contract generated from the config registry
- [Managed configuration onboarding](../../docs/managed-config-onboarding.md) — connecting a deployment: DIAL Admin instance, reader key, upload, values, checks
- [NestJS best practices for this app](../../.claude/rules/nestjs-best-practices.md)
- [NestJS Documentation](https://docs.nestjs.com/)
- [AI DIAL SDK](https://github.com/epam/ai-dial-sdk)
- [Swagger/OpenAPI](https://swagger.io/specification/)
- [OpenTelemetry JS](https://opentelemetry.io/docs/languages/js/)

### Text refinement

Uses the existing `UTILITY_MODEL` deployment with caller credentials and disconnect cancellation. The timeout is 30 seconds except for project instructions. No separate refinement model variable is required.

`POST /api/v1/text-refinement` accepts only `{ purpose, text }` and returns `{ text }` with HTTP 200 and `Cache-Control: no-store`. It uses authentication and cookie-session CSRF protection; scheduled-task purposes also require the existing scheduled-tasks feature decision. There is no persistence, caching, service credential fallback, or draft-body logging.

For `project-instructions`, input and output use `PROJECT_INSTRUCTIONS_MAX_LENGTH`. At 80% of this limit or more, the model is asked to shorten the draft. If the rewrite exceeds the limit or ends with `finish_reason: length`, the service requests one more complete rewrite from the original draft, targeting 90% of the configured limit. If the model returned a shorter, nonblank partial rewrite before hitting its token limit, the retry targets 90% of that rewrite?s length in Unicode code points. The model's output token limit may prevent a complete rewrite. Both calls share a 120-second deadline and use the caller's budget. Other purposes and upstream errors are never retried.

Supports `skill-description` (4000 Unicode code points for input and output), `skill-instructions` (32000), `scheduled-task-description` (500), and `scheduled-task-instructions` (32000). Default server-owned prompts instruct the model to preserve language, intent, constraints, code, and placeholders; operators can replace them using the [built-in prompt overrides](#built-in-prompt-overrides). Input and output whitespace is preserved. Blank, oversized, malformed, or incomplete results are rejected rather than truncated.

Errors: 400 invalid input; 401 authentication; 403 CSRF/feature/model permission; 413 global body-size limit; 429 upstream quota; 502 upstream failure or unusable output; 503 model absent, network failure, or deadline exceeded. Generated method: `TextRefinementApi.refineText`.
