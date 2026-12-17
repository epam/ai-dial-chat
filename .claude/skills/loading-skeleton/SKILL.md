---
name: loading-skeleton
description: Build, fix and test the loading skeleton of any UI that renders server-loaded data — a panel, sidebar, page, list, card grid, popup or dropdown that fetches data. Use while writing an OpenSpec change for such a feature (the skeleton is a dedicated task), while implementing a Loading skeleton task or any task that renders fetched data, to replace a spinner with a skeleton, or to audit which surfaces still lack one.
---

# Loading skeleton

The kit owns **how a skeleton looks and behaves**. This skill owns **how a
skeleton lands in this repo**: finding the surface, splitting lib and app
work, labels, tests, docs. Never copy sizes, tones, delays, recipes or version
gates from the kit guide into code comments, docs or this skill — they drift on
the next kit release.

The rules every skeleton must meet are in `.claude/rules/loading-skeleton.md`
and the `loading-skeletons` spec (`openspec/specs/loading-skeletons/spec.md`).
Read both before starting.

**Which path to take:**

- A **new feature** (or a change to one) that renders server data → read
  [references/openspec.md](references/openspec.md), then steps 3–7 while
  implementing. The skeleton ships in the feature's own change.
- **Retrofitting** an existing surface, or an audit → steps 1–7, with
  [references/retrofit-tiers.md](references/retrofit-tiers.md) at step 2.

## 1. Find the surface

For a named surface, start at step 2. To audit, run the scanner:

```sh
node .claude/skills/loading-skeleton/scan.mjs                    # apps/chat + all libs
node .claude/skills/loading-skeleton/scan.mjs catalog chat       # lib folders; `chat` = apps/chat
node .claude/skills/loading-skeleton/scan.mjs --base origin/development
node .claude/skills/loading-skeleton/scan.mjs --json
```

The scanner's own tests run on every PR (`npm run loading-skeleton:scan:test`, in the `Validate agent configuration` job); change `scan.spec.mjs` with the scanner.

| Signal                     | Usually means                                            | Not a candidate when                                                                                         |
| -------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `spinner-for-loading`      | a `Spinner` stands in for server data                    | it shows action progress (submit, upload, refresh button), a whole-route/auth load, or an iframe/viewer boot |
| `nothing-while-loading`    | `return null` / `!isLoading &&` while data loads         | the space is held by something else and nothing jumps                                                        |
| `empty-before-loaded`      | an empty state decided by `.length` with no gate         | the gate lives further up (a parent passes `items` only once loaded)                                         |
| `null-fallback-in-overlay` | `Suspense fallback={null}` near a popup/dropdown         | the overlay has no visible surface until the chunk loads (a modal that mounts after it)                      |
| `non-compliant-skeleton`   | `Skeleton` with `paragraph`/`showTitle`/`avatar`/`color` | never — rebuild it; a public colour prop for a skeleton is also forbidden by the spec                        |

Every hit is a candidate. Read the code and confirm data really loads from
the server before calling it a finding. The spinner, nothing and empty-state
signals skip code within 60 lines of a `useSkeletonTiming`/`SkeletonShimmer`,
so a second surface right next to a timed one can still be missed.

## 2. Pick the change size

Retrofitting only: a plain PR or an OpenSpec change, per
[references/retrofit-tiers.md](references/retrofit-tiers.md).

## 3. Read the kit guide and check the installed kit

1. `getEntityDetails("skeleton")` from the `ai-dial-ui-kit` MCP — the only
   source for scope, height, tones, sizes, rhythm, timing, accessibility,
   `Suspense` and `Dropdown` patterns.
2. The guide marks recipes by the kit version that introduced them, and a
   release can ship one earlier or later than the guide says. Before importing
   a recipe, check that the installed package exports it
   (`node_modules/@epam/ai-dial-ui-kit/dist/src/index.d.ts`) and confirm it
   with `getEntityDetails`.

## 4. Choose the implementation, in this order

1. **The component's built-in loading state** — e.g. `Grid` with
   `loadingAppearance={GridLoadingAppearance.Skeleton}`. It owns its timing;
   do not wrap it in `useSkeletonTiming` too.
2. **An existing composition with the same layout** — reuse, don't copy.
   Search for `*Skeleton` components next to similar surfaces first (for
   example the kit's `SkeletonListRows` for icon-and-label rows, or
   `CardGridSkeleton` in `libs/catalog` for a card grid).
3. **Kit primitives**, composed per the guide, in a `*Skeleton` component next
   to the owning component. Keep it internal (not in `src/index.ts`) unless
   another lib needs it.

One `SkeletonShimmer` per independently loaded region, and one timing per
independently loaded source — `useSkeletonTiming`, unless a kit component
owns the timing (option 1).

## 5. Wire it through lib and app

**Lib** (`libs/*` — no fetching, no i18n, no app knowledge):

- Take `isLoading` (or `is<Source>Loading`) as a prop. The lib never decides
  that data is loading.
- Add a `loadingLabel` (or `<source>LoadingLabel`) to the component's
  `*Labels`, with an English default that names what loads ("Loading run
  history", never just "Loading"). Keep the default next to the lib's other
  label defaults.
- Pass the label down **every** intermediate component to the one that
  renders the shimmer (`.claude/rules/libs.md` "Every declared prop must be
  read").
- JSDoc the new props with their defaults; no skeleton colour prop — tone
  comes from `SkeletonTone`.
- State order: loading → error → empty → content, with error/empty/content
  rendered only once `showContent` is true.
- Chrome (title, tabs, search, footer, Cancel/Close) stays real and usable; a
  control whose action needs the data is `disabled`, not hidden, unless the
  design says otherwise.
- Put `contentClassName` on a wrapper that stays mounted, never on rows that
  remount (menus that reopen, filtered lists, tab panels).
- Crossfade wherever the structure allows: pass `{ crossfade: true }` to
  `useSkeletonTiming`. Render the skeleton on `showPlaceholder` (with
  `placeholderClassName`) and the content on `showContent` as sibling
  conditionals — not a ternary, not content gated on `!showPlaceholder` —
  inside one `relative` slot with no padding of its own, because for
  `SKELETON_REVEAL_DURATION_MS` both are true and the leaving skeleton is laid
  over the content with `absolute inset-0`. Skip it only for a `Suspense`
  fallback and for skeleton items of a kit dropdown or menu.

**App** (`apps/chat`):

- Derive the boolean from the data owner (the query or hook's `isLoading`);
  expose it from the hook when it does not exist yet.
- Add an enum member in the feature's module under
  `apps/chat/src/constants/i18n-keys/` and the key in
  `apps/chat/src/i18n/locales/en.json`; pass `t(<Enum>.<Key>)` into the
  lib's label, or use it directly in an app component. Check `en.json` for an
  identical string first (`all-ts.md`).

## 6. Test it

Drive the timing through the shared helpers in `tools/testing/skeleton.mjs`
(`expectDrawnSkeletonLifecycle`, `expectFastLoadWithoutSkeleton`,
`getSkeletonRevealClassName`), never literal timer values. The example, the
required scenarios and the rules for kit mocks are in
[references/testing.md](references/testing.md); `ConversationList.spec.tsx`
(`libs/conversation-panel`) covers all of them.

## 7. Finish

- Lib `README.md`: the new props, label fields and defaults; the surface's
  own spec when its behaviour changed (Tier B: the delta spec). A surface on
  the `loading-skeletons` spec's pending list comes off it.
- Verify with the `lean-verification` skill (test, lint, typecheck of the
  touched projects), then `npm run validate:docs`.
- In a browser (`run` skill or Playwright), force loading and check both
  breakpoints: the skeleton is taller than 0, nothing jumps when content
  arrives, only the loaded data shimmers. jsdom cannot check geometry.
