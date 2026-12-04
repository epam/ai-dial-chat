## 1. Row metadata and resolved requests

- [x] 1.1 Add `iconUrl` and `oauthProviderName` to `SigninRowInfo` in `libs/chat-hooks/src/signin-interrupt/models.ts`; resolve them in `libs/chat-hooks/src/signin-interrupt/signin-row-info.ts` with a provider-name helper. Verification: `npm run test:file -- libs/chat-hooks/src/signin-interrupt/tests/signin-row-info.spec.ts`.
- [x] 1.2 Return `resolvedRows` from `useSigninInterrupt`, appended on every announcement and cleared when no event is pending. Verification: `npm run test:file -- libs/chat-hooks/src/signin-interrupt/useSigninInterrupt/tests/useSigninInterrupt.spec.ts`.

## 2. Dialog

- [x] 2.1 Extend `libs/catalog/src/models/signin-interrupt-dialog.ts` with the auth type, icon, provider, scopes, help link, pop-up-blocked flag, resolved rows and the new labels; remove `title`, `description`, `cancel`, `logIn`, `logInTo`.
- [x] 2.2 Rebuild `SigninInterruptDialog` and `SigninInterruptRow` for the single and list modes. Verification: `npm run test:file -- libs/catalog/src/components/SigninInterruptDialog/tests/SigninInterruptDialog.spec.tsx`.

## 3. App

- [x] 3.1 Map the new row fields, resolved rows and labels in `apps/chat/src/components/SigninInterruptDialog/SigninInterruptDialog.tsx`; add the i18n keys. Verification: `npm run test:file -- apps/chat/src/components/SigninInterruptDialog/tests/SigninInterruptDialog.spec.tsx`.
- [x] 3.2 Run `npm run verify:changed` and `npm run validate:specs`.
