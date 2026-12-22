import { ScheduledTasksLoginBannerState } from '@epam/ai-dial-chat-hooks/offline-credentials';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ScheduledTasksI18nKeys } from '../../../constants/translation-keys';
import ScheduledTasksAccessBanner from '../ScheduledTasksAccessBanner';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

/* The banners have their own specs; these stand-ins show which one is asked for and how. */
vi.mock(
  '../../ScheduledTasksLimitedAccessBanner/ScheduledTasksLimitedAccessBanner',
  () => ({
    default: ({ title }: { title: string }) => (
      <div role="note">limited: {title}</div>
    ),
  }),
);
vi.mock('../../ScheduledTasksLoginBanner/ScheduledTasksLoginBanner', () => ({
  default: ({
    state,
    title,
    liveAnnouncement,
  }: {
    state: string;
    title: string;
    liveAnnouncement: string;
  }) => (
    <div role="note">
      login {state}: {title} / {liveAnnouncement}
    </div>
  ),
}));

describe('ScheduledTasksAccessBanner', () => {
  it('shows the limited-access notice when consent is missing, even if a sign-in is also required', () => {
    render(
      <ScheduledTasksAccessBanner
        isLimitedAccess
        loginBannerState={ScheduledTasksLoginBannerState.Shown}
        liveAnnouncement=""
      />,
    );

    expect(screen.getByRole('note').textContent).toBe(
      `limited: ${ScheduledTasksI18nKeys.LimitedAccessBannerTitle}`,
    );
  });

  it('shows the sign-in prompt with the announcement when a sign-in is required', () => {
    render(
      <ScheduledTasksAccessBanner
        isLimitedAccess={false}
        loginBannerState={ScheduledTasksLoginBannerState.RetryFailed}
        liveAnnouncement="Login failed"
      />,
    );

    expect(screen.getByRole('note').textContent).toBe(
      `login retry-failed: ${ScheduledTasksI18nKeys.OfflineCredentialsBannerTitle} / Login failed`,
    );
  });

  it('renders nothing when there is neither a consent gap nor a sign-in to do', () => {
    render(
      <ScheduledTasksAccessBanner
        isLimitedAccess={false}
        loginBannerState={undefined}
        liveAnnouncement=""
      />,
    );

    expect(screen.queryByRole('note')).toBeNull();
  });
});
