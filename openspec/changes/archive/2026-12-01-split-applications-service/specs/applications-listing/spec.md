## MODIFIED Requirements

### Requirement: Applications domain structure
The backend SHALL implement the applications feature in `apps/chat-api/src/applications/` following the established domain pattern:

- `applications.controller.ts` — thin controller. `@Get() listApplications(@Req() req)` is the listing route; the same controller also hosts the application create/update/delete/get routes owned by their own capabilities.
- `applications.service.ts` — `ApplicationsService`, the facade the controller injects. It injects `DialClientService` (`apps/chat-api/src/dial/dial-client.service.ts`) for the shared DIAL SDK client, the cache manager, and the applications services it delegates to (see `applications-service-decomposition`). Listing is a single SDK call wrapped in the shared `withCachedDialRequest` helper — no raw `fetch`, no `AbortController`, no pagination loop. The write and version routes' cache invalidation, which needs `DeploymentsService` and `DeploymentsDetailsService`, is owned by `ApplicationResourceService.invalidateAfterWrite`, which `ApplicationsWriteService` and `ApplicationVersionService` call, not by the facade.
- `applications.module.ts` — `ApplicationsModule`, importing `DeploymentsModule` and `ResourceIdentityModule`, providing the facade and its three services, and exporting only `ApplicationResourceService`
- `dto/application.dto.ts` — `ApplicationDto` and `ApplicationsResponseDto` with `@ApiProperty` decorators; sibling DTO files cover the write routes
- `tests/applications.controller.spec.ts`
- `tests/applications.service.spec.ts` — the listing tests, next to one spec per applications service

`ApplicationsModule` SHALL be imported into `AppModule`.

#### Scenario: Controller delegates to service
- **WHEN** `listApplications` is called on the controller
- **THEN** the controller extracts `sub` and `at` from `req.user` and calls `applicationsService.listApplications(sub, at)`

#### Scenario: AppModule registers module
- **WHEN** the NestJS application boots
- **THEN** `ApplicationsModule` is present in `AppModule.imports` and the endpoint is reachable at `/api/v1/applications`
