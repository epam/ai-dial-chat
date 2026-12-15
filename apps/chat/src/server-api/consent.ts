import type {
  ResourceAccess,
  ResourceConsentDocumentDto,
} from '@epam/ai-dial-chat-api-client';
import { consentApi } from './api-client';
import {
  describeClientChannelDebugError,
  logClientChannelDebug,
} from '../utils/client-channel-debug';

/** Reads the application's resource-consent status without caching it. */
export const getResourceConsent = async (
  appId: string,
  signal?: AbortSignal,
): Promise<ResourceConsentDocumentDto> => {
  logClientChannelDebug('consent status requested', { appId });
  try {
    const response = await consentApi.getResourceConsent({ appId }, { signal });
    logClientChannelDebug('consent status loaded', {
      appId,
      adminConsented: response.resourceConsentStatus?.adminConsented,
      entryCount: response.resourceConsentStatus?.entries?.length,
    });
    return response;
  } catch (error) {
    logClientChannelDebug('consent status failed', {
      appId,
      aborted: signal?.aborted,
      ...describeClientChannelDebugError(error),
    });
    throw error;
  }
};

/** Grants the requested rights on the application's star with the user's token. */
export const grantResourceConsent = async (
  appId: string,
  access: ResourceAccess[],
): Promise<void> => {
  logClientChannelDebug('consent grant requested', { appId, access });
  try {
    await consentApi.grantResourceConsent({
      appId,
      grantResourceConsentDto: { access },
    });
    logClientChannelDebug('consent grant completed', { appId });
  } catch (error) {
    logClientChannelDebug('consent grant failed', {
      appId,
      ...describeClientChannelDebugError(error),
    });
    throw error;
  }
};
