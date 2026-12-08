import { buildCssVars, mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  Button,
  ButtonAppearance,
  type ButtonProps,
  ButtonVariant,
  Checkbox,
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  ElementSize,
  LiveRegion,
  LiveRegionElement,
  Popup,
  PopupSize,
  PrimaryButton,
  Spinner,
} from '@epam/ai-dial-ui-kit';
import { IconLock } from '@tabler/icons-react';
import { type FC, useEffect, useRef } from 'react';
import type {
  SigninFocusedApiKeyField,
  SigninInterruptDialogProps,
} from '../../models/signin-interrupt-dialog';
import {
  getSigninPrimaryLabel,
  getSigninRowBadge,
  getSigninRowDescription,
  getSigninRowTitle,
  isOAuthSigninRow,
  isSigninPrimaryDisabled,
  isSigninSkipDisabled,
  isSigninWaitingForWindow,
  resolveSigninInterruptLabels,
} from '../../utils/signin-interrupt';
import styles from './SigninInterruptDialog.module.scss';
import { SigninInterruptRow } from './SigninInterruptRow/SigninInterruptRow';
import { SigninRequestBody } from './SigninRequestBody/SigninRequestBody';
import { SigninResolvedRow } from './SigninResolvedRow/SigninResolvedRow';
import { SigninResourceCard } from './SigninResourceCard/SigninResourceCard';

const FOCUSABLE_ENABLED_BUTTON = 'button:not([disabled])';
const NO_RESOLVED_ROWS: NonNullable<
  SigninInterruptDialogProps['resolvedRows']
> = [];

/**
 * Non-dismissible dialog for pending sign-in requests. One request gets an
 * auth-specific layout with footer actions; several are listed as cards with
 * their own actions, next to the requests already resolved.
 */
export const SigninInterruptDialog: FC<SigninInterruptDialogProps> = ({
  rows,
  resolvedRows = NO_RESOLVED_ROWS,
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
  labels: labelsProp,
  colors,
  descriptionClassName = 'dial-small-text',
  nameClassName = 'dial-body-semi-text',
  errorClassName = 'dial-small-text',
  hintClassName = 'dial-small-text',
  stepsHeadingClassName = 'dial-small-semi-text',
  waitingTitleClassName = 'dial-body-semi-text',
  privacyClassName = 'dial-tiny-text',
  progressClassName = 'dial-tiny-text',
}) => {
  const runPanelRef = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const apiKeyInputsRef = useRef(new Map<string, HTMLInputElement>());
  const wasRunActiveRef = useRef(false);
  /*
   * The API key field that a layout change (single to list mode) unmounted
   * while it had focus, with its caret, so the replacing field takes both.
   */
  const focusedApiKeyRef = useRef<SigninFocusedApiKeyField | null>(null);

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

  /* A focused field that no replacement claimed in this commit is forgotten. */
  useEffect(() => {
    focusedApiKeyRef.current = null;
  });

  if (rows.length === 0) return null;

  const labels = resolveSigninInterruptLabels(labelsProp);
  const canRetryReport = onRetryReport != null;
  const isSingle = rows.length === 1 && resolvedRows.length === 0 && !run;
  const total = rows.length + resolvedRows.length;
  const progressText = run
    ? labels.queueProgress(run.name, run.position, run.total)
    : '';

  const setApiKeyInput =
    (rowId: string) => (element: HTMLInputElement | null) => {
      if (element) {
        apiKeyInputsRef.current.set(rowId, element);
        const focused = focusedApiKeyRef.current;
        if (focused?.rowId === rowId && focused.element !== element) {
          focusedApiKeyRef.current = null;
          element.focus();
          element.setSelectionRange(
            focused.selectionStart,
            focused.selectionEnd,
          );
        }
        return;
      }
      /* Detached refs run before the node leaves the document, so its focus is still readable. */
      const previous = apiKeyInputsRef.current.get(rowId);
      apiKeyInputsRef.current.delete(rowId);
      if (previous && previous.ownerDocument.activeElement === previous) {
        focusedApiKeyRef.current = {
          rowId,
          element: previous,
          selectionStart: previous.selectionStart,
          selectionEnd: previous.selectionEnd,
        };
      }
    };

  const cssVars = buildCssVars({
    '--cat-signin-description-text': colors?.descriptionText,
    '--cat-signin-row-hover-background': colors?.rowHoverBackground,
    '--cat-signin-name-text': colors?.nameText,
    '--cat-signin-error-text': colors?.errorText,
    '--cat-signin-hint-text': colors?.hintText,
    '--cat-signin-card-border': colors?.cardBorder,
    '--cat-signin-card-background': colors?.cardBackground,
    '--cat-signin-success-text': colors?.successText,
    '--cat-signin-waiting-background': colors?.waitingBackground,
    '--cat-signin-progress-track-background': colors?.progressTrackBackground,
    '--cat-signin-progress-bar-background': colors?.progressBarBackground,
  });

  const liveRegion = (
    <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
      {isRunActive ? progressText : statusMessage}
    </LiveRegion>
  );
  const offlineConsent = isOfflineUsageConsentShown && (
    <Checkbox
      isSelected={offlineUsageConsent}
      /* A run keeps the consent it started with. */
      disabled={isRunActive}
      onChange={onOfflineUsageConsentChange}
      labelProps={{ label: labels.offlineUsageConsent }}
      caption={labels.offlineUsageConsentHint}
    />
  );

  if (isSingle) {
    const row = rows[0];
    const description = getSigninRowDescription(row, labels);
    const isPrimaryDisabled = isSigninPrimaryDisabled(row, canRetryReport);
    const primaryLabel = getSigninPrimaryLabel(
      row,
      labels,
      false,
      canRetryReport,
    );
    const handlePrimary = () => {
      if (row.isReportRetry && onRetryReport) onRetryReport(row.id);
      else onLogin(row.id);
    };
    const title = getSigninRowTitle(row, labels);
    const mainButtons: ButtonProps[] = row.requiresNoCredentials
      ? []
      : [
          {
            label: labels.skip,
            variant: ButtonVariant.Primary,
            appearance: ButtonAppearance.Ghost,
            disabled: isSigninSkipDisabled(row),
            onClick: () => onDecline(row.id),
          },
          {
            label: row.isProcessing ? undefined : primaryLabel,
            'aria-label': row.isProcessing ? labels.processing : undefined,
            iconBefore: row.isProcessing ? (
              <Spinner size={16} ariaLabel={labels.processing} />
            ) : undefined,
            variant: ButtonVariant.Primary,
            disabled: isPrimaryDisabled,
            onClick: handlePrimary,
          },
        ];

    return (
      <Popup
        open
        hideClose
        closeOnOutsideClick={false}
        size={PopupSize.Md}
        ariaLabel={title}
        header={title}
        mainButtons={mainButtons}
      >
        {/* The popup is portalled, so the color vars are set inside it. */}
        <div
          ref={rowsRef}
          role="group"
          aria-label={row.displayName}
          aria-busy={row.isProcessing}
          className="flex flex-col gap-4 px-6"
          style={cssVars}
        >
          {description && (
            <p
              className={mergeClasses(descriptionClassName, styles.description)}
            >
              {description}
            </p>
          )}
          {liveRegion}
          <SigninResourceCard
            row={row}
            badge={getSigninRowBadge(row, labels)}
            nameClassName={nameClassName}
            hintClassName={hintClassName}
          />
          {row.requiresNoCredentials ? (
            <p className={mergeClasses(hintClassName, styles.hint)}>
              {labels.noCredentialsRequired}
            </p>
          ) : (
            <>
              <SigninRequestBody
                row={row}
                labels={labels}
                isCompact={false}
                isWaiting={isSigninWaitingForWindow(row)}
                canSubmit={!isPrimaryDisabled}
                onSubmit={handlePrimary}
                onApiKeyChange={onApiKeyChange}
                apiKeyInputRef={setApiKeyInput(row.id)}
                errorClassName={errorClassName}
                hintClassName={hintClassName}
                stepsHeadingClassName={stepsHeadingClassName}
                waitingTitleClassName={waitingTitleClassName}
              />
              <p
                className={mergeClasses(
                  'flex items-start gap-2',
                  privacyClassName,
                  styles.hint,
                )}
              >
                <IconLock
                  className="shrink-0"
                  size={DIAL_ICON_SIZE.SM}
                  stroke={DIAL_KIT_ICON_STROKE}
                  aria-hidden
                />
                <span>
                  {isOAuthSigninRow(row)
                    ? labels.oauthPrivacy
                    : labels.apiKeyPrivacy}
                </span>
              </p>
            </>
          )}
          {offlineConsent}
        </div>
      </Popup>
    );
  }

  const title = labels.multipleTitle(total);
  const isLogInAllOffered = onLogInAll != null && canLogInAll && !isRunActive;
  const additionalButtons: ButtonProps[] | undefined =
    rows.length > 1
      ? [
          {
            label: labels.skipRest,
            variant: ButtonVariant.Primary,
            appearance: ButtonAppearance.Ghost,
            onClick: onDeclineAll,
          },
        ]
      : undefined;
  const mainButtons: ButtonProps[] | undefined = isLogInAllOffered
    ? [
        {
          label: labels.logInAll,
          variant: ButtonVariant.Primary,
          onClick: onLogInAll,
        },
      ]
    : undefined;

  return (
    <Popup
      open
      hideClose
      closeOnOutsideClick={false}
      size={PopupSize.Md}
      ariaLabel={title}
      header={title}
      additionalButtonsOnLeft
      additionalButtons={additionalButtons}
      mainButtons={mainButtons}
    >
      {/* The popup is portalled, so the color vars are set inside it. */}
      <div className="flex flex-col gap-4 px-6" style={cssVars}>
        <div className="flex flex-col gap-2">
          <p className={mergeClasses(descriptionClassName, styles.description)}>
            {labels.multipleDescription}
          </p>
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className={mergeClasses(
                'h-1 flex-1 overflow-hidden rounded-full',
                styles.progressTrack,
              )}
            >
              <span
                className={mergeClasses('block h-full', styles.progressBar)}
                style={{ width: `${(resolvedRows.length / total) * 100}%` }}
              />
            </span>
            <span
              className={mergeClasses(
                'shrink-0',
                progressClassName,
                styles.hint,
              )}
            >
              {labels.progress(resolvedRows.length, total)}
            </span>
          </div>
        </div>
        {liveRegion}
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
                label={labels.continueWith(run.name)}
                onClick={onContinueRun}
              />
            )}
            {onStopRun && (
              <Button
                variant={ButtonVariant.Neutral}
                appearance={ButtonAppearance.Outlined}
                size={ElementSize.Small}
                label={labels.stopQueue}
                onClick={onStopRun}
              />
            )}
          </div>
        )}
        <div ref={rowsRef} className="flex flex-col gap-2">
          {resolvedRows.map((resolved) => (
            <SigninResolvedRow
              key={resolved.id}
              row={resolved}
              labels={labels}
              nameClassName={nameClassName}
              hintClassName={hintClassName}
            />
          ))}
          {rows.map((row) => (
            <SigninInterruptRow
              key={row.id}
              row={row}
              labels={labels}
              isWaiting={isSigninWaitingForWindow(row)}
              nameClassName={nameClassName}
              errorClassName={errorClassName}
              hintClassName={hintClassName}
              onApiKeyChange={onApiKeyChange}
              onLogin={onLogin}
              onDecline={onDecline}
              onRetryReport={onRetryReport}
              apiKeyInputRef={setApiKeyInput(row.id)}
            />
          ))}
        </div>
        {offlineConsent}
      </div>
    </Popup>
  );
};
