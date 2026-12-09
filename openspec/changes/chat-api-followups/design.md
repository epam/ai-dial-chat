## Context

The baseline is `origin/development` at `a6ebde20e`.

## Decisions

### D1 — One rule entry

ESLint flat config replaces a rule's options instead of merging them. The selector therefore goes into the existing `no-restricted-syntax` entry for `src/**/*.ts`, which ignores specs and `tests/`, and not into a second entry. A temporary `v as string` was reported, and the two helpers pass with their disables.

### D2 — Publish split

`publish.service.spec.ts` has module scope at lines 1–92, `describe('PublishService')` at 94–1086 (`publish` and `checkPublishTarget`), and the dependencies describe at 1088–1689. The cuts are:

- `publish` is cut between lines 598 and 600, giving request-shape cases (100–598) and target, encoding and error cases (600–944). Both files reopen `PublishService` > `publish` with the `beforeEach` of lines 95–97.
- `checkPublishTarget` (947–1085) reopens `PublishService`.
- The dependencies describe moves whole, with its doc comment.

The new files stay in `publish/tests/`.

### D3 — Generation move

`git mv` moves each spec. Every `from './x'` becomes `'../x'` and every `'../x'` becomes `'../../x'`. None of the specs uses `__dirname` or a dynamic relative import.
