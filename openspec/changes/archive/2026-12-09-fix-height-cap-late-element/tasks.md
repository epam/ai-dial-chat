## 1. Fix

- [x] 1.1 Add hook tests for a late element and a replaced element. They failed on the base (empty cap).
- [x] 1.2 Make `useAvailableHeightCap` re-attach after each commit when the element or the measurement changes, and detach on unmount. Hook spec: 9/9.
- [x] 1.3 Add regression tests in `SkillEditor.spec.tsx` and `PromptEditor.spec.tsx` that load first, then render the form. Both failed on the old hook and pass now.
- [x] 1.4 Update the README and JSDoc.

## 2. Verification

- [x] 2.1 Run the consumers' specs. Done: chat-shared hook 9/9, skill-editor 150/150, prompt-editor 40/40, projects `ProjectCreateForm` 57/57, scheduled-tasks `ScheduledTaskCreateForm` 106/106.
- [x] 2.2 Run typecheck for chat-shared, lint the changed files, and run `validate:docs`, `validate:specs` and `openspec validate --strict`.
