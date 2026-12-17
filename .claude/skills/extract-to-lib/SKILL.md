---
name: extract-to-lib
description: Move reusable code from apps/* into a lib (usually libs/chat-hooks) without changing any entry point's peer set, losing tests, or leaving docs and specs pointing at the old path. Finds app enums, types, constants and helpers that duplicate or should live in a lib, checks whether a design doc keeps them host-owned, picks the module and entry point, moves code and tests, rewires imports, and updates README, specs and docs. Use when asked to move, extract or share app code with another host, to deduplicate an app type against a lib, or when `npm run validate:lib-duplicates` fails.
---

# Extract to lib

What belongs in a lib and what stays in the app is set by `.claude/rules/apps.md`
"Reuse before you declare" and `AGENTS.md` "Library isolation". This skill is
the order of the move and the traps that broke earlier ones.

## 1. Find candidates

- `npm run validate:lib-duplicates` lists app enums that re-declare a lib enum,
  "mirrors" comments, and app components that import nothing from the app.
- For a folder (`apps/chat/src/utils`, `types`, `models`, `components`), a file
  that imports no `i18next`/`translation-keys`, `server-api`, route, storage
  key or app context is a candidate.
- Grep each candidate's exported names under `libs/*/src`. A same-shaped type
  or same-valued enum a lib already exports is a duplicate: delete the app copy
  and import the lib's — nothing moves.

## 2. Check it is not host policy

Search `docs/` and `openspec/specs/` for the function name and its file path.
A doc that records the rule as host-owned (an id parser, an ownership or
routing decision, notification copy) wins: it stays in the app, even when two
hosts' copies look alike. Only the parts the doc calls shared move.

## 3. Pick the module and the entry point

- Next to its domain in the lib (`scheduled-task/`, `catalog/`, `shared/`), one
  file per concept, kebab-case. Same-lib imports are relative, never through
  the lib's own package name.
- Export it from the root `index.ts` **and** the subpath entry in
  `src/entry-points/` whose peers already cover every package the code imports
  — check the README's entry-point-to-peer matrix. A move must not add a peer
  to any entry point; if none fits, keep the code out of that entry.
- A component goes to its feature lib or `libs/chat-shared`, never
  `libs/chat-hooks`, under `.claude/rules/libs.md` (`*Labels` defaults copied
  from `en.json`, `*Colors`, `*ClassName`); the app keeps a thin adapter.
- A component in a lib that cannot import `chat-hooks` takes plain props
  (`isVisible`, `retryMessage`), not a `chat-hooks` enum; the app adapter maps
  the enum to them.

## 4. Move code and tests together

- `git mv` a file that moves whole, so history follows; otherwise cut the
  block and leave what stays.
- Move the matching `describe` blocks into `tests/` beside the new module;
  replace app-only test helpers with a small local stand-in.
- When the lib returns a lib enum, the app's copy mapping (lib kind → app
  notification noun) stays in the app.
- JSDoc on every export and interface field (`.claude/rules/libs.md`).

## 5. Rewire the app

- Merge the new names into the file's existing import from that lib.
- Drop casts that only bridged the old app type to the lib type.
- Delete the app file once nothing imports it; grep the old path.

## 6. Docs, specs, verification

- A README section per new export: what it returns, where it is available
  (root and subpath), a minimal example that compiles.
- Fix every `openspec/specs/**` and `docs/**` reference to the old path or name
  (`.claude/rules/docs.md`).
- `npm run validate:docs`, `npm run validate:specs`,
  `npm run validate:lib-duplicates`, then lint and typecheck the lib and the
  app through the `lean-verification` skill — in a worktree, its "Verifying in
  a git worktree" section first, or Nx checks the main checkout.

## 7. Traps

Each of these broke or nearly broke a move:

- **Object-literal test mocks.** An app spec with
  `vi.mock('@epam/…', () => ({ … }))` hides every export it does not list —
  including what the app now imports from that lib. Grep `apps/**/*.spec.tsx`
  for such mocks of the target lib and add the new export with
  `importOriginal`.
- **Module-level reads of another lib.** A `Record` or `Set` built from another
  lib's enum at import time crashes every test that mocks that lib without the
  enum. Build it inside the function, or keep the enum in the same lib.
- **Hidden peers.** A relative import can pull a module whose own imports add a
  peer to the entry point (`usage/usage-banner-source.ts` imports
  `@epam/ai-dial-conversation-input`). Move the shared piece to a
  dependency-free module and re-export it from the old one.
- **New runtime imports.** `createPortal` needs `react-dom` as a peer. A package
  the lib's `package.json` does not declare is added in the same change, with
  `npm run docs:install-matrix` and the README peer list.
- **App tests of moved code.** Move or delete the app spec, or `nx typecheck`
  fails on an import the app module no longer exports.
- **Router internals are routing.** Reading react-router's `history.state.usr`
  is router knowledge even with no router import; a pure query-string rewrite
  of `window.location` can move. Split such a file
  (`getCurrentRouterState` stayed, `getCleanedLocationTarget` moved).
- **A label the kit ignores.** A kit `Button` with a string `label` names itself
  from it and drops `aria-label`; do not carry that `aria-label` into a lib
  `*Labels` field. Check the rendered accessible name.
- **Docs that say "keep in the app".** A guide that keeps a callback in the host
  may still let it call a lib helper; update the guide to name the helper
  rather than moving the callback.

## 8. Report

What moved (name, module, entry points), what was deleted as a duplicate, what
stayed host-owned and why, and any behaviour difference a host gets by
adopting the lib version.
