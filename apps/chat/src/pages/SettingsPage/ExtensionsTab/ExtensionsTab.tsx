import {
  OfflineCredentialsGateStatus,
  OfflineCredentialsLogoutOutcomeType,
  resolveExtensionServiceRow,
} from '@epam/ai-dial-chat-hooks/offline-credentials';
import {
  ExtensionServiceAction,
  ExtensionsSection,
  type ExtensionServiceItem,
} from '@epam/ai-dial-settings-panel';
import {
  AVATAR_PALETTE,
  AvatarColor,
  Button,
  ButtonAppearance,
  ButtonVariant,
  ConfirmationPopup,
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  LiveRegion,
  LiveRegionElement,
} from '@epam/ai-dial-ui-kit';
import { IconLogout } from '@tabler/icons-react';
import { memo, useCallback, useEffect, useState, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ButtonsI18nKeys,
  ExtensionsI18nKeys,
  ScheduledTasksI18nKeys,
  SettingsI18nKeys,
} from '../../../constants/translation-keys';
import { useOfflineCredentialsAuth } from '../../../hooks/offlineCredentials/useOfflineCredentialsAuth';
import { useOfflineCredentialsGate } from '../../../hooks/offlineCredentials/useOfflineCredentialsGate';
import {
  getOfflineCredentialsLogoutAnnouncementKey,
  OFFLINE_CREDENTIALS_LOGIN_ANNOUNCEMENT_KEYS,
} from '../../../utils/offline-credentials-announcements';

const ExtensionsTab: FC = () => {
  const { t } = useTranslation();
  const {
    status,
    connect,
    connected,
    schedulerServiceConsent,
    refetch: refetchCredentials,
  } = useOfflineCredentialsGate();
  const { isLoggingIn, loginOutcome, isLoggingOut, logIn, logOut } =
    useOfflineCredentialsAuth({
      connect,
      refetch: refetchCredentials,
    });

  /*
   * The shared auth hook is outcome-based (the lib holds no i18n), so the tab
   * maps the terminal login outcome onto its polite announcement text; a new
   * attempt resets the outcome, and the announcement with it.
   */
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  useEffect(() => {
    setLiveAnnouncement(
      loginOutcome != null
        ? t(OFFLINE_CREDENTIALS_LOGIN_ANNOUNCEMENT_KEYS[loginOutcome])
        : '',
    );
  }, [loginOutcome, t]);

  const [isLogoutDialogOpen, setIsLogoutDialogOpen] = useState(false);
  const [isLogoutFailed, setIsLogoutFailed] = useState(false);

  const handleLogoutClick = useCallback(() => {
    setIsLogoutFailed(false);
    setIsLogoutDialogOpen(true);
  }, []);

  const handleLogoutDialogClose = useCallback(() => {
    if (isLoggingOut) return;
    setIsLogoutDialogOpen(false);
    setIsLogoutFailed(false);
  }, [isLoggingOut]);

  /*
   * The shared auth flow's `logOut` resolves the outcome of the revoke; the
   * dialog itself — its open state and its failure presentation — stays
   * local to the tab, and the tab maps the outcome onto the announcement
   * text itself.
   */
  const handleLogoutConfirm = useCallback(async () => {
    if (isLoggingOut) return;
    setIsLogoutFailed(false);
    const outcome = await logOut();
    setLiveAnnouncement(t(getOfflineCredentialsLogoutAnnouncementKey(outcome)));
    if (outcome === OfflineCredentialsLogoutOutcomeType.Disconnected) {
      setIsLogoutDialogOpen(false);
    } else {
      setIsLogoutFailed(true);
    }
  }, [isLoggingOut, logOut, t]);

  /*
   * Row visibility, the warning glyph, limited access and the action kind
   * come from the shared resolver; consent is evaluated before the login
   * state there. The action cell always renders and only its content
   * switches, so nothing shifts between states.
   */
  const { isRowVisible, isLimitedAccess, isWarningVisible, action } =
    resolveExtensionServiceRow({
      status,
      connected,
      canConnect: connect != null,
      schedulerServiceConsent,
    });

  /*
   * The row is the fixed Dial native service — its name is the localized
   * default, never derived from the OAuth client id Core happens to report
   * for the connected grant.
   */
  const serviceDisplayName = t(ExtensionsI18nKeys.ServiceDefaultName);

  /*
   * The presentational table shell (header row, column grid, dividers) is
   * `ExtensionsSection` from `@epam/ai-dial-settings-panel`; this tab owns
   * only the state that decides which row and which action render.
   */
  const serviceRows: ExtensionServiceItem[] = isRowVisible
    ? [
        {
          id: 'dial-native',
          displayName: serviceDisplayName,
          /*
           * Pinned per the design reference so the fixed Dial native service
           * keeps one colour regardless of the localized display name.
           */
          avatarColor: AVATAR_PALETTE[AvatarColor.Violet1],
          description: t(ExtensionsI18nKeys.ServiceDescription),
          isWarningVisible,
          limitedAccessLabel: isLimitedAccess
            ? t(ExtensionsI18nKeys.ServiceLimitedAccessLabel)
            : undefined,
          limitedAccessTooltipTitle: isLimitedAccess
            ? t(ExtensionsI18nKeys.ServiceLimitedAccessTooltipTitle)
            : undefined,
          limitedAccessTooltipDescription: isLimitedAccess
            ? t(ExtensionsI18nKeys.ServiceLimitedAccessTooltipDescription)
            : undefined,
          /*
           * While the consent is missing the row renders the red
           * limited-access badge and the resolver reports no action.
           */
          action: (
            <ExtensionServiceAction
              kind={action}
              labels={{
                logIn: t(ButtonsI18nKeys.LogIn),
                loggingIn: t(
                  ScheduledTasksI18nKeys.OfflineCredentialsBannerLoggingInLabel,
                ),
                logOut: t(ButtonsI18nKeys.LogOut),
              }}
              isLoggingIn={isLoggingIn}
              onLogIn={logIn}
              onLogOut={handleLogoutClick}
            />
          ),
        },
      ]
    : [];

  return (
    <div className="flex size-full min-h-0 flex-col">
      <div className="flex flex-col gap-2 px-8 py-3">
        <h2 className="dial-h1-text m-0 text-primary">
          {t(SettingsI18nKeys.Extensions)}
        </h2>
        <p className="dial-small-text m-0 text-secondary">
          {t(ExtensionsI18nKeys.Description)}
        </p>
      </div>
      <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-8 py-4">
        <ExtensionsSection
          rows={serviceRows}
          isLoading={status === OfflineCredentialsGateStatus.Checking}
          labels={{
            tableAriaLabel: t(SettingsI18nKeys.Extensions),
            nameColumnLabel: t(ExtensionsI18nKeys.NameColumnLabel),
            descriptionColumnLabel: t(
              ExtensionsI18nKeys.DescriptionColumnLabel,
            ),
            actionsColumnLabel: t(ExtensionsI18nKeys.ActionsColumnLabel),
            loadingLabel: t(ExtensionsI18nKeys.Loading),
          }}
        />
      </div>

      {/*
       * Custom footer because the design wants a primary ghost Cancel and a
       * danger solid Log out (red background, white text), and the popup's
       * built-in footer hardcodes a neutral Cancel and a variant-driven
       * confirm. The row mirrors the kit's own default actions row so spacing
       * and the top rule stay identical. `isLoading` still swaps the body for
       * the loader; the footer drops out for the same interval. `hideClose`
       * replicates the built-in footer's rule of showing the header close
       * control only while in flight.
       */}
      <ConfirmationPopup
        open={isLogoutDialogOpen}
        header={t(ScheduledTasksI18nKeys.DisconnectConfirmTitle)}
        description={
          /*
           * Two stacked paragraphs with the design's 8px gap, each at the
           * 16px `dial-body-paragraph-text` step — on the content itself,
           * because the popup's description container carries the 14px
           * `dial-small-paragraph-text` base whose stylesheet rule wins over
           * a body class merged onto the container.
           */
          isLogoutFailed ? (
            <p className="dial-body-paragraph-text">
              {t(ScheduledTasksI18nKeys.DisconnectFailedMessage)}
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="dial-body-paragraph-text">
                {t(ScheduledTasksI18nKeys.DisconnectConfirmDescription)}
              </p>
              <p className="dial-body-paragraph-text">
                {t(
                  ScheduledTasksI18nKeys.DisconnectConfirmDescriptionSecondary,
                )}
              </p>
            </div>
          )
        }
        isLoading={isLoggingOut}
        hideClose={!isLoggingOut}
        footer={
          isLoggingOut ? null : (
            <div className="flex justify-end gap-2 border-t border-tertiary px-6 py-4">
              <Button
                variant={ButtonVariant.Primary}
                appearance={ButtonAppearance.Ghost}
                label={t(ButtonsI18nKeys.Cancel)}
                onClick={handleLogoutDialogClose}
              />
              <Button
                variant={ButtonVariant.Danger}
                appearance={ButtonAppearance.Solid}
                label={t(ButtonsI18nKeys.LogOut)}
                iconBefore={
                  <IconLogout
                    size={DIAL_ICON_SIZE.SM}
                    aria-hidden
                    stroke={DIAL_KIT_ICON_STROKE}
                  />
                }
                onClick={handleLogoutConfirm}
              />
            </div>
          )
        }
        onConfirm={handleLogoutConfirm}
        onClose={handleLogoutDialogClose}
      />

      <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
        {liveAnnouncement}
      </LiveRegion>
    </div>
  );
};

export default memo(ExtensionsTab);
