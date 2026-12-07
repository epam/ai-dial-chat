# Spec Delta

## ADDED Requirements

### Requirement: An approver's conversation unpublish is approved in the same call

`POST /api/v1/conversations/unpublish` SHALL apply the same approval step as the catalog endpoint (`catalog-unpublish-api`, "An approver's unpublish is approved in the same call"): the same approver rule, including the `features.orgUnitsEnabled` gate on its org-unit half, decided for the request's `folderPath`; the same `approvePublication` call with the new publication's url; and the same fallback to a `PENDING` request when approval fails or throws, logged as a warning without a token or body. A failed approval SHALL NOT fail the unpublish. A publication that `createPublication` already returned as `APPROVED` is `removed` without an approval call. When `createPublication` returns no parseable body, the outcome SHALL be `requested` without a read, because a published conversation is not a resource type the existence check can read.

The step SHALL share its implementation with the catalog endpoint, so the two endpoints cannot disagree on who may approve. The controller SHALL pass the whole session user to the service, because the rule needs the caller's roles, `sub` and flag context; the request shape does not change.

`UnpublishConversationResultDto` SHALL gain the required `outcome` field typed by the same `UnpublishOutcome` enum (`requested` / `removed`). Its other fields are unchanged.

Response (200), approver:
```json
{
  "path": "conversations/bucket-123/my-conversation-abc",
  "folderPath": "Organization/Shared chats",
  "requestedAt": "2026-12-04T10:00:00.000Z",
  "requestedBy": "Admin User",
  "outcome": "removed"
}
```

Generated-client impact: `unpublishConversation` keeps its operationId, request DTO and normal frontend wrapper (`apps/chat/src/server-api/conversation-publish.api.ts`); `UnpublishConversationResultDto` gains `outcome`.

The attachment files the request already removes (`conversation-unpublish-api`, "Unpublish request also removes the published attachment files") are part of the same publication and are removed by the same approval.

#### Scenario: Administrator removes their published conversation

- **GIVEN** the caller is an administrator
- **WHEN** they unpublish their conversation from `Organization/Shared chats`
- **THEN** `approvePublication` is called with the new publication's url and the response carries `outcome: "removed"`

#### Scenario: A non-approver still files a request

- **GIVEN** the caller has no approval rights for the folder
- **WHEN** they unpublish their conversation
- **THEN** `approvePublication` is not called and the response carries `outcome: "requested"`

#### Scenario: Core refuses the approval

- **WHEN** `approvePublication` answers 403 for a caller the chat counts as an administrator
- **THEN** the endpoint answers 200 with `outcome: "requested"` and logs a warning
