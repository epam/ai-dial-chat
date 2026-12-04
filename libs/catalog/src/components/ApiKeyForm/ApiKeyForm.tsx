import type { FC, FormEvent, ReactNode } from 'react';

/** Props for {@link ApiKeyForm}. */
interface ApiKeyFormProps {
  /** Called when the user presses Enter inside the form. */
  onSubmit: () => void;
  /** CSS class applied to the `<form>`. */
  className?: string;
  /** The API key field. */
  children: ReactNode;
}

/**
 * Wraps an API key field in its own `<form>` so the browser's saved-login autofill treats it as a
 * password-only form. Without it Chrome pairs the key field with the nearest text input in the
 * document — the catalog search behind the panel — and fills the saved username there (Issue #10106).
 * Pressing Enter submits through `onSubmit`; the page never reloads.
 */
export const ApiKeyForm: FC<ApiKeyFormProps> = ({
  onSubmit,
  className,
  children,
}) => {
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <form noValidate className={className} onSubmit={handleSubmit}>
      {children}
    </form>
  );
};
