# Spec Delta

## ADDED Requirements

### Requirement: Opt-in generation on an empty field

`useTextRefinement` SHALL accept an opt-in `allowEmptyValue` option (default `false`). When it is `true`, an empty or whitespace-only value SHALL NOT disable the action and SHALL NOT make the request invalid: the host callback is called with the current value, which the host may ignore, and a non-blank result replaces the empty field. This is the only exception to the empty-text rule in "Safe pending and submission behavior"; with the default every existing behavior is unchanged. Both the request guard and the condition that enables the action honor the option, and the hook's result SHALL expose whether the field is currently in generate mode (option on and an empty baseline), which hosts use for rules that apply to generating only. A result that is blank SHALL still be a failure, and every other rule (one pending request per form, abort on unmount, reset and edit, stale-result protection, read-only control while pending, no automatic save) SHALL apply unchanged.

While the field is empty and the option is on, `TextRefinementField` SHALL read the generate wording from optional `TextRefinementLabels` fields, each with an English default: `generateWithAiLabel` ('Generate with AI'), `generateGeneratingLabel` ('Generating'), `generateErrorLabel` ('Could not generate this text. Please try again.'), `generatePendingAriaLabel` ('Generating text') and `generateSuccessAriaLabel` ('Text generated'). The generate wording, error copy included, is chosen by the mode the request was started in, so an error raised by a generation keeps the generate error copy even after Restore original flips the field back to refine mode; the Regenerate and unchanged-result copy are reused from the refine labels (`refineRegenerateLabel`, `refineUnchangedAriaLabel`). Once a result exists the Restore original and Regenerate row applies as for refinement; the baseline is the empty value, so Restore original empties the field and Regenerate calls the host callback with the empty value again. The host decides, from the value it receives, whether to generate or to refine, so one field keeps one pending, error and Undo state. The libraries SHALL contain no endpoint or model knowledge; hosts supply the callback and the labels.

#### Scenario: Empty field with the option on
- **WHEN** `allowEmptyValue` is true and the field is empty
- **THEN** the action is enabled, reads "Generate with AI", and activating it calls the host callback with the empty value

#### Scenario: Empty field with the default
- **WHEN** `allowEmptyValue` is not set and the field is empty
- **THEN** the action is disabled and no callback is called

#### Scenario: Generated result can be undone
- **WHEN** a generation fills an empty field
- **THEN** the row shows Restore original and Regenerate, Restore original returns the empty field, and Regenerate calls the callback with the empty value

#### Scenario: Blank generation fails
- **WHEN** the callback resolves with whitespace only
- **THEN** the field stays unchanged and the generate error copy is announced inline
