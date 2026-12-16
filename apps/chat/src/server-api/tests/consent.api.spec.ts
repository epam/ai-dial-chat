import { ResourceAccess } from '@epam/ai-dial-chat-api-client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { consentApi } from '../api-client';
import { getResourceConsent, grantResourceConsent } from '../consent';

const APP_ID = 'applications/public/My application__1.0.0';

describe('resource-consent generated client adapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('passes an unencoded application id and the abort signal to the status read', async () => {
    const document = {
      accepted: true,
      resourceConsentStatus: { adminConsented: false, entries: [] },
    };
    const getConsent = vi
      .spyOn(consentApi, 'getResourceConsent')
      .mockResolvedValue(document);
    const controller = new AbortController();

    expect(await getResourceConsent(APP_ID, controller.signal)).toEqual(
      document,
    );
    expect(getConsent).toHaveBeenCalledWith(
      { appId: APP_ID },
      { signal: controller.signal },
    );
  });

  it('passes an unencoded application id and only the requested access to the grant', async () => {
    const grantConsent = vi
      .spyOn(consentApi, 'grantResourceConsent')
      .mockResolvedValue(undefined);
    const access = [ResourceAccess.Read];

    expect(await grantResourceConsent(APP_ID, access)).toBeUndefined();
    expect(grantConsent).toHaveBeenCalledWith({
      appId: APP_ID,
      grantResourceConsentDto: { access },
    });
  });
});
