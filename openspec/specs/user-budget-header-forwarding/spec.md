# user-budget-header-forwarding Specification

## Purpose

Makes the package a user picked actually pay: the browser carries the pick to the BFF, and the BFF sends it to
DIAL Core as `X-DIAL-BUDGET` on every call that DIAL Core checks for a budget.

## Requirements

### Requirement: Browser attaches the pick to its BFF requests

While the app holds a non-null `selectedBudget`, every request the browser sends to the BFF SHALL carry the
request header `X-DIAL-BUDGET: <selectedBudget>`, with the exact `budget` value from `GET /api/v1/user/budgets`.
This covers:

- requests through the generated client;
- the completion streams built by `createChatStreamApi` in `libs/chat-hooks/src/conversation/create-chat-stream-api.ts`,
  for ordinary and project conversations;
- the legacy helpers of `apps/chat/src/server-api/base.ts`.

With `selectedBudget` `null` the header SHALL be absent. A completion stream SHALL read the value when the request
starts, so a pick changed during a stream applies from the next request. Libraries SHALL receive the value through
a getter parameter, never by reading app state themselves.

#### Scenario: Pick present

- **WHEN** `selectedBudget` is `PRJ/team-a` and the user sends a message
- **THEN** `POST /api/v1/conversations/completions` carries `X-DIAL-BUDGET: PRJ/team-a`

#### Scenario: No pick

- **WHEN** `selectedBudget` is `null`
- **THEN** no BFF request carries `X-DIAL-BUDGET`

### Requirement: BFF validates the incoming budget header

On every route listed in "Budget forwarded to DIAL Core", the BFF SHALL accept an optional `X-DIAL-BUDGET` request
header, declared in OpenAPI with `@ApiHeader({ required: false })`. When present, its value SHALL be one string of
at most 256 characters matching `^[A-Za-z0-9._:@\[\]()-]+/[A-Za-z0-9._:@\[\]()-]+$`: two path elements under
DIAL Core's entity-name rule, with no `%`. Any other value, or the header repeated, SHALL be refused with
`400 Bad Request` (message `X-DIAL-BUDGET header is invalid`) before any DIAL Core call. The value SHALL be
forwarded unchanged; it needs no percent-encoding because the pattern is ASCII.

Generated-client impact: no new operation. The affected operations gain an optional header parameter. Frontend
callers keep their normal methods, and the header is attached centrally rather than per call. `npm run openapi`
and `npm run openapi:check` run in the same change.

#### Scenario: Malformed value

- **WHEN** a completion request carries `X-DIAL-BUDGET: TKT-1`, `X-DIAL-BUDGET: a/b/c`, or a value containing `%` or a space
- **THEN** the BFF answers `400` and makes no DIAL Core call

#### Scenario: Valid value

- **WHEN** a completion request carries `X-DIAL-BUDGET: IMF/key:imf-app`
- **THEN** the BFF accepts it and forwards it unchanged

### Requirement: Budget forwarded to DIAL Core

When the incoming request carried a valid `X-DIAL-BUDGET`, the BFF SHALL send `X-DIAL-BUDGET` with the same value
on each DIAL Core call made with the user's access token for that request on these paths:

| BFF route | DIAL Core call |
| --- | --- |
| `POST /api/v1/conversations/completions` | Chat Completions or Responses, including background generation start |
| `POST /api/v1/projects/:id/conversations/completions` | Chat Completions or Responses for a project conversation |
| `POST /api/v1/chat/completions` | Chat Completions proxy |
| `POST /api/v1/transcription` | Chat Completions to the ASR model |
| `POST /api/v1/text-refinement` | Chat Completions to the utility model |
| `POST /api/v1/conversations/generate-title` and the project variant | Chat Completions to the naming model |
| `POST /api/v1/toolsets/:toolsetName/mcp-app-tool-call`, `GET /api/v1/toolsets/mcp-apps/tools` and `GET /api/v1/toolsets/mcp-apps/tool-names` (`apps/chat-api/src/toolsets/mcp-app.controller.ts`) | every MCP proxy call for the request (`initialize`, `tools/list`, `tools/call`) |
| `POST /api/v1/scheduled-tasks` and `PUT /api/v1/scheduled-tasks/:scheduleId` | none: the Scheduler route call carries no header; the value is stored as a snapshot in the schedule's `properties.extra_headers` (capability `scheduled-tasks-api`) |

Calls that DIAL Core does not check for a budget SHALL NOT carry it. These include:

- attach, stop, replay, cancel and delete of a background response;
- rate;
- the MCP App resource read (`GET :toolsetName/mcp-app-resource`, served by Core's MCP resource route), whose
  cache key is not per user;
- resource, file, publication and catalog reads.

The automatic rename after the first reply runs without a browser request and with `DIAL_API_KEY`. It SHALL
stay unchanged and send no budget header: DIAL Core ignores the header for an unbound key, and refuses a foreign
one with 400 `budget_mismatch` for a key bound to a budget. Without an incoming header, no DIAL Core call
SHALL carry `X-DIAL-BUDGET`. The value SHALL NOT be logged beyond the existing request logging, and no metric or
telemetry is added.

#### Scenario: Chat completion forwards the pick

- **WHEN** `POST /api/v1/conversations/completions` carries `X-DIAL-BUDGET: PRJ/team-a` and the model uses Chat Completions
- **THEN** the DIAL Core chat-completions request carries `X-DIAL-BUDGET: PRJ/team-a` beside `X-CONVERSATION-ID`

#### Scenario: Responses background generation forwards the pick

- **WHEN** the same request starts a background Responses generation
- **THEN** the DIAL Core `responses` create call carries the header, and the later attach or stop calls do not

#### Scenario: Helper calls forward the pick

- **WHEN** `/api/v1/text-refinement`, `/api/v1/transcription` or `generate-title` carries the header
- **THEN** its DIAL Core call carries it

#### Scenario: MCP tool call forwards the pick

- **WHEN** an MCP App tool call request carries the header
- **THEN** every MCP proxy call the BFF makes for it carries the header

#### Scenario: No incoming header

- **WHEN** a completion request carries no `X-DIAL-BUDGET`
- **THEN** no DIAL Core call for it carries `X-DIAL-BUDGET`

#### Scenario: Background rename is unchanged

- **WHEN** a conversation is renamed automatically after its first reply
- **THEN** the naming call carries no `X-DIAL-BUDGET`
