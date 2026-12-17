# frontend-code-conventions Specification

## Purpose

Conventions the frontend sources follow that lint or the TypeScript compiler enforce: no nested conditional expressions in production code outside libs/celebrations, string enums rather than literal unions for named value sets in lib public APIs, HTTP calls in `apps/chat` only through `server-api`, and an `apps/chat` that reaches the backend only from app hooks and context providers.
## Requirements
### Requirement: Production frontend code has no nested ternaries

Production TypeScript under `apps/*/src` and `libs/*/src` SHALL NOT contain a conditional expression whose `whenTrue` or `whenFalse` branch is itself a conditional expression. `eslint.config.mjs` SHALL enforce this with `no-nested-ternary` set to `error`. The rule is off for `libs/celebrations` and for spec files.

#### Scenario: A nested ternary fails lint

- **WHEN** a production file outside `libs/celebrations` contains `a ? b : c ? d : e`
- **THEN** ESLint reports `no-nested-ternary` as an error

### Requirement: Named value sets in lib public APIs are string enums

The following exported types SHALL be string enums with unchanged member values, exported under the same names from the same entry points:

- `ListViewColumnKey` (`@epam/ai-dial-catalog`);
- `SkillTextField` (`@epam/ai-dial-chat-hooks`);
- `McpDeploymentKind` and `McpAppToolDiscovery` (`@epam/ai-dial-mcp-apps`);
- `ScheduledTaskTextField` (`@epam/ai-dial-scheduled-tasks`);
- `ChatSkillDetailsTrigger` (`@epam/ai-dial-skills`).

`@epam/ai-dial-chat-hooks` SHALL export one upload-mode type, the `DialFilesApiUploadMode` enum. It SHALL NOT also export an `UploadMode` union.

#### Scenario: Runtime values are unchanged

- **WHEN** a value of one of these types is serialized or sent to DIAL Core
- **THEN** it is the same string as before the conversion

### Requirement: App HTTP calls go through server-api

Production code under `apps/chat/src` SHALL make HTTP requests only from modules under `apps/chat/src/server-api/`. Hooks and contexts SHALL call a `server-api` function instead of the global `fetch`; every other module reaches it through a hook (see "apps/chat reaches the backend only from hooks and context providers"). A hook may still read app config and pass it to that function as plain data, such as the origins allowed to receive browser credentials; the `server-api` function applies the request policy itself.

`eslint.config.mjs` SHALL enforce this on `apps/chat/src/**/*.{ts,tsx}` with `no-restricted-globals` for `fetch` and `no-restricted-properties` for `window.fetch`, `globalThis.fetch` and `self.fetch`; `tools/module-boundaries.spec.mjs` SHALL prove each form. The rule SHALL NOT apply to `apps/chat/src/server-api/**`, spec files or `tests/` folders.

The PDF preview loader follows this rule. `usePdfPreviewLoader` (`apps/chat/src/hooks/attachment/usePdfPreviewLoader.ts`) normalizes `allowedConnectOrigins` from app config and passes them as `allowedOrigins`. `fetchPdfPreviewBlob` (`apps/chat/src/server-api/pdf-preview.api.ts`) decides from that list whether the target origin gets browser credentials, sends the request and returns the blob. The adapter SHALL keep today's request options:

- `credentials: 'include'` and `redirect: 'error'` for an allowed cross-origin target;
- `credentials: 'same-origin'` otherwise.

It SHALL throw `HTTP <status>` on a non-OK response.

**i18n:** none. **RTL / direction:** none. **Feature flags:** none. **Accessibility:** none; nothing is rendered.

#### Scenario: A bare fetch in an app hook fails lint

- **WHEN** a file under `apps/chat/src/hooks` calls `fetch(url)`
- **THEN** ESLint reports `no-restricted-globals` as an error

#### Scenario: server-api may call fetch

- **WHEN** a file under `apps/chat/src/server-api` calls `fetch(url)`
- **THEN** ESLint reports no `no-restricted-globals` error for it

#### Scenario: PDF preview credentials are unchanged

- **WHEN** `usePdfPreviewLoader` loads a PDF from an origin listed in `allowedConnectOrigins` that differs from the page origin
- **THEN** the request carries `credentials: 'include'` and `redirect: 'error'`, and a same-origin or unlisted origin gets `credentials: 'same-origin'`

#### Scenario: A failed PDF response is reported

- **WHEN** the PDF response is not OK, for example with status 404
- **THEN** the loader rejects with `HTTP 404` and the preview shows its existing load error

### Requirement: apps/chat reaches the backend only from hooks and context providers

Non-test modules under `apps/chat/src` outside `apps/chat/src/hooks`, `apps/chat/src/context` and `apps/chat/src/server-api` (components, pages, utils, the app shell) SHALL NOT import a runtime value from `apps/chat/src/server-api`, except the two URL builders that send no request: `ApiEndpoints` from `server-api/base` and `getThemeAssetUrl` from `server-api/themes.api`. Calls to `server-api` functions and configured clients SHALL live in app hooks under `apps/chat/src/hooks`, in context providers under `apps/chat/src/context`, or in `apps/chat/src/server-api` itself. Type-only imports from `server-api` remain allowed everywhere. A stateless set of bound requests is a plain module under `apps/chat/src/hooks/<domain>/`, not a `use*` function; the `use` prefix is kept for code that holds state or reads context. `eslint.config.mjs` SHALL enforce this with `@typescript-eslint/no-restricted-imports` (`allowTypeImports: true`, `allowImportNames` for the two URL builders), excluding spec files and `tests/` folders, and `tools/module-boundaries.spec.mjs` SHALL prove the rejection in a page, a util and the app shell, the allowed URL builders and the allowed type import.

#### Scenario: A view imports a server-api function

- **WHEN** a non-test `.tsx` file under `apps/chat/src/pages` imports `getScheduledTask` from `server-api/scheduled-tasks.api`
- **THEN** ESLint reports `@typescript-eslint/no-restricted-imports` as an error

#### Scenario: A util or the app shell imports a server-api function

- **WHEN** a non-test file under `apps/chat/src/utils` or `apps/chat/src/app` imports a `server-api` function other than `ApiEndpoints` or `getThemeAssetUrl`
- **THEN** ESLint reports `@typescript-eslint/no-restricted-imports` as an error

#### Scenario: A util imports a URL builder

- **WHEN** a non-test file under `apps/chat/src/utils` imports `ApiEndpoints` from `server-api/base` or `getThemeAssetUrl` from `server-api/themes.api`
- **THEN** ESLint reports nothing

#### Scenario: A view imports a server-api type

- **WHEN** a non-test file under `apps/chat/src/components` uses `import type` for a `server-api` type
- **THEN** ESLint reports nothing

#### Scenario: Hooks and providers call server-api

- **WHEN** a module under `apps/chat/src/hooks` or `apps/chat/src/context` imports a `server-api` function
- **THEN** ESLint reports nothing

#### Scenario: Behaviour is unchanged by the move

- **WHEN** a view's API calls move into a hook
- **THEN** the view sends the same requests in the same order, shows the same loading, error and success states, and its existing page spec passes unchanged

