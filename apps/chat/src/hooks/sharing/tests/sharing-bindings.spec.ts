import * as chatHooks from '@epam/ai-dial-chat-hooks/sharing';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { shareApi } from '../../../server-api/api-client';
import { acceptInvitation } from '../../../server-api/share.api';
import { useAcceptShareInvitation } from '../useAcceptShareInvitation';
import { useShareLink } from '../useShareLink';

vi.mock('@epam/ai-dial-chat-hooks/sharing', () => ({
  useShareLink: vi.fn(),
  useAcceptShareInvitation: vi.fn(),
}));
const { mockResolveIcon } = vi.hoisted(() => ({ mockResolveIcon: vi.fn() }));
vi.mock('../../publish/usePublishDependencyIconResolver', () => ({
  usePublishDependencyIconResolver: () => mockResolveIcon,
}));
vi.mock('../../../server-api/api-client', () => ({
  shareApi: { createShareLink: vi.fn() },
}));
vi.mock('../../../server-api/share.api', () => ({
  acceptInvitation: vi.fn(),
}));

describe('sharing bindings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('useShareLink passes the configured share client and the catalog icon lookup, and returns the lib result', () => {
    const libResult = { isLoading: true } as ReturnType<
      typeof chatHooks.useShareLink
    >;
    vi.mocked(chatHooks.useShareLink).mockReturnValue(libResult);

    const { result } = renderHook(() => useShareLink('item-1'));

    expect(chatHooks.useShareLink).toHaveBeenCalledWith(
      shareApi,
      'item-1',
      undefined,
      { resolveDependencyIconUrl: mockResolveIcon },
    );
    expect(result.current).toBe(libResult);
  });

  it('useAcceptShareInvitation adds the accept request to the options', () => {
    const onAccepted = vi.fn();

    const options = {
      invitationId: 'inv-1',
      onAccepted,
    } as unknown as Parameters<typeof useAcceptShareInvitation>[0];

    renderHook(() => useAcceptShareInvitation(options));

    expect(chatHooks.useAcceptShareInvitation).toHaveBeenCalledWith({
      ...options,
      acceptInvitation,
    });
  });

  it('useAcceptShareInvitation passes the itemId hint of the link through to the lib', () => {
    const options = {
      invitationId: 'inv-1',
      itemId: 'applications/b/app__1.0',
      onAccepted: vi.fn(),
    } as unknown as Parameters<typeof useAcceptShareInvitation>[0];

    renderHook(() => useAcceptShareInvitation(options));

    expect(chatHooks.useAcceptShareInvitation).toHaveBeenCalledWith(
      expect.objectContaining({
        itemId: 'applications/b/app__1.0',
        acceptInvitation,
      }),
    );
  });
});
