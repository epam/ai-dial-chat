import type { DisplayAttachment } from '@epam/ai-dial-chat-shared';
import { AttachmentType, RequestStatus } from '@epam/ai-dial-chat-shared';
import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
  SKELETON_REVEAL_DURATION_MS,
  SkeletonShimmer,
} from '@epam/ai-dial-ui-kit';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  expectDrawnSkeletonLifecycle,
  expectFastLoadWithoutSkeleton,
} from '../../../../../../tools/testing/skeleton.mjs';
import { AttachmentTray } from '../../AttachmentTray/AttachmentTray';
import { AttachmentCard } from '../AttachmentCard';

/* The real shimmer, wrapped so a test can read the props the tile passes it. */
vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@epam/ai-dial-ui-kit')>();
  return { ...actual, SkeletonShimmer: vi.fn(actual.SkeletonShimmer) };
});

const LOADING_TEXT = 'Loading image';

const imageAttachment: DisplayAttachment = {
  id: 'img',
  name: 'dog.png',
  contentType: 'image/png',
  type: AttachmentType.Image,
  status: RequestStatus.Idle,
  url: 'https://example.com/dog.png',
};

const getBusyRegion = () =>
  // eslint-disable-next-line testing-library/no-node-access -- the busy container has no role of its own
  document.querySelector('[aria-busy="true"]');
const getAnnouncements = () =>
  screen.getAllByRole('status').map((region) => region.textContent);
const getPreview = () => screen.getByRole('img', { name: 'dog.png' });
const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

describe('AttachmentCard — image preview loading', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(SkeletonShimmer).mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('draws no skeleton and announces nothing for a preview that loads within the show delay', () => {
    render(<AttachmentCard attachment={imageAttachment} />);
    advance(SKELETON_DELAY_MS - 1);

    fireEvent.load(getPreview());
    advance(SKELETON_MIN_DURATION_MS);

    expect(getBusyRegion()).toBeNull();
    expect(screen.queryAllByRole('status')).toHaveLength(0);
  });

  it('shows one skeleton for the tile once the preview outlasts the show delay, announced, with the remove action still there', () => {
    render(<AttachmentCard attachment={imageAttachment} onRemove={vi.fn()} />);
    expect(getAnnouncements()).not.toContain(LOADING_TEXT);

    advance(SKELETON_DELAY_MS);

    expect(getBusyRegion()).toBeTruthy();
    expect(getAnnouncements()).toContain(LOADING_TEXT);
    expect(
      screen.getByRole('button', { name: 'Remove attachment' }),
    ).toBeTruthy();
  });

  it('keeps a drawn skeleton for its minimum time, then crossfades the preview in', () => {
    render(<AttachmentCard attachment={imageAttachment} />);
    advance(SKELETON_DELAY_MS);

    fireEvent.load(getPreview());
    advance(SKELETON_MIN_DURATION_MS - 1);

    expect(getBusyRegion()).toBeTruthy();
    expect(getAnnouncements()).toContain(LOADING_TEXT);

    advance(1);

    /* The crossfade: the preview is shown while the leaving skeleton still lies over it. */
    expect(getBusyRegion()).toBeTruthy();
    expect(getAnnouncements()).not.toContain(LOADING_TEXT);

    advance(SKELETON_REVEAL_DURATION_MS);

    expect(getBusyRegion()).toBeNull();
    expect(getPreview()).toBeTruthy();
  });

  it('settles a broken preview on the broken-image icon, not on the skeleton', () => {
    render(<AttachmentCard attachment={imageAttachment} />);
    advance(SKELETON_DELAY_MS);

    fireEvent.error(getPreview());
    advance(SKELETON_MIN_DURATION_MS);
    advance(SKELETON_REVEAL_DURATION_MS);

    expect(getBusyRegion()).toBeNull();
    expect(
      // eslint-disable-next-line testing-library/no-node-access -- the decorative icon is aria-hidden and has no role
      document.querySelector('svg.tabler-icon-photo-off'),
    ).toBeTruthy();
  });

  it('holds the shimmer still while the file uploads, so the progress spinner is the one moving indicator', () => {
    render(
      <AttachmentCard
        attachment={{
          ...imageAttachment,
          status: RequestStatus.Loading,
          url: undefined,
          previewUrl: 'blob:dog',
        }}
      />,
    );
    advance(SKELETON_DELAY_MS);

    expect(screen.getByRole('progressbar', { name: 'Uploading' })).toBeTruthy();
    expect(vi.mocked(SkeletonShimmer).mock.lastCall?.[0].active).toBe(false);
  });

  it('runs the shimmer when no upload is in flight', () => {
    render(<AttachmentCard attachment={imageAttachment} />);
    advance(SKELETON_DELAY_MS);

    expect(vi.mocked(SkeletonShimmer).mock.lastCall?.[0].active).toBe(true);
  });

  it('announces the host-supplied loading label forwarded by the tray', () => {
    render(
      <AttachmentTray
        attachments={[imageAttachment]}
        labels={{ loadingLabel: 'Bild wird geladen' }}
      />,
    );
    advance(SKELETON_DELAY_MS);

    expect(getAnnouncements()).toContain('Bild wird geladen');
  });

  it('follows the shared drawn-skeleton lifecycle for a permitted thumbnail', () => {
    expectDrawnSkeletonLifecycle({
      renderLoading: () =>
        render(<AttachmentCard attachment={imageAttachment} />),
      settle: () => fireEvent.load(getPreview()),
      loadingLabel: LOADING_TEXT,
      querySettled: () =>
        /* The settled preview is the one whose class no longer hides it. */
        // eslint-disable-next-line testing-library/no-node-access -- opacity class is the only settled signal
        document.querySelector('img:not(.opacity-0)'),
      crossfade: true,
    });
  });

  it('follows the shared fast-load contract: no skeleton for a quick thumbnail', () => {
    expectFastLoadWithoutSkeleton({
      renderLoading: () =>
        render(<AttachmentCard attachment={imageAttachment} />),
      settle: () => fireEvent.load(getPreview()),
      loadingLabel: LOADING_TEXT,
      querySettled: () =>
        // eslint-disable-next-line testing-library/no-node-access -- opacity class is the only settled signal
        document.querySelector('img:not(.opacity-0)'),
    });
  });
});
