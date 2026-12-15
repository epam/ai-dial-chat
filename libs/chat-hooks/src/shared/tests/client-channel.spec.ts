import { describe, expect, it } from 'vitest';
import {
  isResourceConsentEvent,
  isResourceConsentReportExpired,
  parseResourceConsentEvent,
  type PendingResourceConsentEvent,
  PendingSigninEventKind,
  RESOURCE_CONSENT_METHOD,
  shouldAutoDenyResourceConsent,
} from '../client-channel';

const application = 'applications/public/folder/My%20App';

describe('resource-consent policy', () => {
  it.each([undefined, 200, 408, 429, 500, 503])(
    'does not expire a retryable report status %s',
    (status) => expect(isResourceConsentReportExpired(status)).toBe(false),
  );

  it.each([400, 401, 403, 404, 409])(
    'expires terminal report status %s',
    (status) => expect(isResourceConsentReportExpired(status)).toBe(true),
  );

  it('denies only a consent request targeting a different application', () => {
    const event: PendingResourceConsentEvent = {
      kind: PendingSigninEventKind.ResourceConsent,
      id: `${application}/question`,
      askingAppId: application,
      application,
    };
    expect(shouldAutoDenyResourceConsent(event)).toBe(false);
    expect(
      shouldAutoDenyResourceConsent({ ...event, application: 'other' }),
    ).toBe(true);
  });
});

describe('parseResourceConsentEvent', () => {
  it('preserves the id and resolves the asking application', () => {
    const id = `${application}/question`;
    const event = parseResourceConsentEvent({
      method: RESOURCE_CONSENT_METHOD,
      id,
      params: { application },
    });
    expect(event).toEqual({
      kind: PendingSigninEventKind.ResourceConsent,
      id,
      askingAppId: application,
      application,
    });
    expect(event != null && isResourceConsentEvent(event)).toBe(true);
  });

  it.each([undefined, '', 42, null])(
    'drops an invalid application %s',
    (value) => {
      expect(
        parseResourceConsentEvent({
          method: RESOURCE_CONSENT_METHOD,
          id: `${application}/question`,
          params: { application: value },
        }),
      ).toBeNull();
    },
  );

  it.each(['question', '/question'])(
    'drops an id without an asking application: %s',
    (id) => {
      expect(
        parseResourceConsentEvent({
          method: RESOURCE_CONSENT_METHOD,
          id,
          params: { application },
        }),
      ).toBeNull();
    },
  );

  it('uses everything before the last slash for nested ids', () => {
    const id = `${application}/nested/question`;
    expect(
      parseResourceConsentEvent({
        method: RESOURCE_CONSENT_METHOD,
        id,
        params: { application },
      })?.askingAppId,
    ).toBe(`${application}/nested`);
  });

  it('drops a non-string id and unrelated methods', () => {
    expect(
      parseResourceConsentEvent({
        method: RESOURCE_CONSENT_METHOD,
        id: 42 as never,
        params: { application },
      }),
    ).toBeNull();
    expect(
      parseResourceConsentEvent({
        method: 'toolset/signin',
        id: `${application}/question`,
        params: { application },
      }),
    ).toBeNull();
    expect(
      isResourceConsentEvent({
        kind: PendingSigninEventKind.Toolset,
        id: 'question',
        toolsetId: 'toolset',
      }),
    ).toBe(false);
  });
});
