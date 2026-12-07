import { mergeClasses } from '@epam/ai-dial-chat-shared';
import { DIAL_ICON_SIZE, DIAL_KIT_ICON_STROKE } from '@epam/ai-dial-ui-kit';
import { IconCircleCheck, IconCircleMinus } from '@tabler/icons-react';
import type { FC } from 'react';
import type { SigninInterruptDialogResolvedRow } from '../../../models/signin-interrupt-dialog';
import { SigninInterruptResolution } from '../../../types/signin-interrupt';
import type { ResolvedSigninInterruptLabels } from '../../../utils/signin-interrupt';
import styles from '../SigninInterruptDialog.module.scss';

interface SigninResolvedRowProps {
  /** The resolved request. */
  row: SigninInterruptDialogResolvedRow;
  /** Resolved dialog copy. */
  labels: ResolvedSigninInterruptLabels;
  /** Typography class of the name. */
  nameClassName: string;
  /** Typography class of the outcome. */
  hintClassName: string;
}

/** A request resolved since the dialog opened, listed with its outcome. */
export const SigninResolvedRow: FC<SigninResolvedRowProps> = ({
  row,
  labels,
  nameClassName,
  hintClassName,
}) => {
  const isConnected = row.resolution === SigninInterruptResolution.Connected;
  const Icon = isConnected ? IconCircleCheck : IconCircleMinus;

  return (
    <div
      role="group"
      aria-label={row.displayName}
      className={mergeClasses(
        'flex min-w-0 items-center gap-2 rounded-xl border p-3',
        styles.card,
      )}
    >
      <span
        className={mergeClasses(
          'min-w-0 flex-1 truncate',
          nameClassName,
          styles.name,
        )}
      >
        {row.displayName}
      </span>
      <span
        className={mergeClasses(
          'flex shrink-0 items-center gap-1',
          hintClassName,
          isConnected ? styles.success : styles.hint,
        )}
      >
        <Icon
          size={DIAL_ICON_SIZE.SM}
          stroke={DIAL_KIT_ICON_STROKE}
          aria-hidden
        />
        {isConnected ? labels.connected : labels.skipped}
      </span>
    </div>
  );
};
