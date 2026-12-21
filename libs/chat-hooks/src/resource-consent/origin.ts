import { ResourceConsentOrigin } from '@epam/ai-dial-catalog';

/** Resolves an application's origin from its resource id and the user's bucket. */
export const resolveConsentApplicationOrigin = (
  applicationId: string,
  userBucket?: string,
): ResourceConsentOrigin => {
  if (!applicationId.startsWith('applications/')) {
    return ResourceConsentOrigin.Administrators;
  }
  const bucket = applicationId.split('/')[1];
  if (bucket === 'public') return ResourceConsentOrigin.Published;
  if (userBucket && bucket === userBucket) return ResourceConsentOrigin.Own;
  return ResourceConsentOrigin.Shared;
};
