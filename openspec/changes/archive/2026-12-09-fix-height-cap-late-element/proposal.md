## Why

Refactoring item F14 recorded a follow-up defect. `useAvailableHeightCap` (`libs/chat-shared`) attaches only in its first layout effect. When its owner first commits without the capped element — `SkillEditor` and `PromptEditor` render a spinner while they load an existing entity — the element that appears later never gets its height cap. A wrapper that is replaced, for example when another skill file is selected and the manifest is selected again, loses the cap the same way. The `skill-editor-decomposition` spec carried this as a "Known defect".

## What Changes

- **The hook follows the element.** `useAvailableHeightCap` checks, after every commit of its owner, whether the element in its ref has changed. It attaches the measurement, the `ResizeObserver`, the `pointerdown` listener and the `resize` listener to the new element and detaches them from the old one. It detaches everything on unmount.
  - The public signature and return type do not change.
  - The per-render cost is one comparison.
- **The README and JSDoc** say that the element may render later or be replaced.
- **Regression tests:**
  - the hook spec covers an element that appears after mount and an element that is replaced;
  - `SkillEditor` and `PromptEditor` each check that the Instructions wrapper is capped after loading.

  All of these fail on the old hook.
- **Spec.** The "Known defect" paragraph in `skill-editor-decomposition` becomes a requirement with a scenario.

## Capabilities

### Modified Capabilities

- `skill-editor-decomposition`: "The Instructions block is a lib-internal sub-component" states the cap attaches after loading and on wrapper replacement.

## Impact

- `libs/chat-shared/src/hooks/useAvailableHeightCap.ts` and its README section.
- Tests in `chat-shared`, `skill-editor` and `prompt-editor`. `projects` and `scheduled-tasks` also use the hook and keep passing.
- No API, i18n, RTL or styling change. Rollback: revert.
