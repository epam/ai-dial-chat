import * as chatHooks from '@epam/ai-dial-chat-hooks/catalog';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  externalServicesApi,
  offlineCredentialsApi,
} from '../../../server-api/api-client';
import { signOutExternalService } from '../../../server-api/external-services';
import { useApplicationCredentialActions } from '../useApplicationCredentialActions';
import { useApplicationCredentials } from '../useApplicationCredentials';

vi.mock('@epam/ai-dial-chat-hooks/catalog', () => ({
  useApplicationCredentials: vi.fn(),
  useApplicationCredentialActions: vi.fn(),
}));
vi.mock('../../../server-api/api-client', () => ({
  externalServicesApi: { listExternalServices: vi.fn() },
  offlineCredentialsApi: { getOfflineCredentialsStatus: vi.fn() },
}));
vi.mock('../../../server-api/external-services', () => ({
  signOutExternalService: vi.fn(),
}));

describe('application credentials bindings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('useApplicationCredentials passes the configured clients', () => {
    renderHook(() => useApplicationCredentials('app-1'));

    expect(chatHooks.useApplicationCredentials).toHaveBeenCalledWith({
      appId: 'app-1',
      externalServicesClient: externalServicesApi,
      offlineCredentialsClient: offlineCredentialsApi,
    });
  });

  it('useApplicationCredentialActions adds the sign-out request', () => {
    const params = {
      appId: 'app-1',
      services: [],
      login: vi.fn(),
      refresh: vi.fn(),
      labels: {},
    } as unknown as Parameters<typeof useApplicationCredentialActions>[0];

    renderHook(() => useApplicationCredentialActions(params));

    expect(chatHooks.useApplicationCredentialActions).toHaveBeenCalledWith({
      ...params,
      signOutExternalService,
    });
  });
});
