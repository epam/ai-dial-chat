---
paths:
  - 'libs/*/package.json'
  - 'libs/*/README.md'
  - 'libs/*/vite.config.mts'
applyTo: 'libs/*/package.json,libs/*/README.md,libs/*/vite.config.mts'
---

# Lib manifests

What a lib's `package.json` declares — metadata, `dependencies` vs `peerDependencies`, and the `exports` / `./styles.css` contract. `npm run validate:docs` enforces most of it. Code conventions for lib sources (Nx `type:*` tag, isolation exceptions, JSDoc, theming) are in [`libs.md`](libs.md).

## package.json requirements

Every lib under `libs/` must have these two fields in its `package.json` (`npm run validate:docs` checks both):

- **`"license"`** — must be `"Apache-2.0"`.
- **`"description"`** — a short, plain-English sentence (no period at the end) describing what the lib does. Do not use the lib's package name as the description.

Put them at the head of the manifest, next to `"name"` and `"version"`, as below. The order is a readability convention; nothing checks it.

```json
{
  "name": "@epam/ai-dial-example",
  "description": "Short description of what this lib provides",
  "version": "0.0.1",
  "license": "Apache-2.0"
}
```

The `nx.tags` entry (exactly one `type:*` tag) is in [`libs.md`](libs.md) "Nx `type:*` tag", because the tag decides what the lib's code may import.

## `dependencies` vs `peerDependencies`

A lib is a normal npm package: if it imports something at runtime, it declares
it and npm installs it. A peer is the narrow exception — a package the **host
also names**, where a second copy would be a bug rather than a waste.

**No third-party package is a peer.** Icons, markdown, syntax highlighting,
PDF, MCP, editors, grids — every implementation library goes in
`dependencies` of the lib that imports it. A host installs one package and
renders; it does not assemble a laundry list of transitive peers. Adding a
third-party peer needs a written reason in the change's design doc.

These are the peers:

| Peer                               | Why                                                                                             |
| ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| `react` / `react-dom`              | one renderer per app, always                                                                    |
| `@epam/ai-dial-chat-shared`        | the shared types/utils/context layer every host imports directly                                |
| `@epam/ai-dial-ui-kit`             | the design-system singleton                                                                     |
| `@epam/ai-dial-react-file-manager` | an AG-Grid-backed component a host renders itself; two AG Grid copies break module registration |
| `@epam/ai-dial-chat-hooks`         | a host installs it as a scenario root of its own, and its hooks hold the conversation state     |

**Everything else goes in `dependencies`** — third-party implementation
libraries, and sibling libs under `libs/` that a host never names (`sidebar`
inside `conversation-panel`, `attachment-input` inside `conversation-input`).
A host installs one package and renders.

### A sibling lib is a dependency, and the fixture has to pack it

Publishing resolves a sibling spec to the release version, which exists on the
registry, so a published package is fine either way. The catch is local: a
tarball packed from `dist/` names a version that was never published, so
`npm install` on it alone dies with `ETARGET`. While siblings were peers this
never showed, because `--legacy-peer-deps` skips peers entirely.

`tools/attachment-canvas-consumer-fixture` therefore packs the transitive
closure of a lib's workspace `dependencies` and hands every tarball to one
`npm install`, which lets npm satisfy each spec from the local tree. If you add
a workspace dependency to a lib the fixture covers, nothing extra is needed —
the closure is computed from the manifests. If you make the fixture cover
another lib, keep that behaviour.

### Every version spec needs an upper bound

A spec that does not cap the major accepts the next breaking release, so it
constrains nothing that matters — npm stays silent and the host finds out at
runtime. Declare the range the lib is actually built against, normally a caret.

`"*"` is the obvious form, and it sat on `@epam/ai-dial-ui-kit` in 11 libs —
enough for a kit major to reach a host unannounced. `">=0.0.14"` is the same
defect written longhand, which is how `chat-hooks` accepted any
`@epam/pdf-highlighter-kit` while every lib that actually used it wanted
`^0.0.18`. `"latest"` and `"x"` are the same thing again.

The one exception is a sibling under `libs/`: `tools/publish-lib.mjs` rewrites
workspace-lib specs to the release version, so a placeholder there never
reaches npm.

A README that annotates a peer with a version must quote the manifest's range
verbatim — that is the number a host copies. `npm run validate:docs` fails on
an unbounded spec, and on a README citing a range its manifest no longer
declares (`chat-hooks` advertised `@epam/pdf-highlighter-kit ^0.0.18` and
`react-file-manager ^0.2.0-dev.10` after both manifests had moved on).

### One external package, one range

A host installs a single copy of a third-party package however many libs name
it, so two libs naming it at different ranges either agree by luck or push the
host back to the `resolutions` pin the section below is about. This is the same
defect as a split role, written in version specs.

It reached the main line as scaffolding drift: each new lib pinned
`@epam/ai-dial-ui-kit` at whatever the kit was that week, leaving
`^0.14.0-dev.15`, `^0.14.0-dev.30` and `^0.14.0-dev.37` declared at once, and
`react` at `^19.0.0`, `^19.2.6` and `^19.2.7`. None of those was a statement
about what the lib needed.

Declare the one range the workspace is built against — for a kit entry gated
behind a feature (`/editors`, `/grid`), that is the release containing it, not
the dev prerelease it first appeared in. Prefer a published release over a
`-dev.N` prerelease: a caret on a prerelease lets a host resolve to another
prerelease. `npm run validate:docs` fails on a package declared at two ranges;
siblings under `libs/` are exempt, their spec being a placeholder.

### One package, one role

A package must never be a `dependency` of one lib and a required peer of
another. npm is then free to install two divergent copies beside the host's own,
and the host's only escape is a `resolutions` pin. This is the exact defect that
reached the main line: `conversation-panel` was the lone lib with
`@epam/ai-dial-ui-kit` in `dependencies` while 26 peered it, so every embedding
application carried

```json
"resolutions": { "@epam/ai-dial-ui-kit": "0.14.0-dev.41" }
```

`npm run validate:docs` fails on a split role; run it before opening a PR.

### Optional peers are for scoping an install, not for hedging

`peerDependenciesMeta.optional` means _this entry point does not need the
package_. It is the right tool when a lib has real entry points whose
dependency sets differ — `chat-shared` (`.` / `./markdown` / `./file-manager`,
with an entry-point-to-peer matrix in its README) and `chat-hooks` (feature
packages a conversation-only host never installs) are the two reference cases.

It is the wrong tool for a package the lib imports unconditionally: `npm
install` then succeeds and the failure surfaces later, in the consumer's
bundler. If a lib always imports it, it is a `dependency` — optional-but-always-
needed is just a required peer with the warning suppressed.

A lazily imported package is still a `dependency`. Lazy loading governs which
chunk it lands in, not who installs it — `attachment-canvas` keeps its PDF and
syntax-highlighter engines in on-demand chunks while declaring both as
dependencies, and `tools/attachment-canvas-consumer-fixture` proves the boundary
holds.

### A meta-only optional peer declares nothing

`peerDependenciesMeta` annotates `peerDependencies` and nothing else. A key with
no matching peer entry is metadata npm ignores outright, so the manifest reads
as a deliberate "this one is optional" while putting the package on no install
list at all — and the lib imports it regardless. That is how `chat-hooks`
shipped `@mcp-ui/client` in its meta block alone while its MCP entry point
imported it.

Pick a real role: declare the peer (marked optional when an entry point can do
without it), or move it to `dependencies`. `npm run validate:docs` fails on a
meta-only orphan.

### Test tooling never reaches the manifest a host installs

`dependencies` and `peerDependencies` are the consuming application's install
list. A runner named in either is installed into every host or warned about on
every install, which is how `chat-shared` came to publish `vitest: "~4.1.0"` as
a **required** peer — an embedding host was told it had to add a test runner to
render a chat column.

Vitest, Testing Library, Playwright, jsdom and their `@types/*` belong in
`devDependencies`, which is never published to a consumer's tree. The same goes
for anything else only the workspace runs: linters, generators, build plugins.
`npm run validate:docs` fails on a test tool in either shipped field.

## Every `exports` target must be a file the build emits

Nothing in this workspace resolves a lib through its own `exports` map. Every
in-repo consumer — `apps/chat`, the lib's own Vitest suite, a sibling lib —
resolves the bare specifier straight to `src/index.ts` through a
`resolve.alias` or the `@epam/source` condition. npm then publishes an
`exports` map without checking that any of it resolves. So a target naming a
file that does not exist is invisible from inside the repo, green in CI, and
broken for every downstream host — which is exactly what happened: nine libs
declared `"./styles.css": "./dist/style.css"` while Vite emits `index.css`,
and every embedding application had to add a bundler alias per package
([issue #8719](https://github.com/epam/ai-dial-chat/issues/8719)).

**Vite lib builds in this workspace emit `index.*`.** The outputs are
`dist/index.js`, `dist/index.d.ts`, and — when the lib has any stylesheet —
`dist/index.css`. There is no `style.css`. Write the manifest against those
names. How a `vite.config.mts` gets there depends on its entries:

- **One entry:** `build.lib.fileName: 'index'` names the CSS `index.css` too.
- **Several entries** (`build.lib.entry` an object, `fileName` a function or
  unset): Vite names the CSS after the package (`ai-dial-<name>.css`), so the
  config must set `build.lib.cssFileName: 'index'`, as `catalog`, `chat-shared`
  and `projects` do. The one exception is `attachment-canvas`, whose
  `cssCodeSplit: true` emits one stylesheet per entry, `index.css` for its
  `index` entry.

A lib without any stylesheet (`chat-hooks`) needs neither.

### The stylesheet export

A lib with **any** `.scss` or `.css` under `src/` ships a stylesheet and must
export it as `./styles.css`, placed directly after `./package.json`:

```json
{
  "exports": {
    "./package.json": "./package.json",
    "./styles.css": "./dist/index.css",
    ".": {
      "@epam/source": "./src/index.ts",
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js",
      "default": "./dist/index.js"
    }
  }
}
```

`import '@epam/<pkg>/styles.css'` must work with no bundler alias in the host.
A lib with no stylesheets must not declare the export at all — an export
pointing at a file the build never emits is the same defect in the other
direction.

Document the import in the README, directly under the Installation snippet:

````md
Import the stylesheet once in the consuming app:

```ts
import '@epam/ai-dial-example/styles.css';
```
````

### When you add the first stylesheet to a lib

A lib that had no CSS starts emitting `dist/index.css` the moment its first
`.module.scss` lands. Add the `./styles.css` export and the README line in the
**same change** — nothing else will tell you, since no in-repo consumer imports
it.

### What catches a mistake, and when

`tools/publish-lib.mjs` verifies that every `exports` target and every
`main`/`module`/`types` entry exists in `dist/` before it writes the
publish-ready manifest, and aborts the publish otherwise. That is a **release**
gate, not a PR gate — it stops a broken package from reaching npm, but it will
not tell you during review. Get the manifest right when you write it.

`tools/attachment-canvas-consumer-fixture` is the one project that installs a
packed tarball and builds against the real `exports` map. Reach for that
pattern when a lib's published boundary carries load beyond entry-point
existence — lazy chunk splitting, a stylesheet that must stay free of vendor
selectors — as `libs/attachment-canvas/tests/package-boundary/` does.
