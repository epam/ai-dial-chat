## MODIFIED Requirements

### Requirement: Supported NestJS framework version

The application SHALL run on a NestJS major version that is on the `latest` (non-`legacy`)
dist-tag for `@nestjs/core` at the time of release. Within each application, the `@nestjs/common` and `@nestjs/core` dependency ranges and the
range of that application's HTTP platform adapter SHALL resolve to the same NestJS major version.
`apps/chat-api` uses `@nestjs/platform-fastify` and SHALL NOT declare `@nestjs/platform-express`.
`apps/mcp-app-sandbox` keeps `@nestjs/platform-express`.

#### Scenario: Framework and platform-adapter majors match

- **WHEN** `apps/chat-api/package.json` is inspected
- **THEN** `@nestjs/common`, `@nestjs/core`, and `@nestjs/platform-fastify` all resolve to the
  same major version (`^12.0.0` or higher), and `@nestjs/platform-express` is not declared

#### Scenario: The sandbox keeps its Express adapter aligned

- **WHEN** `apps/mcp-app-sandbox/package.json` is inspected
- **THEN** `@nestjs/common`, `@nestjs/core`, and `@nestjs/platform-express` all resolve to the
  same major version

#### Scenario: Companion packages resolve to a compatible major

- **WHEN** `apps/chat-api/package.json` is inspected
- **THEN** `@nestjs/config`, `@nestjs/swagger`, and `@nestjs/cache-manager` each resolve to a
  version documented as compatible with the installed `@nestjs/core` major in that package's own
  release notes
