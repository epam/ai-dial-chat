## 1. Render the form

- [x] 1.1 Register the schema-form library and provide a filtered flat schema for SchemaRenderer.
- [x] 1.2 Preserve numeric choice types and validate required fields, minimum and minLength.
- [x] 1.3 Render in afterContent after streaming and preserve existing suggestions and error actions.

### Verification

Run `npm run test:file -- libs/schema-form/src/parse-form-schema.spec.ts` and `npm run test:file -- libs/schema-form/src/components/SchemaForm/SchemaForm.spec.tsx`. Check untouched fields and the 640 px desktop cap across the 1280 px breakpoint.

## 2. Submit and restore

- [x] 2.1 Submit form_value and forward active tool configuration through the existing completion path.
- [x] 2.2 Restore known values from the following user message. Lock historical and shared forms.
- [x] 2.3 Lock mixed forms and suggestions after either structured answer. Cover standalone suggestions, plain text, streaming, read-only and history.

### Verification

Run `npm run test:file --` for each file below.

- `apps/chat/src/components/ConversationView/tests/ConversationMessageItem.form-widget.spec.tsx`
- `apps/chat/src/components/ConversationView/tests/ConversationView.message-memo.spec.tsx`
- `libs/chat-hooks/src/conversation/useConversationHandlers/tests/useConversationHandlers.spec.ts`

## 3. Verify

- [x] 3.1 Check affected specs, docs, module boundaries and OpenSpec.
- [x] 3.2 Run the affected tests, lint, typecheck and library build.
