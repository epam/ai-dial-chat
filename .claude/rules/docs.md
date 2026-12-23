---
paths:
  - '**/README.md'
  - 'docs/**'
  - '**/package.json'
  - 'libs/*/src/index.ts'
  - 'openspec/specs/**'
  - 'apps/chat-api/src/config/env/**'
  - 'apps/chat-api/.env.template'
  - 'apps/chat-api/src/**/*.controller.ts'
  - 'apps/chat/src/context/**'
  - 'apps/chat/src/pages/**'
  - 'libs/*/src/**/models/**'
  - 'libs/*/src/**/types/**'
  - 'libs/*/src/**/*.types.ts'
applyTo: '**/README.md,docs/**,**/package.json,libs/*/src/index.ts,openspec/specs/**,apps/chat-api/src/config/env/**,apps/chat-api/.env.template,apps/chat-api/src/**/*.controller.ts,apps/chat/src/context/**,apps/chat/src/pages/**,libs/*/src/**/models/**,libs/*/src/**/types/**,libs/*/src/**/*.types.ts'
---

# Documentation accuracy

Ground-truth docs live in `docs/`; every app and lib additionally owns a
`README.md`. All of it is part of the public contract — a README that documents
a prop a component never had is worse than no README, because a caller copies it.

Run the check before finishing any change that touches a README, `docs/**`, a
lib's public API, or a project's `package.json`:

```sh
npm run validate:docs
```

It verifies README coverage and H1/package identity, lib `package.json`
metadata, that a publishable lib's `./styles.css` export matches what the
build emits, that no package is a dependency of one lib and a required peer
of another, that no version spec is left without an upper bound, that no
external package is declared at two different ranges, that no test tool is
declared in a shipped dependency field, that every `peerDependenciesMeta` key
names a declared peer, that every version a lib README cites matches its own
manifest, that `docs/host-install-matrix.md` still matches the manifests it is
generated from, that every relative markdown link resolves, that every
name a lib README imports from its own package is actually exported, that
a lib's public `dial-*` class names and its README agree in both directions,
that no document repeats its H1 or a `##` heading (the sign of a file
spliced into itself by an unescaped `` $` `` in a `replace` call), and that
every repository path a source comment names exists (see "Comment
references" below).
`npm run lint:check` covers none of this; the PR workflow's
`validate_agent_docs` job runs it, so a failure here blocks the merge.

## Update the doc in the same change

Docs go stale silently — nothing fails when a renamed component leaves its
README behind. So the obligation is same-change, not follow-up:

| When you                                                   | Update                                                                                    |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Rename, remove, or add an export in a lib's `src/index.ts` | That lib's `README.md`                                                                    |
| Add the first `.scss`/`.css` to a lib that had none        | Its `./styles.css` export and README import line ([`libs-manifest.md`](libs-manifest.md)) |
| Change a lib's `dependencies` or `peerDependencies`        | `npm run docs:install-matrix`, then commit the regenerated doc                            |
| Rename a prop, change its type, or make it required        | Every README example that passes it                                                       |
| Add, rename, or remove an enum member                      | Every README that lists the members                                                       |
| Add a `*Colors` field or a `*ClassName`/`*Typography` prop | That lib's README where the fields and their defaults are listed                          |
| Add, rename, or remove a public `dial-*` class             | That lib's README class table — `npm run validate:docs` enforces it                       |
| Add or remove a lib/app, backend domain, context, or route | `docs/architecture.md` (see below)                                                        |
| Add or remove an environment variable                      | `apps/chat-api/README.md` and `apps/chat-api/.env.template`                               |
| Change a build output path, port, or npm script            | The root `README.md` and the affected app README                                          |
| Bump a tooling major listed in a version table             | The root `README.md` tech-stack list and `docs/architecture.md`                           |
| Delete a doc                                               | Every link to it — `npm run validate:docs` finds them                                     |
| Add, rename, or remove a doc under `docs/`                 | Its row in the `docs/README.md` index — `npm run validate:docs` enforces it               |

## Keep `docs/architecture.md` current

`docs/architecture.md` is the map of what exists, and it goes stale silently. Update it in the **same change** whenever you:

- add, rename, or remove a library under `libs/` or an app under `apps/`
- add, rename, or remove a backend domain folder under `apps/chat-api/src/` or a controller base path
- add or remove a React context in `apps/chat/src/context/`, a route folder under `pages/`, or an `ApiEndpoints` enum entry
- change a cross-cutting mechanism it describes — auth/session/CSRF, SSE streaming, theming token flow, the overlay protocol, styling tiers, or module boundaries
- change a tooling major version listed in its Monorepo & Tooling table

State what the code does today; when intent and code disagree, say so explicitly (see the `Open` rows in its Decision Log). Deep detail belongs in the specialized doc (`docs/theme-customization.md`, `docs/chat-overlay-migration-guide.md`, `docs/auth/`), with `architecture.md` carrying a summary and a link.

## Examples must compile against the current API

Treat every code fence as if it were type-checked, because nothing else does.

- Every component, prop, type, enum member, and function name must exist with
  that exact spelling.
- Include the **required** props. An example missing a required prop teaches the
  wrong call shape.
- Import each name from the package that actually exports it. `CatalogEntityType`
  lives in `@epam/ai-dial-chat-shared`, not `@epam/ai-dial-catalog`, even though
  the catalog is what renders it.
- Match declared value types — `StarterOption.const` is a `number`, so
  `{ const: '1' }` is wrong.
- Verify a name in the source rather than inferring it from the concept. Real
  drift found in this repo: `EntityBadge` (never existed), `StageType` (the type
  is `Stage`), `QrPlaceholder` (replaced by `QrCode`), `mergeClass` (it is
  `mergeClasses`), `getInitials` (it is `extractInitials`), `CodeBlock` (it is
  `MarkdownCodeBlock`), `BubblePosition.Start` (members are `Bottom`/`Top`),
  `SendOnEnter.ShiftEnter` (it is `MetaEnter`).

```tsx
// Wrong — `buttons` and `StarterButtonsAriaLabels` do not exist; the real API is
// `starters` / `onSelect` / `StarterButtonsLabels`
<StarterButtons buttons={buttons} ariaLabels={ariaLabels} />
```

## Describe what the code does, not what it should do

A plausible-sounding capability that does not exist costs a reader more than
silence. Read the implementation before describing behaviour.

- Do not claim a feature the component lacks — `SidebarPanel` was documented as
  having an "integrated `SearchInput`"; it has no search field at all.
- Do not describe behaviour the lib leaves to the host — `ConversationPanel` was
  documented as grouping "by recency (Today, This Week…)"; it renders the order
  it is given and groups by `isPinned`/`source`.
- Do not document a type that is exported but unreachable — say so, or fix the
  export.
- When intent and code disagree, state the disagreement rather than documenting
  the intent.

## Every lib README has the same shape

1. **H1** — the npm package name, exactly as in `package.json`.
2. **Overview** — what problem it solves and when to reach for it.
3. **Installation** — a `package.json` dependency snippet, followed by the
   `import '@epam/<pkg>/styles.css';` line when the lib ships a stylesheet.
4. **Peer Dependencies** — the required peers.
5. **Components / Hooks / Utilities / Enums / Types** — one subsection per major
   export with a minimal, correct usage example.

Never leave Nx scaffold text ("This library was generated with Nx") in place.

`package.json` must carry `description` (a plain sentence, not the package name)
and `license: "Apache-2.0"` at the head of the manifest, next to `name` and `version` — see
[`libs-manifest.md`](libs-manifest.md).

## Comment references

A comment that points at a moved or deleted file sends the reader nowhere,
and the compiler never notices. `npm run validate:comments` (also the last
step of `validate:docs`) reads every comment in the tracked sources under
`apps/`, `libs/`, `tools/` and `scripts/` through the TypeScript AST and
fails on a path under `apps/`, `libs/`, `tools/`, `scripts/`, `docs/`,
`openspec/` or `.github/` that does not exist. It normalizes paths the way
`validate:specs` does: globs, placeholders, trailing `/`, extensionless
module specifiers and `:line` suffixes are fine.

- **Skipped:** a sentence with a historical word (the list under "Spec
  references" below), two extensionless segments (`tools/list` is an MCP
  method), a path relative to a folder above the file (a fixture's
  `node scripts/run.mjs`), a path git ignores, and the generated
  `libs/chat-api-client/src/generated`.
- **Archived OpenSpec changes:** cite `openspec/changes/archive/<date>-<name>/`;
  `openspec/changes/<name>/` stops existing when the change is archived.
- **Allowlist:** an example path that is not a file here goes in
  `scripts/comment-references.allow.json` as
  `{ "reference": "<path or * pattern>", "file": "<source or * pattern>", "reason": "<why>" }`.
  `reason` is required; an entry that matches nothing is reported.

Tests: `npm run validate:comments:test`.

## Spec references

`openspec/specs/*/spec.md` is checked by two scripts
(`openspec/changes/**` is historical and never scanned). Neither runs as a PR
workflow step, so run `validate:specs` locally before opening a PR:

```sh
npm run validate:specs  # local check; fails on drift
node scripts/spec-impact.mjs  # advisory; --base <ref>, default origin/development
node --test scripts/validate-spec-references.spec.mjs scripts/spec-impact.spec.mjs
```

`validate:specs` reads every inline `code` span and **fails** only on
cheap, high-confidence drift: a repo path under `apps/`, `libs/`, `tools/`,
`scripts/`, `docs/`, `openspec/` or `.github/` that does not exist (globs,
`<placeholder>`/`{placeholder}` segments, trailing `/` and extensionless module
specifiers are fine), and a `namespace.key` whose sentence calls it an i18n /
translation / locale key, whose namespace exists in `en.json`, but whose full
key does not. It **warns** (never fails) on `path:12` / `path#L12` line
numbers — line numbers rot on the next edit, so do not put them in specs; name
the file and the symbol instead — and on PascalCase/camelCase identifiers found
nowhere under `apps/ libs/ tools/ scripts/`.

- **Historical references:** a span is skipped when its sentence contains
  removed, no longer, previously, supersede(s/d), former(ly), legacy,
  replaced by, renamed, relocated, moved from, used to, deleted, never,
  there is/are no, does/do not exist, or SHALL NOT exist/introduce/add. Write
  "the former `apps/chat/src/x.ts`" rather than citing a deleted file as current.
- **Allowlist:** a reference that is intentionally not a file in this repo (an
  MCP method such as `tools/list`, a path inside a skill package or DIAL Core)
  goes in `openspec/spec-references.allow.json` as
  `{ "reference": "<token or * pattern>", "spec": "<capability or list>", "reason": "<why>" }`.
  `reason` is required; an entry that matches nothing is reported so it can be
  removed.

`scripts/spec-impact.mjs` lists specs whose referenced files changed in the diff while
neither the spec nor a delta spec for that capability did, ranked by changed
files. Broad directories (fewer than four literal segments), hub files cited by
more than 20 specs, and `openspec/` references are ignored. It never fails.

The script itself stays advisory, but its `--json` output feeds a blocking
review gate: the Existing-spec conformance gate in `code-review-and-quality`
(run by the `agents/code-review` PR agent and by `opsx:apply` before the last
task closes) reads the requirements of each listed spec, plus specs found by
grepping the changed names, and fails the review when the diff breaks one
without a delta spec under `openspec/changes/<change>/specs/<capability>/`
that modifies or removes it.
