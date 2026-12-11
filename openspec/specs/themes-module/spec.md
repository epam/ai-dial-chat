# Spec: themes-module

## Purpose

Specifies `ThemesModule`, the NestJS module wrapper around the existing `ThemeController`/`ThemeService` in `apps/chat-api`, bringing the themes domain in line with the module-per-domain pattern used by the rest of `apps/chat-api` (e.g. `DeploymentsModule`, `ModelsModule`).

---

## Requirements

### Requirement: ThemesModule wraps the themes domain

`apps/chat-api/src/themes/themes.module.ts` SHALL declare a NestJS `@Module` with `controllers: [ThemeController, ThemeCatalogController, ThemeAssetController]` and `providers: [ThemeService, ThemeAssetService]`, following the same pattern as `apps/chat-api/src/deployments/deployments.module.ts`. `ThemeController` serves the unversioned legacy routes. `ThemeCatalogController` (`apps/chat-api/src/themes/theme-catalog.controller.ts`) serves the versioned canonical catalog defined in `themes-catalog-api`. `ThemeAssetController` (`apps/chat-api/src/themes/theme-asset.controller.ts`) serves the versioned branding asset route defined in `themes-catalog-api`. `AppModule` SHALL import `ThemesModule` instead of registering `ThemeController`/`ThemeService` directly, and SHALL no longer import `ThemeController`/`ThemeService` itself. `ThemesModule` SHALL NOT import `CelebrationsModule`, and neither module SHALL export a provider for the other.

#### Scenario: Themes routes remain reachable through the module

- **WHEN** a client calls any existing `/api/themes` route (`GET /api/themes`, `GET /api/themes/icon`; `ThemeController` is declared with the unversioned `@Controller('themes')`) after `ThemesModule` is introduced
- **THEN** the route resolves to the same `ThemeController` handler and returns the same response as before the module extraction

#### Scenario: Canonical catalog route is registered alongside the legacy routes

- **WHEN** the application boots with `ThemesModule`
- **THEN** `GET /api/v1/themes` resolves to `ThemeCatalogController`, `GET /api/v1/themes/assets/{assetId}` resolves to `ThemeAssetController`, `GET /api/themes` and `GET /api/themes/icon` still resolve to `ThemeController`, and no `GET /api/v1/themes/icon` route exists

#### Scenario: ThemeService is still injectable where currently used

- **WHEN** any code that previously depended on `ThemeService` via `AppModule`'s direct provider registration is instantiated
- **THEN** Nest's DI container resolves `ThemeService` through `ThemesModule` without requiring `AppModule` to declare it directly

#### Scenario: No export unless a consumer exists

- **WHEN** `ThemesModule` is created and no other module currently imports `ThemesModule` to use `ThemeService`
- **THEN** `ThemesModule` SHALL NOT declare `exports: [ThemeService]` until an actual cross-module consumer exists

#### Scenario: Theme bindings need no celebrations module edge

- **WHEN** a theme in the catalog binds a celebration pack
- **THEN** `ThemesModule` serves the binding without injecting any provider from `CelebrationsModule`, and `CelebrationsModule` still declares no `exports`

#### Scenario: Existing theme specs pass unchanged

- **WHEN** `apps/chat-api/src/themes/tests/theme.controller.spec.ts` and `theme.service.spec.ts` are run after the module extraction or after the canonical catalog controller is added
- **THEN** both suites pass without modification to their legacy assertions, only updating test module bootstrapping imports if they previously imported `AppModule` directly; new catalog tests are added, not substituted
