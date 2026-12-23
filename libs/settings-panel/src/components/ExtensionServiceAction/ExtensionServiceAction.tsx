import {
  Button,
  ButtonAppearance,
  ButtonVariant,
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
} from '@epam/ai-dial-ui-kit';
import { IconLogin, IconLogout } from '@tabler/icons-react';
import type { FC } from 'react';
import type { ExtensionServiceActionProps } from '../../models/extension-service-action-props';
import { ExtensionServiceActionKind } from '../../types/extension-service-action';

const DEFAULT_LOG_IN_LABEL = 'Log in';
const DEFAULT_LOGGING_IN_LABEL = 'Logging in…';
const DEFAULT_LOG_OUT_LABEL = 'Log out';

/** Log in / Log out button for an Extensions service row. */
export const ExtensionServiceAction: FC<ExtensionServiceActionProps> = ({
  kind,
  labels,
  isLoggingIn = false,
  isDisabled = false,
  onLogIn,
  onLogOut,
  className,
}) => {
  if (kind === ExtensionServiceActionKind.LogOut) {
    return (
      /*
       * Danger outlined: a destructive action (revoke the stored grant) that
       * should not read as the tab's primary control.
       */
      <Button
        label={labels?.logOut ?? DEFAULT_LOG_OUT_LABEL}
        variant={ButtonVariant.Danger}
        appearance={ButtonAppearance.Outlined}
        iconBefore={
          <IconLogout
            size={DIAL_ICON_SIZE.SM}
            stroke={DIAL_KIT_ICON_STROKE}
            aria-hidden
          />
        }
        disabled={isDisabled}
        className={className}
        onClick={onLogOut}
      />
    );
  }

  if (kind === ExtensionServiceActionKind.LogIn) {
    return (
      <Button
        label={
          isLoggingIn
            ? (labels?.loggingIn ?? DEFAULT_LOGGING_IN_LABEL)
            : (labels?.logIn ?? DEFAULT_LOG_IN_LABEL)
        }
        variant={ButtonVariant.Neutral}
        iconBefore={
          <IconLogin
            size={DIAL_ICON_SIZE.SM}
            stroke={DIAL_KIT_ICON_STROKE}
            aria-hidden
          />
        }
        disabled={isDisabled || isLoggingIn}
        className={className}
        onClick={onLogIn}
      />
    );
  }

  return null;
};
