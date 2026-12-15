import { describe, expect, it } from 'vitest';
import {
  isResourceConsentEvent,
  parseResourceConsentEvent,
  PendingSigninEventKind,
  RESOURCE_CONSENT_METHOD,
} from '../client-channel';

const application = 'applications/public/folder/My%20App';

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
