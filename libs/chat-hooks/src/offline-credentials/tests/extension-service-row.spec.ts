import { SchedulerServiceConsentStatus } from '@epam/ai-dial-chat-api-client';
import { ExtensionServiceActionKind } from '@epam/ai-dial-settings-panel';
import { describe, expect, it } from 'vitest';
import {
  isSchedulerConsentMissing,
  resolveExtensionServiceRow,
} from '../extension-service-row';
import { OfflineCredentialsGateStatus } from '../useOfflineCredentialsGate/useOfflineCredentialsGate';

describe('isSchedulerConsentMissing', () => {
  it('reports a missing consent only for an explicit signed-out status', () => {
    expect(
      isSchedulerConsentMissing(SchedulerServiceConsentStatus.SignedOut),
    ).toBe(true);
  });

  it.each([
    ['a signed-in consent', SchedulerServiceConsentStatus.SignedIn],
    ['a failed consent read (unknown)', SchedulerServiceConsentStatus.Unknown],
    ['an unresolved consent check', undefined],
  ])('keeps access for %s', (_name, status) => {
    expect(isSchedulerConsentMissing(status)).toBe(false);
  });
});

describe('resolveExtensionServiceRow', () => {
  it('offers Log out for a connected row', () => {
    expect(
      resolveExtensionServiceRow({
        status: OfflineCredentialsGateStatus.Hidden,
        connected: true,
        canConnect: false,
        schedulerServiceConsent: SchedulerServiceConsentStatus.SignedIn,
      }),
    ).toEqual({
      isRowVisible: true,
      isLimitedAccess: false,
      isWarningVisible: false,
      action: ExtensionServiceActionKind.LogOut,
    });
  });

  it('offers Log in for a disconnected row with connect settings', () => {
    expect(
      resolveExtensionServiceRow({
        status: OfflineCredentialsGateStatus.Available,
        connected: false,
        canConnect: true,
      }),
    ).toEqual({
      isRowVisible: true,
      isLimitedAccess: false,
      isWarningVisible: true,
      action: ExtensionServiceActionKind.LogIn,
    });
  });

  it('renders no action when the row has no usable connect settings', () => {
    expect(
      resolveExtensionServiceRow({
        status: OfflineCredentialsGateStatus.Available,
        connected: false,
        canConnect: false,
        schedulerServiceConsent: SchedulerServiceConsentStatus.Unknown,
      }).action,
    ).toBe(ExtensionServiceActionKind.None);
  });

  it.each([true, false])(
    'lets a signed-out consent win over connected: %s',
    (connected) => {
      expect(
        resolveExtensionServiceRow({
          status: connected
            ? OfflineCredentialsGateStatus.Hidden
            : OfflineCredentialsGateStatus.Available,
          connected,
          canConnect: true,
          schedulerServiceConsent: SchedulerServiceConsentStatus.SignedOut,
        }),
      ).toEqual({
        isRowVisible: true,
        isLimitedAccess: true,
        isWarningVisible: true,
        action: ExtensionServiceActionKind.None,
      });
    },
  );

  it.each([
    OfflineCredentialsGateStatus.Checking,
    OfflineCredentialsGateStatus.Unavailable,
    OfflineCredentialsGateStatus.Error,
  ])('renders no row while the gate reports %s', (status) => {
    const row = resolveExtensionServiceRow({
      status,
      connected: true,
      canConnect: true,
      schedulerServiceConsent: SchedulerServiceConsentStatus.SignedIn,
    });

    expect(row.isRowVisible).toBe(false);
    expect(row.action).toBe(ExtensionServiceActionKind.None);
  });
});
