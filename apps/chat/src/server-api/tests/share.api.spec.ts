import { afterEach, describe, expect, it, vi } from 'vitest';
import { shareApi } from '../api-client';
import { acceptInvitation } from '../share.api';

describe('acceptInvitation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends the itemId hint of the link as a query parameter of the generated client', async () => {
    const spy = vi
      .spyOn(shareApi, 'acceptInvitation')
      .mockResolvedValue({ itemId: 'applications/b/app__1.0' });

    await acceptInvitation('abc123', 'applications/b/app__1.0');

    expect(spy).toHaveBeenCalledWith({
      invitationId: 'abc123',
      itemId: 'applications/b/app__1.0',
    });
  });

  it('sends no itemId for a link without a hint', async () => {
    const spy = vi
      .spyOn(shareApi, 'acceptInvitation')
      .mockResolvedValue({ itemId: 'gpt-4o' });

    await acceptInvitation('abc123');

    expect(spy).toHaveBeenCalledWith({
      invitationId: 'abc123',
      itemId: undefined,
    });
  });
});
