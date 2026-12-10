## 1. Lint guard

- [x] 1.1 Add the selector to the existing `no-restricted-syntax` entry, and add the reasoned disables to `toDialDescription` and `toUploadBody`. Done: ESLint over `apps/chat-api/src` has 0 errors. A temporary `v as string` was reported. The 32 `no-non-null-assertion` warnings were already there.

## 2. Publish service spec split

- [x] 2.1 Split `publish.service.spec.ts` into `publish.service.{publish-request,publish-target,check-target,dependencies}.spec.ts` and `publish-service.fixtures.ts`, and give the fixtures explicit return types. Done:
  - 69/69 tests, with names identical to the baseline;
  - 62 `it` calls;
  - each file passes alone (22, 20, 6 and 21 tests);
  - typecheck shows only the 5 known errors.

## 3. Generation specs move

- [x] 3.1 Move the 11 sibling specs of `conversations/generation/` into `tests/` and rebase their imports. Done:
  - 116/116 tests, with names identical to the baseline;
  - lint clean;
  - `docs/responses-api-integration.md` updated.

## 4. Close-out

- [x] 4.1 Run `npm run validate:docs`, `npm run validate:specs` and `openspec validate chat-api-followups --strict`.
