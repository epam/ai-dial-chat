---
paths:
  - '**/*.tsx'
applyTo: '**/*.tsx'
---

# Loading skeletons

A UI surface that renders server-loaded data (panel, sidebar, page, list, card
grid, popup, dropdown) shows a kit skeleton while it loads — not a spinner, a
blank frame or an early empty state. A new or changed surface ships its
skeleton in the same change; in OpenSpec that is a `Loading skeleton: <surface>`
task in the surface's own slice (`openspec/config.yaml`).

How a skeleton looks and behaves — anatomy, tones, widths, timing, crossfade,
`Suspense` and `Dropdown` patterns, accessibility — is the kit guide:
`getEntityDetails("skeleton")` through the `@epam/ai-dial-ui-kit` MCP. Read it
before building one, and check that the installed kit exports a recipe before
using it. Surface requirements: `openspec/specs/loading-skeletons/spec.md`.

This repo adds:

- **Reuse first.** A kit component's built-in loading state (`Grid`
  `loadingAppearance`), then an existing composition (`SkeletonListRows`,
  `CardGridSkeleton` in `libs/catalog`), then kit primitives in an internal
  `*Skeleton` next to the owning component.
- **Numbers and timing come from the kit.** `useSkeletonTiming` and the
  `SKELETON_*` constants; no `setTimeout` of your own, no copied values.
- **The app owns the flag.** A lib takes `isLoading` as a prop and a
  `loadingLabel` on its `*Labels` (English default naming what loads —
  "Loading run history", not "Loading"), threaded down to the component that
  draws the skeleton; `apps/chat` derives the flag from the query and fills the
  label with `t()`.
- **Nothing is empty while loading.** Error, empty and no-results states render
  only on `showContent`.
- **Remounting items.** `contentClassName` on items that remount (a menu that
  reopens, a filtered list) replays the reveal; put it on a wrapper that stays
  mounted, or drop it after `SKELETON_REVEAL_DURATION_MS` as `useModelSelector`
  (`libs/conversation-input`) does.
- **Tests** use the helpers in `tools/testing/skeleton.mjs`
  (`expectDrawnSkeletonLifecycle`, `expectFastLoadWithoutSkeleton`,
  `getSkeletonRevealClassName`) — never a literal timer value — and query roles
  and accessible names, not kit DOM. `ConversationList.spec.tsx`
  (`libs/conversation-panel`) is the reference.
- **Tracking.** A skeleton for a surface on the spec's pending list updates
  that surface's own spec and removes it from the list in the same change.

The `ui-kit-review` scanner reports the usual misses in a diff (or the whole
repo with `--all`): a spinner or nothing for loading data, an ungated empty
state, a `fallback={null}` overlay, `Skeleton` shortcuts and hand-rolled timers.
