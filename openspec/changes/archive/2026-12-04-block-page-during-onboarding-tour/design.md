## Context

`OnboardingTour` (`libs/onboarding-tour/src/components/OnboardingTour/OnboardingTour.tsx`) renders, inside a `FloatingPortal`, one full-screen root (`ONBOARDING_TOUR_CLASS.root`, `pointer-events-none fixed inset-0 z-60`) holding:

- the dimming — a `.cutout` box whose 9999px `box-shadow` dims everything around the current target, or a full `.backdrop` when there is no target rect (sheet card);
- the `HintCard` (`role="dialog"`, `pointer-events-auto`) inside a `FloatingFocusManager` with `modal={false}` and `closeOnFocusOut={false}`.

Three behaviours exist on purpose today and shape this change:

1. **Click-through** — required by the original feature (#9876: "no blocking layer") and promised in `libs/onboarding-tour/README.md`. Issue #10165 reverses it: clicking Settings mid-tour opens Settings under the card.
2. **Outside-press stop** — a capture-phase `pointerdown`/`mousedown`/`touchstart` listener on `window` stops presses *on the card* so an open drawer or popover a hint points into does not close (the card is portaled outside it).
3. **No dismiss on outside press** — `useDismiss(context, { outsidePress: false })`: a stray click never ends the tour; Escape does.

The host (`apps/chat/src/components/OnboardingHints/OnboardingHints.tsx`) only feeds hints and labels; it has no notion of "tour open" and needs none.

## Goals / Non-Goals

**Goals:**

- While a card is open, no pointer or keyboard input reaches the page; the card is the only operable surface.
- Keep every way out of the tour and its focus return exactly as today.
- Keep drawers/popovers a hint points into open while the tour blocks the page.
- Stay inside the lib, with no API change, so every host gets it.

**Non-Goals:**

- Blocking browser back/forward, programmatic navigation, or host `window` shortcuts.
- An opt-out prop (one presentation, as in #9876).
- Changing the anchor map view.

## Decisions

### D1 — Block pointer input with the tour's own root, not `inert`

Drop `pointer-events-none` from the root so the full-screen `fixed inset-0` box catches every press; the card keeps `pointer-events-auto` (harmless, now redundant — keep it so the card stays operable even if a host `className` adds `pointer-events-none` to the root). The cut-out box stays `aria-hidden` and visual only; because it sits inside the root, the lit target is blocked too.

*Alternatives:* `FloatingFocusManager outsideElementsInert` sets `inert` on every body sibling — it also blocks pointer input, but it toggles attributes on host DOM it does not own (app shell, other portals, toasts), which can fight host focus logic and costs a style recalc of the whole page per step. A per-element guard in the app (disable nav while touring) was rejected in the proposal. The root already exists and already covers the viewport, so a one-class change is the smallest correct fix.

### D2 — Modal focus with Floating UI

Set `modal` on `FloatingFocusManager` (its default) and keep `closeOnFocusOut={false}`, `initialFocus={cardRef}` and `returnFocus={returnFocusRef}`. Floating UI then traps Tab/Shift+Tab in the card, adds focus guards, and hides outside content from assistive technology (`aria-hidden` on siblings, including the hint's target, which is not operable anyway). Set `aria-modal="true"` on the card explicitly (pass it through `HintCard`'s rest props) rather than relying on Floating UI to add it, so the spec's assertion holds regardless of the library version. The card already has a visible close button, so `visuallyHiddenDismiss` is not needed.

*Alternative:* a hand-written focus trap — rejected; Floating UI is already the dependency and handles portals and guards.

### D3 — Extend the outside-press stop from the card to the whole root

Keep the existing capture-phase listener and its event list (`OUTSIDE_PRESS_EVENTS`, never `click`), but test containment against a new `rootRef` on the tour root instead of `cardRef`. Since the card is inside the root, card presses keep today's behaviour; presses on the dimming are now stopped as well, so a press on the blocking layer cannot close a drawer the hint points into. The effect keeps depending on `step` only. The anchor map's layer is a different component and is untouched.

### D4 — Keep "outside press does not dismiss"

`useDismiss(..., { outsidePress: false })` stays. With a blocking layer, a click on the dimming would otherwise be the natural "close", but the issue's expected result is that the user finishes or closes the tour deliberately, and a stray tap must not drop an unread hint (seen-state semantics in `useOnboardingHints` depend on the end reason).

### D5 — No app change, no new API

The lib does not learn about tabs, routes or Settings; it stops passing input through its own layer. `OnboardingHints.tsx` is unchanged. No i18n keys, colors, classes or exports are added, so the README class table and export list stay as they are; only its prose changes.

### D6 — Do not start over an open modal dialog

Found in review: `useOnboardingHints` started a tour as soon as a target resolved. The kit marks content outside a modal `Popup` `aria-hidden`, not `inert`, so the nav targets behind an open Settings dialog still resolve, and a tour started during the start delay covered Settings and (now) blocked it. `tryStart` therefore reads the on-screen `aria-modal="true"` elements (`modalDialogsOnScreen`, next to `isOnScreen` in `utils/aria-lookup.ts`). While any exist, it starts only with the visible steps whose target one of them contains, and otherwise retries at the same interval as the editable-focus wait, without spending retry attempts. The tour's own card is never mounted while `tryStart` runs, so it cannot hold itself.

A first version held the tour for *any* open modal dialog. The second review found that this suppressed the seven `catalog-details*` anchors forever: they live only inside the kit `SideDrawer`, which is `aria-modal="true"` while open. The hints are meant to point into open drawers, so the rule had to hold only the targets behind the dialog.

*Alternatives:* a host `canStart` callback — rejected, every host would have to re-derive the same "is a modal open" fact; treating `aria-hidden` ancestors as hidden in `isOnScreen` — rejected, the tour's own modal focus manager marks the page `aria-hidden`, so every later step's target would stop resolving mid-tour.

## Risks / Trade-offs

- [The page cannot be scrolled with the wheel/touch while a card is open; wheel events land on the fixed layer] → the tour already calls `scrollIntoView` on each step's target and the card follows it through `autoUpdate`; Escape/Close restores scrolling. Accepted as the cost of a modal tour; record it in the README.
- [Host UI above `z-60` (for example a toast) stays clickable] → acceptable: such UI is transient and not "another tab". Do not raise the z-index in this change; the README states it.
- [A modal dialog left open keeps the tour waiting indefinitely] → same as an input left focused today; the wait costs one timer every `ONBOARDING_RETRY_INTERVAL_MS` and ends with the dialog.
- [A host that relied on the click-through (e.g. a hint saying "click here to try")] → no such hint text exists in `apps/chat`; the README change documents the new contract. Behavioural break for other hosts, flagged **BREAKING** in the proposal.
- [Floating UI's `aria-hidden` marking interacts with host portals that are open while the tour runs (an open drawer the hint points into is hidden from AT)] → the card's title and description carry the hint; the drawer becomes reachable again the moment the tour ends. Covered by the "Escape returns focus" scenario.
- [A tour starting while a field has focus] → unchanged: `useOnboardingHints` still waits until no editable element is focused, so trapping focus never steals a user's typing.

## Migration Plan

Single lib commit (code, spec, README). Nothing is persisted; the seen-hints storage is untouched. Rollback is a revert of that commit.

## Open Questions

None blocking. If QA later wants the lit target operable for hints that are not navigation items, it would be a per-step opt-in (`OnboardingTourStep.isTargetInteractive`) — out of scope here.
