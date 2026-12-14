## ADDED Requirements

### Requirement: A conversation row can show a draft marker

`ConversationItem` (exported from `@epam/ai-dial-conversation-panel`) SHALL include one optional presentational field, `hasDraft?: boolean`, defined in `libs/conversation-panel/src/models/panel-props.ts`. The lib carries no knowledge of drafts, storage or ids: the field is a plain display flag, following the pattern of `isUnread`.

When `hasDraft` is `true`, `ConversationRow` SHALL render a text label immediately after the title:

- **Text.** The label is `labels.draftLabel` of the list, with the English default `"(draft)"`. It reaches the row through the same layers as `unreadIndicatorLabel`: `ConversationListLabels`, `ConversationListSection`, `ConversationList`, `ConversationPanel` and the row renderer. Every layer forwards it.
- **Placement.** The label sits in its own slot after the title in reading order, for both `ConversationRowVariant.Avatar` and `ConversationRowVariant.Indicator` rows. The slot does not shrink: when the row is too narrow, the title ellipsizes first and the label stays whole.
- **Not part of the title.** The label is outside the `Highlight` that renders the title, so a search query never matches or highlights it, and the title's tooltip does not include it.
- **Typography.** The label takes its typography class from `typography.draftLabelClassName`, default `'dial-small-text'`, a kit scale class. It is never bolder than the title, including when the row is unread.
- **Color.** The label's color is `colors.draftLabel`, applied as the CSS custom property `--cp-draft-label` in the panel stylesheet, with a default that resolves to the kit's secondary text token. Its contrast against the row background SHALL be at least 4.5:1 in the default, hover, active and open-menu states.
- **Layout with other row parts.** The end padding rules for the unread dot and the actions trigger are unchanged. The label never sits under the trigger: the title and label end before the reserved end padding.
- **Together with unread.** A row with `hasDraft` and `isUnread` shows both the label and the unread dot, and keeps the unread title weight.
- **Without the flag.** When `hasDraft` is `false` or omitted, the row renders exactly as before and reserves no space.

**Accessibility.** The label is visible text inside the row link, so the link's accessible name is the title followed by the label, for example "Quarterly plan (draft)". It is not `aria-hidden` and adds no role, live region or extra element for assistive technology: the state is conveyed by text, not by color or position alone.

**RTL.** The label is separated from the title by logical spacing (`gap`), carries no directional icon, and its order follows the writing direction. The parentheses are part of the translated string, so a locale controls them.

**Re-renders.** `ConversationRow` stays wrapped in `React.memo`. A change of one item's `hasDraft` re-renders that row only, and the "Changing the active conversation re-renders only the affected rows" guarantees still hold.

**Public API.** The change is additive: `ConversationItem.hasDraft`, `ConversationListLabels.draftLabel`, `ConversationListTypography.draftLabelClassName` and `ConversationListColors.draftLabel`. The three style and label types stay exported, and `libs/conversation-panel/README.md` lists each field with its default.

#### Scenario: A row with a draft shows the marker after its title

- **GIVEN** a `ConversationItem` with `title: 'Quarterly plan'` and `hasDraft: true`
- **WHEN** `ConversationRow` renders
- **THEN** the text "(draft)" is visible after the title, and the row link's accessible name is "Quarterly plan (draft)"

#### Scenario: A row without the flag is unchanged

- **GIVEN** a `ConversationItem` with `hasDraft` omitted or `false`
- **WHEN** `ConversationRow` renders
- **THEN** no "(draft)" text is present and the row's markup and accessible name equal what it rendered before this requirement

#### Scenario: A long title ellipsizes before the marker

- **GIVEN** a `ConversationItem` whose title is wider than the row and `hasDraft: true`
- **WHEN** `ConversationRow` renders
- **THEN** the title is cut with an ellipsis, and the "(draft)" label remains fully present in its own non-shrinking slot

#### Scenario: Search ignores the marker

- **GIVEN** a row with `hasDraft: true` and a title that does not contain "draft"
- **WHEN** the list's `searchQuery` is "draft"
- **THEN** the row is not listed, and for a title that does contain "draft" only the title text is highlighted

#### Scenario: Unread and draft together

- **GIVEN** a `ConversationItem` with `isUnread: true` and `hasDraft: true`
- **WHEN** `ConversationRow` renders
- **THEN** the title keeps the unread weight, the unread dot and its hidden "Unread" label are present, and the "(draft)" label is visible

#### Scenario: Indicator rows show the marker

- **GIVEN** `rowVariant: ConversationRowVariant.Indicator` and an item with `hasDraft: true`
- **WHEN** the row renders
- **THEN** the "(draft)" label follows the title and the leading indicator dot is unchanged

#### Scenario: The host overrides text, typography and color

- **GIVEN** `labels.draftLabel: '(brouillon)'`, `typography.draftLabelClassName: 'dial-tiny-text'` and `colors.draftLabel: 'rgb(1, 2, 3)'`
- **WHEN** a row with `hasDraft: true` renders
- **THEN** the label reads "(brouillon)", carries `dial-tiny-text`, and resolves `--cp-draft-label` to that color

#### Scenario: Changing one row's flag re-renders that row only

- **GIVEN** a list of rows A, B and C with a stable `getActions`
- **WHEN** the host sets `hasDraft: true` on B alone
- **THEN** only B's `ConversationRow` re-renders
