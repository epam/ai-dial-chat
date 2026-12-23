import type { DisplayAttachment } from '@epam/ai-dial-chat-shared';
import { AttachmentType, RequestStatus } from '@epam/ai-dial-chat-shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AttachmentCard } from '../AttachmentCard';

const BLOCKED_TEXT = 'External image blocked';

const blockedAttachment: DisplayAttachment = {
  id: 'https://evil.example/leak.png',
  name: 'leak.png',
  contentType: 'image/png',
  type: AttachmentType.Image,
  status: RequestStatus.Idle,
  url: 'https://evil.example/leak.png',
  referenceUrl: 'https://evil.example/ref.png',
  data: 'AAAA',
  isPreviewBlocked: true,
};

const renderBlocked = (
  props: Partial<Parameters<typeof AttachmentCard>[0]> = {},
) => render(<AttachmentCard attachment={blockedAttachment} {...props} />);

describe('AttachmentCard — blocked image', () => {
  it('shows the default English label and no image element', () => {
    renderBlocked();

    expect(screen.getByText(BLOCKED_TEXT)).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('shows the translated label from labels.blockedImageLabel', () => {
    renderBlocked({ labels: { blockedImageLabel: 'Bild blockiert' } });

    expect(screen.getByText('Bild blockiert')).toBeTruthy();
    expect(screen.queryByText(BLOCKED_TEXT)).toBeNull();
  });

  it('never renders the refused URL', () => {
    const { container } = renderBlocked();

    expect(container.innerHTML).not.toContain('evil.example');
  });

  it('adds no tab stop, skeleton or busy state on a read-only tile', () => {
    renderBlocked();

    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryAllByRole('status')).toHaveLength(0);
    // eslint-disable-next-line testing-library/no-node-access -- the busy container has no role of its own
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('ignores click and download callbacks', async () => {
    const onClick = vi.fn();
    const onDownload = vi.fn();
    renderBlocked({ onClick, onDownload });

    expect(screen.queryAllByRole('button')).toHaveLength(0);
    await userEvent.click(screen.getByText(BLOCKED_TEXT));
    expect(onClick).not.toHaveBeenCalled();
    expect(onDownload).not.toHaveBeenCalled();
  });

  it('keeps refused images inert even when presented as links', () => {
    renderBlocked({
      attachment: { ...blockedAttachment, type: AttachmentType.Link },
      onClick: vi.fn(),
      onDownload: vi.fn(),
    });

    expect(screen.getByText(BLOCKED_TEXT)).toBeTruthy();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('keeps the separate remove button when onRemove is given', async () => {
    const onRemove = vi.fn();
    renderBlocked({ onRemove });

    await userEvent.click(
      screen.getByRole('button', { name: 'Remove attachment' }),
    );

    expect(onRemove).toHaveBeenCalledWith(blockedAttachment.id);
  });

  it('does not fall back to a file tile for a blocked image', () => {
    renderBlocked();

    expect(screen.queryByText('.png')).toBeNull();
    expect(screen.queryByText('leak.png')).toBeNull();
  });

  it('keeps the same blocked tile in RTL and uses logical alignment only', () => {
    const { container } = render(
      <div dir="rtl">
        <AttachmentCard attachment={blockedAttachment} onRemove={vi.fn()} />
      </div>,
    );

    expect(screen.getByText(BLOCKED_TEXT)).toBeTruthy();
    expect(container.innerHTML).not.toMatch(/\b(?:ml|mr|pl|pr|left|right)-/);
    expect(container.innerHTML).toContain('inset-e-1');
  });

  it('renders a permitted image of the same shape as a normal tile', () => {
    render(
      <AttachmentCard
        attachment={{
          ...blockedAttachment,
          isPreviewBlocked: undefined,
          previewUrl: 'https://cdn.example/ok.png',
        }}
      />,
    );

    expect(screen.getByRole('img', { name: 'leak.png' })).toBeTruthy();
    expect(screen.queryByText(BLOCKED_TEXT)).toBeNull();
  });
});
