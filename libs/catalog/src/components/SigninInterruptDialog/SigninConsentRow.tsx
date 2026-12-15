import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  Avatar,
  Button,
  ButtonAppearance,
  ButtonVariant,
  ElementSize,
  ErrorText,
  LiveRegion,
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_BAR_WIDTHS,
  Skeleton,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import { type FC, memo, useEffect, useId, useMemo } from 'react';
import {
  ResourceConsentOrigin,
  type SigninConsentRow as ConsentRow,
  type SigninInterruptDialogProps,
} from '../../models/signin-interrupt-dialog';
import { resolveSigninInterruptLabels } from '../../utils/signin-interrupt';
import styles from './SigninConsentRow.module.scss';

/** Presentation-only consent row; the host supplies details and every action. */
interface SigninConsentRowProps extends Pick<
  SigninInterruptDialogProps,
  | 'labels'
  | 'nameClassName'
  | 'hintClassName'
  | 'errorClassName'
  | 'consentAccessClassName'
  | 'consentAvatarClassName'
  | 'consentActionClassName'
  | 'onAllowConsent'
  | 'onRefuseConsent'
  | 'onRetryConsentLoad'
  | 'onRetryConsentReport'
> {
  /** Resolved display and action state. */
  row: ConsentRow;
  /** Whether to render actions here rather than in the dialog footer. Defaults to true. */
  showActions?: boolean;
  /** Sends timed loading and error messages to the dialog's existing live region. */
  onStatusChange?: (rowId: string, message: string) => void;
}

const ConsentRowView: FC<SigninConsentRowProps> = ({
  row,
  labels: labelsProp,
  showActions = true,
  onStatusChange,
  nameClassName = 'dial-body-semi-text',
  hintClassName = 'dial-small-text',
  errorClassName = 'dial-small-text',
  consentAccessClassName = 'dial-small-text',
  consentAvatarClassName = 'dial-small-semi-text',
  consentActionClassName = 'dial-small-semi-text',
  onAllowConsent,
  onRefuseConsent,
  onRetryConsentLoad,
  onRetryConsentReport,
}) => {
  const labels = useMemo(
    () => resolveSigninInterruptLabels(labelsProp),
    [labelsProp],
  );
  const errorId = useId();
  const {
    showPlaceholder,
    showSkeleton,
    showContent,
    placeholderClassName,
    contentClassName,
  } = useSkeletonTiming(row.isLoading, { crossfade: true });
  const errorMessage = row.isReportRetry
    ? row.errorMessage
    : row.loadErrorMessage;
  const statusMessage = showSkeleton
    ? labels.loadingLabel(row.displayName)
    : (showContent && errorMessage) || '';
  useEffect(() => {
    onStatusChange?.(row.id, statusMessage);
    return () => onStatusChange?.(row.id, '');
  }, [onStatusChange, row.id, statusMessage]);
  const originLabels = {
    [ResourceConsentOrigin.Own]: labels.originOwn,
    [ResourceConsentOrigin.Published]: labels.originPublished,
    [ResourceConsentOrigin.Administrators]: labels.originAdmin,
    [ResourceConsentOrigin.Shared]: labels.originShared,
  };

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
      {!onStatusChange && (
        <LiveRegion visuallyHidden>{statusMessage}</LiveRegion>
      )}
      <div className="flex min-w-0 items-start gap-3">
        <Avatar
          name={row.displayName}
          src={row.iconUrl}
          textClassName={consentAvatarClassName}
          className="shrink-0"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span
            className={mergeClasses(
              'wrap-anywhere',
              nameClassName,
              styles.name,
            )}
          >
            {row.displayName}
          </span>
          <span
            className={mergeClasses(
              'wrap-anywhere',
              hintClassName,
              styles.hint,
            )}
          >
            {row.applicationId}
          </span>
          <span className={mergeClasses(hintClassName, styles.hint)}>
            {originLabels[row.origin]}
          </span>
        </div>
      </div>
      <div className="relative min-h-12" aria-busy={showPlaceholder}>
        {showPlaceholder && (
          <SkeletonShimmer
            className={mergeClasses(
              'flex flex-col gap-3',
              placeholderClassName,
            )}
          >
            {[0, 1].map((index) => (
              <Skeleton
                key={index}
                variant={SkeletonVariant.Text}
                width={SKELETON_BAR_WIDTHS[index]}
                height={SKELETON_BAR_HEIGHT}
                tone={index === 0 ? SkeletonTone.Sunken : SkeletonTone.Base}
                className={SKELETON_BAR_CLASS_NAME}
              />
            ))}
          </SkeletonShimmer>
        )}
        {showContent && (
          <div
            className={mergeClasses('flex flex-col gap-2', contentClassName)}
          >
            {errorMessage ? (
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
            ) : (
              <p
                className={mergeClasses(
                  'wrap-anywhere',
                  consentAccessClassName,
                  styles.access,
                )}
              >
                {labels.accessAll}
                {row.isReadOnly && (
                  <span className="block">{labels.accessReadOnly}</span>
                )}
                {row.hasAdminRights && (
                  <span className="block">{labels.accessAdminRights}</span>
                )}
              </p>
            )}
          </div>
        )}
      </div>
      {showActions && (
        <div className="flex flex-col gap-2 tablet-up:flex-row tablet-up:justify-end">
          <Button
            label={labels.refuse}
            variant={ButtonVariant.Neutral}
            appearance={ButtonAppearance.Outlined}
            size={ElementSize.Small}
            className="min-h-11 tablet-up:min-h-0"
            textClassName={consentActionClassName}
            disabled={row.isProcessing || row.isReportRetry || !onRefuseConsent}
            onClick={() => onRefuseConsent?.(row.id)}
          />
          <Button
            label={row.isReportRetry ? labels.retry : labels.allow}
            variant={ButtonVariant.Primary}
            size={ElementSize.Small}
            className="min-h-11 tablet-up:min-h-0"
            textClassName={consentActionClassName}
            disabled={
              row.isProcessing ||
              (row.isReportRetry
                ? !onRetryConsentReport
                : row.isLoading || !!row.loadErrorMessage || !onAllowConsent)
            }
            aria-describedby={errorMessage ? errorId : undefined}
            onClick={() =>
              row.isReportRetry
                ? onRetryConsentReport?.(row.id)
                : onAllowConsent?.(row.id)
            }
          />
        </div>
      )}
    </div>
  );
};

/** Memoized consent row with independently timed access details. */
export const SigninConsentRow = memo(ConsentRowView);
