## MODIFIED Requirements

### Requirement: API error and trace parsing are host-agnostic public exports

`@epam/ai-dial-chat-hooks` SHALL export `isConversationNotFoundError`, `getApiErrorStatus`, `getApiErrorMessage`, and `getApiErrorDetails` from `libs/chat-hooks/src/api-error/api-error.ts` (also re-exported by the `./utils` entry point; `apps/chat` has no `server-api/api-error.ts` of its own), with `getApiErrorDetails` returning `ApiErrorDetails { status?, message, traceId?, code?, field?, upstreamCode?, upstreamMessage? }`, where `field` is the body's `field` (what the error is about, such as a form field or the name of a rejected context file) and, like `code`, is present only when the body holds it as a non-empty string: resolving status/message/trace ID by duck-typing any error carrying a `response`-shaped object — a generated-client `ResponseError` or a raw `base.ts`-shaped error — reading the body through `response.clone()` so the original body is not consumed, validating any candidate `traceparent` (body first, then the `traceparent` response header) against the W3C Trace Context shape before returning a `traceId`.

#### Scenario: Message and trace ID resolve from a generated-client error
- **WHEN** `getApiErrorDetails` is called with a `@epam/ai-dial-chat-api-client` `ResponseError`-shaped error whose body includes a valid `traceparent`
- **THEN** it returns that trace ID and the resolved message without throwing

#### Scenario: Message and trace ID resolve from a raw `base.ts`-shaped error identically
- **WHEN** `getApiErrorDetails` is called with an error shaped like `apps/chat/src/server-api/base.ts`'s `ApiRequestError`
- **THEN** it resolves `traceId` and `message` using the same logic and outcome as for the generated-client error shape

#### Scenario: Invalid trace context is dropped without throwing
- **WHEN** a candidate `traceparent` is malformed, truncated, uses uppercase hex, or has an all-zero trace ID
- **THEN** `getApiErrorDetails` returns `traceId: undefined` and still resolves `message`, without throwing

#### Scenario: Response body is never consumed twice
- **WHEN** `getApiErrorDetails` reads a response body to resolve `traceparent` and message
- **THEN** no caller that later inspects the same response encounters a "body already used" error

#### Scenario: The field an error is about is passed through
- **WHEN** `getApiErrorDetails` reads a body with `code: 'unsupported-file-type'` and `field: 'bad.pdf'`
- **THEN** it returns `field: 'bad.pdf'` alongside the code, and omits `field` when the body has none, an empty one, or a non-string one
