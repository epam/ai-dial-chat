import { DeploymentIcon, mergeClasses } from '@epam/ai-dial-chat-shared';
import { Badge, BadgeVariant } from '@epam/ai-dial-ui-kit';
import type { FC } from 'react';
import type { SigninInterruptDialogRow } from '../../../models/signin-interrupt-dialog';
import styles from '../SigninInterruptDialog.module.scss';

const ICON_SIZE = 32;

interface SigninResourceCardProps {
  /** The request whose resource is shown. */
  row: SigninInterruptDialogRow;
  /** Auth-type badge; omitted while the type is unknown. */
  badge?: string;
  /** Typography class of the name. */
  nameClassName: string;
  /** Typography class of the version. */
  hintClassName: string;
}

/** The resource a single request signs in to: icon, name, version and auth-type badge. */
export const SigninResourceCard: FC<SigninResourceCardProps> = ({
  row,
  badge,
  nameClassName,
  hintClassName,
}) => (
  <div
    className={mergeClasses(
      'flex items-center gap-3 rounded-xl border p-3',
      styles.card,
    )}
  >
    <span aria-hidden className="shrink-0">
      <DeploymentIcon
        size={ICON_SIZE}
        src={row.iconUrl}
        initialsName={row.displayName}
      />
    </span>
    <span className="flex min-w-0 flex-1 flex-col">
      <span className={mergeClasses('truncate', nameClassName, styles.name)}>
        {row.displayName}
      </span>
      {row.displayVersion && (
        <span className={mergeClasses('truncate', hintClassName, styles.hint)}>
          {row.displayVersion}
        </span>
      )}
    </span>
    {badge && (
      <Badge
        className="shrink-0"
        variant={BadgeVariant.Outlined}
        label={badge}
      />
    )}
  </div>
);
