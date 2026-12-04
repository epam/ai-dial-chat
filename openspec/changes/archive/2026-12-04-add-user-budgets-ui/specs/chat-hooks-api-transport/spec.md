# Spec Delta

## ADDED Requirements

### Requirement: Budget header middleware is a host-configurable factory

`@epam/ai-dial-chat-hooks` SHALL export `createBudgetHeaderMiddleware(deps: { getBudget: () => string | null })`
(`libs/chat-hooks/src/api-transport/create-budget-header-middleware.ts`), from `src/index.ts` and
`src/entry-points/utils.ts`, beside `createCsrfMiddleware`. It returns a generated-client `Middleware` whose `pre`
hook reads `deps.getBudget()` on every request. It SHALL NOT import app state, read storage or construct a client.

#### Scenario: A package is picked

- **WHEN** `deps.getBudget()` returns `PRJ/team-a` and a request is made through a generated API class configured with the middleware
- **THEN** the request carries `X-DIAL-BUDGET: PRJ/team-a`, and its other headers are kept

#### Scenario: No package is picked

- **WHEN** `deps.getBudget()` returns `null`
- **THEN** the request is left unchanged and carries no `X-DIAL-BUDGET` header
