# Tasks

## 1. New lib libs/schema-form (whole form_schema = form)

- [ ] 1.1 Create `libs/schema-form` (`@epam/ai-dial-schema-form`): `SchemaForm` component, `parse-form-schema.ts`, `validate-form-values.ts`, manifest, README, `styles.css`. Verify: `npm exec nx build @epam/ai-dial-schema-form` succeeds.
- [ ] 1.2 `parseFormSchema` parses the `form_schema` root itself (fields from `schema.properties`, heading from `schema.title`, `required` from `schema.required`) and skips `dial:widget: "buttons"` properties. Verify: lib unit tests cover root parsing, buttons skipping, unsupported-type skipping.
- [ ] 1.3 Wire lib conventions: `tsconfig.base.json` path, `tsconfig.json`, `apps/chat/vite.config.mts` alias, `eslint.config.mjs` boundary tag, `docs/architecture.md` entry, README shape, `styles.css` export. Verify: `npm run validate:docs` and `node tools/module-boundaries.spec.mjs` pass.

## 2. Render the form in the message bubble

- [ ] 2.1 Add `getMessageFormProps` / `getMessageButtonProps` dispatch in `apps/chat/src/components/ConversationView/utils/message-display.ts` (streaming-visibility rule; form disabled for every message but the last) and thread through `ConversationMessageItem.tsx` + new `SchemaFormWrapper.tsx` into the `AssistantMessageBubble` form slot; `ConversationView.tsx` passes `onSelectButton`/`onSubmitForm`. Verify: `ConversationMessageItem.spec.tsx` passes (form renders after stream ends, hidden while streaming).
- [ ] 2.2 `libs/conversation-messages`: add `form` slot to `AssistantMessageBubble`, rename `starters`/`onSelectStarter`/`isStarterSelectionDisabled`/`startersAriaLabel` → `buttons`/`onSelectButton`/`isButtonSelectionDisabled`/`buttonsAriaLabel` (`startersDivider` → `buttonsDivider`); update README. Verify: `npm run validate:docs` passes.
- [ ] 2.3 i18n keys for submit label and validation messages in `apps/chat/src/i18n/locales/en.json` + `constants/i18n-keys/chat.ts` (`FormSubmitLabel`, `FormSubmittedFallback`, `FormRequiredError`, `FormMinLengthError`, `FormMinimumError`, `FormButtons`), passed into the lib via `*Labels`. Verify: `npm run validate:specs` and lint pass.

## 3. Form submission → form_value

- [ ] 3.1 `libs/chat-hooks/src/conversation/form-buttons.ts`: `getFormButtonsFromSchema` (any `dial:widget: "buttons"` property → buttons + propertyKey + description); export via `entry-points/conversation.ts` and `index.ts`.
- [ ] 3.2 `useConversationHandlers.ts`: `submitForm(values, title)` (optimistic user message with `custom_content.form_value` + active `configuration_value`, stream via the starter path), `handleFormButtonSelect`/`handleConfirmFormButton` (renamed from starter handlers), `onPopulateInput` for `submit: false` buttons, `formSubmittedFallbackText` param. Verify: handler specs assert `form_value` payload, tool forwarding, and the non-submit populate path.
- [ ] 3.3 `apps/chat/src/pages/Conversation/Conversation.tsx`: wire `handleFormButtonSelect`/`handleConfirmFormButton`/`submitForm`, `formSubmittedFallbackText`, `onPopulateInput` into `useConversationHandlers` and `ConversationView`. Verify: `Conversation.spec.tsx` passes.

## 4. Specs and verification

- [ ] 4.1 Run `npm run validate:specs` and `npm run spec:impact` for the `message-form-widget` delta and the `chat-hooks-conversation-handlers` delta. Verify: both pass.
- [ ] 4.2 Changed-slice verification: lint + targeted tests for schema-form, chat-hooks conversation, ConversationView, Conversation page. Verify: green.
