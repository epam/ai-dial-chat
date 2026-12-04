## Why

While an onboarding tour card is open the rest of the page still takes clicks and keyboard focus, so a user can open Settings (or another navigation tab, the user menu, a link) mid-tour and the tour card ends up drawn over that new surface ([#10165](https://github.com/epam/ai-dial-chat/issues/10165)). Today that is by design: `OnboardingTour` renders its dimming layer with `pointer-events-none` (`libs/onboarding-tour/src/components/OnboardingTour/OnboardingTour.tsx:250`) and a non-modal focus manager (`OnboardingTour.tsx:277`), and the lib README promises that "the page stays usable while a card is open". QA now wants the opposite: while the tour is open, nothing else can be opened until the tour is finished, skipped or closed.

## What Changes

- **BREAKING (behaviour)** `OnboardingTour` becomes modal. While a card is open:
  - the tour's full-screen layer takes pointer input, so a click, tap or press anywhere outside the card — the dimmed area and the lit cut-out over the current hint's element alike — does nothing;
  - focus is trapped in the card (Tab / Shift+Tab cycle its buttons) and the card is announced as a modal dialog (`aria-modal="true"`);
  - a press on the blocking layer is kept from reaching the page's outside-press listeners, so an open drawer or popover that a hint points into does not close under the tour — the same protection the card already has (`OnboardingTour.tsx:183`).
- Leaving the tour is unchanged: Back / Next / Done, Skip, the close button and Escape. A click on the dimmed area still does **not** close the tour (`OnboardingTour.tsx:157`).
- The anchor map view (`OnboardingAnchorMap`, `?onboarding-anchors`) stays click-through (`OnboardingAnchorMap.tsx:84`); it is an operator aid, not part of the tour.
- No new prop: there is one presentation and no mode setting, as in the original feature (#9876). The behaviour is in the lib, so every host gets it.
- `libs/onboarding-tour/README.md` stops promising a usable page and an untrapped focus, and describes the modal behaviour instead.

## Non-goals

- Blocking route changes that do not come from a user gesture on the page (browser back/forward, a programmatic navigation). The tour already ends on a `pageKey` change.
- Blocking global keyboard shortcuts registered on `window` by the host. `apps/chat` registers none that open another tab today; focus trapping already keeps keystrokes inside the card.
- Making the hint's own element interactive during the tour (considered and rejected below).
- Any change to which hints show, when a tour starts, or what is stored as seen.

## Alternatives considered

| Option | Verdict |
| --- | --- |
| **Modal tour in the lib** — the layer blocks everything except the card | **Picked.** One rule covers Settings, navigation tabs, the user menu, links and anything added later; host-agnostic; small diff. |
| Modal, but the cut-out over the target stays clickable | Rejected: several hints point at navigation items (Settings, Projects, Catalog, File manager), so a click on the lit target would still open another tab — the exact bug. |
| Block only navigation in `apps/chat` (guard each entry point while a tour runs) | Rejected: needs a "tour is open" signal threaded to every nav surface and the user menu, misses new entry points, and still lets the card overlap other surfaces opened from the page. |
| Keep click-through, end the tour when another tab opens | Rejected: the issue's expected result is that the tab does *not* open. |

## Acceptance criteria

- With a tour card open, clicking Settings (or any navigation tab, the user menu, a page button, the lit target) does not open it or run its action; the card stays on its step.
- With a tour card open, Tab and Shift+Tab never move focus out of the card; the card has `aria-modal="true"`.
- Back / Next / Done, Skip, Close and Escape work as before; Done, Skip, Close and Escape remove the layer and the page takes clicks again immediately, with focus returned where it was before the tour.
- A press on the dimmed area does not close an open drawer or popover the hint points into, and does not close the tour.
- Works on desktop and on mobile (sheet card), LTR and RTL; `?onboarding-anchors` still lets clicks through.
- `libs/onboarding-tour/README.md` describes the modal behaviour; `npm run validate:docs` passes.

## Capabilities

### New Capabilities

- `onboarding-tour-interaction`: how the page behaves while an onboarding tour card is open — pointer and keyboard blocking outside the card, focus trapping, modal semantics, outside-press containment, and the unchanged ways to leave the tour.

### Modified Capabilities

None — no existing spec under `openspec/specs/` covers the onboarding tour.

## Impact

- **Lib** `libs/onboarding-tour` (`@epam/ai-dial-onboarding-tour`): `OnboardingTour.tsx` (layer pointer events, `FloatingFocusManager` modality, outside-press stop extended to the layer), its spec, and `README.md`. No public API change, no new export, no new `dial-*` class. Isolation is unaffected: the lib still knows nothing about the host's tabs or routes — it simply stops letting input through its own layer.
- **App** `apps/chat`: no code change. `apps/chat/src/components/OnboardingHints/OnboardingHints.tsx` keeps passing the same props.
- **i18n**: no new user-visible strings.
- **Docs**: `libs/onboarding-tour/README.md`; `docs/managed-config-onboarding.md` and `docs/onboarding-anchors.md` make no claim about click-through during the tour (checked) and need no change.
- **Rollback**: revert the single lib commit; nothing is persisted or migrated, and the seen-hint storage format is untouched.
