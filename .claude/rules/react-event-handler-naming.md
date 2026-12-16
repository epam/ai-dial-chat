---
description: React event callback and handler naming convention
paths:
  - 'apps/**/*.tsx'
  - 'libs/**/*.tsx'
applyTo: '{apps,libs}/**/*.tsx'
---

# React Event Handler Naming

- Event callback props exposed by React components use `onEvent` names:
  `onSubmit`, `onClose`, `onKeyDown`.
- Handler functions declared inside a component use `handleEvent` names:
  `handleSubmit`, `handleClose`, `handleKeyDown`.
- When adapting a prop callback inside a component, keep the external prop as
  `onEvent` and call it from the local `handleEvent` function.

```tsx
interface Props {
  closeLabel: string;
  onClose: () => void;
}

const Dialog: FC<Props> = ({ closeLabel, onClose }) => {
  const handleClose = () => {
    onClose();
  };

  return <GhostButton label={closeLabel} onClick={handleClose} />;
};
```
