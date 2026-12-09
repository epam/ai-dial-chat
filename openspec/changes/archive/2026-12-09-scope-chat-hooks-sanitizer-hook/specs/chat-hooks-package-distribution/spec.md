## ADDED Requirements

### Requirement: The repository's app resolves every published subpath

`apps/chat/vite.config.mts` SHALL define, for every subpath in `libs/chat-hooks/package.json#exports` other than `./package.json`, an alias `@epam/ai-dial-chat-hooks/<subpath>` that resolves to `libs/chat-hooks/src/entry-points/<subpath>.ts`. Each SHALL be listed before the root `@epam/ai-dial-chat-hooks` alias, because Vite matches a string alias as a prefix. `apps/chat/tests/chat-hooks-subpath-aliases.spec.mjs` SHALL fail, naming the subpath, when an alias is missing, points elsewhere, or follows the root alias.

#### Scenario: A new subpath without an alias fails the app test

- **WHEN** `libs/chat-hooks/package.json#exports` gains `./widgets` and `apps/chat/vite.config.mts` has no `@epam/ai-dial-chat-hooks/widgets` alias
- **THEN** `chat-hooks-subpath-aliases.spec.mjs` fails and names `widgets`

#### Scenario: Every current subpath resolves in the app

- **WHEN** `apps/chat` imports from any of the 24 published subpaths, including `./source-content`, `./external-services`, `./offline-credentials`, `./preferences` and `./usage-limits`
- **THEN** Vite resolves the import to that subpath's entry file

## MODIFIED Requirements

### Requirement: Verified tree shaking and accurate side-effect metadata
Dependency-light entries SHALL exclude unrelated feature code. `sideEffects` SHALL identify
the `./oauth` and `./file-manager-canvas` facades and the stable preserved modules
(`rollupOptions.output.preserveModules`) with required initialization. Root and scoped exports
SHALL share module instances; metadata SHALL NOT list the root barrel or depend on hashed
chunk names. No module SHALL run an effect at import time: a module may allocate module-scope
state, but SHALL NOT mutate shared or global state, for example by registering a hook on a
library's shared instance. `libs/chat-hooks/src/tests/no-import-time-effects.spec.ts` SHALL
fail, naming the file and line, when a source line under `libs/chat-hooks/src` calls `.addHook(`
at module scope.

#### Scenario: Required initialization survives production bundling
- **WHEN** a consumer explicitly imports OAuth or file-manager-canvas behavior
- **THEN** its required event/cache initialization is retained and shared through supported
  exports.

#### Scenario: Unrelated initialization is eliminated
- **WHEN** a consumer imports only a pure utility from root or its scoped entry
- **THEN** the fixed-budget and semantic-exclusion probes pass without feature
  initialization.

#### Scenario: A minimal-entry production bundle excludes heavy-entry code
- **WHEN** a consumer's bundler tree-shakes a production build that imports only
  `@epam/ai-dial-chat-hooks/viewport-layout`
- **THEN** the emitted bundle contains no code from `files/`, `catalog/`, `skill/`, `oauth/`,
  or any other entry-exclusive domain, and no external import exclusive to those entries

#### Scenario: The declared side-effect list matches the audited set
- **WHEN** `package.json#sideEffects` is compared against the module-scope side-effect audit
  in the library's design record
- **THEN** it lists exactly `./dist/oauth.js` and `./dist/file-manager-canvas.js` (the entry
  facades) plus `./dist/shared/toolset-login-events.js` (the `EventTarget` singleton) and
  `./dist/files/attachment-canvas.js` (the two `LRUCache` instances) — not the root barrel and
  no unrelated compiled output

#### Scenario: A side-effectful symbol is not eliminated by a consumer's bundler
- **WHEN** a consumer's production bundler processes an entry file importing
  `@epam/ai-dial-chat-hooks/oauth`
- **THEN** the emitted bundle retains the module-scope `EventTarget` construction, proving the
  bundler did not treat the file as side-effect-free

#### Scenario: A module-scope hook fails the source guard

- **WHEN** a module under `libs/chat-hooks/src` adds a top-level `DOMPurify.addHook(…)` line
- **THEN** `no-import-time-effects.spec.ts` fails and names that file and line
