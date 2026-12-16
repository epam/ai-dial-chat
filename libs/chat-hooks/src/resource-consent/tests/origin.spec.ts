import { ResourceConsentOrigin } from '@epam/ai-dial-catalog';
import { describe, expect, it } from 'vitest';
import { resolveConsentApplicationOrigin } from '../origin';

describe('resolveConsentApplicationOrigin', () => {
  it.each([
    ['applications/mine/folder/app', 'mine', ResourceConsentOrigin.Own],
    ['applications/public/app', 'mine', ResourceConsentOrigin.Published],
    ['configured-app', 'mine', ResourceConsentOrigin.Administrators],
    ['applications/other/app', 'mine', ResourceConsentOrigin.Shared],
    ['applications/mine/app', undefined, ResourceConsentOrigin.Shared],
  ])('resolves %s with user bucket %s', (applicationId, userBucket, origin) => {
    expect(resolveConsentApplicationOrigin(applicationId, userBucket)).toBe(
      origin,
    );
  });
});
