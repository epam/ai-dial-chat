# chat-hooks-package-distribution Specification

## Purpose

`@epam/ai-dial-chat-hooks` (`libs/chat-hooks`) publishes its hooks as a dependency-isolated,
multi-entry-point package rather than a single rolled-up root module. Each feature area
(viewport layout, scroll anchoring, conversation, conversation overlay, conversation transfer,
conversation sources, file manager, file-manager canvas, source content, catalog, skills state,
skill editor, OAuth, scheduled tasks, sharing, attachments, utils, usage, and MCP apps) is published as its own ESM subpath entry point with its own declaration
file, so a consumer that only needs one feature's hooks installs and bundles only that
feature's dependencies instead of the package's full peer set. The root (`.`) entry remains
available and backward compatible for consumers who have not migrated to subpath imports.
`react` is the package's only non-optional peer dependency; every `@epam/ai-dial-*` peer, the
`@mcp-ui/client` and `@modelcontextprotocol/sdk` peers, and the type-only
`@epam/pdf-highlighter-kit` peer are optional and scoped to the entry points that
actually need them. Implementation-only dependencies are delivered consistently — either
externalized as a declared peer or bundled into the entry that uses them, never both — and tree
shaking, `sideEffects` metadata, and the packed npm artifact are verified so the published
package behaves exactly as its manifest claims.
## Requirements
### Requirement: Dependency-isolated public entry points
`@epam/ai-dial-chat-hooks` SHALL publish, in addition to its root (`.`) entry, a fixed set of
ESM subpath entry points — `./viewport-layout`, `./scroll-anchoring`, `./conversation`,
`./conversation-overlay`, `./conversation-transfer`, `./conversation-sources`, `./file-manager`,
`./file-manager-canvas`, `./source-content`, `./catalog`, `./skills-state`, `./skill-editor`,
`./oauth`, `./scheduled-tasks`, `./sharing`, `./attachments`, `./utils`, `./usage`, and
`./mcp-apps` — each resolvable as both a runtime ESM module and a TypeScript
declaration file. Each subpath's module graph SHALL reference only the runtime and type-only
dependencies documented for it in `README.md`'s entry-point-to-dependency matrix, plus shared
dependency-light internal modules; it SHALL NOT import, at runtime or as a type dependency,
any `@epam/ai-dial-*` package or third-party package outside that documented set.

#### Scenario: A subpath resolves to both a module and a declaration
- **WHEN** a consumer's bundler resolves `@epam/ai-dial-chat-hooks/viewport-layout` and a
  consumer's `tsc` type-checks the same import
- **THEN** both resolutions succeed against files that exist in the published package, with
  the declaration file describing the same exported names the runtime module provides

#### Scenario: A minimal hook import does not resolve unrelated feature packages
- **WHEN** a consumer's production bundler processes an entry file that imports only from
  `@epam/ai-dial-chat-hooks/viewport-layout`
- **THEN** the bundler's module graph contains no reference to
  `@epam/ai-dial-react-file-manager`, `@epam/ai-dial-attachment-canvas`,
  `@epam/ai-dial-catalog`, `@epam/ai-dial-scheduled-tasks`, `@epam/ai-dial-skill-editor`,
  `@epam/ai-dial-source-panel`, or any other feature-only package

#### Scenario: A feature entry references only its documented dependencies
- **WHEN** the module graph reachable from `@epam/ai-dial-chat-hooks/file-manager` is
  inspected
- **THEN** it references exactly the runtime/type-only peers `README.md` documents for
  `./file-manager` and no peer documented only for a different entry

### Requirement: Backward-compatible root entry
`@epam/ai-dial-chat-hooks`'s root (`.`) entry SHALL not remove or change the signature or runtime
behavior of any existing export, and SHALL continue to support the package's full documented
peer set. Adding a subpath entry SHALL NOT require any existing consumer of the root entry to
change an import. The newly declared type-only `@epam/pdf-highlighter-kit` peer records a module
specifier already exposed by the root and `./file-manager-canvas` declarations.

#### Scenario: Existing root imports keep working
- **WHEN** a consumer with the full documented peer set installed imports any name from
  `@epam/ai-dial-chat-hooks`'s root entry, exactly as before this change
- **THEN** the import typechecks, bundles, and behaves identically to before this change

#### Scenario: Migrating one import to a subpath changes nothing but the import path
- **WHEN** a call site's import of `useViewportWidth` moves from
  `@epam/ai-dial-chat-hooks` to `@epam/ai-dial-chat-hooks/viewport-layout`
- **THEN** the hook's signature, return shape, and runtime behavior are identical; only the
  module specifier differs

### Requirement: Optional feature peers
`@epam/ai-dial-chat-hooks`'s `package.json` SHALL declare `react` as its only non-optional
`peerDependency`. Every other declared peer (every `@epam/ai-dial-*` package, `@mcp-ui/client`,
`@modelcontextprotocol/sdk`, and the type-only `@epam/pdf-highlighter-kit` peer exposed by
`./file-manager-canvas` declarations) SHALL be declared in
`peerDependenciesMeta` with `optional: true`. `fflate` SHALL NOT appear in
`peerDependencies` at all.

#### Scenario: Installing for the minimal entry does not require unrelated peers
- **WHEN** a consumer runs `npm install @epam/ai-dial-chat-hooks react` and imports only
  `@epam/ai-dial-chat-hooks/viewport-layout`
- **THEN** the install succeeds with no unmet-peer warning for any `@epam/ai-dial-*` package

#### Scenario: Installing exactly a feature entry's documented peers succeeds cleanly
- **WHEN** a consumer installs `react` plus every peer `README.md` documents for
  `./skill-editor` and imports only from that subpath
- **THEN** the install produces no peer warning and the subsequent build resolves every
  import used by that subpath

#### Scenario: Omitting a genuinely required peer fails clearly, scoped to that peer
- **WHEN** a consumer imports `@epam/ai-dial-chat-hooks/oauth` without installing
  `@epam/ai-dial-chat-shared`
- **THEN** the consumer's build fails with an error naming `@epam/ai-dial-chat-shared`
  specifically, and does not report any of the other, unrelated `@epam/ai-dial-*` peers as
  missing

### Requirement: Consistent implementation dependency delivery
Runtime dependencies SHALL be externalized and declared exactly once in `dependencies` or
`peerDependencies`. Preserved output SHALL use portable package imports, without vendored
monorepo-relative dependency paths or duplicate bundled runtime copies. CSS is handled through
the explicit stylesheet contract.

#### Scenario: Implementation dependencies are installed normally
- **WHEN** a consumer installs the package
- **THEN** dompurify, lru-cache, mime-types, yaml and fflate resolve through declared
  dependencies; unused implementations remain absent from lightweight bundles even though
  their packages are installed.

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

### Requirement: Packed-package verification
Every target named in `package.json#exports` SHALL resolve to a file that actually exists in
the packed (`npm pack`-produced) artifact. A minimal consumer fixture, one consumer fixture
per published subpath, a legacy-root consumer fixture, and a negative-case fixture
demonstrating a build failure for a genuinely missing required peer SHALL each install the
packed artifact — not the workspace's `@epam/source` resolution condition — and SHALL pass
TypeScript compilation and production bundling using only their documented dependency sets.
These fixtures SHALL assert against the installed `node_modules` dependency tree and the
emitted bundle's contents, not merely against `libs/chat-hooks`'s own build succeeding.
Every workspace peer in a fixture's transitive peer closure SHALL be packed from the current
checkout with the same synthetic version as chat-hooks. Every external peer SHALL be requested
at the exact version recorded in the root `package-lock.json`. Mutable registry selectors such
as `development`, `latest`, and open ranges SHALL NOT select the fixture dependency set.

PR CI SHALL run a bounded packed-package smoke suite containing the `minimal`, `oauth`, and
negative OAuth fixtures. The smoke run SHALL still perform the package-wide
packed-file/export-target check, the complete audited `sideEffects` manifest check (including
the file-manager-canvas marker-bearing module), and the OAuth side-effect-only consumer bundle check.
The complete per-subpath and legacy-root matrix SHALL remain runnable through a separate Nx
target for local, release, and future nightly execution; configuring a scheduled nightly
workflow is outside this change.

#### Scenario: Every exports target exists in the packed artifact
- **WHEN** `libs/chat-hooks`'s built `dist/` is packed with `npm pack` and the resulting
  tarball's file list is compared against every path named in `package.json#exports`
- **THEN** every named path (`import`, `types`, and `default` conditions, for every subpath)
  is present in the tarball, and every file emitted to `dist/` is included in the packed file
  list

#### Scenario: Each fixture builds and typechecks against an installed, packed artifact
- **WHEN** the minimal, per-subpath, and legacy-root fixtures each `npm install` the
  packed tarball plus their own documented peer set into an isolated `node_modules`
- **THEN** every external package imported by that entry's rolled-up declaration resolves,
  and the fixture's TypeScript compilation and production bundle both succeed

#### Scenario: Fixture versions follow the checkout and lockfile automatically
- **WHEN** a workspace library changes without a release, or an external dependency's locked
  version changes in the root `package-lock.json`
- **THEN** the next packed-fixture run uses the newly packed workspace artifact or exact new
  locked version without a manual fixture-version update

#### Scenario: The negative fixture fails for the right reason
- **WHEN** the negative-case fixture installs the packed tarball without one genuinely
  required peer for the entry it imports
- **THEN** its build fails, and the failure message names the missing peer

#### Scenario: Pull requests run the bounded packed-package smoke suite
- **WHEN** the repository's pull-request workflow validates `@epam/ai-dial-chat-hooks`
- **THEN** it runs the `minimal`, `oauth`, and negative OAuth fixtures, along with the
  package-wide packed export/file, complete audited side-effect manifest, and OAuth
  side-effect-only bundle checks

#### Scenario: The complete matrix remains available without blocking pull requests
- **WHEN** a maintainer invokes the full packed-package Nx target
- **THEN** every published subpath, the legacy root, and the negative fixture are exercised
- **AND** the pull-request workflow does not require that install-heavy full target while
  nightly scheduling remains unconfigured

### Requirement: Library isolation is preserved in every new entry point
Every new entry-point barrel file SHALL NOT import from `apps/*`, an application context,
routing, i18n, a configured `server-api` client instance, auth/session/config modules,
storage, analytics, or any UI-kit component-rendering module. Any hook reachable from a new
entry point that communicates with DIAL Core or invokes host behavior SHALL continue to
accept an already-configured client instance, a narrow structural interface, a callback, or a
resolved value as a parameter — never construct or resolve one itself.

#### Scenario: A new entry-point barrel imports only from within the library or its peers
- **WHEN** `libs/chat-hooks/src/entry-points/*.ts` is linted with
  `@nx/enforce-module-boundaries`
- **THEN** no violation is reported for importing an app, a configured client instance, or any
  host-owned module

#### Scenario: A DIAL-Core-facing hook in a new entry still receives its client as a parameter
- **WHEN** a hook exported from `./sharing`, `./file-manager`, `./catalog`, or any other new
  entry that calls a generated DIAL Core operation is inspected
- **THEN** the operation function itself is a parameter the hook receives, not a client the
  hook constructs, configures, or imports a singleton instance of

### Requirement: Scoped and compatible hook distribution
The package SHALL preserve existing root exports and provide independently consumable scoped
entries with documented peers. Pure utilities and source-content classification SHALL resolve
without unrelated feature peers and meet fixed raw/gzip budgets. Root imports SHALL meet the
same retained-code isolation contract with their documented resolution peers installed.

#### Scenario: Lightweight scoped consumer
- **WHEN** a consumer imports safeDecodeURIComponent or source-content classification through
  its scoped entry
- **THEN** a packed build excludes markdown, renderer, MCP and feature-initialization code.

#### Scenario: Source-content compatibility
- **WHEN** a URL has an inherited object-property extension or a PDF URL has parameterized
  MIME metadata
- **THEN** classification returns a string without throwing and preserves canonical PDF
  routing.

### Requirement: Shared feature initialization
Root and scoped imports SHALL share OAuth event and attachment-cache instances. Published
`sideEffects` metadata SHALL retain required initialization while allowing unused features to
be removed.

#### Scenario: Root subscription and scoped emit
- **WHEN** a consumer subscribes through root and emits through the OAuth entry
- **THEN** the subscriber receives exactly one event from the same module instance.

### Requirement: The repository's app resolves every published subpath

`apps/chat/vite.config.mts` SHALL define, for every subpath in `libs/chat-hooks/package.json#exports` other than `./package.json`, an alias `@epam/ai-dial-chat-hooks/<subpath>` that resolves to `libs/chat-hooks/src/entry-points/<subpath>.ts`. Each SHALL be listed before the root `@epam/ai-dial-chat-hooks` alias, because Vite matches a string alias as a prefix. `apps/chat/tests/chat-hooks-subpath-aliases.spec.mjs` SHALL fail, naming the subpath, when an alias is missing, points elsewhere, or follows the root alias.

#### Scenario: A new subpath without an alias fails the app test

- **WHEN** `libs/chat-hooks/package.json#exports` gains `./widgets` and `apps/chat/vite.config.mts` has no `@epam/ai-dial-chat-hooks/widgets` alias
- **THEN** `chat-hooks-subpath-aliases.spec.mjs` fails and names `widgets`

#### Scenario: Every current subpath resolves in the app

- **WHEN** `apps/chat` imports from any of the 24 published subpaths, including `./source-content`, `./external-services`, `./offline-credentials`, `./preferences` and `./usage-limits`
- **THEN** Vite resolves the import to that subpath's entry file

### Requirement: In-repo consumers import scoped entries only

Code under `apps/chat/src` and `libs/toolset-editor/src`, tests included, SHALL import `@epam/ai-dial-chat-hooks` only through its scoped entries (`@epam/ai-dial-chat-hooks/<entry>`), never through the bare root specifier. This covers static imports, `vi.mock`, namespace imports and `typeof import(…)`. In `eslint.config.mjs`, a `no-restricted-imports` `paths` entry SHALL reject the bare root in import and export declarations, and a `no-restricted-syntax` entry SHALL reject it as the argument of a `vi.*` call, an `import()` expression and a `typeof import()` type in those files. `tools/module-boundaries.spec.mjs` SHALL prove each form.

The root entry SHALL remain published unchanged for external hosts.

#### Scenario: A root import in the app fails lint

- **WHEN** a file under `apps/chat/src` adds `import { useMessageSelectionReply } from '@epam/ai-dial-chat-hooks';`
- **THEN** `eslint` reports `no-restricted-imports` with a message that names the scoped entries

#### Scenario: A scoped import is allowed

- **WHEN** the same file imports `useMessageSelectionReply` from `@epam/ai-dial-chat-hooks/conversation`
- **THEN** `eslint` reports nothing for that import

