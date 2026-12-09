import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  Badge,
  BadgeVariant,
  ElementSize,
  GhostButton,
  PrimaryButton,
  Spinner,
} from '@epam/ai-dial-ui-kit';
import type { FC, Ref } from 'react';
import type {
  SigninInterruptDialogProps,
  SigninInterruptDialogRow,
} from '../../../models/signin-interrupt-dialog';
import {
  getSigninPrimaryLabel,
  getSigninRowBadge,
  isSigninPrimaryDisabled,
  isSigninSkipDisabled,
  type ResolvedSigninInterruptLabels,
} from '../../../utils/signin-interrupt';
import styles from '../SigninInterruptDialog.module.scss';
import { SigninRequestBody } from '../SigninRequestBody/SigninRequestBody';

interface SigninInterruptRowProps extends Pick<
  SigninInterruptDialogProps,
  'onApiKeyChange' | 'onDecline' | 'onRetryReport'
> {
  /** Host-resolved presentation of this request. */
  row: SigninInterruptDialogRow;
  /** Resolved dialog copy. */
  labels: ResolvedSigninInterruptLabels;
  /** Whether the user started this request's OAuth login, so it waits for the window. */
  isWaiting: boolean;
  /** Called with the row id on its primary action. */
  onLogin: (rowId: string) => void;
  /** Ref to the API key input, for focus requests. */
  apiKeyInputRef?: Ref<HTMLInputElement>;
  /** Typography class of the row name. */
  nameClassName: string;
  /** Typography class of the row error. */
  errorClassName: string;
  /** Typography class of the version, hints and the no-credentials label. */
  hintClassName: string;
}

/** One listed request: name, version and auth badge, its auth-specific body, and Skip / primary actions. */
export const SigninInterruptRow: FC<SigninInterruptRowProps> = ({
  row,
  labels,
  isWaiting,
  nameClassName,
  errorClassName,
  hintClassName,
  onApiKeyChange,
  onLogin,
  onDecline,
  onRetryReport,
  apiKeyInputRef,
}) => {
  const { id, isProcessing } = row;
  const canRetryReport = onRetryReport != null;
  const primaryLabel = getSigninPrimaryLabel(row, labels, true, canRetryReport);
  const isPrimaryDisabled = isSigninPrimaryDisabled(row, canRetryReport);
  const badge = getSigninRowBadge(row, labels);
  const handlePrimary = () => {
    if (row.isReportRetry && onRetryReport) onRetryReport(id);
    else onLogin(id);
  };

  return (
    <div
      role="group"
      aria-label={row.displayName}
      aria-busy={isProcessing}
      className={mergeClasses(
        'flex flex-col gap-2 rounded-xl border p-3',
        styles.card,
        styles.row,
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
          <span
            className={mergeClasses('truncate', nameClassName, styles.name)}
          >
            {row.displayName}
          </span>
          {row.displayVersion && (
            <span
              className={mergeClasses('shrink-0', hintClassName, styles.hint)}
            >
              {row.displayVersion}
            </span>
          )}
        </span>
        {row.requiresNoCredentials ? (
          <span
            className={mergeClasses('shrink-0', hintClassName, styles.hint)}
          >
            {labels.noCredentialsRequired}
          </span>
        ) : (
          badge && (
            <Badge
              className="shrink-0"
              variant={BadgeVariant.Outlined}
              label={badge}
            />
          )
        )}
      </div>

      {!row.requiresNoCredentials && (
        <>
          <SigninRequestBody
            row={row}
            labels={labels}
            isCompact
            isWaiting={isWaiting}
            canSubmit={!isPrimaryDisabled}
            onSubmit={handlePrimary}
            onApiKeyChange={onApiKeyChange}
            apiKeyInputRef={apiKeyInputRef}
            errorClassName={errorClassName}
            hintClassName={hintClassName}
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <GhostButton
              size={ElementSize.Small}
              label={labels.skipRow}
              disabled={isSigninSkipDisabled(row)}
              onClick={() => onDecline(id)}
            />
            <PrimaryButton
              size={ElementSize.Small}
              label={isProcessing ? undefined : primaryLabel}
              aria-label={isProcessing ? labels.processing : undefined}
              iconBefore={
                isProcessing ? (
                  <Spinner size={16} ariaLabel={labels.processing} />
                ) : undefined
              }
              disabled={isPrimaryDisabled}
              onClick={handlePrimary}
            />
          </div>
        </>
      )}
    </div>
  );
};
