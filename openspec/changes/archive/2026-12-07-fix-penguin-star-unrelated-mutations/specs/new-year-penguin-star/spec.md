# Spec Delta

## ADDED Requirements

### Requirement: Only changes to watched elements stop playback

During playback the scene SHALL watch the composer, greeting, starter list, chosen starter prompt and borrowed control. Playback MUST stop when a watched element is removed, changes, or moves or resizes by more than 0.5 px in the page layout, or when an ancestor changes a watched attribute. A change to an unrelated node MUST NOT stop it. The borrowed control MUST be judged by its layout box, never its own transform. Watched elements MUST NOT be measured per frame.

#### Scenario: Unrelated page change while the control is borrowed

- **WHEN** the control has been borrowed after 5.1 s and an unrelated part of the page is added, removed, re-rendered or resized without moving any watched element
- **THEN** playback and the borrowed control's animation continue
- **AND** the control still returns to its original appearance when the scene ends

#### Scenario: Unrelated page change before the borrow

- **WHEN** an unrelated part of the page changes before 5.1 s without moving any watched element
- **THEN** playback continues and the control is still borrowed at 5.1 s

#### Scenario: Borrowed control moves in the layout

- **WHEN** the control has been borrowed and a page change moves or resizes its layout box, or that of the element it is positioned against, by more than 0.5 px, or gives it a different positioning ancestor
- **THEN** playback stops and the borrowed control returns to its original appearance

#### Scenario: Borrowed control is removed

- **WHEN** the control has been borrowed and it is removed from the page
- **THEN** playback stops and the scene releases its player, observers and timers

#### Scenario: A watched element or its ancestor changes

- **WHEN** content inside a watched element changes, or an ancestor of one changes its `class`, `style`, `dir`, `hidden`, `inert`, `aria-hidden`, `aria-disabled`, `aria-expanded`, `disabled` or `open` attribute
- **THEN** playback stops and the borrowed control, if any, returns to its original appearance
