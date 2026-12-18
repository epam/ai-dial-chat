# Spec Delta

## MODIFIED Requirements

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

`POST /api/v1/scheduled-tasks` and `PUT /api/v1/scheduled-tasks/:scheduleId` are not in this table: they ignore an incoming `X-DIAL-BUDGET` header (no validation, no forwarding) and take the task's budget from the request body (capability `scheduled-tasks-api`, "Scheduled task budget is a body field resolved by the BFF"). The Scheduler route call carries no `X-DIAL-BUDGET`.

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

#### Scenario: Scheduled task routes ignore the header

- **WHEN** `POST /api/v1/scheduled-tasks` carries `X-DIAL-BUDGET: PRJ/team-a` and its body has `"budget": "ORG/personal"`
- **THEN** the schedule stores `ORG/personal`, and no DIAL Core or Scheduler call for the request carries `X-DIAL-BUDGET`
