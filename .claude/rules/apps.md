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

- **Import the lib's enum, never a structurally identical one.** `RowAuthType` re-declared `ExternalServiceAuthType` value for value. `npm run validate:lib-duplicates` (run locally before a PR) fails on an app enum whose value set equals a lib enum's; an intentional one goes in `scripts/lib-duplicates.allow.json` with a `reason`.
- **Use the lib's request and model types.** `ListScheduledTasksParams` copied `ScheduledTasksListRequest`; an app wrapper takes the lib type and passes it through.
- **No mirrors.** A comment like "mirrors `X` in `libs/…`, kept in sync" means the lib should export `X` — export it there and import it, as `CATALOG_TAB_ORDER` now is. `npm run validate:lib-duplicates` fails on such a comment in `apps/*`.
- **No raw DIAL Core status literals.** Compare against the enum (`ExternalServiceAuthStatus.SignedIn`, `ToolsetAuthStatus.SignedIn`), not `'SIGNED_IN'`.
- **Put host-agnostic logic in a lib.** Code that touches no routing, i18n, storage key, app context or `server-api`, and that a second host would need as-is, belongs in `libs/chat-hooks` (or the feature lib) behind injected values. Moving it follows "Moving app code into a lib" below.
- **Write it there from the start.** Pure logic over DIAL Core data — a mapping, a path builder, a yes/no decision such as `resolveDialFolderPath` or `findWorstCappedRow` — goes straight into `libs/chat-hooks`, not into `apps/*/src/utils` or a component file. Pass translated sentences in as callbacks (`buildAttachConstraintDescription`).
- **Presentational components belong to libs.** A new component that reads no app context, router, `t()` or `server-api` — or one that already takes every string as a prop — is written in the feature lib it renders or `libs/chat-shared`, under `.claude/rules/libs.md`, with the app keeping a thin adapter that passes translated copy (`NotificationStack`, `ScheduledTasksLoginBanner`). `npm run validate:lib-duplicates` warns on app components that import nothing from the app.
- **Use the generated client's enums.** A value the generated client declares — an error code, a status — is compared through its enum (`ProjectCreateErrorCode.ProjectStorageFull`), never a string literal.
- **Dedupe inside the app too.** A block that two app components repeat verbatim becomes one app utility even when it needs `t()` (`buildAttachmentValidationNotification`).
- **Only hooks and contexts call the backend.** Outside `apps/chat/src/hooks`, `context` and `server-api`, a module (components, pages, utils, the app shell; specs and `tests/` folders excepted) imports only types from `server-api`, plus the URL builders `ApiEndpoints` and `getThemeAssetUrl`, and only types and enums from `@epam/ai-dial-chat-api-client`, never an operation class or `Configuration`. Lint checks the `server-api` imports only, through the `@typescript-eslint/no-restricted-imports` views block in `eslint.config.mjs` (see [Module boundary rules](../../docs/architecture.md#module-boundary-rules)); nothing checks the generated client, so review that by hand. Put the call under `apps/chat/src/hooks/<domain>/`: an app-edge wrapper with the lib hook's name that binds the configured client (`usePublishFolders`, `useAppVersionCheck`), a loader that owns the request with its state (`useScheduledTaskDetail`), or, for stateless bound requests, a plain module rather than a `use*` function (`toolset-requests.ts`). That block's per-file migration entries in `ignores` only shrink: remove one once its file is migrated, never add one.
- **Leave host policy in the app.** Rules a design doc records as host-owned — an id parser, a routing decision, a copy choice — stay in `apps/*` even when the code looks reusable.

## Fill every lib label

A lib `*Labels` / `*Texts` field the app leaves out shows its English default in every locale, and nothing fails. Give the factory that builds the object passed to a lib the return type `AppFilledLabels<LibLabels, Skipped>` (`apps/chat/src/types/lib-labels.ts`), as in `useMemo((): AppFilledLabels<…> => ({ … }), [t])`, rather than wrapping the body in `satisfies`, which re-indents it. Every text field becomes required, so a field the app forgets — or one the lib adds later — fails typecheck. Text is a string, a formatter returning a string or a node, a list of strings, a map of strings, or a nested `*Labels`/`*Texts` object; a nested object is required as a whole, and its own fields are checked only when it is built with an `AppFilledLabels` type of its own. `Skipped` names only fields of controls the app never shows, as a union type next to the object with a comment saying why (`DetailsTextsNotRendered` in `useCatalogViewLabels.tsx`, the grouped unions in `SkillDetailsPanelContainer.tsx`). Types cannot see a lib that drops a field on the way to the component that renders it; that is `libs.md` "Every declared prop must be read".

## Moving app code into a lib

Before moving, search `docs/` and `openspec/specs/` for the name and path; a doc that keeps it host-owned wins, and only the parts it calls shared move. Delete an app copy of a type or enum a lib already exports instead of moving anything. When code does move, these traps broke earlier moves:

- **Keep every entry point's peers.** Export the code from the lib's root `index.ts` and from the `src/entry-points/` subpath whose peers already cover each package it imports (the README's entry-point-to-peer matrix). A relative import can pull in a module that adds a peer (`usage/usage-banner-source.ts` imports `@epam/ai-dial-conversation-input`): move the shared piece to a dependency-free module and re-export it from the old one. A new runtime import (`createPortal` needs `react-dom`) is declared in the lib's `package.json` in the same change (`.claude/rules/libs-manifest.md`).
- **Object-literal test mocks hide new exports.** An app spec with `vi.mock('@epam/…', () => ({ … }))` drops every export it does not list, including what the app now imports from that lib. Grep `apps/**/*.spec.{ts,tsx}` for such mocks of the target lib, subpath mocks (`@epam/<lib>/<entry>`) included, and switch them to `importOriginal`.
- **No module-level reads of another lib.** A `Record` or `Set` built from another lib's enum at import time crashes every test that mocks that lib without the enum. Build it inside the function.
- **Router internals are routing.** Reading react-router's `history.state.usr` is router knowledge even with no router import, so it stays; a pure query-string rewrite of `window.location` can move (`getCurrentRouterState` stayed, `getCleanedLocationTarget` moved).
- **Move the tests with the code.** Move the matching `describe` blocks next to the new module, and move or delete the app spec, or typecheck fails on an import the app module no longer exports. When the lib returns a lib enum, the mapping to app copy stays in the app.
- **A label the kit ignores is not a label.** A kit `Button` with a string `label` names itself from it and drops `aria-label`; do not carry that `aria-label` into a lib `*Labels` field.
- **Update the docs that named the old place.** Fix `docs/**` and `openspec/specs/**` references to the old path (`.claude/rules/docs.md`); a guide that keeps a callback in the host names the lib helper it now calls.
