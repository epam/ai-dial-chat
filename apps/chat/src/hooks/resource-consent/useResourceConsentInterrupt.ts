import {
  useResourceConsentInterrupt as useResourceConsentInterruptState,
  type UseResourceConsentInterruptOptions,
  type UseResourceConsentInterruptResult,
} from '@epam/ai-dial-chat-hooks/external-services';
import {
  getResourceConsent,
  grantResourceConsent,
} from '../../server-api/consent';

/** Consent hook inputs with the application-owned API callbacks bound. */
export type ResourceConsentInterruptOptions = Omit<
  UseResourceConsentInterruptOptions,
  'getConsent' | 'grantConsent'
>;

const getConsent: UseResourceConsentInterruptOptions['getConsent'] = async (
  applicationId,
  signal,
) => (await getResourceConsent(applicationId, signal)).resourceConsentStatus;

/** Supplies configured API operations to the headless consent hook. */
export const useResourceConsentInterrupt = (
  options: ResourceConsentInterruptOptions,
): UseResourceConsentInterruptResult =>
  useResourceConsentInterruptState({
    ...options,
    getConsent,
    grantConsent: grantResourceConsent,
  });
