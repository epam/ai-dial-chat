import type {
  ResourceAccess,
  ResourceConsentDocumentDto,
} from '@epam/ai-dial-chat-api-client';
import { consentApi } from './api-client';

/** Reads the application's resource-consent status without caching it. */
export const getResourceConsent = (
  appId: string,
  signal?: AbortSignal,
): Promise<ResourceConsentDocumentDto> =>
  consentApi.getResourceConsent({ appId }, { signal });

/** Grants the requested rights on the application's star with the user's token. */
export const grantResourceConsent = (
  appId: string,
  access: ResourceAccess[],
): Promise<void> =>
  consentApi.grantResourceConsent({
    appId,
    grantResourceConsentDto: { access },
  });
