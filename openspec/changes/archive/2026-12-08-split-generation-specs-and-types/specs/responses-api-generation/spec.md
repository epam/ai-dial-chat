## ADDED Requirements

### Requirement: Responses adapter specs are organized per concern

The `ResponsesAdapter` cases SHALL live in per-concern spec files in `apps/chat-api/src/conversations/generation/tests/`, with shared helpers in `apps/chat-api/src/conversations/generation/tests/responses-adapter.fixtures.ts`:

| File | Describe blocks |
| --- | --- |
| `responses.adapter.request.spec.ts` | `ResponsesAdapter` › `buildRequest`, `project id header` |
| `responses.adapter.input-items.spec.ts` | `ResponsesAdapter` › `buildInputItem — exercised via buildRequest` |
| `responses.adapter.relay.spec.ts` | `generation.types — Responses terminal-state types`, `ResponsesAdapter` › `stream pass-through`, `relay` |

Nested blocks SHALL stay inside `describe('ResponsesAdapter', …)`, so full test names are unchanged. Every function the fixtures module exports SHALL declare its return type. Splitting SHALL NOT drop, rename or weaken a case.

#### Scenario: Adapter spec names are unchanged by the split

- **WHEN** the sorted full test names of the three files are compared with those of the former `responses.adapter.spec.ts`
- **THEN** both lists are identical, and each file passes when run alone
