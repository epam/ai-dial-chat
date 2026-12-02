import { copyToClipboard } from '@epam/ai-dial-chat-shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HeaderCopyLinkButton } from '../HeaderCopyLinkButton';

vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-shared')>()),
  copyToClipboard: vi.fn(),
}));

const LINK = 'https://chat.example.com/agents/my-agent';

const renderButton = () =>
  render(
    <HeaderCopyLinkButton
      link={LINK}
      copyLabel="Copy link"
      copiedLabel="Link copied"
      copyFailedLabel="Could not copy the link"
    />,
  );

describe('HeaderCopyLinkButton', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('copies the link and announces success in an always-mounted region', async () => {
    vi.mocked(copyToClipboard).mockResolvedValue(true);
    renderButton();
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');

    await userEvent.click(screen.getByRole('button', { name: 'Copy link' }));

    expect(copyToClipboard).toHaveBeenCalledWith(LINK);
    await waitFor(() => expect(region.textContent).toBe('Link copied'));
    expect(screen.getByRole('status')).toBe(region);
  });

  it('announces a failure when the clipboard write fails', async () => {
    vi.mocked(copyToClipboard).mockResolvedValue(false);
    renderButton();

    await userEvent.click(screen.getByRole('button', { name: 'Copy link' }));

    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe(
        'Could not copy the link',
      ),
    );
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
  });
});
