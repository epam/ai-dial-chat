# Spec Delta

## ADDED Requirements

### Requirement: Route conflict policy at bootstrap
The application SHALL start with NestJS route-conflict detection enabled: a duplicate route (same method, path, host and version) SHALL abort startup with an error naming both handlers, and a shadowed route (an earlier pattern matching requests meant for a later one) SHALL be logged as a warning naming both handlers. Routes SHALL be registered in declaration order. The policy is fixed in code and is not configurable through environment variables.

#### Scenario: Duplicate route aborts startup
- **WHEN** two handlers declare `GET /api/v1/<resource>/:id` with the same version
- **THEN** the application fails to start and the error names both controller handlers

#### Scenario: Shadowed route is reported, not fatal
- **WHEN** a handler for `GET /api/v1/<resource>/<literal>` is registered before `GET /api/v1/<resource>/:id`
- **THEN** the application starts and logs one warning naming the shadowed and the shadowing handler

#### Scenario: Current routes boot clean
- **WHEN** the application boots with all its controllers
- **THEN** no duplicate error and no shadow warning is reported

### Requirement: Route conflict gate in CI
The `chat-api` unit test suite SHALL register every controller reachable from the application root module under a strict policy (duplicates and shadows both errors) and SHALL fail on any conflict. A controller added to any module SHALL be covered without editing the test. OpenAPI generation (`npm run openapi`) SHALL use the same strict policy.

#### Scenario: New shadowing route fails the suite
- **WHEN** a change adds a route that shadows or duplicates an existing route
- **THEN** `nx test chat-api` fails and names both handlers

#### Scenario: Conflict-free tree passes
- **WHEN** the suite runs on routes with no duplicate or shadow
- **THEN** the route conflict test passes

#### Scenario: OpenAPI generation refuses a conflicting tree
- **WHEN** `npm run openapi` runs while a shadowed route exists
- **THEN** generation fails instead of writing `libs/chat-api-client/openapi.json`
