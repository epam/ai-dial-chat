import {
  type SigninInterruptDialogFocusRequest,
  type SigninInterruptDialogLabels,
  type SigninInterruptDialogResolvedRow,
  type SigninInterruptDialogRow,
  type SigninInterruptDialogRun,
  SigninInterruptDialog as SigninInterruptDialogView,
  SigninInterruptResolution,
} from '@epam/ai-dial-catalog';
import {
  type SigninInterruptAnnouncement,
  SigninInterruptAnnouncementKind,
  SigninInterruptRowError,
  SigninInterruptRunPhase,
  useSigninInterrupt,
} from '@epam/ai-dial-chat-hooks/external-services';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import { memo, useMemo, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ButtonsI18nKeys,
  ToolsetSigninI18nKeys,
} from '../../constants/translation-keys';
import { useFeatureFlag } from '../../context/AppConfigContext';
import { useClientChannel } from '../../context/ClientChannelContext';
import { useDeployments } from '../../context/DeploymentsContext';
import { useExternalServiceLogin } from '../../hooks/externalServices/useExternalServiceLogin';
import { useLanguage } from '../../hooks/language/useLanguage';
import { useToolsetLogin } from '../../hooks/toolsets/useToolsetLogin';
import { useUiFeature } from '../../hooks/useUiFeature';
import { getExternalService } from '../../server-api/external-services';
import { getToolset } from '../../server-api/toolsets';
import { PRIMARY_LOCALE } from '../../utils/locale';
import { toSigninDialogAuthType } from '../../utils/toolsets';

const getRowErrorKey = (
  error: SigninInterruptRowError,
): ToolsetSigninI18nKeys => {
  switch (error) {
    case SigninInterruptRowError.PopupBlocked:
      return ToolsetSigninI18nKeys.ErrorPopupBlocked;
    case SigninInterruptRowError.DeclineFailed:
      return ToolsetSigninI18nKeys.ErrorDeclineFailed;
    case SigninInterruptRowError.AdminConsentRequired:
      return ToolsetSigninI18nKeys.AdminConsentRequired;
    case SigninInterruptRowError.OfflineUnavailable:
      return ToolsetSigninI18nKeys.OfflineUnavailable;
    case SigninInterruptRowError.ApiKeyRequired:
      return ToolsetSigninI18nKeys.ApiKeyRequired;
    case SigninInterruptRowError.ReportFailed:
      return ToolsetSigninI18nKeys.ErrorReportFailed;
    default:
      return ToolsetSigninI18nKeys.ErrorLoginFailed;
  }
};

const getAnnouncementKey = (
  announcement: SigninInterruptAnnouncement,
): ToolsetSigninI18nKeys =>
  announcement.kind === SigninInterruptAnnouncementKind.Declined
    ? ToolsetSigninI18nKeys.StatusDeclineSuccess
    : ToolsetSigninI18nKeys.StatusLoginSuccess;

/**
 * Global, non-dismissible dialog that surfaces pending DIAL-Core-pushed
 * `toolset/signin` and `external-service/signin` events (raised mid-completion
 * when a tool call or an application's external service needs fresh
 * credentials) and lets the user log in or decline each one.
 */
const SigninInterruptDialog: FC = () => {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const { pendingEvents, reportEvent, channelId } = useClientChannel();
  const { toolsets, refetchToolsets } = useDeployments();
  const { login: loginToolset, createBatchSession } = useToolsetLogin();
  const { login: loginExternalService } = useExternalServiceLogin();
  const isLiveChatInteractionUiEnabled = useUiFeature(
    OverlayFeature.LiveChatInteraction,
  );
  const isLiveChatInteractionCapable = useFeatureFlag('liveChatInteraction');
  const isToolsetLoginAllEnabled = useFeatureFlag('toolsetLoginAll');
  const isDialogEnabled =
    isLiveChatInteractionUiEnabled && isLiveChatInteractionCapable;

  const {
    rows,
    announcement,
    resolvedRows,
    offlineUsageConsent,
    setOfflineUsageConsent,
    isOfflineUsageConsentShown,
    changeApiKey,
    login,
    decline,
    declineAll,
    retryReport,
    canLogInAll,
    run,
    logInAll,
    continueRun,
    stopRun,
    apiKeyFocusRequest,
  } = useSigninInterrupt({
    pendingEvents,
    toolsets,
    activeLocale: language,
    primaryLocale: PRIMARY_LOCALE,
    getToolset,
    getExternalService,
    loginToolset,
    loginExternalService,
    refetchToolsets,
    reportEvent,
    channelId,
    isBulkLoginEnabled: isDialogEnabled && isToolsetLoginAllEnabled,
    createBatchSession,
  });

  const labels = useMemo(
    (): SigninInterruptDialogLabels => ({
      connectTitle: (name: string) =>
        t(ToolsetSigninI18nKeys.ConnectTitle, { name }),
      signInTitle: (name: string) =>
        t(ToolsetSigninI18nKeys.SignInTitle, { name }),
      multipleTitle: (count: number) =>
        t(ToolsetSigninI18nKeys.MultipleTitle, { count }),
      apiKeyDescription: t(ToolsetSigninI18nKeys.ApiKeyDescription),
      oauthDescription: (provider?: string) =>
        provider
          ? t(ToolsetSigninI18nKeys.OauthDescription, { provider })
          : t(ToolsetSigninI18nKeys.OauthDescriptionGeneric),
      multipleDescription: t(ToolsetSigninI18nKeys.MultipleDescription),
      progress: (done: number, total: number) =>
        t(ToolsetSigninI18nKeys.Progress, { done, total }),
      apiKeyBadge: t(ToolsetSigninI18nKeys.ApiKeyLabel),
      oauthBadge: (provider?: string) =>
        provider
          ? t(ToolsetSigninI18nKeys.OauthBadge, { provider })
          : t(ToolsetSigninI18nKeys.OauthBadgeGeneric),
      apiKeyLabel: t(ToolsetSigninI18nKeys.ApiKeyLabel),
      apiKeyPlaceholder: t(ToolsetSigninI18nKeys.ApiKeyPlaceholder),
      showApiKey: t(ToolsetSigninI18nKeys.ShowApiKey),
      hideApiKey: t(ToolsetSigninI18nKeys.HideApiKey),
      whatHappensNext: t(ToolsetSigninI18nKeys.WhatHappensNext),
      oauthStepOpen: (provider?: string) =>
        provider
          ? t(ToolsetSigninI18nKeys.OauthStepOpen, { provider })
          : t(ToolsetSigninI18nKeys.OauthStepOpenGeneric),
      oauthStepAllow: (name: string) =>
        t(ToolsetSigninI18nKeys.OauthStepAllow, { name }),
      oauthStepAllowAccount: (name: string) =>
        t(ToolsetSigninI18nKeys.OauthStepAllowAccount, { name }),
      oauthStepReturn: t(ToolsetSigninI18nKeys.OauthStepReturn),
      waitingTitle: (provider?: string) =>
        provider
          ? t(ToolsetSigninI18nKeys.WaitingTitle, { provider })
          : t(ToolsetSigninI18nKeys.WaitingTitleGeneric),
      waitingHint: t(ToolsetSigninI18nKeys.WaitingHint),
      popupBlockedTitle: t(ToolsetSigninI18nKeys.PopupBlockedTitle),
      popupBlockedHint: t(ToolsetSigninI18nKeys.PopupBlockedHint),
      apiKeyPrivacy: t(ToolsetSigninI18nKeys.ApiKeyPrivacy),
      oauthPrivacy: t(ToolsetSigninI18nKeys.OauthPrivacy),
      saveAndContinue: t(ToolsetSigninI18nKeys.SaveAndContinue),
      connect: t(ButtonsI18nKeys.Connect),
      signIn: t(ToolsetSigninI18nKeys.SignIn),
      signInWith: (provider: string) =>
        t(ToolsetSigninI18nKeys.SignInWith, { provider }),
      processing: t(ToolsetSigninI18nKeys.Processing),
      skip: t(ToolsetSigninI18nKeys.Skip),
      skipRow: t(ToolsetSigninI18nKeys.SkipRow),
      skipRest: t(ToolsetSigninI18nKeys.SkipRest),
      retry: t(ButtonsI18nKeys.Retry),
      connected: t(ToolsetSigninI18nKeys.Connected),
      skipped: t(ToolsetSigninI18nKeys.Skipped),
      dialNativeHint: t(ToolsetSigninI18nKeys.DialNativeHint),
      noCredentialsRequired: t(ToolsetSigninI18nKeys.NoCredentialsRequired),
      offlineUsageConsent: t(ToolsetSigninI18nKeys.OfflineUsageConsent),
      offlineUsageConsentHint: t(ToolsetSigninI18nKeys.OfflineUsageConsentHint),
      logInAll: t(ToolsetSigninI18nKeys.LogInAll),
      queueProgress: (name: string, position: number, total: number) =>
        t(ToolsetSigninI18nKeys.QueueProgress, { name, position, total }),
      continueWith: (name: string) =>
        t(ToolsetSigninI18nKeys.ContinueWith, { name }),
      stopQueue: t(ToolsetSigninI18nKeys.StopQueue),
      retryReport: t(ToolsetSigninI18nKeys.RetryReport),
    }),
    [t],
  );

  const dialogRows = useMemo(
    (): SigninInterruptDialogRow[] =>
      rows.map((row) => ({
        id: row.event.id,
        displayName: row.info.displayName,
        displayVersion: row.info.displayVersion,
        iconUrl: row.info.iconUrl,
        authenticationType: toSigninDialogAuthType(row.info.authenticationType),
        oauthProviderName: row.info.oauthProviderName,
        oauthScopes: row.info.oauthSettings?.scopes,
        isPopupBlocked: row.error === SigninInterruptRowError.PopupBlocked,
        apiKey: row.apiKey,
        isProcessing: row.isProcessing,
        isLoggingIn: row.isLoggingIn,
        canStopLogin: row.canStopLogin,
        canSubmitLogin: row.canSubmitLogin,
        requiresApiKey: row.requiresApiKey,
        requiresNoCredentials: row.requiresNoCredentials,
        showDialNativeHint: row.isDialNative,
        errorMessage: row.error ? t(getRowErrorKey(row.error)) : undefined,
        isLoginDisabled: row.isLoginDisabled,
        isReportRetry: row.isReportRetry,
      })),
    [rows, t],
  );

  const dialogResolvedRows = useMemo(
    (): SigninInterruptDialogResolvedRow[] =>
      resolvedRows.map((resolved) => ({
        id: resolved.id,
        displayName: resolved.name,
        resolution:
          resolved.kind === SigninInterruptAnnouncementKind.Declined
            ? SigninInterruptResolution.Skipped
            : SigninInterruptResolution.Connected,
      })),
    [resolvedRows],
  );

  const dialogRun = useMemo(
    (): SigninInterruptDialogRun | undefined =>
      run && {
        isPaused: run.phase === SigninInterruptRunPhase.Paused,
        name: run.name,
        position: run.position,
        total: run.total,
      },
    [run],
  );

  const focusRequest = useMemo(
    (): SigninInterruptDialogFocusRequest | undefined =>
      apiKeyFocusRequest && {
        rowId: apiKeyFocusRequest.eventId,
        requestId: apiKeyFocusRequest.requestId,
      },
    [apiKeyFocusRequest],
  );

  if (!isDialogEnabled) {
    return null;
  }

  return (
    <SigninInterruptDialogView
      rows={dialogRows}
      resolvedRows={dialogResolvedRows}
      statusMessage={
        announcement
          ? t(getAnnouncementKey(announcement), { name: announcement.name })
          : ''
      }
      isOfflineUsageConsentShown={isOfflineUsageConsentShown}
      offlineUsageConsent={offlineUsageConsent}
      onOfflineUsageConsentChange={setOfflineUsageConsent}
      onApiKeyChange={changeApiKey}
      onLogin={login}
      onDecline={decline}
      onDeclineAll={declineAll}
      onRetryReport={retryReport}
      onLogInAll={isToolsetLoginAllEnabled ? logInAll : undefined}
      canLogInAll={canLogInAll}
      run={dialogRun}
      onContinueRun={continueRun}
      onStopRun={stopRun}
      apiKeyFocusRequest={focusRequest}
      labels={labels}
    />
  );
};

export default memo(SigninInterruptDialog);
