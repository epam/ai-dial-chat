import type { ScheduledTasksLoginBannerState } from '@epam/ai-dial-chat-hooks/offline-credentials';
import { memo, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ButtonsI18nKeys,
  ScheduledTasksI18nKeys,
} from '../../constants/translation-keys';
import ScheduledTasksLimitedAccessBanner from '../ScheduledTasksLimitedAccessBanner/ScheduledTasksLimitedAccessBanner';
import ScheduledTasksLoginBanner from '../ScheduledTasksLoginBanner/ScheduledTasksLoginBanner';

interface Props {
  /** Whether the administrator's consent for the scheduler service is missing; it wins over the login state. */
  isLimitedAccess: boolean;
  /** What the login banner shows, or `undefined` when no sign-in is required. */
  loginBannerState: ScheduledTasksLoginBannerState | undefined;
  /** Transient status announced through the login banner's live region. */
  liveAnnouncement: string;
  /** Starts the sign-in; omitted when no offline OAuth client is available. */
  onLogIn?: () => void;
}

/**
 * The access banner of the scheduled-tasks surfaces: the limited-access notice when consent is
 * missing, otherwise the sign-in prompt, otherwise nothing.
 */
const ScheduledTasksAccessBanner: FC<Props> = ({
  isLimitedAccess,
  loginBannerState,
  liveAnnouncement,
  onLogIn,
}) => {
  const { t } = useTranslation();

  if (isLimitedAccess) {
    return (
      <ScheduledTasksLimitedAccessBanner
        title={t(ScheduledTasksI18nKeys.LimitedAccessBannerTitle)}
        body={t(ScheduledTasksI18nKeys.LimitedAccessBannerBody)}
      />
    );
  }
  if (loginBannerState == null) return null;
  return (
    <ScheduledTasksLoginBanner
      state={loginBannerState}
      title={t(ScheduledTasksI18nKeys.OfflineCredentialsBannerTitle)}
      body={t(ScheduledTasksI18nKeys.OfflineCredentialsBannerBody)}
      loginButtonLabel={t(ButtonsI18nKeys.LogIn)}
      retryButtonLabel={t(ButtonsI18nKeys.Retry)}
      loggingInLabel={t(
        ScheduledTasksI18nKeys.OfflineCredentialsBannerLoggingInLabel,
      )}
      popupBlockedMessage={t(
        ScheduledTasksI18nKeys.OfflineCredentialsBannerPopupBlockedMessage,
      )}
      cancelledMessage={t(
        ScheduledTasksI18nKeys.OfflineCredentialsBannerCancelledMessage,
      )}
      timeoutMessage={t(
        ScheduledTasksI18nKeys.OfflineCredentialsBannerTimeoutMessage,
      )}
      failedMessage={t(
        ScheduledTasksI18nKeys.OfflineCredentialsBannerFailedMessage,
      )}
      liveAnnouncement={liveAnnouncement}
      onLogIn={onLogIn}
    />
  );
};

export default memo(ScheduledTasksAccessBanner);
