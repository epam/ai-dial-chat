## MODIFIED Requirements

### Requirement: The Instructions block is a lib-internal sub-component

The Instructions field (the `TextRefinementField`, its fallback `Label`, the height-capped wrapper, the `Suspense` fallback, the lazily loaded Markdown editor and the error text) SHALL render through `SkillInstructionsField` in `libs/skill-editor/src/components/SkillInstructionsField/SkillInstructionsField.tsx`, with its props interface `SkillInstructionsFieldProps` in `libs/skill-editor/src/models/skill-instructions-field-props.ts`. The Markdown editor control SHALL be associated with the Instructions error text, and the editor SHALL fill the column down to its bottom padding without shrinking below a usable minimum height. This requirement does not prescribe which module calls `useControlErrorAssociation` and `useAvailableHeightCap`. The lazy loader SHALL remain a module-level `React.lazy` over `LazyMarkdownEditor()`.

The height cap SHALL attach to the Instructions editor wrapper whenever it renders, including when `SkillEditor` first commits while `isLoading` (edit mode) and renders the form later, and when the wrapper is replaced after another file was selected. `useAvailableHeightCap` (`libs/chat-shared/src/hooks/useAvailableHeightCap.ts`) SHALL attach to whichever element its ref holds after each commit of its owner.

#### Scenario: The error stays linked

- **WHEN** `SkillEditor` renders with `errors.instructions` set and the Markdown editor has loaded
- **THEN** the editor control's `aria-describedby` includes the error text's id and `aria-invalid` is `true`

#### Scenario: The cap attaches when the form appears after loading

- **WHEN** `SkillEditor` renders with `isLoading` and is then rerendered loaded
- **THEN** the Instructions editor wrapper carries the measured height cap
