# Spec Delta

## ADDED Requirements

### Requirement: Opt-in generation on an empty field

`useTextRefinement` SHALL accept an optional `onGenerate` callback (`TextGenerationCallback`, `(signal: AbortSignal) => Promise<string>`, exported from `@epam/ai-dial-chat-shared`) and an optional `canGenerate` gate (default `true`). While `onGenerate` is set, an empty or whitespace-only field, or an empty Undo baseline once a result exists, SHALL be in generate mode: the action is enabled while `canGenerate` holds, and activating it calls `onGenerate`, never `onRefine`; a non-blank result replaces the empty field. A filled field SHALL keep calling `onRefine`, and `canGenerate` SHALL NOT affect it. This is the only exception to the empty-text rule in "Safe pending and submission behavior"; without `onGenerate` every existing behavior is unchanged. The hook's result SHALL expose whether the field is in generate mode and whether the latest request started in it. A result that is blank SHALL still be a failure, and every other rule (one pending request per form, abort on unmount, reset and edit, stale-result protection, read-only control while pending, no automatic save) SHALL apply unchanged. Removing `onGenerate` SHALL reset the field like removing `onRefine`.

While the field is in generate mode, `TextRefinementField` SHALL read the generate wording from optional `TextRefinementLabels` fields, each with an English default: `generateWithAiLabel` ('Generate with AI'), `generateGeneratingLabel` ('Generating'), `generateErrorLabel` ('Could not generate this text. Please try again.'), `generatePendingAriaLabel` ('Generating text') and `generateSuccessAriaLabel` ('Text generated'). The generate wording, error copy included, is chosen by the mode the request was started in, so an error raised by a generation keeps the generate error copy even after Restore original flips the field back to refine mode; the Regenerate and unchanged-result copy are reused from the refine labels (`refineRegenerateLabel`, `refineUnchangedAriaLabel`). Once a result exists the Restore original and Regenerate row applies as for refinement; the baseline is the empty value, so Restore original empties the field and Regenerate calls `onGenerate` again. One field keeps one pending, error and Undo state for both callbacks. `@epam/ai-dial-chat-shared` SHALL also export `DescriptionGenerationCallback` (`(inputs: DescriptionGenerationInputs, signal) => Promise<string>`, where `DescriptionGenerationInputs` is `{ name: string; topics: string[] }`) for editor libraries that pass their own metadata to a host. The libraries SHALL contain no endpoint or model knowledge; hosts supply the callbacks and the labels.

#### Scenario: Empty field with a generate callback

- **WHEN** `onGenerate` is set and the field is empty
- **THEN** the action is enabled, reads "Generate with AI", and activating it calls `onGenerate` and not `onRefine`

#### Scenario: Generating is gated

- **WHEN** `onGenerate` is set, the field is empty and `canGenerate` is false
- **THEN** the action is disabled and no callback is called, and with a filled field `onRefine` stays available

#### Scenario: Empty field without a generate callback

- **WHEN** `onGenerate` is not set and the field is empty
- **THEN** the action is disabled and no callback is called

#### Scenario: Generated result can be undone

- **WHEN** a generation fills an empty field
- **THEN** the row shows Restore original and Regenerate, Restore original returns the empty field, and Regenerate calls `onGenerate` again

#### Scenario: Blank generation fails

- **WHEN** `onGenerate` resolves with whitespace only
- **THEN** the field stays unchanged and the generate error copy is announced inline
