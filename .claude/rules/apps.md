---
paths:
  - 'apps/**/*.tsx'
  - 'apps/**/*.ts'
applyTo: 'apps/**/*.ts,apps/**/*.tsx'
---

# Apps component conventions

- Name the component props type/interface `Props` (not `<ComponentName>Props`).
- Declare React components in `apps/*` as `const ComponentName: FC<Props> = (props) => { ... };`.
- Do not use function declarations for React components in `apps/*` (for example, `function ComponentName(props: Props) { ... }`).
- For React components in `apps/*`, use memoized default export in this form: `export default memo(ComponentName);`.

## Reuse before you declare

Before adding an enum, interface, constant or helper under `apps/*`, look for it in the libs' public exports (`@epam/ai-dial-chat-hooks`, `@epam/ai-dial-chat-shared`, `@epam/ai-dial-catalog`, and the lib that renders the feature). A copy drifts on the lib's next change, and a copied string enum does not even type-check against the lib's own signatures.

- **Import the lib's enum, never a structurally identical one.** `RowAuthType` re-declared `ExternalServiceAuthType` value for value. `npm run validate:lib-duplicates` (PR gate) fails on an app enum whose value set equals a lib enum's; an intentional one goes in `scripts/lib-duplicates.allow.json` with a `reason`.
- **Use the lib's request and model types.** `ListScheduledTasksParams` copied `ScheduledTasksListRequest`; an app wrapper takes the lib type and passes it through.
- **No mirrors.** A comment like "mirrors `X` in `libs/…`, kept in sync" means the lib should export `X` — export it there and import it, as `CATALOG_TAB_ORDER` now is. `npm run validate:lib-duplicates` fails on such a comment in `apps/*`.
- **No raw DIAL Core status literals.** Compare against the enum (`ExternalServiceAuthStatus.SignedIn`, `ToolsetAuthStatus.SignedIn`), not `'SIGNED_IN'`.
- **Put host-agnostic logic in a lib.** Code that touches no routing, i18n, storage key, app context or `server-api`, and that a second host would need as-is, belongs in `libs/chat-hooks` (or the feature lib) behind injected values. Moving it follows the `extract-to-lib` skill.
- **Write it there from the start.** Pure logic over DIAL Core data — a mapping, a path builder, a yes/no decision such as `resolveDialFolderPath` or `findWorstCappedRow` — goes straight into `libs/chat-hooks`, not into `apps/*/src/utils` or a component file. Pass translated sentences in as callbacks (`buildAttachConstraintDescription`).
- **Presentational components belong to libs.** A new component that reads no app context, router, `t()` or `server-api` — or one that already takes every string as a prop — is written in the feature lib it renders or `libs/chat-shared`, under `.claude/rules/libs.md`, with the app keeping a thin adapter that passes translated copy (`NotificationStack`, `ScheduledTasksLoginBanner`). `npm run validate:lib-duplicates` warns on app components that import nothing from the app.
- **Use the generated client's enums.** A value the generated client declares — an error code, a status — is compared through its enum (`ProjectCreateErrorCode.ProjectStorageFull`), never a string literal.
- **Dedupe inside the app too.** A block that two app components repeat verbatim becomes one app utility even when it needs `t()` (`buildAttachmentValidationNotification`).
- **Only hooks and contexts call the backend.** Outside `apps/chat/src/hooks`, `context` and `server-api`, a module (components, pages, utils, the app shell; specs and `tests/` folders excepted) imports only types from `server-api`, plus the URL builders `ApiEndpoints` and `getThemeAssetUrl`, and only types and enums from `@epam/ai-dial-chat-api-client`, never an operation class or `Configuration`. Lint checks the `server-api` imports only, through the `@typescript-eslint/no-restricted-imports` views block in `eslint.config.mjs` (see [Module boundary rules](../../docs/architecture.md#module-boundary-rules)); nothing checks the generated client, so review that by hand. Put the call under `apps/chat/src/hooks/<domain>/`: an app-edge wrapper with the lib hook's name that binds the configured client (`usePublishFolders`, `useAppVersionCheck`), a loader that owns the request with its state (`useScheduledTaskDetail`), or, for stateless bound requests, a plain module rather than a `use*` function (`toolset-requests.ts`). That block's per-file migration entries in `ignores` only shrink: remove one once its file is migrated, never add one.
- **Leave host policy in the app.** Rules a design doc records as host-owned — an id parser, a routing decision, a copy choice — stay in `apps/*` even when the code looks reusable.

## Fill every lib label

A lib `*Labels` / `*Texts` field the app leaves out shows its English default in every locale, and nothing fails. Declare the object passed to a lib with `satisfies AppFilledLabels<LibLabels, Skipped>` (`apps/chat/src/types/lib-labels.ts`): every text field becomes required, so a field the app forgets — or one the lib adds later — fails typecheck. `Skipped` names only fields of controls the app never shows, as a union type next to the object with a comment saying why (`DetailsTextsNotRendered` in `useCatalogViewLabels.tsx`). Types cannot see a lib that drops a field on the way to the component that renders it; that is `libs.md` "Every declared prop must be read".
