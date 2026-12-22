## MODIFIED Requirements

### Requirement: Conversation domain service ownership map
The conversation domain SHALL be decomposed into four focused injectable services plus a facade, each owning a disjoint set of responsibilities, so that no single service mixes persistence, listing, lifecycle mutation, and SSE streaming concerns.

- `ConversationPersistenceService` SHALL own DIAL Core get/save primitives and display-name preservation, and SHALL implement the existing `ConversationPersistencePort` interface.
- `ConversationListingService` SHALL own list retrieval, metadata computation, and display-name enrichment for list items.
- `ConversationLifecycleService` SHALL own create, delete, rename, duplicate, pin, and bulk-delete (`deleteConversations`, `deleteAllConversations`) mutations.
- `ConversationStreamingService` SHALL own model completion streaming (`streamCompletion`, an async generator that calls an `onReadyToStream` callback before it yields), conversation watch, background-generation attach resolution and stop (`resolveBackgroundAttach`, `stopBackgroundGeneration`), and `saveClientConversation`, and SHALL NOT depend on `express.Response` or any other HTTP-transport type.
- `ConversationService` SHALL act as a facade that delegates every public method to exactly one service, and SHALL NOT contain business logic beyond delegation. Pure 1:1 delegates to the four services above are bound property references; the two remaining methods each carry one line of glue and delegate to an already-independent service: `generateTitle` qualifies the path and calls `ConversationNamingService.generateTitle`, and `markConversationViewed` builds the conversation URL and calls `ScheduledTaskUnreadService.markViewed`.

#### Scenario: Facade delegates a persistence call
- **WHEN** `ConversationController` calls `ConversationService.getConversation(path, token, bucket)`
- **THEN** the facade delegates to `ConversationPersistenceService.getConversation(path, token, bucket)` and returns its result unchanged
- **AND** `ConversationPersistenceService.getStoredConversation` (a lower-level read used internally by `ConversationPersistenceService` itself and by `ConversationListingService`) is not exposed on the facade

#### Scenario: Facade delegates a listing call
- **WHEN** `ConversationController` calls `ConversationService.listConversations(...)`
- **THEN** the facade delegates to `ConversationListingService.listConversations(...)` and returns its result unchanged

#### Scenario: Facade delegates a lifecycle call
- **WHEN** `ConversationController` calls `ConversationService.deleteConversation(path, token, bucket)`
- **THEN** the facade delegates to `ConversationLifecycleService.deleteConversation(path, token, bucket)` and returns its result unchanged

#### Scenario: Streaming service has no HTTP dependency
- **WHEN** `ConversationStreamingService.streamCompletion(...)` is invoked
- **THEN** it returns an HTTP-transport-agnostic stream/event representation. The conversation generation controller delegates SSE response handling to `ConversationCompletionsResponder`, which writes through an `SseSink` built with `createSseSink` from `apps/chat-api/src/http/` over the controller's `HttpResponse`, never to an Express `Response`

