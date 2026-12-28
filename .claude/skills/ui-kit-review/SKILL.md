---
name: ui-kit-review
description: Review a diff or pull request for @epam/ai-dial-ui-kit adoption — hand-rolled markup the kit already provides (ErrorText, CaptionText, StateScreen, Notification, LinkButton, Dropdown, Spinner, …), legacy Dial* components, ErrorText/CaptionText a11y wiring, icon stroke, loading skeletons (hand-rolled delay timers, hardcoded skeleton timings in specs, empty states shown before the data loads), and typography that does not come from the kit dial-*-text scale (also enforced in lint by scripts/validate-kit-typography.mjs). Use when reviewing an MR/PR or local changes for UI kit usage, or as the UI-kit pass of code-review-and-quality.
---

# UI kit review

Find the places in a change where code re-implements something
`@epam/ai-dial-ui-kit` already ships, or uses the kit in a way the installed
version no longer supports. Report verified findings only — a regex hit is a
candidate, not a finding.

## Inputs

| Mode         | Diff source                                                                                                                        |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Local        | uncommitted changes (`git diff HEAD`) — the default                                                                                |
| Branch       | the branch against its base, `--base origin/development`                                                                           |
| Pull request | only when the user gives a PR number or URL — `--pr <n>` (`gh` names the base and head; the head is fetched and read in full)      |
| Whole repo   | an audit of all code, not a change — `--all` (every tracked line at `HEAD`; commit or stash first, uncommitted edits are not seen) |

Review comments on GitHub are written in English, and are posted only when
the user explicitly asks; otherwise the report goes to the chat.

## Workflow

1. **Collect candidates.** Run the scanner over the added lines:

   ```sh
   node .claude/skills/ui-kit-review/scan-diff.mjs [--base <ref> [--head <rev>] | --pr <n> | --all]
   ```

   It groups hits by signal (table below) and flags any `dial-*-text` class
   that the installed kit CSS does not define. It only reads added lines in
   `apps/*/src` and `libs/*/src`; it never decides anything.

2. **Pin the kit version.** Read `@epam/ai-dial-ui-kit` in the root
   `package.json`, and skim the matching section of
   `node_modules/@epam/ai-dial-ui-kit/dist/CHANGELOG.md` for behaviour the
   diff relies on (a dev version `x.y.z-dev.N` maps to release `x.y.z`).
   The `ai-dial-ui-kit` MCP server reads `dist/components-manifest.json` once,
   when it starts: after a kit bump in the same session, reconnect it (`/mcp`)
   before trusting a "not found" — a stale process still answers for the old
   version.

3. **Verify every candidate.** Read the surrounding code, then confirm the
   replacement with the `ai-dial-ui-kit` MCP tools (`getEntityDetails`,
   `searchEntity`) — never grep the kit. A replacement counts only when the kit
   component keeps the behaviour, the theming hooks and the a11y semantics of
   the hand-rolled code. If it cannot, it is a kit gap, not a finding.

4. **Report** with the format below.

## Signals and what to check

| Signal                      | Usually means                                                          | Before flagging, check                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `error-text-markup`         | `dial-tiny-text text-error` span/p → `ErrorText`                       | 14px+ screen-level messages (`dial-small-text`) are not field errors — consider `ErrorMessageNotification` instead                                                                                                                                                                                                                                                                    |
| `caption-text-markup`       | `dial-tiny-text text-secondary` → `CaptionText`                        | a `*ClassName` prop default in a lib is API, not markup; `CaptionText` merges classes, a prop that replaced them changes behaviour                                                                                                                                                                                                                                                    |
| `error-text-wiring`         | `ErrorText`/`CaptionText` has **no live-region role** since kit 0.16   | field error: `id` + the control's `aria-describedby` + `aria-invalid` (2.0 `Input`/`Textarea`/`Select` do it through their own `error`/`caption`/`ariaDescribedBy`); submit failure: `announce={LiveRegionPoliteness.Assertive}` (kit 0.16.0-dev.55+) — the scanner skips a tag that carries `announce`                                                                               |
| `live-region`               | `role="alert"`/`aria-live` added                                       | it must be mounted **before** its text appears; a region rendered together with the message is not read reliably. Check every early-return branch (loading → error must keep the same node) and whether it sits inside an error boundary, which remounts its children. A raw `role="status"`/`"alert"` on an HTML element also fails `no-restricted-syntax` lint                      |
| `dropdown-overlay-role`     | `renderOverlay` with no `overlayRole` nearby                           | the overlay is `role="menu"` by default; free-form content or menu rows plus a button footer → `DropdownOverlayRole.Dialog` + `overlayAriaLabel`; content with its own role (a `dialog` card, a `tree`) → `None`. Pure menu-item overlays are fine                                                                                                                                    |
| `spinner-name`              | `<Spinner>` with no `ariaLabel` or `aria-hidden`                       | it announces English `'Loading'`; inside an element that already names the state wrap it in `<span aria-hidden>`, otherwise pass `ariaLabel` (lib: from a `*Labels` prop; app: `t()`)                                                                                                                                                                                                 |
| `alert-role-assumption`     | a test queries `getByRole('alert')`                                    | if it targets an `ErrorText`, it passes only through a kit mock — the real component has no role                                                                                                                                                                                                                                                                                      |
| `legacy-dial-component`     | 1.0 `Dial*` component                                                  | MCP "Use instead"; `DialPagination`, `DialFileName`, `DialInputPopup` and the file-manager package have no 2.0 replacement                                                                                                                                                                                                                                                            |
| `raw-control`               | raw `<button>`/`<select>`/`<textarea>`/checkbox/radio/`<mark>`         | underline link → `LinkButton`; styled button → `Button`/`IconButton`; deliberately unstyled rows, drop targets and full-row overlays are fine; search matches → `Highlight`; an on/off `aria-pressed` chip → `ToggleChip`                                                                                                                                                             |
| `hand-rolled-popover`       | `document`/`window` `pointerdown`/`keydown` listeners                  | `Dropdown` with `renderOverlay` gives positioning, collision, outside press, Escape and focus return; a non-menu panel takes `overlayRole` (`DropdownOverlayRole.Dialog` / `None`); selection-anchored UI cannot use it                                                                                                                                                               |
| `state-screen-layout`       | centred icon + heading + text + button                                 | `StateScreen` renders an `h1` in a `section` — only for a whole screen; inside a panel use `ErrorMessageNotification` or `NoDataContent`                                                                                                                                                                                                                                              |
| `notification-markup`       | sunken rounded box with an alert glyph                                 | `Notification` / `*MessageNotification`; warning and error variants default to `role="alert"` — pass `role="status"` for state that must not interrupt; a neutral sunken banner → `surface={NotificationSurface.Neutral}`                                                                                                                                                             |
| `hand-rolled-table`         | native `<table>`, `aria-sort` or an ARIA table/grid role               | `Grid` when the table sorts, filters, selects or shows an empty state; a small static read-only table (no tab stops, no sorting) may stay native. Check the change's design for a recorded decision about `Grid` and whether its reasons still hold in the installed kit                                                                                                              |
| `widget-role`               | custom tabs, tooltip, switch, progress, dialog, menu                   | the matching kit component, unless the role describes content the kit does not draw                                                                                                                                                                                                                                                                                                   |
| `inline-width-bar`          | track/fill bar                                                         | `ProgressBar`; a capacity or quota gauge → `role={ProgressBarRole.Meter}`                                                                                                                                                                                                                                                                                                             |
| `loading-placeholder`       | `animate-spin` / `animate-pulse`                                       | `Spinner` / `Skeleton`                                                                                                                                                                                                                                                                                                                                                                |
| `hand-rolled-loading-timer` | `setTimeout` within a few lines of `isLoading`/`skeleton` state        | `useSkeletonTiming` owns the show delay and minimum display time (`.claude/rules/loading-skeleton.md`); a timer unrelated to showing the loading state (debounce, toast dismissal) is fine. Also check the edge cases: a `Suspense` fallback unmounts on chunk load, so the minimum display time never applies; `contentClassName` on items that remount replays the reveal animation |
| `hardcoded-skeleton-timing` | a spec advances fake timers by a literal number near skeleton code     | import `SKELETON_DELAY_MS` / `SKELETON_MIN_DURATION_MS` from `@epam/ai-dial-ui-kit`, or use the helpers in `tools/testing/skeleton.mjs`; the spec should also assert on roles and accessible names, not on the kit's DOM structure or utility classes                                                                                                                                 |
| `missing-loading-gate`      | an empty state decided by `.length` with no loading gate beside it     | it renders "no results" before the data arrives. Check for a gate further up (an early `if (isLoading) return`, a parent that passes `items` only once loaded); otherwise gate it on `showContent` per `.claude/rules/loading-skeleton.md`                                                                                                                                            |
| `spinner-for-loading`       | a `Spinner` near loading state, with no timed skeleton within 60 lines | a skeleton when it stands in for server data; not a finding for action progress (submit, upload, refresh button), a whole-route/auth load or an iframe/viewer boot. A second surface right next to a timed one is missed — read the file                                                                                                                                              |
| `nothing-while-loading`     | `return null` / `isLoading ? null` / `!isLoading &&` while data loads  | the container collapses, then jumps; draw the skeleton in the same slot. Not a finding when something else holds the space                                                                                                                                                                                                                                                            |
| `null-fallback-in-overlay`  | `Suspense fallback={null}` in a file with a popup/dropdown             | the open overlay is 0 px high until the chunk loads; reuse the panel's skeleton as the fallback. Not a finding when the overlay has no visible surface before the chunk (a modal that mounts after it)                                                                                                                                                                                |
| `non-compliant-skeleton`    | `Skeleton` with `paragraph`/`showTitle`/`avatar`/`color`               | always a finding — rebuild from explicit primitives per `getEntityDetails("skeleton")`; a skeleton colour prop is forbidden by the `loading-skeletons` spec                                                                                                                                                                                                                           |
| `icon-stroke`               | Tabler icon without `stroke={DIAL_KIT_ICON_STROKE}`                    | filled glyphs and 48px+ empty-state art are exempt; multi-line JSX is not scanned, so read the props                                                                                                                                                                                                                                                                                  |

## Typography: the kit scale only

The kit-scale check covers `apps/*` and `libs/*` alike;
`scripts/validate-lib-theming.mjs` only checks that a lib's scale class
arrives through a `*ClassName` prop.

The rule is in `.claude/rules/all-tsx.md` "Typography: the kit scale only",
and lint enforces it with `scripts/validate-kit-typography.mjs`. The scanner
reuses those checks (`custom-typography-*`, `redefined-kit-typography`,
`typography-important`, `lead-text-double-case`, `unknown-typography`) to
list them for the diff, ahead of CI. Verify only what the script cannot: that a
lib's CSS-var typography channel also has a `*ClassName` prop defaulting to a
scale class, and that a `kit-typography-ignore` names a real kit gap.

Also look, without a scanner signal, for:

- the same helper or hook copied into several libs — it belongs in
  `@epam/ai-dial-chat-shared` (for example `useControlErrorAssociation`, which
  links an error to a control that takes no `aria-describedby`);
- a hardcoded English string passed to a kit prop — apps use `t()`, libs
  expose a prop with an English default;
- a code comment that justifies avoiding a kit component with behaviour the
  installed kit no longer has (the "CaptionText renders `role="alert"`"
  comment survived the 0.16 change).

## Known kit gaps — report as gaps, not as defects

Confirm each still holds in the installed version before repeating it.

- `Notification`'s own close button has a fixed English name — pass a
  lib-owned `CloseButton` instead of `closable`.
- `MarkdownEditor` takes no `aria-describedby`/`aria-invalid` — bridge with
  `useControlErrorAssociation` from `@epam/ai-dial-chat-shared`. `Calendar`
  takes `ariaDescribedBy` since kit 0.16 — pass it instead of the hook.

## Accepted exceptions — do not report

The typography exceptions (the 404 numeral, the light welcome greeting,
`libs/celebrations`) are `TYPOGRAPHY_EXEMPT_PATHS` in
`scripts/validate-kit-typography.mjs`, with the reasons beside them.

## Report format

Group verified findings by severity, most severe first:

- **Must fix** — a11y regressions (an error nobody announces or links), a
  `dial-*-text` class that does not exist, custom typography outside the kit
  scale, a legacy component with a drop-in 2.0 replacement.
- **Should fix** — a hand-rolled loading timer, a hardcoded skeleton timing in a spec, an empty state with no loading gate, hand-rolled markup with a kit component that preserves
  behaviour.
- **Kit gap** — what the kit would need; suggest raising it in the kit repo.

Each finding: `path:line`, what is hand-rolled or wrong, the kit replacement
(with the props that matter), and anything that changes visually. End with
the candidates you rejected and why, in one line each, so the author can see
they were considered.
