---
name: loading-skeleton
description: Build, fix and test the loading skeleton of any UI that renders server-loaded data. Use whenever a feature adds or changes a panel, sidebar, page, list, card grid, popup or dropdown that fetches data — including while writing an OpenSpec proposal/design/specs/tasks for such a feature (the skeleton is a dedicated task) and while implementing a Loading skeleton task or any task that renders fetched data. Also use to replace a spinner with a skeleton, audit which surfaces still lack one (scanner for spinners standing in for data, empty states that flash before the data, `fallback={null}` in overlays, skeletons using the kit's paragraph/avatar/color shortcuts), or test skeleton timing with the shared helpers.
---

# Loading skeleton

The kit owns **how a skeleton looks and behaves**. This skill owns **how a
skeleton lands in this repo**: finding the surface, splitting lib and app
work, labels, tests, docs. Never copy sizes, tones, delays or recipes from the
kit guide into code comments, docs or this skill — they drift on the next kit
release.

The rules every skeleton must meet are in `.claude/rules/loading-skeleton.md`
and the `loading-skeletons` spec (`openspec/specs/loading-skeletons/spec.md`).
Read both before starting.

**Which path to take:**

- A **new feature** (or a change to one) that renders server data → section
  0, then steps 3–7 while implementing. The skeleton ships in the feature's
  own change; the tiers in step 2 do not apply.
- **Retrofitting** an existing surface, or an audit → steps 1–7.

## 0. A new feature in an OpenSpec change

What each artifact must say about loading — proposal, design, delta spec and
tasks — is set by the skeleton rules in `openspec/config.yaml` (`rules:`), which
`openspec instructions` hands to `opsx:propose`. That file is the only source;
check each artifact against it before moving on.

The tasks rule asks for one `Loading skeleton: <surface>` task inside the
surface's own slice. Shape it like this (keep the line that fits the surface —
lib or app):

```md
- [ ] 2.3 Loading skeleton: <surface>. Follow the `loading-skeleton` skill.
      Lib: `isLoading` + `labels.loadingLabel` (default `'Loading <thing>'`) on
      `<Component>Props`, threaded to `<ComponentThatDrawsIt>`, filled by
      `<app container>` with `t(<Domain>I18nKeys.<Key>)` (`<namespace>.<key>`).
      App component: `t(<Domain>I18nKeys.<Key>)` directly.
      Reuse `<Composition>` / add `<Name>Skeleton`; error/empty/content only once
      `showContent`.
      Verification: `npm run test:file -- <path>/tests/<Component>.spec.tsx` —
      `expectDrawnSkeletonLifecycle` (rows and empty state) and
      `expectFastLoadWithoutSkeleton` from `tools/testing/skeleton.mjs`.
```

Do not add the browser check of step 7 as a task — the config forbids manual
testing tasks. Do it while implementing.

**During `opsx:apply`:** when a task is a `Loading skeleton: …` task, or any
task makes a surface render fetched data, invoke the `loading-skeleton` skill
again and work through steps 3–6 for that task before marking it done.
Implement the surface and its skeleton in the same slice, so the surface never
exists without one.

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

After changing a signal, run its fixture tests:
`node --test .claude/skills/loading-skeleton/scan.spec.mjs`.

Every hit is a candidate. Read the code and confirm data really loads from
the server before calling it a finding. The spinner, nothing and empty-state
signals skip code within 60 lines of a `useSkeletonTiming`/`SkeletonShimmer`,
so a second surface right next to a timed one can still be missed.

## 2. Pick the change size

This is for retrofitting an existing surface. A new feature carries its
skeleton in its own change (section 0).

| Tier                    | When                                                                                                                                                                                                                                                                              | How                                                                                                                                               |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A — plain PR**        | one loading source; a kit built-in or an existing repo composition fits; the lib already takes `isLoading`, or adding it plus a `loadingLabel` is the only API change; no control changes behaviour while loading                                                                 | implement directly, following steps 3–7                                                                                                           |
| **B — OpenSpec change** | several independently loaded sources, or a `Suspense` wait plus a data wait; the app needs a new loading flag (a hook change); the lib API changes beyond a label; controls are disabled/hidden while loading or need a product decision; an existing spec rule would be narrowed | `opsx:propose`, **one change per lib** (group that lib's surfaces), never one change per page and never one umbrella change for the whole rollout |

The `scheduled-tasks-loading-skeletons` change is the Tier B reference — look
for it under `openspec/changes/`, or under `openspec/changes/archive/` once it
is archived. Its `design.md` records one timing per source, internal
compositions, disabled header actions and the reveal-fade edge case.

## 3. Read the kit guide and pin the version

1. `getEntityDetails("skeleton")` from the `ai-dial-ui-kit` MCP — the only
   source for scope, height, tones, sizes, rhythm, timing, accessibility,
   `Suspense` and `Dropdown` patterns.
2. Read `@epam/ai-dial-ui-kit` in the root `package.json`. The guide marks
   recipes by the kit version that introduced them, and a patch release can
   ship one earlier than the guide says (the installed kit already exports
   `SkeletonListRows`). Do not trust a version gate from the guide or this
   file: check that the installed package exports the name
   (`node_modules/@epam/ai-dial-ui-kit/dist/src/index.d.ts`) and confirm it
   with `getEntityDetails` before importing it.

## 4. Choose the implementation, in this order

1. **The component's built-in loading state** — e.g. `Grid` with
   `loadingAppearance={GridLoadingAppearance.Skeleton}`. It owns its timing;
   do not wrap it in `useSkeletonTiming` too.
2. **An existing composition with the same layout** — reuse, don't copy.
   Search for `*Skeleton` components next to similar surfaces first; these
   are shared today:

   | Composition                                                | Layout                                                  |
   | ---------------------------------------------------------- | ------------------------------------------------------- |
   | kit `SkeletonListRows`                                     | icon-and-label rows: sidebar lists, dropdown rows       |
   | `CardGridSkeleton` (`libs/catalog`)                        | catalog card grid                                       |
   | `CatalogSelectorSkeleton` (`libs/catalog`)                 | selector-mode catalog: toolbar, tab row, grid           |
   | `MetadataFormSkeleton` (`libs/builder-form`)               | entity editor metadata form                             |
   | `DeploymentSelectorSkeleton` (`apps/chat`)                 | `Suspense` fallback of the deployment selector dropdown |
   | `ExtensionsSkeletonRows` (`libs/settings-panel`, internal) | settings extension rows                                 |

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

Use the shared helpers in `tools/testing/skeleton.mjs` (types in
`skeleton.d.mts`). They advance the fake clock by the kit's own
`SKELETON_DELAY_MS` / `SKELETON_MIN_DURATION_MS` (read with
`vi.importActual`, so a spec that mocks the kit still works) and assert the
contract in one call. Import them from specs only — lint rejects an import
from shipped source.

```tsx
import {
  expectDrawnSkeletonLifecycle,
  expectFastLoadWithoutSkeleton,
} from '<relative path to repo root>/tools/testing/skeleton.mjs';

afterEach(() => {
  vi.useRealTimers();
});

it('holds the empty state behind the skeleton until it has met its minimum time', () => {
  vi.useFakeTimers();

  expectDrawnSkeletonLifecycle({
    renderLoading: () => render(<RunList items={[]} isLoading />),
    settle: ({ rerender }) => rerender(<RunList items={[]} />),
    loadingLabel: 'Loading run history',
    querySettled: () => screen.queryByText('No runs yet'),
  });
});
```

Required scenarios for every skeleton:

| Scenario                                                                                                         | Helper                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| silent delay → announced by a pre-mounted region → settled state held for the minimum time → `aria-busy` cleared | `expectDrawnSkeletonLifecycle` (once per settled state that matters: rows, empty, error)                        |
| a load that ends inside the delay announces nothing                                                              | `expectFastLoadWithoutSkeleton` — only proves absence, so always pair it with a drawn test using the same label |
| the reveal fade lands on the settled wrapper, once                                                               | `getSkeletonRevealClassName()`, then find the settled element's ancestor carrying that class                    |
| the default English label is announced when the host passes none                                                 | `expectDrawnSkeletonLifecycle` without `labels`                                                                 |

A component that crossfades keeps the leaving skeleton busy over the settled
state for the kit's `SKELETON_REVEAL_DURATION_MS`: pass `crossfade: true` to
`expectDrawnSkeletonLifecycle`, which then checks that `aria-busy` stays
through the reveal and is cleared after it.

`ConversationList.spec.tsx` (`libs/conversation-panel`) uses all of them.

Plus the surface's own cases: chrome stays usable while loading, controls
disabled while loading, a refresh over loaded rows shows no skeleton, and —
for an overlay — the `Suspense` fallback and the data wait render the same
skeleton.

Rules for these specs (`.claude/rules/spec.md`, `loading-skeleton.md`):

- Real kit `Skeleton`, `SkeletonShimmer`, `SkeletonTone`, `SkeletonVariant`,
  `SKELETON_*` sizes, `useSkeletonTiming` and `LiveRegion` in any kit mock —
  spread them from `vi.importActual`, as `ConversationList.spec.tsx` does.
- Never a literal timer value; never assert kit DOM structure or utility
  classes. Query roles and accessible names.
- Set `isMountedDuringDelay: false` only for a skeleton rendered on
  `showSkeleton` because something else holds the space.

## 7. Finish

- Lib `README.md`: the new props, label fields and defaults; the surface's
  own spec when its behaviour changed (Tier B: the delta spec).
- Verify with the `lean-verification` skill (test, lint, typecheck of the
  touched projects), then `npm run validate:docs`.
- In a browser (`run` skill or Playwright), force loading and check both
  breakpoints: the skeleton is taller than 0, nothing jumps when content
  arrives, only the loaded data shimmers. jsdom cannot check geometry.
- When retrofitting, tick the surface in issue #9927.
