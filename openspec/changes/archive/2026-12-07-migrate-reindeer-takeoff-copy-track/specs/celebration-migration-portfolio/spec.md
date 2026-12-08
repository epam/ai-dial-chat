# Spec Delta

## MODIFIED Requirements

### Requirement: New Year decisions

The New Year rows SHALL record:

- `penguin-star`: `retain`, `live-control`
- `gift-wrapping`: `delivered-pilot`, S3
- `snowman-delivery`: `migrate`, batch 1
- `reindeer-takeoff`: `retain`, `adapter-pending`
- `elf-fireworks` (addendum): `retain`, `adapter-pending`
- `cat-bauble` (addendum): `retain`, `adapter-pending`

Pool membership is recorded under "New Year pools follow the code".

#### Scenario: PenguinStar
- **WHEN** the `penguin-star` row is read
- **THEN** it records that the scene animates the live starter or model-selector control (`libs/celebrations/src/new-year/utils/penguin-star-selector.ts`), that no adapter may move a live control, and that it reopens only after a product decision accepting a copied control

#### Scenario: SnowmanDelivery
- **WHEN** the `snowman-delivery` row is read
- **THEN** it names batch 1, the `composer-anchor-v1` placement, and the generic `interaction-copy-track-v1` adapter built on the generic borrowing modules released by S4, whose spike passed its gate with amendments on 2026-11-22. It also requires the batch to preserve the stage choices of `SnowmanStage` (`ledge`, `rim`, `rim-sled`, `platform`, `static`) and the borrowed starter card's return

#### Scenario: ReindeerTakeoff
- **WHEN** the `reindeer-takeoff` row is read
- **THEN** it records the interactions to preserve. The ribbon, drawn in the composition, catches a word from the textarea value or placeholder. An inert copy of that word, with a cover over the original pixels, is lifted and returned, and the textarea is never touched. When no word can be measured safely, the ribbon catches a drawn ice catch instead
- **AND** it records that batch 2 (`migrate-reindeer-takeoff-copy-track`) reached no-go on 2026-12-07 on its start-page reachability row, measured on the production start page in `libs/celebrations/src/stories/ConversationInputHostPage.tsx`:
  - the secret phrase is consumed only on the start page, where the greeting sits 36 px above the composer;
  - the `interaction-copy-track-v1` `rim` stage rejects a cast band that crosses the greeting, while the compiled scene draws over it;
  - on phones (360 and 390 px), 28–54 px of rim lie before the greeting, so neither the `rim-word` nor the `rim` section qualifies at any scale, and the external scene would show its poster where the compiled scene plays;
  - on desktop the room is 241 px in LTR, so the cast fits only at about two thirds of the compiled scale, and 99 px in RTL with a draft in Latin script, too little for the word
- **AND** it reopens when a released copy-track rule set lets a `composer-word` section play on the start page with the greeting, or the start page leaves the cast room above the composer. The change that releases either reassesses this row with its own evidence. The compiled ReindeerTakeoff stays the only implementation

#### Scenario: No page button in ReindeerTakeoff
- **WHEN** the `reindeer-takeoff` row is compared with the code, `new-year-reindeer-takeoff` and the `NewYearScene.ReindeerTakeoff` documentation
- **THEN** the row follows the code and `new-year-reindeer-takeoff`, which catch a textarea word or the drawn ice catch, and the enum documentation describes the same catch; its former page-button wording was fixed by `fix-celebration-docs-drift`

#### Scenario: GiftWrapping
- **WHEN** the `gift-wrapping` row is read
- **THEN** it records S3 (#9222, #9920), `new-year-default@1.1.1` as the published version, and the compiled scene as the default and fallback
- **AND** it records the open items this change closes: the authoring-tool review and the merged-revision recount
- **AND** it records the items that block S8 rollout but not S7: normal-speed recordings of the external path, and the frame archive still to be attached to #9223

#### Scenario: ElfFireworks
- **WHEN** the `elf-fireworks` row is read
- **THEN** it records what the scene borrows, as specified in `new-year-elf-fireworks`:
  - one inert copy of the composer's inline-end-most button, the send button, at 24–120 × 24–64 px and at most 40 nodes, borrowed even when disabled;
  - a cane whose length is computed from the measured button hooks the copy;
  - the copy spins through two arcs and squashes vertically on eased segments;
  - a drawn detonator plays the same story when no button is eligible.
- **AND** it names `interaction-button-props-v1` as the closest released adapter and records what that adapter lacks:
  - a named composer control as the target, instead of its own choice of nearby buttons;
  - copies larger than its 64 × 56 px cap, and disabled targets;
  - rotation and vertical-scale channels;
  - eased segments, where it accepts only linear contact tracks;
  - a prop whose length follows the measured target.
- **AND** it reopens when one adapter that copies a named composer control with those channels is justified under "A scene migrates only when it fits the contract at lower cost". ElfFireworks and CatBauble are its two candidate scenes, so that adapter's own change reassesses this row

#### Scenario: CatBauble
- **WHEN** the `cat-bauble` row is read
- **THEN** it records what the scene borrows, as specified in `new-year-cat-bauble`:
  - one inert copy of the composer's model selector, found through the host anchor `composerModelSelector`, at 36–140 × 24–44 px and at most 40 nodes;
  - the copy is flicked onto the rim, slid into a drawn fir, hung on its hook as a swinging ornament, carried back by a grip in the cat's mouth, and lowered into its slot;
  - a drawn tangerine plays the same story when no selector is eligible.
- **AND** it names `interaction-button-props-v1` as the closest released adapter and records what that adapter lacks:
  - the named model-selector target;
  - copies wider than 64 px;
  - rotation for the pendulum and the carry;
  - eased segments;
  - a grip bound to a drawn hook.
- **AND** it reopens on the same condition as the `elf-fireworks` row
- **AND** copying the model selector does not by itself reopen the `penguin-star` row, whose condition remains a product decision accepting a copied control
