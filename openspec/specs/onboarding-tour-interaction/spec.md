# onboarding-tour-interaction Specification

## Purpose

How the page behaves while an onboarding tour card is open: the tour is modal, so the page takes no pointer or keyboard input outside the card, presses on the tour layer never reach outside-press listeners, focus is trapped in the card, and a tour does not start over an open modal dialog unless its hint targets an element inside that dialog.

## Requirements

### Requirement: The page takes no pointer input while a tour card is open

While `OnboardingTour` (`libs/onboarding-tour/src/components/OnboardingTour/OnboardingTour.tsx`) shows a hint card, its full-screen layer SHALL take pointer input, so that a click, tap or press anywhere outside the card — on the dimmed area and on the lit cut-out over the current step's element alike — SHALL NOT reach the page underneath. The card's own controls SHALL keep working. The state is owned by `OnboardingTour` itself (it is open exactly while it has a current step); no host prop, context or flag turns it on or off, and the host (`apps/chat/src/components/OnboardingHints/OnboardingHints.tsx`) passes no new value. The behaviour applies on desktop (card next to its target) and on mobile or without a target (sheet card) alike.

#### Scenario: Settings does not open during the tour

- **WHEN** a tour card is open and the user clicks the Settings entry in the navigation
- **THEN** Settings does not open, the route does not change, and the same card stays on the same step

#### Scenario: The lit target is not operable during the tour

- **WHEN** a tour card points at a navigation tab (for example Projects) and the user clicks inside the lit cut-out over that tab
- **THEN** the tab does not open and the card stays on the same step

#### Scenario: A press on the dimmed area does not end the tour

- **WHEN** a tour card is open and the user clicks the dimmed area
- **THEN** the tour stays open on the same step and `onFinish` is not called

#### Scenario: The page takes input again as soon as the tour ends

- **WHEN** the user ends the tour with Done, Skip, the close button or Escape, and then clicks a page button
- **THEN** the tour layer is gone and the page button runs its action

#### Scenario: Sheet card blocks the page too

- **WHEN** the tour renders its card as a sheet (`isMobile`, or the step's target is briefly gone) and the user taps a navigation item behind it
- **THEN** the navigation item does not open

### Requirement: A press on the tour layer does not reach outside-press listeners

A `pointerdown`, `mousedown` or `touchstart` whose target is inside the tour's root (the card or the blocking layer) SHALL be stopped in the capture phase before it reaches the page's outside-press listeners, so that an open drawer, popover or menu that the current hint points into does not close under the tour. Presses on the card already behave this way; this extends the rule to the whole layer.

#### Scenario: An open drawer survives a press on the dimmed area

- **WHEN** a hint points at an element inside an open drawer that closes on outside press, and the user presses the dimmed area
- **THEN** the drawer stays open and its outside-press listener is not called

#### Scenario: Outside-press listeners work again after the tour

- **WHEN** the tour has ended and the user presses the page
- **THEN** the page's capture-phase `pointerdown` listeners receive the press

### Requirement: Keyboard focus is trapped in the open card

While a tour card is open, focus SHALL be trapped in the card: Tab and Shift+Tab SHALL cycle only through the card's controls (Close, Skip, Back when shown, Next/Done) and SHALL NOT reach any element of the page. The card SHALL keep `role="dialog"`, its accessible name (the step title) and description, and SHALL expose `aria-modal="true"`; content outside the card SHALL be hidden from assistive technology while the card is open. Each step SHALL still move focus to its card so its title is announced. Escape SHALL still end the tour (`OnboardingTourEndReason.Closed`), and when the tour ends focus SHALL return to the element that had it when the tour opened.

#### Scenario: Tab stays inside the card

- **WHEN** a tour card is open and the user presses Tab repeatedly
- **THEN** focus moves only between the card's buttons and wraps around inside the card

#### Scenario: Shift+Tab stays inside the card

- **WHEN** focus is on the card's first control and the user presses Shift+Tab
- **THEN** focus moves to the card's last control, not to the page

#### Scenario: The card is a modal dialog

- **WHEN** a tour card is open
- **THEN** the element with `role="dialog"` named by the step title has `aria-modal="true"`

#### Scenario: Escape ends the tour and returns focus

- **WHEN** a tour opened while a page button had focus and the user presses Escape
- **THEN** `onFinish` is called with `OnboardingTourEndReason.Closed`, the layer is removed, and focus is back on that page button

### Requirement: A tour does not start over an open modal dialog

While a modal dialog is on screen, `useOnboardingHints` (`libs/onboarding-tour/src/hooks/useOnboardingHints/useOnboardingHints.ts`) SHALL start a tour only with the hints whose target is inside an on-screen modal dialog. A modal dialog is an element with `aria-modal="true"` that has a box, sits outside an `inert` subtree and is not `visibility: hidden` (`modalDialogsOnScreen` in `libs/onboarding-tour/src/utils/aria-lookup.ts`). A hint whose target is behind the dialog SHALL wait, without spending a retry attempt, and SHALL be eligible again once the dialog is gone.

The kit `Popup` (Settings), `SideDrawer` (the catalog item details drawer) and `BottomSheet` expose `aria-modal="true"`, so no host prop is needed. Without this rule, a dialog opened during the start delay is covered by the tour and blocked by it — the reverse order of the same overlap. Without the inside-the-dialog exception, every hint aimed into the catalog details drawer could never show.

#### Scenario: Settings opened before the tour starts

- **WHEN** the user opens Settings during the start delay and keeps it open, and the page's hints target elements behind it
- **THEN** no tour card opens while Settings is open, and the tour starts at the next retry after Settings closes

#### Scenario: Hints inside the catalog details drawer

- **WHEN** the catalog item details drawer is open and unseen hints target both an element inside the drawer (for example `catalog-details-use-in-chat`) and an element behind it
- **THEN** the tour starts with the hint inside the drawer only, and the hint behind it stays unseen until the drawer closes

#### Scenario: A hidden modal dialog does not hold the tour

- **WHEN** an element with `aria-modal="true"` is mounted but has no box or sits in an `inert` subtree
- **THEN** the tour starts as usual

### Requirement: The anchor map view stays click-through

`OnboardingAnchorMap` (`libs/onboarding-tour/src/components/OnboardingAnchorMap/OnboardingAnchorMap.tsx`), shown with `?onboarding-anchors` instead of the tour, SHALL keep letting clicks through its outlines to the page; only its panel takes pointer input. The modal behaviour of this capability applies to `OnboardingTour` only.

#### Scenario: Page stays usable in the anchor view

- **WHEN** the anchor map is shown and the user clicks a page button under an outline
- **THEN** the page button runs its action

### Requirement: Cross-cutting constraints of the modal tour

The change SHALL add no prop, export, `dial-*` class, `*Colors` field or user-visible string to `@epam/ai-dial-onboarding-tour`; no i18n key is added. It is not gated behind `ENABLED_FEATURES` / `ENABLED_FEATURES_ROLES`: it applies wherever onboarding hints are configured. It has no RTL impact beyond today's (the layer is a direction-agnostic `inset-0` box and the card keeps its `dir`). It adds no telemetry, no cache and no endpoint. Existing memoisation (`useCallback` for `finish`/`close`/`skip`, `useMemo` for the cut-out radius) SHALL be kept; the outside-press effect SHALL keep depending on the current step only.

#### Scenario: Public API is unchanged

- **WHEN** the change is implemented and `npm run validate:docs` runs
- **THEN** it passes with `libs/onboarding-tour/src/index.ts` exporting the same names as before
