Slicing strategy: **vertical**. Pointer blocking and the outside-press stop that it requires land first (they fix the reported bug), then focus modality, then docs. Each slice is verified on its own. Everything is inside `libs/onboarding-tour`. `apps/chat` does not change.

## 1. Pointer blocking with outside-press containment

- [x] 1.1 In `libs/onboarding-tour/src/components/OnboardingTour/OnboardingTour.tsx`, drop `pointer-events-none` from the tour root so its `fixed inset-0 z-60` box catches every press. Keep `pointer-events-auto` on the card. Rewrite the root's comment ("The layer passes clicks through…") and the dimming's comment ("Visual only: like the layer, it lets clicks through…") to say that the layer blocks the page and the cut-out is visual only. Update the component JSDoc ("the page stays usable while a card is open") to match.
- [x] 1.2 In the same file, add a `rootRef` on the tour root. Make the capture-phase `stopOutsidePress` listener test `rootRef.current?.contains(event.target)` instead of `cardRef`. Keep `OUTSIDE_PRESS_EVENTS` (never `click`) and the `[step]` dependency. Update the comment above the effect.
- [x] 1.3 In `libs/onboarding-tour/src/components/OnboardingTour/tests/OnboardingTour.spec.tsx`, replace `keeps the page usable while a card is open` with `blocks a page button while a card is open`: a click on a page button does not call its handler, and the dialog stays on the same step. Rewrite `applies the backdrop color override and lets clicks through the dimming` so that it asserts only the color override, with no `pointer-events-none` assertion. Add:
  - `blocks the step's target while its card is open`: a click on the target button does not call its handler;
  - `keeps the tour open when the dimmed area is pressed`: `onFinish` is not called;
  - `lets the page take clicks again once the tour ends`: Done, then a page button runs its action;
  - `keeps a press on the dimmed area from reaching outside-press listeners`: capture-phase `pointerdown`/`mousedown` spies are not called while the tour is open, and are called after Done. Extend the existing card-press test the same way.
  - Query by role and name. Where a press has to land on the layer and no semantic query applies, press the tour root (`tourRoot()`) with `user.pointer`, and add the `testing-library/no-node-access` disable with a reason, as the file already does.
  - _Done with one adaptation:_ jsdom applies no Tailwind CSS and does no hit-testing, so "a click on a page button / the target does not call its handler" cannot be shown there (the old click-through test passed for the same reason). Those two cases are covered by `covers the page with a layer that takes presses while the card is …` (`fixed inset-0`, no `pointer-events-none`, card and sheet). Also added: `keeps the tour open when the dimmed area is pressed`, `removes the layer and lets the page take clicks once the tour ends`, and an `outside-press listeners` group for card and layer presses. Keyboard blocking is proven behaviourally in 2.2.
- [x] 1.4 Architecture guard: confirm that the diff adds no host knowledge to the lib, meaning no route, navigation, Settings, app context or storage key. Confirm that `libs/onboarding-tour/src/index.ts` exports are unchanged.

Verification:

- `npm run test:file -- libs/onboarding-tour/src/components/OnboardingTour/tests/OnboardingTour.spec.tsx`
- `npm run test:file -- libs/onboarding-tour/src/components/OnboardingHints/tests/OnboardingHints.spec.tsx`
- `npm run test:file -- apps/chat/src/components/OnboardingHints/tests/OnboardingHints.spec.tsx` (its page clicks happen after the tour ends, so it must still pass unchanged)
- `npm run verify:changed` once the slice is done

## 2. Modal focus and semantics

- [x] 2.1 In `OnboardingTour.tsx`, switch `FloatingFocusManager` to modal: remove `modal={false}`, which leaves Floating UI's default `modal`. Keep `closeOnFocusOut={false}`, `initialFocus={cardRef}` and `returnFocus={returnFocusRef}`. Pass `aria-modal="true"` to `HintCard`. `libs/onboarding-tour/src/components/HintCard/HintCard.tsx` spreads its rest props onto the `role="dialog"` element and needs no change. Update the comment on why focus moves to the card.
- [x] 2.2 In `OnboardingTour.spec.tsx`, add:
  - `traps Tab inside the open card`: repeated Tab only visits Close, Skip and Next, and wraps;
  - `traps Shift+Tab inside the open card`: from the first control, focus goes to the last control;
  - `marks the card as a modal dialog`: the dialog named by the step title has `aria-modal="true"`.
  - Keep `returns focus to the element focused before each tour` and the Escape tests green. Extend the Escape test so that it checks focus is back on the button that had it before the tour.
- [x] 2.3 Confirm that `useOnboardingHints` still never starts a tour while an editable element has focus. The existing tests in `libs/onboarding-tour/src/hooks/useOnboardingHints/tests/useOnboardingHints.spec.ts` must pass unchanged.

Verification:

- `npm run test:file -- libs/onboarding-tour/src/components/OnboardingTour/tests/OnboardingTour.spec.tsx`
- `npm run test:file -- libs/onboarding-tour/src/hooks/useOnboardingHints/tests/useOnboardingHints.spec.ts`
- `npm run verify:changed` once the slice is done

## 3. Docs

- [x] 3.1 In `libs/onboarding-tour/README.md`, update the Overview:
  - Replace "The page stays usable while a card is open: the dimming lets clicks through, and only the card takes them" with the modal behaviour. The rest of the page takes no clicks, taps or keyboard focus until Done, Skip, Close or Escape. A press on the dimming does not end the tour and does not close a drawer the hint points into. The page cannot be scrolled with the wheel or touch while a card is open.
  - Replace "Focus is not trapped" with "Focus is trapped in the card, which is a modal dialog".
  - Leave the anchor-map paragraph's click-through sentence as it is.
- [x] 3.2 Run `npm run validate:docs` and `npm run validate:specs`. Fix anything they report.

Verification:

- `npm run validate:docs`
- `npm run validate:specs`

## 3a. Review follow-ups (PR #10186)

- [x] 3a.1 In `libs/onboarding-tour/src/utils/aria-lookup.ts`, add a helper that reports an on-screen `aria-modal="true"` element (later replaced, see 3a.5). In `libs/onboarding-tour/src/hooks/useOnboardingHints/useOnboardingHints.ts`, make `tryStart` wait for it the same way it waits for editable focus (design D6).
- [x] 3a.2 Tests:
  - `libs/onboarding-tour/src/utils/tests/aria-lookup.spec.ts`: `isModalDialogOnScreen` cases for an open, boxless, inert or non-modal dialog, and for no dialog.
  - `useOnboardingHints.spec.ts`: a case where the tour waits while a modal dialog is open (reworked in 3a.5).
- [x] 3a.3 In `libs/onboarding-tour/README.md`, add the modal-dialog wait to the start conditions, and state that host layers above `z-index: 60`, such as toasts, stay interactive.
- [x] 3a.4 In `OnboardingTour.spec.tsx`, restore the `Host`-based Escape test and drop its duplicate local `Tour` fixture. Focus return after Escape stays covered by `returns focus to the element focused before each tour`.

- [x] 3a.5 Second review: the any-modal wait suppressed the `catalog-details*` hints, which live inside the kit `SideDrawer`. Replace `isModalDialogOnScreen` with `modalDialogsOnScreen`. While a dialog is open, start only with the steps whose target it contains (design D6). Tests:
  - `with a modal dialog open` in `useOnboardingHints.spec.ts`: one case where the target is behind the dialog, one where it is inside;
  - `modalDialogsOnScreen` cases in `aria-lookup.spec.ts`, including a closed `inert` drawer.

Verification:

- `npm run test:file -- libs/onboarding-tour/src/hooks/useOnboardingHints/tests/useOnboardingHints.spec.ts libs/onboarding-tour/src/utils/tests/aria-lookup.spec.ts libs/onboarding-tour/src/components/OnboardingTour/tests/OnboardingTour.spec.tsx`

## 4. Close

- [ ] 4.1 Run `npm run verify:full` once.
  - _2026-12-04: blocked by the environment._ Nx stops with "os error 32" (a file is held by another process in the shared checkout) before it runs any task, with or without the daemon. The checks were run directly instead, and all pass: `nx test`, `nx lint` and `nx typecheck` for `@epam/ai-dial-onboarding-tour` (70 tests); `tsc --noEmit` on `apps/chat/tsconfig.app.json` and `tsconfig.spec.json`; the app's `OnboardingHints.spec.tsx`; `validate:docs`; `validate:specs`; and Prettier. Re-run `verify:full` once the lock is gone.
