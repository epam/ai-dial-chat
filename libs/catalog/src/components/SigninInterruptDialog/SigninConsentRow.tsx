import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  Avatar,
  Button,
  ButtonAppearance,
  ButtonVariant,
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  ElementSize,
  ErrorText,
  LiveRegion,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import { IconFolder, IconMessageCircle } from '@tabler/icons-react';
import { type FC, memo, useEffect, useId, useMemo, useState } from 'react';
import type {
  SigninConsentRow as ConsentRow,
  SigninInterruptDialogProps,
} from '../../models/signin-interrupt-dialog';
import { getConsentRowActions } from '../../utils/consent-row-actions';
import { resolveSigninInterruptLabels } from '../../utils/signin-interrupt';
import styles from './SigninConsentRow.module.scss';

/** Presentation-only consent row; the host supplies details and every action. */
interface SigninConsentRowProps extends Pick<
  SigninInterruptDialogProps,
  | 'labels'
  | 'nameClassName'
  | 'hintClassName'
  | 'errorClassName'
  | 'consentAvatarClassName'
  | 'consentActionClassName'
  | 'consentPermissionClassName'
  | 'onAllowConsent'
  | 'onRefuseConsent'
  | 'onRetryConsentLoad'
  | 'onRetryConsentReport'
> {
  /** Resolved display and action state. */
  row: ConsentRow;
  /** Whether to render actions here rather than in the dialog footer. Defaults to true. */
  showActions?: boolean;
  /** Sends delayed loading and error messages to the dialog's existing live region. */
  onStatusChange?: (rowId: string, message: string) => void;
}

interface ConsentLoadingAnnouncementProps {
  /** Updates whether this check's announcement delay has elapsed. */
  onDelayChange: (isDelayElapsed: boolean) => void;
}

/** Owns the announcement delay for one mounted consent check, without rendering DOM. */
const ConsentLoadingAnnouncement: FC<ConsentLoadingAnnouncementProps> = ({
  onDelayChange,
}) => {
  const { showSkeleton: isDelayElapsed } = useSkeletonTiming(true, {
    minDuration: 0,
  });
  useEffect(() => {
    onDelayChange(isDelayElapsed);
    return () => onDelayChange(false);
  }, [isDelayElapsed, onDelayChange]);
  return null;
};

const ConsentRowView: FC<SigninConsentRowProps> = ({
  row,
  labels: labelsProp,
  showActions = true,
  onStatusChange,
  nameClassName = 'dial-body-semi-text',
  hintClassName = 'dial-small-text',
  errorClassName = 'dial-small-text',
  consentAvatarClassName = 'dial-small-semi-text',
  consentActionClassName = 'dial-small-semi-text',
  consentPermissionClassName = 'dial-small-text',
  onAllowConsent,
  onRefuseConsent,
  onRetryConsentLoad,
  onRetryConsentReport,
}) => {
  const labels = useMemo(
    () => resolveSigninInterruptLabels(labelsProp),
    [labelsProp],
  );
  const [refuseAction, allowAction] = getConsentRowActions(row, labels, {
    onAllowConsent,
    onRefuseConsent,
    onRetryConsentReport,
    textClassName: consentActionClassName,
  });
  const errorId = useId();
  const [shouldAnnounceLoading, setShouldAnnounceLoading] = useState(false);
  const errorMessage = row.isReportRetry
    ? row.errorMessage
    : row.loadErrorMessage;
  const isErrorShown = !row.isLoading && !!errorMessage;
  const statusMessage =
    row.isLoading && shouldAnnounceLoading
      ? labels.loadingLabel(row.displayName)
      : (isErrorShown && errorMessage) || '';
  useEffect(() => {
    onStatusChange?.(row.id, statusMessage);
    return () => onStatusChange?.(row.id, '');
  }, [onStatusChange, row.id, statusMessage]);

  return (
    <div
      role="group"
      aria-label={row.displayName}
      aria-busy={row.isProcessing}
      className={mergeClasses(
        'flex min-w-0 flex-col gap-3 rounded-xl border p-3 text-start',
        styles.card,
      )}
    >
      {row.isLoading && (
        <ConsentLoadingAnnouncement onDelayChange={setShouldAnnounceLoading} />
      )}
      {!onStatusChange && (
        <LiveRegion visuallyHidden>{statusMessage}</LiveRegion>
      )}
      <div className="flex min-w-0 items-center gap-3">
        <Avatar
          name={row.displayName}
          src={row.iconUrl}
          textClassName={consentAvatarClassName}
          className="shrink-0"
        />
        <span
          className={mergeClasses(
            'min-w-0 flex-1 wrap-anywhere',
            nameClassName,
            styles.name,
          )}
        >
          {row.displayName}
        </span>
      </div>
      {/* The kit has no standalone divider; this semantic rule uses the card's border tokens. */}
      <hr
        className={mergeClasses(
          'm-0 w-full shrink-0 border-0 border-t border-solid',
          styles.divider,
        )}
      />
      <p className={mergeClasses('m-0', hintClassName, styles.hint)}>
        {labels.permissionsDescription}
      </p>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        <li
          className={mergeClasses(
            'flex items-start gap-3',
            consentPermissionClassName,
            styles.permissions,
          )}
        >
          <IconFolder
            size={DIAL_ICON_SIZE.MD}
            stroke={DIAL_KIT_ICON_STROKE}
            aria-hidden
            className="shrink-0"
          />
          <span className="min-w-0 wrap-anywhere">
            {labels.filesAndConversationsPermission}
          </span>
        </li>
        <li
          className={mergeClasses(
            'flex items-start gap-3',
            consentPermissionClassName,
            styles.permissions,
          )}
        >
          <IconMessageCircle
            size={DIAL_ICON_SIZE.MD}
            stroke={DIAL_KIT_ICON_STROKE}
            aria-hidden
            className="shrink-0"
          />
          <span className="min-w-0 wrap-anywhere">
            {labels.promptsAndApplicationsPermission}
          </span>
        </li>
      </ul>
      {isErrorShown && (
        <div className="flex flex-wrap items-center gap-2">
          <ErrorText
            id={errorId}
            text={errorMessage}
            className={mergeClasses(errorClassName, styles.error)}
          />
          {!row.isReportRetry && (
            <Button
              label={labels.retry}
              appearance={ButtonAppearance.Outlined}
              variant={ButtonVariant.Neutral}
              textClassName={consentActionClassName}
              disabled={row.isProcessing || !onRetryConsentLoad}
              aria-describedby={errorId}
              onClick={() => onRetryConsentLoad?.(row.id)}
            />
          )}
        </div>
      )}
      {showActions && (
        <div className="flex flex-col gap-2 tablet-up:flex-row tablet-up:justify-end">
          <Button
            {...refuseAction}
            size={ElementSize.Small}
            className="min-h-11 tablet-up:min-h-0"
          />
          <Button
            {...allowAction}
            size={ElementSize.Small}
            className="min-h-11 tablet-up:min-h-0"
            aria-describedby={isErrorShown ? errorId : undefined}
          />
        </div>
      )}
    </div>
  );
};

/** Memoized consent row with loading announcements that reserve no layout space. */
export const SigninConsentRow = memo(ConsentRowView);
