# new-year-midnight-clock Specification

## Purpose

Add a short, story-driven New Year celebration around the chat composer, featuring a bear, a raven and a jammed midnight clock.

## Requirements

### Requirement: The bear and raven free the clock

A compatible client with the scene admitted SHALL include `midnight-clock` in the gift-click pool. The scene SHALL show the bear trying to move the handle on a clock reading 23:59, the raven releasing the ice jam, a 00:00 reveal, and the raven bowing from the clock's perch.

#### Scenario: The characters release the stuck handle
- **WHEN** the bear leans into the jammed handle
- **THEN** its feet remain planted until the raven's bill strikes the ice
- **AND** the handle gives, the bear falls back, and the raven folds its flight feathers and bows with its claws planted on the perch

#### Scenario: An eligible button becomes the clock handle
- **WHEN** the scene plays beside a safe composer and its small button can be borrowed
- **THEN** the bear takes one inert copy from its measured source, uses it as the handle and returns it before departing
- **AND** the page retains its draft, focus, selection and layout

#### Scenario: The story plays on a compact or RTL host
- **WHEN** the scene plays on a phone or inside a right-to-left layout
- **THEN** the central action remains in view and the copied control keeps its writing direction
- **AND** if borrowing would be unsafe, the same clock sequence uses a drawn handle

### Requirement: The celebration restores the page

The scene SHALL use the bounded player session and restore the original button on completion or interruption. Reduced motion SHALL show the finite static artwork without borrowing a control.

#### Scenario: User types during playback
- **WHEN** the control has been borrowed and the user types into the chat
- **THEN** the original is restored and the decorative layer is disposed immediately

#### Scenario: Reduced motion
- **WHEN** reduced motion is enabled
- **THEN** the raven's bow is represented in a static poster with no player or snapshot
