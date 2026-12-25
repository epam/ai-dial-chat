# Spec Delta

## MODIFIED Requirements

### Requirement: Publishing an application may submit its dependencies in the same Core request

The publish endpoint of an application (`POST /api/v1/catalog/applications/:entityId/publish`, `operationId` unchanged) SHALL submit the application's first-level private dependencies as additional `ADD` resources in the same DIAL Core `createPublication` request, as defined by the `application-publish-dependencies` capability. The endpoint's request DTO and success response (`PublishResultDto`) are unchanged.

Two responses are added for an application of the caller's own bucket:

- `409` when the same application is already being published. The body carries the domain code `publish-in-progress` (`PublishConflictCode.PublishInProgress`), beside `target-exists` on the same `PublishConflictDto`, so a client can tell the two apart and show its own translated text.
- `503` when DIAL Core's dependency listing for the application fails, so the dependencies to publish cannot be known (see `application-publish-dependencies`). No publication is created.

Both SHALL be described in the endpoint's `@ApiResponse` metadata: the `503` description names the listing beside the existing cause (the session user bucket could not be resolved). `libs/chat-api-client/openapi.json` SHALL be regenerated with `npm run openapi` and checked with `npm run openapi:check`.

Any other failure or refusal while the dependencies and the copy are prepared does not fail the publish: the application is published without its dependencies (see the fallback requirement of `application-publish-dependencies`). A refusal of `createPublication` itself is returned as the mapped Core error the endpoint already returns. Frontend callers keep using the normal generated method through `apps/chat/src/server-api/publish.api.ts`.

Example (shape), request:
```
POST /api/v1/catalog/applications/applications%2Fbucket-123%2FHelper__1.0.0/publish
{ "folderPath": "Organization/Agents", "version": "1.0.0" }
```
Core request sent (shape):
```json
{
  "name": "Helper 1.0.0",
  "targetFolder": "public/Organization/Agents/",
  "resources": [
    { "action": "ADD", "sourceUrl": "<temporary copy of the application>", "targetUrl": "applications/public/Organization/Agents/Helper__1.0.0" },
    { "action": "ADD", "sourceUrl": "skills/bucket-123/Docs%20helper", "targetUrl": "skills/public/Organization/Agents/.Helper__1.0.0.deps/bucket-123/Docs%20helper" }
  ]
}
```

#### Scenario: Dependencies travel in the same request
- **WHEN** an application with one private skill is published
- **THEN** the single Core request lists the application and the skill, and the response is the usual `PublishResultDto`

#### Scenario: Unreadable dependencies do not fail the publish
- **GIVEN** DIAL Core's dependency listing succeeds, and preparing the temporary copy then fails (for example Core refuses the copy)
- **WHEN** the application is published
- **THEN** the application is published without its dependencies, with the Core request and response it would have had without them

#### Scenario: The dependency listing fails
- **WHEN** DIAL Core's dependency listing for the application fails
- **THEN** the response is `503` and no publication is created

#### Scenario: Unchanged for an application without dependencies
- **WHEN** an application with no private references is published
- **THEN** the Core request and the response are identical to the request and response before this change
