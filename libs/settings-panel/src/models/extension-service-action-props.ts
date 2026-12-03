import type { ExtensionServiceActionKind } from '../types/extension-service-action';

/** Localized strings for `ExtensionServiceAction`. */
export interface ExtensionServiceActionLabels {
  /** Log in button label. Defaults to `'Log in'`. */
  logIn?: string;
  /** Log in button label while a login is in flight. Defaults to `'Logging in…'`. */
  loggingIn?: string;
  /** Log out button label. Defaults to `'Log out'`. */
  logOut?: string;
}

/** Props for `ExtensionServiceAction`. */
export interface ExtensionServiceActionProps {
  /** Which action to render; `None` renders nothing. */
  kind: ExtensionServiceActionKind;
  /** Localized button labels; each falls back to its English default. */
  labels?: ExtensionServiceActionLabels;
  /** Whether a login is in flight; the Log in button is disabled and relabelled. Defaults to `false`. */
  isLoggingIn?: boolean;
  /** Whether the button is disabled for another reason. Defaults to `false`. */
  isDisabled?: boolean;
  /** Called when the Log in button is activated. */
  onLogIn?: () => void;
  /** Called when the Log out button is activated. */
  onLogOut?: () => void;
  /** Extra class on the button. */
  className?: string;
}
