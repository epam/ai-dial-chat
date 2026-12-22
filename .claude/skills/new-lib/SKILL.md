---
name: new-lib
description: Create a new library under libs/ that installs as one package and passes every repository gate on the first push — manifest metadata, exports and styles.css, dependencies vs peers, the type:* tag, tsconfig and Vite wiring, the app alias, README shape, and the docs/architecture.md and root README rows. Use when asked to add, create or scaffold a lib or package, or when a new feature needs its own lib. To move existing app code into a lib, follow .claude/rules/apps.md "Moving app code into a lib" instead.
---

# Create a library

A lib here is a host-agnostic npm package that `apps/chat` and external hosts
install. Most of what can go wrong is not in the code: a manifest that npm
publishes broken, a missing tag lint rejects, a README `validate:docs` fails.
This skill walks the full set once.

**Before you start**

- Is a new lib needed? A component that fits an existing feature lib or
  `libs/chat-shared` goes there (`.claude/rules/apps.md`). Moving app code
  follows `.claude/rules/apps.md` "Moving app code into a lib".
- A new user-facing feature goes through OpenSpec (`opsx:propose`); the lib is
  one of its tasks.
- Read `AGENTS.md` "Library isolation" and `.claude/rules/libs-manifest.md`.
  `.claude/rules/libs.md` loads by itself once you edit the lib's `.ts`.
- `AGENTS.md` asks for the `nx-generate` skill before any scaffolding. The
  workspace has no local generator, and `@nx/react:library` output does not
  match these conventions. If you use it, reconcile every file below with a
  sibling lib afterwards.

## 1. Name it

| What       | Form                   | Example                                          |
| ---------- | ---------------------- | ------------------------------------------------ |
| Folder     | `libs/<name>`          | `libs/onboarding-tour`                           |
| Package    | `@epam/ai-dial-<name>` | `@epam/ai-dial-onboarding-tour`                  |
| Nx project | the package name       | `npm exec nx test @epam/ai-dial-onboarding-tour` |

## 2. Copy the closest sibling

Pick the existing lib most like the new one (a UI lib with styles:
`libs/onboarding-tour`; a page-sized feature: `libs/projects`) and copy its
project files, then rename every occurrence of the old name:

- `package.json`, `eslint.config.mjs`, `tsconfig.json`, `tsconfig.lib.json`,
  `tsconfig.spec.json`, `vite.config.mts`
- `src/index.ts` (the public barrel), `src/test-setup.ts`, `src/vite-env.d.ts`

Do not copy `dist/`, `out-tsc/`, `test-output/` or any source.

## 3. The manifest

All of it is in `.claude/rules/libs-manifest.md`; the points people miss:

- `description` (a plain sentence, no trailing period) and
  `"license": "Apache-2.0"` right after `name` and `version`. `version` stays
  `0.0.1` and `private: true`.
- `nx.tags`: `publishable` and exactly one `type:*` — new feature libs take
  `type:ui` (`.claude/rules/libs.md` "Nx `type:*` tag").
- `sideEffects` declared (`.claude/rules/bundle-performance.md`).
- `exports` target only files the build emits (`dist/index.*`). Leave out
  `./styles.css` until the first `.scss`/`.css` lands, then add it and the
  README import line in the same change.
- Every package the lib imports at runtime is a `dependency`; a peer only when
  the host must share the instance (`react`, the UI kit). Every range has an
  upper bound and matches the range other libs declare.

## 4. Wire it into the workspace

Follow the neighbouring entries in each file:

1. `tsconfig.base.json` `paths` — the package specifier.
2. Root `tsconfig.json` `references` — `./libs/<name>`.
3. When `apps/chat` imports it: a `references` entry in
   `apps/chat/tsconfig.app.json` (`../../libs/<name>/tsconfig.lib.json`) and a
   `resolve.alias` in `apps/chat/vite.config.mts` pointing at
   `libs/<name>/src/index.ts`.
4. `npm install` so the workspace link and `package-lock.json` update. Commit
   the lockfile change. Fix a `cannot find module` in `tsconfig.base.json` and
   the lib's `package.json`, never in `node_modules`.

Vitest needs nothing: the root `vitest.config.mts` globs every
`libs/*/vite.config.mts`.

## 5. Document it

- `libs/<name>/README.md` in the shape `.claude/rules/docs.md` requires: H1 =
  package name, Overview, Installation (plus the stylesheet import when there
  is one), Peer Dependencies, one subsection per export with an example that
  compiles. No Nx scaffold text.
- A row in the root `README.md` "Libraries" table and in the
  `docs/architecture.md` "Libraries" table, in alphabetical order.
- Changed `dependencies`/`peerDependencies` → `npm run docs:install-matrix` and
  commit the result.
- Exported components follow the lib rules from the first commit: `*Labels`
  with English defaults, `*Colors` through `buildCssVars`, `*ClassName`
  typography defaults, JSDoc on every export (`.claude/rules/libs.md` and the
  `i18n-strings` skill; `npm run validate:lib-theming` checks the theming).

## 6. Verify

```sh
npm exec nx lint  @epam/ai-dial-<name>
npm exec nx test  @epam/ai-dial-<name>
npm exec nx build @epam/ai-dial-<name>
npm run validate:docs
npm run lint:boundaries:test
npm run knip
```

Then typecheck the app if it imports the lib (the `lean-verification` skill has
the exact commands). A `validate:docs` failure names the manifest rule it
broke; fix the manifest, not the check.
