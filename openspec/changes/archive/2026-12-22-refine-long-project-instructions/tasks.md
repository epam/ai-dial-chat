## 1. Server configuration and project writes

- [x] 1.1 Validate the environment setting, expose it in client config and enforce the same limit on create and edit.

  **Verification**

  `npm run test:file -- apps/chat-api/src/config/tests/validation.spec.ts apps/chat-api/src/app-config/tests/app-config.service.client-config.spec.ts apps/chat-api/src/projects/tests/projects-create.service.spec.ts apps/chat-api/src/projects/tests/projects-update.service.spec.ts`

## 2. Refinement

- [x] 2.1 Apply the effective limit to project instruction prompts and validation. Retry only on overflow or a length cutoff, within a shared deadline.

  **Verification**

  `npm run test:file -- apps/chat-api/src/text-refinement/tests/text-refinement.service.spec.ts apps/chat-api/src/text-refinement/tests/text-refinement.controller.spec.ts`

## 3. Client contract and forms

- [x] 3.1 Update Swagger metadata, regenerate and check OpenAPI, then build and lint the generated client. Existing operations and API wrappers remain compatible.
- [x] 3.2 Pass the optional limit to both forms and use it in the validation error and submit guard.

  **Verification**

  `npm run test:file -- libs/projects/src/components/ProjectCreateForm/tests/ProjectCreateForm.spec.tsx apps/chat/src/context/tests/AppConfigContext.spec.tsx apps/chat/src/pages/ProjectCreatePage/tests/ProjectCreatePage.spec.tsx apps/chat/src/pages/ProjectEditPage/tests/ProjectEditPage.spec.tsx`

- [x] 3.3 Document the configuration and library prop in the environment template and READMEs. Verify with `npm run validate:docs`.
