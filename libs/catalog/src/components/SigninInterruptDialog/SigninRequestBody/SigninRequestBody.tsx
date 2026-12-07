import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  LinkButton,
  LiveRegion,
  LiveRegionPoliteness,
  Notification,
  NotificationType,
  NotificationVariant,
  PasswordInput,
  Spinner,
} from '@epam/ai-dial-ui-kit';
import { IconAlertCircleFilled } from '@tabler/icons-react';
import type { FC, FormEvent, Ref } from 'react';
import type {
  SigninInterruptDialogProps,
  SigninInterruptDialogRow,
} from '../../../models/signin-interrupt-dialog';
import {
  isOAuthSigninRow,
  type ResolvedSigninInterruptLabels,
} from '../../../utils/signin-interrupt';
import styles from '../SigninInterruptDialog.module.scss';

interface SigninRequestBodyProps extends Pick<
  SigninInterruptDialogProps,
  'onApiKeyChange'
> {
  /** The request shown. */
  row: SigninInterruptDialogRow;
  /** Resolved dialog copy. */
  labels: ResolvedSigninInterruptLabels;
  /** Whether the body sits in a listed request: no OAuth steps, a shorter waiting line. */
  isCompact: boolean;
  /** Whether the OAuth window is open and the request waits for it. */
  isWaiting: boolean;
  /** Called when Enter submits the API key field while the primary action is enabled. */
  onSubmit: () => void;
  /** Whether the primary action is enabled, so Enter may submit. */
  canSubmit: boolean;
  /** Ref to the API key input, for focus requests. */
  apiKeyInputRef?: Ref<HTMLInputElement>;
  /** Typography class of the error. */
  errorClassName: string;
  /** Typography class of hints, steps and the waiting text. */
  hintClassName: string;
  /** Typography class of the What happens next heading; rendered only outside compact mode. */
  stepsHeadingClassName?: string;
  /** Typography class of the waiting panel heading outside compact mode; a compact body uses `hintClassName`. */
  waitingTitleClassName?: string;
}

/** Auth-specific body of a request: API key field, OAuth steps or waiting panel, errors and hints. */
export const SigninRequestBody: FC<SigninRequestBodyProps> = ({
  row,
  labels,
  isCompact,
  isWaiting,
  onSubmit,
  canSubmit,
  apiKeyInputRef,
  onApiKeyChange,
  errorClassName,
  hintClassName,
  stepsHeadingClassName,
  waitingTitleClassName,
}) => {
  const { id } = row;
  const isOAuth = isOAuthSigninRow(row);
  const scopes = row.oauthScopes ?? [];
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (canSubmit) onSubmit();
  };

  return (
    <>
      {row.requiresApiKey && (
        <form className="flex flex-col gap-1" onSubmit={handleSubmit}>
          <PasswordInput
            id={`signin-interrupt-api-key-${id}`}
            // Keeps the browser from autofilling a saved login into the dialog (Issue #10106).
            autoComplete="new-password"
            value={row.apiKey}
            placeholder={labels.apiKeyPlaceholder}
            labelProps={{ label: labels.apiKeyLabel }}
            showPasswordLabel={labels.showApiKey}
            hidePasswordLabel={labels.hideApiKey}
            invalid={row.errorMessage != null}
            aria-describedby={
              row.errorMessage ? `signin-interrupt-error-${id}` : undefined
            }
            inputRef={apiKeyInputRef}
            disabled={row.isProcessing}
            onChange={(value) => onApiKeyChange(id, value ?? '')}
          />
          {row.apiKeyHelpUrl && (
            <LinkButton
              className="self-start"
              href={row.apiKeyHelpUrl}
              target="_blank"
              rel="noopener noreferrer"
              label={labels.apiKeyHelp}
            />
          )}
        </form>
      )}

      {isOAuth && !isCompact && !isWaiting && (
        <section className="flex flex-col gap-2">
          <h3 className={mergeClasses(stepsHeadingClassName, styles.name)}>
            {labels.whatHappensNext}
          </h3>
          <ol
            className={mergeClasses(
              'flex list-decimal flex-col gap-1.5 ps-5',
              hintClassName,
              styles.name,
            )}
          >
            <li>{labels.oauthStepOpen(row.oauthProviderName)}</li>
            <li>
              {scopes.length > 0
                ? labels.oauthStepAllow(row.displayName)
                : labels.oauthStepAllowAccount(row.displayName)}
              {scopes.length > 0 && (
                <ul
                  className={mergeClasses(
                    'mt-1 flex list-disc flex-col gap-0.5 ps-5 wrap-break-word',
                    styles.hint,
                  )}
                >
                  {scopes.map((scope) => (
                    <li key={scope}>{scope}</li>
                  ))}
                </ul>
              )}
            </li>
            <li>{labels.oauthStepReturn}</li>
          </ol>
        </section>
      )}

      {isWaiting && (
        <div
          className={mergeClasses(
            'flex items-center gap-3 rounded-xl',
            isCompact ? 'py-1' : 'flex-col p-6 text-center',
            !isCompact && styles.waiting,
          )}
        >
          <span aria-hidden className="flex shrink-0">
            <Spinner size={isCompact ? 16 : 32} />
          </span>
          <span className="flex flex-col gap-1">
            <span
              className={mergeClasses(
                isCompact ? hintClassName : waitingTitleClassName,
                styles.name,
              )}
            >
              {labels.waitingTitle(row.oauthProviderName)}
            </span>
            {!isCompact && (
              <span className={mergeClasses(hintClassName, styles.hint)}>
                {labels.waitingHint}
              </span>
            )}
          </span>
        </div>
      )}

      {/* Always mounted so an error that appears later is announced. */}
      <LiveRegion
        politeness={LiveRegionPoliteness.Assertive}
        className="empty:hidden"
      >
        {row.isPopupBlocked && (
          <Notification
            role="none"
            type={NotificationType.SectionMessage}
            variant={NotificationVariant.Warning}
            title={labels.popupBlockedTitle}
            message={labels.popupBlockedHint}
          />
        )}
        {!row.isPopupBlocked && row.errorMessage && (
          <p
            id={`signin-interrupt-error-${id}`}
            className={mergeClasses(
              'flex items-start gap-1.5 wrap-break-word',
              errorClassName,
              styles.error,
            )}
          >
            <IconAlertCircleFilled
              className="mt-0.5 shrink-0"
              size={DIAL_ICON_SIZE.SM}
              aria-hidden
            />
            <span>{row.errorMessage}</span>
          </p>
        )}
      </LiveRegion>

      {row.showDialNativeHint && (
        <p
          className={mergeClasses(
            'wrap-break-word',
            hintClassName,
            styles.hint,
          )}
        >
          {labels.dialNativeHint}
        </p>
      )}
    </>
  );
};
