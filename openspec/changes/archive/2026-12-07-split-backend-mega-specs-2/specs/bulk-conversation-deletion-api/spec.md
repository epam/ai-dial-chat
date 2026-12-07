## MODIFIED Requirements

### Requirement: ConversationLifecycleService unit tests cover deletion logic

Unit tests in `apps/chat-api/src/conversations/lifecycle/tests/conversation-lifecycle.delete.spec.ts` SHALL cover the service deletion methods:

- `deleteConversations`: deduplication; ownership rejection (FORBIDDEN); DIAL Core 404 → alreadyAbsent; DIAL Core success → deleted; DIAL Core 5xx → UPSTREAM_ERROR in failed; mixed outcomes; fire-and-forget pin cleanup called for deleted IDs only
- `deleteAllConversations`: empty bucket returns zero counts immediately; non-empty bucket delegates to `deleteConversations` with the listed ids; metadata listing error throws BadGatewayException

#### Scenario: Service deduplicates before counting

- **GIVEN** `deleteConversations` is called with `["conversations/b/id-1", "conversations/b/id-1"]`
- **WHEN** DIAL Core deletes `id-1` successfully
- **THEN** `requested` is 1, `deleted` is 1

#### Scenario: Ownership validation rejects wrong-bucket IDs without DIAL Core call

- **GIVEN** the session bucket is `"b"` and the ID is `"conversations/other/id-1"`
- **WHEN** `deleteConversations` is called
- **THEN** `client.deleteConversation` is never called and `failed` contains `{ code: "FORBIDDEN" }`

#### Scenario: 404 from DIAL Core maps to alreadyAbsent

- **GIVEN** DIAL Core returns `{ error: { status: 404 } }` for `"conversations/b/id-1"`
- **WHEN** `deleteConversations` is called
- **THEN** `alreadyAbsent` is 1 and `failed` is empty

#### Scenario: Empty bucket in deleteAllConversations bypasses deletion

- **GIVEN** `client.getConversationMetadata` returns `{ items: [] }`
- **WHEN** `deleteAllConversations` is called
- **THEN** `client.deleteConversation` is never called and the result is `{ requested: 0, deleted: 0, alreadyAbsent: 0, failed: [] }`

#### Scenario: Metadata error in deleteAllConversations throws BadGatewayException

- **GIVEN** `client.getConversationMetadata` throws a network error
- **WHEN** `deleteAllConversations` is called
- **THEN** a `BadGatewayException` (or `ServiceUnavailableException` for timeout) is thrown, not a partial result

#### Scenario: Pin cleanup is not called for failed deletions

- **GIVEN** DIAL Core returns 5xx for `"conversations/b/id-1"`
- **WHEN** `deleteConversations` is called
- **THEN** `userConfigService.updatePin` is NOT called for that ID
