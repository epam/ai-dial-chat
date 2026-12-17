---
description: React event callback and handler naming convention
paths:
  - 'apps/**/*.tsx'
  - 'libs/**/*.tsx'
applyTo: 'apps/**/*.tsx,libs/**/*.tsx'
---

# React Event Handler Naming

- Event callback props exposed by React components use `onEvent` names:
  `onSubmit`, `onClose`, `onKeyDown`.
- Handler functions declared inside a component use `handleEvent` names:
  `handleSubmit`, `handleClose`, `handleKeyDown`.
- When adapting a prop callback inside a component, keep the external prop as
  `onEvent` and call it from the local `handleEvent` function.

The example is lib-shaped, so it also follows `libs.md`: `{ComponentName}Props`
and strings from a `*Labels` prop with English defaults. An app component takes
no labels and calls `t()` instead.

```tsx
export interface DialogLabels {
  close?: string;
}

const DEFAULT_LABELS: Required<DialogLabels> = { close: 'Close' };

export interface DialogProps {
  labels?: DialogLabels;
  onClose: () => void;
}

const Dialog: FC<DialogProps> = ({ labels, onClose }) => {
  const { close } = { ...DEFAULT_LABELS, ...labels };
  const handleClose = () => {
    onClose();
  };

  return <GhostButton label={close} onClick={handleClose} />;
};
```
