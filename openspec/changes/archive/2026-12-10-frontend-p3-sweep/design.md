## Context

- **Baseline.** `origin/development` at `a5ef4f3a2`, in worktree `C:\tmp\f19` on branch `chore/frontend-p3-sweep`. `node_modules` is a junction to the main checkout.
- **Evidence.** `proposal.md` "Why" lists the evidence for each item.
- **Separable parts.** The change has six parts with no code dependency between them. The only order that matters is the archive first: it updates the spec that still cites `ButtonsI18nKeys.Apply`/`Clear`.
- **Existing rule.** The design rules for `apps/chat` already say "do not call `fetch` directly in components or hooks". Nothing enforces it today.

## Goals / Non-Goals

**Goals:**

- One table per confirmation kind in `useDetailsConfirmation`, checked by the compiler for completeness.
- No HTTP call outside `server-api` in `apps/chat/src`, with a lint rule that keeps it that way.
- `model-limits.ts` mappings as tables.
- Settle every F22 question in code: delete what is dead, declare what is undeclared, mark what is a false positive.

**Non-Goals:**

- No change to rendered output, copy, callback order, request options, public lib exports or user-visible strings.
- No change to `scheduled-task-display.ts` (proposal F19.4).
- No Knip `--production` lib reachability fix. That is B23.

## Decisions

### D1 — Archive `catalog-topic-filter-and-folders` first

Run `openspec archive catalog-topic-filter-and-folders -y`, then format and validate.

Its last open task (7.4: `validate:specs`, `verify:full`, `build:quiet`) is replaced by evidence:

- #10066 passed CI on merge;
- `validate:specs` runs here after the archive.

The task is ticked with a note that cites both.

*Alternative:* edit the main `catalog-mobile-browse-settings` spec by hand. Rejected: the unarchived change already holds the correct delta, and a hand edit would make the later archive conflict.

### D2 — `useDetailsConfirmation`: one table, built inside the hook

The handlers close over hook state (`item`, the pending levels, `publishedFolders`, `selectedUnpublishFolder`, `texts`, the callbacks). So each table entry is a function of a context object that the hook builds. The action and the copy read different values, so there are two contexts; that keeps each `useCallback`/`useMemo` dependency list exactly what it reads today:

```ts
interface ConfirmationRunContext {
  item; onDelete; onUnshare; onRevokeShare; onLogout; onUnpublish; onRepair;
  pendingApiKeyDeleteLevel; pendingLogoutLevel; publishedFolders; selectedUnpublishFolder;
}
interface ConfirmationContentContext {
  item; texts; isUnpublishDirect; pendingApiKeyDeleteLevel;
  publishedFolders; selectedUnpublishFolder; formatFolderLabel;
}
interface ConfirmationEntry {
  /* Resolves to true when the item left the view (only Unpublish can). */
  run: (ctx: ConfirmationRunContext) => Promise<boolean>;
  content: (ctx: ConfirmationContentContext) => ConfirmationContent;
}
const CONFIRMATIONS: Record<DetailsConfirmationKind, ConfirmationEntry> = { … };
```

- **Module and size.** The table is a module-level constant in a sibling file, `hooks/details-confirmation-table.tsx`, because the copy builders return JSX. This keeps the hook under the about-450-line limit that `catalog-details-decomposition` sets for each module. The new file is not exported from `src/index.ts`, as that spec requires.
- **Hook body.**
  - `handleConfirm` becomes `hasLeftView = await CONFIRMATIONS[confirmation].run(ctx)`.
  - `confirmationContent` becomes `confirmation == null ? null : CONFIRMATIONS[confirmation].content(ctx)`.
  - `run`'s result alone decides `onClose()`: `Delete` and `Unshare` resolve `true`, so the former `CONFIRMATIONS_REMOVING_ITEM_FROM_VIEW` set is removed.
  - The `useCallback` and `useMemo` dependency lists keep the same values they read today.
- **One reset helper.** `resetPendingConfirmation()` clears the confirmation and the three pending values. It replaces the three duplicated blocks. The `item.id` effect also clears `isConfirming`, so it calls the helper and then does that.
- **The Unpublish entry** keeps its local `isFolderDirect`, single-, every- and some-folder logic inside `content`. It is the only entry that is more than a lookup, and keeping it whole preserves the exact message choice.

*Alternatives:*

- Keep the switches and only extract the reset. Rejected: it leaves the two-places-per-kind problem the plan item names.
- A table of `useCallback`s inside the hook. Rejected: it rebuilds on every dependency change, and the compiler would not check completeness.

### D3 — PDF preview: policy in the hook, request in `server-api`

New file `apps/chat/src/server-api/pdf-preview.api.ts`:

```ts
/** Fetches a PDF for preview; `withExternalCredentials` sends cookies to an allowed cross-origin host and refuses redirects. */
export const fetchPdfPreviewBlob = async (
  url: string,
  { withExternalCredentials }: { withExternalCredentials: boolean },
): Promise<Blob> => { … }
```

- **Adapter body:** the current `fetch` call, the `HTTP <status>` error and `response.blob()`, moved unchanged.
- **Hook:** `usePdfPreviewLoader` keeps origin normalisation and `matchesAllowedOrigin`, and calls the adapter.
- **Specs:**
  - the hook's spec still stubs the global `fetch`, so its cases cover both files unchanged;
  - a small adapter spec pins the two option sets and the error text.

`base.ts`'s `get`/`post` helpers are not used: they target BFF JSON endpoints with CSRF headers, while this request is to an arbitrary document URL.

### D4 — Lint: `no-restricted-globals` for `fetch` in `apps/chat/src`

A new block in `eslint.config.mjs`, with `basePath: workspaceRoot`:

- `files`: `apps/chat/src/**/*.{ts,tsx}`;
- `ignores`: `apps/chat/src/server-api/**`, `**/*.spec.*`, `**/tests/**`;
- rule: `'no-restricted-globals': ['error', { name: 'fetch', message: 'Call a server-api function; app hooks and components do not fetch directly.' }]`.

`no-restricted-globals` is not set anywhere else, so no options are overwritten. Bare `fetch` and `window.fetch` both count:

- `no-restricted-globals` catches the bare global;
- a `no-restricted-properties` entry for `window.fetch` is added to the same block, since `grep` finds none today.

`tools/module-boundaries.spec.mjs` already lints probes from `apps/chat`, so it gains two cases:

- a hook probe that calls `fetch` is reported;
- a `server-api` probe is not.

### D5 — `model-limits.ts` tables

```ts
const BADGE_CLASS_KEY: Record<ModelLimitStatus, 'defaultBadge' | 'warningBadge' | 'errorBadge' | null> = { … };
const BADGE_LABEL_KEY: Record<ModelLimitStatus, keyof ModelLimitsLabels> = { … };
```

- The function signatures and JSDoc stay. `getBadgeClassName` returns `undefined` for a `null` key.
- `ModelLimitStatus` is a lib-local enum, so a module-level table has no cold-load cost. That is unlike `toRunStatus`, whose enum lives in the generated client.

### D6 — Dead code and declarations

- **`ButtonsI18nKeys.Apply`/`Clear`:**
  - delete both members and the `buttons.apply` and `buttons.clear` keys in `en.json`;
  - `grep` confirms no `t('buttons.apply')` string literal and no other locale file.
- **`ApiEndpoints.MODELS`:** delete the member, the `base.spec.ts` assertion, and the `docs/architecture.md` `ApiEndpoints` table row. The `/api/v1/models` endpoint rows stay, because the endpoint exists.
- **`toRootToken`:** drop `export`. The publish-panel README does not list it.
- **Monaco:**
  - remove `monaco-editor` and `@monaco-editor/react` from the root `dependencies`;
  - remove both from `UI_KIT_EDITOR_PEERS` and reword its comment: since kit 0.16 only `@uiw/react-md-editor` is still reachable from the kit root;
  - `reusable-workflow-exports.spec.ts` keeps both in `FORBIDDEN_PACKAGES`, as a guard that a published manifest never names them.
- **`@nx/devkit`:** add `"@nx/devkit": "24.1.0"` to the root `devDependencies`, the version the lockfile installs and the same as `nx`/`@nx/js`.
- **Lockfile:** run `npm install --package-lock-only --ignore-scripts` in the worktree. This flag writes only `package-lock.json` and never touches `node_modules`.
  - Accept the result only if the diff removes `node_modules/monaco-editor`, `node_modules/@monaco-editor/{react,loader}`, plus any of their dependencies (`state-local`, a nested `dompurify`/`marked`) that nothing else uses, and adds the root `@nx/devkit` entry.
  - Otherwise revert and hand-edit those entries only.
- **`UsageI18nKeys` mirrors.** Put a block comment above the 13 members: they mirror `USAGE_DATA_I18N_KEYS` and the model-limits keys that `chat-hooks` passes to `t()`. Tag each member `/** @public */`.
  - Whether Knip skips an enum member tagged `@public` is checked first, on one member.
  - If it does not, add the 13 names to the `apps/chat` workspace's `ignoreMembers` in `knip.ts` instead, with the same comment.

### D7 — Commits

1. `docs(openspec): archive catalog-topic-filter-and-folders`
2. `refactor(catalog): one table per details confirmation kind`
3. `refactor(chat): fetch PDF previews through server-api, ban bare fetch in the app`
4. `refactor(usage-dashboard): model-limit badge lookup tables`
5. `chore: remove dead keys, endpoint, export and Monaco deps; declare @nx/devkit`
6. `docs: frontend-p3-sweep change and architecture table`

## Risks / Trade-offs

- **[The confirmation table changes behaviour, such as copy, order or a reset]** → The Details specs run by name before and after. The table is moved code with the same expressions; only the dispatch changes.
- **[The lockfile churns beyond Monaco]** → D6 accepts the npm result only when its diff is limited, and falls back to hand edits.
- **[A packed consumer fixture still needs Monaco]** → The kit 0.17.7 manifest has no Monaco peer, and its dist does not import Monaco. The packed fixture runs in CI (`test-packed`), which is the authoritative check. A failure there means restoring the two names.
- **[The worktree cannot run `nx`]** → Tests run with Vitest directly, typecheck with `tsc` on git-ignored configs, and lint with ESLint from the project folder, as in earlier slices. `test-packed` and `verify:full` run in CI.

## Migration Plan

None. Revert the commits to roll back; reverting the lockfile restores Monaco.

## Open Questions

None blocking. Decided by default:

- Archive `catalog-topic-filter-and-folders` here rather than in a separate PR. It is the user's own change and a prerequisite for F22.1.
- Use the `@public` tag rather than `ignoreMembers` for the mirrors, unless Knip ignores the tag.
