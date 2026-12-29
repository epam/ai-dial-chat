import type { DisplayAttachment } from '@epam/ai-dial-chat-shared';
import { AttachmentType, RequestStatus } from '@epam/ai-dial-chat-shared';
import { SKELETON_DELAY_MS } from '@epam/ai-dial-ui-kit';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ATTACHMENT_COLLAPSE_THRESHOLD } from '../../../constants/attachment-group';
import { AttachmentGroup } from '../AttachmentGroup';

const makeImage = (id: string): DisplayAttachment => ({
  id,
  name: `${id}.png`,
  contentType: 'image/png',
  type: AttachmentType.Image,
  status: RequestStatus.Idle,
  previewUrl: `https://example.com/${id}.png`,
});

const makeFile = (
  id: string,
  overrides: Partial<DisplayAttachment> = {},
): DisplayAttachment => ({
  id,
  name: `${id}.pdf`,
  contentType: 'application/pdf',
  type: AttachmentType.File,
  status: RequestStatus.Idle,
  ...overrides,
});

describe('AttachmentGroup', () => {
  it('forwards the host error title to a failed file tile', () => {
    render(
      <AttachmentGroup
        attachments={[makeFile('bad', { status: RequestStatus.Error })]}
        onRetry={vi.fn()}
        labels={{
          retryLabel: 'Retry',
          genericErrorLabel: 'Échec du téléversement',
        }}
      />,
    );

    const descriptionId = screen
      .getByRole('button', { name: 'Retry' })
      .getAttribute('aria-describedby');
    expect(
      screen.queryByText((_, element) => element?.id === descriptionId)
        ?.textContent,
    ).toBe('Échec du téléversement');
  });

  it('forwards the blocked image label to each refused tile', () => {
    render(
      <AttachmentGroup
        attachments={[{ ...makeImage('one'), isPreviewBlocked: true }]}
        labels={{ blockedImageLabel: 'Bild blockiert' }}
      />,
    );

    expect(screen.getByText('Bild blockiert')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('renders nothing for an empty attachment list', () => {
    render(<AttachmentGroup attachments={[]} />);
    expect(document.body.textContent).toBe('');
  });

  describe('image loading announcement', () => {
    it('announces the loading of several drawn image previews once, from one region mounted with the group', () => {
      vi.useFakeTimers();
      try {
        render(
          <AttachmentGroup
            attachments={[makeImage('a'), makeImage('b'), makeImage('c')]}
            labels={{ loadingLabel: 'Bild wird geladen' }}
          />,
        );
        const regionsBefore = screen.getAllByRole('status');
        const getAnnouncing = () =>
          screen
            .getAllByRole('status')
            .filter((region) => region.textContent !== '');
        expect(getAnnouncing()).toEqual([]);

        act(() => {
          vi.advanceTimersByTime(SKELETON_DELAY_MS);
        });

        /* One announcing region, mounted before its text; the tiles' own shimmers stay silent. */
        const announcing = getAnnouncing();
        expect(announcing).toHaveLength(1);
        expect(announcing[0].textContent).toBe('Bild wird geladen');
        expect(regionsBefore).toContain(announcing[0]);

        for (const id of ['a', 'b', 'c']) {
          fireEvent.load(screen.getByRole('img', { name: `${id}.png` }));
        }
        act(() => {
          vi.runOnlyPendingTimers();
        });
        expect(getAnnouncing()).toEqual([]);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('images', () => {
    it('renders a single image as a uniform tile, same as any other count', () => {
      render(<AttachmentGroup attachments={[makeImage('a')]} />);

      expect(screen.getByText('1 attachment')).toBeTruthy();
      expect(screen.getByRole('img', { name: 'a.png' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: /show less/i })).toBeNull();
    });

    it('shows a wrapping flex row for 2-4 images with no collapsing', () => {
      const images = ['a', 'b', 'c'].map(makeImage);
      render(<AttachmentGroup attachments={images} />);

      expect(screen.getByText('3 attachments')).toBeTruthy();
      expect(screen.getAllByRole('listitem')).toHaveLength(3);
      const grid = screen.getByRole('list');
      expect(grid.className).toContain('flex');
      expect(grid.className).toContain('flex-wrap');
      expect(grid.className).not.toContain('grid');
    });

    it('renders every tile in a fixed 5-column grid at the collapse threshold, with no "+N" tile', () => {
      const images = Array.from(
        { length: ATTACHMENT_COLLAPSE_THRESHOLD },
        (_, i) => makeImage(`img${i}`),
      );
      render(<AttachmentGroup attachments={images} />);

      expect(
        screen.getByText(`${ATTACHMENT_COLLAPSE_THRESHOLD} attachments`),
      ).toBeTruthy();
      expect(screen.getAllByRole('listitem')).toHaveLength(
        ATTACHMENT_COLLAPSE_THRESHOLD,
      );
      const grid = screen.getByRole('list');
      expect(grid.className).toContain('grid');
      expect(grid.className).toContain('grid-cols-[repeat(5,100px)]');
      expect(
        screen.queryByRole('button', { name: /show \d+ more/i }),
      ).toBeNull();
      expect(screen.queryByRole('button', { name: /show less/i })).toBeNull();
    });

    it('renders every tile with no hidden subset when well above the collapse threshold', () => {
      const images = Array.from({ length: 13 }, (_, i) => makeImage(`img${i}`));
      render(<AttachmentGroup attachments={images} />);

      expect(screen.getByText('13 attachments')).toBeTruthy();
      // All 13 tiles are present in the DOM, none hidden behind a "+N" tile.
      expect(screen.getAllByRole('listitem')).toHaveLength(13);
    });

    it('does not force a fixed width on a group below the collapse threshold', () => {
      const images = ['a', 'b'].map(makeImage);
      const { container } = render(<AttachmentGroup attachments={images} />);

      // eslint-disable-next-line testing-library/no-container -- checking a CSS width class on the unlabeled root wrapper, which has no accessible role or text to query
      const widthClass = container.firstElementChild?.className
        .split(' ')
        .find((c) => c.startsWith('w-[') || c.startsWith('max-w-['));

      expect(widthClass).toMatch(/^max-w-\[/);
    });

    it('shrinks to fit a narrower parent instead of overflowing it on mobile', () => {
      const images = Array.from({ length: 13 }, (_, i) => makeImage(`img${i}`));
      const { container } = render(<AttachmentGroup attachments={images} />);

      const rootClassName = container.firstElementChild?.className ?? '';
      expect(rootClassName).toContain('w-full');
      expect(rootClassName).toContain('max-w-[532px]');
      /*
       * Without min-w-0, a shrink-to-fit ancestor (the message bubble's own
       * `w-fit` wrapper) treats this group's grid content as its floor and
       * never actually narrows on a real mobile viewport.
       */
      expect(rootClassName).toContain('min-w-0');
    });
  });

  it('exposes the group as an accessible, labeled region', () => {
    render(
      <AttachmentGroup
        attachments={[makeFile('a')]}
        labels={{ ariaLabel: 'Attachments' }}
      />,
    );
    expect(screen.getByRole('group', { name: 'Attachments' })).toBeTruthy();
  });

  describe('interactivity', () => {
    it('renders no buttons when the host passes no handler', () => {
      render(<AttachmentGroup attachments={[makeFile('a'), makeImage('b')]} />);
      expect(screen.queryAllByRole('button')).toHaveLength(0);
    });

    it('renders a working per-tile download button, but no tile button, with only onDownloadAll', () => {
      const onDownloadAll = vi.fn();
      const file = makeFile('a');
      render(
        <AttachmentGroup attachments={[file]} onDownloadAll={onDownloadAll} />,
      );

      const buttons = screen.getAllByRole('button', {
        name: 'Download attachment',
      });
      expect(buttons).toHaveLength(1);
      fireEvent.click(buttons[0]);
      expect(onDownloadAll).toHaveBeenCalledWith([file]);
    });

    it('hides the download button of a tile isAttachmentDownloadable rejects, and leaves it out of "download all" (#7663)', () => {
      const onDownloadAll = vi.fn();
      const file = makeFile('a');
      const folder = makeFile('folder', { name: 'New folder' });
      render(
        <AttachmentGroup
          attachments={[file, folder]}
          onDownloadAll={onDownloadAll}
          isAttachmentDownloadable={(attachment) => attachment.id !== 'folder'}
        />,
      );

      expect(
        screen.getAllByRole('button', { name: 'Download attachment' }),
      ).toHaveLength(1);

      fireEvent.click(screen.getByRole('button', { name: 'Download all' }));
      expect(onDownloadAll).toHaveBeenCalledWith([file]);
    });

    it('keeps a blocked image out of "download all" and gives it no download button, preserving eligible siblings', () => {
      const onDownloadAll = vi.fn();
      const file = makeFile('a');
      const blocked: DisplayAttachment = {
        ...makeImage('b'),
        previewUrl: undefined,
        isPreviewBlocked: true,
      };
      render(
        <AttachmentGroup
          attachments={[file, blocked]}
          onDownloadAll={onDownloadAll}
        />,
      );

      expect(
        screen.getAllByRole('button', { name: 'Download attachment' }),
      ).toHaveLength(1);
      fireEvent.click(screen.getByRole('button', { name: 'Download all' }));
      expect(onDownloadAll).toHaveBeenCalledWith([file]);
    });

    it('hides "download all" when no attachment is downloadable', () => {
      render(
        <AttachmentGroup
          attachments={[makeFile('a'), makeFile('b')]}
          onDownloadAll={vi.fn()}
          isAttachmentDownloadable={() => false}
        />,
      );

      expect(screen.queryByRole('button', { name: 'Download all' })).toBeNull();
      expect(
        screen.queryByRole('button', { name: 'Download attachment' }),
      ).toBeNull();
    });

    it("names each file tile's download button by downloadLabel, not clickLabel", () => {
      const onAttachmentClick = vi.fn();
      const onDownloadAll = vi.fn();
      const file = makeFile('a');
      render(
        <AttachmentGroup
          attachments={[file]}
          onAttachmentClick={onAttachmentClick}
          onDownloadAll={onDownloadAll}
          labels={{ clickLabel: 'Open in canvas', downloadLabel: 'Save file' }}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: 'Save file' }));
      expect(onDownloadAll).toHaveBeenCalledWith([file]);
      expect(onAttachmentClick).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Open in canvas' }));
      expect(onAttachmentClick).toHaveBeenCalledWith('a');
    });

    it('makes tiles buttons that call onAttachmentClick when it is given', () => {
      const onAttachmentClick = vi.fn();
      render(
        <AttachmentGroup
          attachments={[makeFile('a')]}
          onAttachmentClick={onAttachmentClick}
        />,
      );

      fireEvent.click(
        screen.getByRole('button', { name: 'Download attachment' }),
      );
      expect(onAttachmentClick).toHaveBeenCalledWith('a');
    });
  });

  describe('styles.listClassName', () => {
    it('leaves the default layout untouched when it is not given', () => {
      const { unmount } = render(
        <AttachmentGroup attachments={[makeFile('a'), makeFile('b')]} />,
      );
      const flexClasses = screen.getByRole('list').className.split(' ');
      expect(flexClasses).toContain('flex');
      expect(flexClasses).toContain('flex-wrap');
      expect(flexClasses).not.toContain('grid');
      unmount();

      const files = Array.from(
        { length: ATTACHMENT_COLLAPSE_THRESHOLD },
        (_, i) => makeFile(`f${i}`),
      );
      render(<AttachmentGroup attachments={files} />);
      const gridClasses = screen.getByRole('list').className.split(' ');
      expect(gridClasses).toContain('grid');
      expect(gridClasses).toContain('grid-cols-[repeat(5,100px)]');
    });

    it('is merged over the default layout classes of the list', () => {
      render(
        <AttachmentGroup
          attachments={[makeFile('a'), makeFile('b')]}
          styles={{ listClassName: 'grid grid-cols-3' }}
        />,
      );

      const list = screen.getByRole('list');
      const classes = list.className.split(' ');
      expect(classes).toContain('grid');
      expect(classes).toContain('grid-cols-3');
      expect(classes).not.toContain('flex');
    });

    it('overrides the fixed 5-column grid at the collapse threshold', () => {
      const files = Array.from(
        { length: ATTACHMENT_COLLAPSE_THRESHOLD },
        (_, i) => makeFile(`f${i}`),
      );
      render(
        <AttachmentGroup
          attachments={files}
          styles={{ listClassName: 'grid-cols-3' }}
        />,
      );

      const list = screen.getByRole('list');
      expect(list.className).toContain('grid-cols-3');
      expect(list.className).not.toContain('repeat(5,100px)');
    });
  });
});
