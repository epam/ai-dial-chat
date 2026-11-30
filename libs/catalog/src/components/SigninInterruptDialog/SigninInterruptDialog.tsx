import { buildCssVars, mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  Badge,
  Button,
  ButtonAppearance,
  ButtonVariant,
  Checkbox,
  ElementSize,
  LiveRegion,
  LiveRegionElement,
  Popup,
  PopupSize,
  PrimaryButton,
} from '@epam/ai-dial-ui-kit';
import { type FC, useEffect, useRef } from 'react';
import type { SigninInterruptDialogProps } from '../../models/signin-interrupt-dialog';
import styles from './SigninInterruptDialog.module.scss';
import { SigninInterruptRow } from './SigninInterruptRow/SigninInterruptRow';

const FOCUSABLE_ENABLED_BUTTON = 'button:not([disabled])';

/** Non-dismissible dialog listing pending sign-in requests as compact rows with per-row Log in / Decline actions. */
export const SigninInterruptDialog: FC<SigninInterruptDialogProps> = ({
  rows,
  statusMessage = '',
  isOfflineUsageConsentShown = false,
  offlineUsageConsent,
  onOfflineUsageConsentChange,
  onApiKeyChange,
  onLogin,
  onDecline,
  onDeclineAll,
  onRetryReport,
  onLogInAll,
  canLogInAll = false,
  run,
  onContinueRun,
  onStopRun,
  apiKeyFocusRequest,
  labels,
  colors,
  descriptionClassName = 'dial-small-text',
  nameClassName = 'dial-body-semi-text',
  errorClassName = 'dial-small-text',
  hintClassName = 'dial-small-text',
}) => {
  const runPanelRef = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const apiKeyInputsRef = useRef(new Map<string, HTMLInputElement>());
  const wasRunActiveRef = useRef(false);

  const isRunActive = run != null;
  const isRunPaused = run?.isPaused === true;

  /*
   * The control the user acted on disappears when a run starts, pauses or
   * stops, so focus moves to the control that replaced it.
   */
  useEffect(() => {
    if (isRunActive) {
      runPanelRef.current
        ?.querySelector<HTMLButtonElement>(FOCUSABLE_ENABLED_BUTTON)
        ?.focus();
    } else if (wasRunActiveRef.current) {
      rowsRef.current
        ?.querySelector<HTMLButtonElement>(FOCUSABLE_ENABLED_BUTTON)
        ?.focus();
    }
    wasRunActiveRef.current = isRunActive;
  }, [isRunActive, isRunPaused]);

  const focusRequestId = apiKeyFocusRequest?.requestId;
  const focusRowId = apiKeyFocusRequest?.rowId;
  useEffect(() => {
    if (focusRowId == null) return;
    apiKeyInputsRef.current.get(focusRowId)?.focus();
  }, [focusRequestId, focusRowId]);

  if (rows.length === 0) return null;

  const title = labels?.title ?? 'Sign-in required';
  const logInTo =
    labels?.logInTo ?? ((name: string): string => `Log in to ${name}`);
  const queueProgress =
    labels?.queueProgress ??
    ((name: string, position: number, total: number): string =>
      `Signing in to ${name} (${position} of ${total})`);
  const continueWith =
    labels?.continueWith ?? ((name: string): string => `Continue with ${name}`);
  const rowLabels = {
    decline: labels?.decline ?? 'Decline',
    logIn: labels?.logIn ?? 'Log in',
    retry: labels?.retry ?? 'Retry',
    apiKeyLabel: labels?.apiKeyLabel ?? 'API key',
    apiKeyPlaceholder: labels?.apiKeyPlaceholder ?? 'Enter API key',
    dialNativeHint:
      labels?.dialNativeHint ??
      "Connect your account for offline access. An administrator must separately approve this application's access.",
    noCredentialsRequired:
      labels?.noCredentialsRequired ?? 'No credentials required',
    retryReport: labels?.retryReport ?? 'Retry confirmation',
  };
  const progressText = run
    ? queueProgress(run.name, run.position, run.total)
    : '';

  /*
   * With several rows the footer offers `Decline all` and either `Log in all`
   * or `Log in to …`. A single row carries its own Log in, so the footer only
   * offers Cancel, the explicit way out of the non-dismissible dialog. A run
   * shows its own Stop and Continue above the rows instead.
   */
  const hasFooter = rows.length > 1;
  const isLogInAllOffered =
    hasFooter && onLogInAll != null && canLogInAll && !isRunActive;
  const nextRow =
    hasFooter && !isLogInAllOffered && !isRunActive
      ? rows.find(
          (row) =>
            !row.requiresNoCredentials &&
            !row.isProcessing &&
            !row.isLoginDisabled &&
            !row.isReportRetry &&
            row.canSubmitLogin,
        )
      : undefined;

  let mainButtons: Parameters<typeof Popup>[0]['mainButtons'];
  if (isLogInAllOffered) {
    mainButtons = [
      {
        label: labels?.logInAll ?? 'Log in all',
        variant: ButtonVariant.Primary,
        onClick: onLogInAll,
      },
    ];
  } else if (nextRow) {
    mainButtons = [
      {
        label: logInTo(nextRow.displayName),
        variant: ButtonVariant.Primary,
        onClick: () => onLogin(nextRow.id),
      },
    ];
  }

  return (
    <Popup
      open
      hideClose
      closeOnOutsideClick={false}
      size={PopupSize.Md}
      ariaLabel={title}
      header={
        <span className="flex items-center gap-2">
          {title}
          {hasFooter && <Badge label={String(rows.length)} />}
        </span>
      }
      additionalButtonsOnLeft={hasFooter}
      additionalButtons={[
        {
          label: hasFooter
            ? (labels?.declineAll ?? 'Decline all')
            : (labels?.cancel ?? 'Cancel'),
          onClick: onDeclineAll,
        },
      ]}
      mainButtons={mainButtons}
    >
      {/* The popup is portalled, so the color vars are set inside it. */}
      <div
        className="flex flex-col gap-3 px-6 py-4"
        style={buildCssVars({
          '--cat-signin-description-text': colors?.descriptionText,
          '--cat-signin-row-hover-background': colors?.rowHoverBackground,
          '--cat-signin-name-text': colors?.nameText,
          '--cat-signin-error-text': colors?.errorText,
          '--cat-signin-hint-text': colors?.hintText,
        })}
      >
        <p className={mergeClasses(descriptionClassName, styles.description)}>
          {labels?.description ??
            'One or more tools or services need you to sign in before the conversation can continue.'}
        </p>
        <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
          {isRunActive ? progressText : statusMessage}
        </LiveRegion>
        {run && (
          <div ref={runPanelRef} className="flex flex-wrap items-center gap-2">
            {/* Announced through the live region above, so read once. */}
            <p
              aria-hidden
              className={mergeClasses(
                'min-w-0 flex-1 wrap-break-word',
                hintClassName,
                styles.hint,
              )}
            >
              {progressText}
            </p>
            {run.isPaused && onContinueRun && (
              <PrimaryButton
                size={ElementSize.Small}
                label={continueWith(run.name)}
                onClick={onContinueRun}
              />
            )}
            {onStopRun && (
              <Button
                variant={ButtonVariant.Neutral}
                appearance={ButtonAppearance.Outlined}
                size={ElementSize.Small}
                label={labels?.stopQueue ?? 'Stop'}
                onClick={onStopRun}
              />
            )}
          </div>
        )}
        {/* Negative margin lines row text up with the description while the hover tint keeps its own padding. */}
        <div ref={rowsRef} className="-mx-3 flex flex-col gap-0.5">
          {rows.map((row) => (
            <SigninInterruptRow
              key={row.id}
              row={row}
              labels={rowLabels}
              nameClassName={nameClassName}
              errorClassName={errorClassName}
              hintClassName={hintClassName}
              onApiKeyChange={onApiKeyChange}
              onLogin={onLogin}
              onDecline={onDecline}
              onRetryReport={onRetryReport}
              apiKeyInputRef={(element: HTMLInputElement | null) => {
                if (element) apiKeyInputsRef.current.set(row.id, element);
                else apiKeyInputsRef.current.delete(row.id);
              }}
            />
          ))}
        </div>
        {isOfflineUsageConsentShown && (
          <Checkbox
            isSelected={offlineUsageConsent}
            /* A run keeps the consent it started with. */
            disabled={isRunActive}
            onChange={onOfflineUsageConsentChange}
            labelProps={{
              label: labels?.offlineUsageConsent ?? 'Allow offline use',
            }}
            caption={
              labels?.offlineUsageConsentHint ??
              'Required for scheduled and background runs.'
            }
          />
        )}
      </div>
    </Popup>
  );
};
