import {
  type SigninConsentRow,
  type SigninInterruptDialogFocusRequest,
  type SigninInterruptDialogLabels,
  type SigninInterruptDialogResolvedRow,
  type SigninInterruptDialogRow,
  type SigninInterruptDialogRun,
  SigninInterruptDialog as SigninInterruptDialogView,
  SigninInterruptResolution,
} from '@epam/ai-dial-catalog';
import { ResourceAccess } from '@epam/ai-dial-chat-api-client';
import {
  ResourceConsentAnnouncementKind,
  resolveConsentApplicationOrigin,
  type SigninInterruptAnnouncement,
  SigninInterruptAnnouncementKind,
  SigninInterruptRowError,
  SigninInterruptRunPhase,
} from '@epam/ai-dial-chat-hooks/external-services';
import { isResourceConsentEvent } from '@epam/ai-dial-chat-hooks/utils';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import { memo, useCallback, useEffect, useMemo, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ButtonsI18nKeys,
  ResourceConsentI18nKeys,
  ToolsetSigninI18nKeys,
} from '../../constants/translation-keys';
import { useFeatureFlag } from '../../context/AppConfigContext';
import { useUser } from '../../context/auth/UserContext';
import { useClientChannel } from '../../context/ClientChannelContext';
import { useDeployments } from '../../context/DeploymentsContext';
import { useResolveCatalogIconUrl } from '../../hooks/catalog/useResolveCatalogIconUrl';
import { useExternalServiceLogin } from '../../hooks/externalServices/useExternalServiceLogin';
import { useLanguage } from '../../hooks/language/useLanguage';
import { useResourceConsentInterrupt } from '../../hooks/resource-consent/useResourceConsentInterrupt';
import { useSigninInterrupt } from '../../hooks/toolsets/useSigninInterrupt';
import { useToolsetLogin } from '../../hooks/toolsets/useToolsetLogin';
import { useUiFeature } from '../../hooks/useUiFeature';
import { PRIMARY_LOCALE, resolveLocalizedText } from '../../utils/locale';
import { logClientChannelDebug } from '../../utils/client-channel-debug';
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
  const { pendingEvents, reportEvent, channelId, rememberConsentRefusal } =
    useClientChannel();
  const signinEvents = useMemo(
    () => pendingEvents.filter((event) => !isResourceConsentEvent(event)),
    [pendingEvents],
  );
  const consentEvents = useMemo(
    () => pendingEvents.filter(isResourceConsentEvent),
    [pendingEvents],
  );
  const { toolsets, refetchToolsets, items } = useDeployments();
  const { user } = useUser();
  const resolveCatalogIconUrl = useResolveCatalogIconUrl();
  const getApplicationName = useCallback(
    (applicationId: string) => {
      const deployment = items.find((item) => item.id === applicationId);
      return (
        (deployment &&
          resolveLocalizedText(deployment.displayName, language)) ||
        applicationId.split('/').pop() ||
        applicationId
      );
    },
    [items, language],
  );
  const consent = useResourceConsentInterrupt({
    pendingEvents: consentEvents,
    channelId,
    reportEvent,
    rememberConsentRefusal,
    getApplicationName,
  });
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
    pendingEvents: signinEvents,
    toolsets,
    activeLocale: language,
    primaryLocale: PRIMARY_LOCALE,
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
      consentTitle: (name) => t(ResourceConsentI18nKeys.Title, { name }),
      multipleRequestsTitle: (count) =>
        t(ResourceConsentI18nKeys.MultipleRequestsTitle, { count }),
      accessAll: t(ResourceConsentI18nKeys.AccessAll),
      accessReadOnly: t(ResourceConsentI18nKeys.AccessReadOnly),
      accessAdminRights: t(ResourceConsentI18nKeys.AccessAdminRights),
      originOwn: t(ResourceConsentI18nKeys.OriginOwn),
      originPublished: t(ResourceConsentI18nKeys.OriginPublished),
      originAdmin: t(ResourceConsentI18nKeys.OriginAdmin),
      originShared: t(ResourceConsentI18nKeys.OriginShared),
      allow: t(ResourceConsentI18nKeys.Allow),
      refuse: t(ResourceConsentI18nKeys.Refuse),
      loadingLabel: (name) => t(ResourceConsentI18nKeys.Loading, { name }),
      loadFailed: t(ResourceConsentI18nKeys.LoadFailed),
      reportFailed: t(ResourceConsentI18nKeys.ReportFailed),
      grantFailed: (name) => t(ResourceConsentI18nKeys.GrantFailed, { name }),
      statusAllowed: (name) =>
        t(ResourceConsentI18nKeys.StatusAllowed, { name }),
      statusRefused: (name) =>
        t(ResourceConsentI18nKeys.StatusRefused, { name }),
      statusExpired: (name) =>
        t(ResourceConsentI18nKeys.StatusExpired, { name }),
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

  const consentRows = useMemo(
    (): SigninConsentRow[] =>
      consent.rows.map((row) => ({
        id: row.id,
        displayName: getApplicationName(row.application),
        iconUrl: resolveCatalogIconUrl(
          items.find((item) => item.id === row.application)?.iconUrl,
        ),
        applicationId: row.application,
        origin: resolveConsentApplicationOrigin(row.application, user?.bucket),
        isReadOnly:
          row.access.length === 1 && row.access[0] === ResourceAccess.Read,
        hasAdminRights: user?.isAdmin === true,
        isLoading: row.isLoading,
        loadErrorMessage: row.loadError ? labels.loadFailed : undefined,
        isProcessing: row.isProcessing,
        isReportRetry: row.isReportRetry,
        errorMessage: row.error ? labels.reportFailed : undefined,
      })),
    [
      consent.rows,
      getApplicationName,
      items,
      resolveCatalogIconUrl,
      user?.bucket,
      user?.isAdmin,
      labels,
    ],
  );
  const declineAllConsents = consent.declineAll;
  const handleDeclineAll = useCallback(async () => {
    await Promise.all([declineAll(), declineAllConsents()]);
  }, [declineAll, declineAllConsents]);
  const consentStatusMessage =
    consent.announcement &&
    (() => {
      const { kind, name } = consent.announcement;
      switch (kind) {
        case ResourceConsentAnnouncementKind.Allowed:
          return labels.statusAllowed?.(name);
        case ResourceConsentAnnouncementKind.Refused:
          return labels.statusRefused?.(name);
        case ResourceConsentAnnouncementKind.Expired:
          return labels.statusExpired?.(name);
        case ResourceConsentAnnouncementKind.GrantFailed:
          return labels.grantFailed?.(name);
      }
    })();

  useEffect(() => {
    logClientChannelDebug('dialog state', {
      isDialogEnabled,
      liveChatInteraction: isLiveChatInteractionCapable,
      consentUiEnabled: isLiveChatInteractionUiEnabled,
      channelId,
      signinEventCount: signinEvents.length,
      consentEventCount: consentEvents.length,
      consentRows: consentRows.map((row) => ({
        id: row.id,
        isLoading: row.isLoading,
        isProcessing: row.isProcessing,
        hasLoadError: !!row.loadErrorMessage,
        hasReportError: !!row.errorMessage,
      })),
    });
  }, [
    isDialogEnabled,
    isLiveChatInteractionCapable,
    isLiveChatInteractionUiEnabled,
    channelId,
    signinEvents.length,
    consentEvents.length,
    consentRows,
  ]);

  if (!isDialogEnabled) {
    return null;
  }

  return (
    <SigninInterruptDialogView
      rows={dialogRows}
      consentRows={consentRows}
      onAllowConsent={consent.allow}
      onRefuseConsent={consent.refuse}
      onRetryConsentLoad={consent.retryLoad}
      onRetryConsentReport={consent.retryReport}
      resolvedRows={dialogResolvedRows}
      statusMessage={[
        announcement
          ? t(getAnnouncementKey(announcement), { name: announcement.name })
          : '',
        consentStatusMessage,
      ]
        .filter(Boolean)
        .join(' ')}
      isOfflineUsageConsentShown={isOfflineUsageConsentShown}
      offlineUsageConsent={offlineUsageConsent}
      onOfflineUsageConsentChange={setOfflineUsageConsent}
      onApiKeyChange={changeApiKey}
      onLogin={login}
      onDecline={decline}
      onDeclineAll={handleDeclineAll}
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
