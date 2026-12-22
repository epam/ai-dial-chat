/*
 * The public class cases guard this package's `dial-*` class contract — see
 * the "Public class names" section of openspec/lib-styling-guide.md.
 *
 * A styling hook sits on an unlabeled wrapper with no accessible role or text
 * of its own, so asserting one is inherently a DOM-level check and Testing
 * Library has no semantic equivalent of "is this class on that element's
 * ancestor". Every test still locates a real element by role, label or text
 * first and only then walks to the container under test, so a class landing on
 * the wrong node fails rather than passes. Hence the rule exemption around
 * those blocks only; the behavioural cases query by role and text.
 */
import type { DisplayAttachment } from '@epam/ai-dial-chat-shared';
import { AttachmentType, RequestStatus } from '@epam/ai-dial-chat-shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ATTACHMENT_INPUT_CLASS } from '../../../constants/public-class-names';
import { AttachmentTray } from '../AttachmentTray';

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

const makeImage = (id: string): DisplayAttachment => ({
  id,
  name: `${id}.png`,
  contentType: 'image/png',
  type: AttachmentType.Image,
  status: RequestStatus.Idle,
  previewUrl: 'blob:preview',
});

/*
 * The public classes are host styling hooks, so a test must never find an
 * element *by* the class — that would still pass with the class on the wrong
 * node. Locate by role or label first, then walk up to the container under
 * test and assert the hook is on it.
 */
const closestWithClass = (from: Element, className: string): Element | null =>
  /* eslint-disable-next-line testing-library/no-node-access -- see the file header */
  from.closest(`.${className}`);

describe('AttachmentTray', () => {
  it('returns null when attachments list is empty', () => {
    render(<AttachmentTray attachments={[]} onRemove={vi.fn()} />);
    expect(document.body.textContent).toBe('');
  });

  it('renders a card for each attachment', () => {
    const attachments = [
      makeFile('1', { name: 'a.pdf' }),
      makeFile('2', { name: 'b.pdf' }),
    ];
    render(<AttachmentTray attachments={attachments} onRemove={vi.fn()} />);
    expect(screen.getByText('a')).toBeTruthy();
    expect(screen.getByText('b')).toBeTruthy();
  });

  it('renders cards as read-only when no remove handler is provided', () => {
    render(<AttachmentTray attachments={[makeFile('1', { name: 'a.pdf' })]} />);
    expect(screen.queryByLabelText('Remove attachment')).toBeNull();
  });

  it('cards receive onClick and clickLabel when onAttachmentClick is provided', () => {
    const onAttachmentClick = vi.fn();
    render(
      <AttachmentTray
        attachments={[makeFile('1', { name: 'a.pdf' })]}
        onAttachmentClick={onAttachmentClick}
        labels={{ clickLabel: 'Download file' }}
      />,
    );
    expect(screen.getByLabelText('Download file')).toBeTruthy();
  });

  it('renders inert cards when no click or expand handler is provided', () => {
    render(<AttachmentTray attachments={[makeFile('1', { name: 'a.pdf' })]} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('forwards expandLabel to expandable pasted cards', () => {
    render(
      <AttachmentTray
        attachments={[
          {
            ...makeFile('p', { name: 'Pasted text' }),
            type: AttachmentType.Pasted,
          },
        ]}
        onExpand={vi.fn()}
        labels={{ expandLabel: 'Show pasted text' }}
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Show pasted text' }),
    ).toBeTruthy();
  });

  it('forwards the type and error texts to every card', () => {
    render(
      <AttachmentTray
        attachments={[
          { ...makeFile('p'), type: AttachmentType.Prompt },
          makeFile('bad', { status: RequestStatus.Error }),
        ]}
        onRemove={vi.fn()}
        labels={{
          removeLabel: 'Remove',
          promptLabel: 'Invite',
          genericErrorLabel: 'Échec du téléversement',
        }}
      />,
    );

    expect(screen.getByText('Invite')).toBeTruthy();
    const [, failedRemove] = screen.getAllByRole('button', { name: 'Remove' });
    const descriptionId = failedRemove.getAttribute('aria-describedby');
    expect(
      screen.queryByText((_, element) => element?.id === descriptionId)
        ?.textContent,
    ).toBe('Échec du téléversement');
  });

  it('forwards openInNewTabLabel to link cards', () => {
    render(
      <AttachmentTray
        attachments={[
          {
            ...makeFile('l', { name: 'https://example.com' }),
            type: AttachmentType.Link,
            url: 'https://example.com',
          },
        ]}
        labels={{ openInNewTabLabel: 'Ouvrir dans un nouvel onglet' }}
      />,
    );

    expect(screen.getByLabelText('Ouvrir dans un nouvel onglet')).toBeTruthy();
  });

  it('disappears when last card is removed (empty list passed)', () => {
    const { rerender } = render(
      <AttachmentTray
        attachments={[makeFile('1', { name: 'file.pdf' })]}
        onRemove={vi.fn()}
      />,
    );
    expect(screen.getByText('file')).toBeTruthy();
    rerender(<AttachmentTray attachments={[]} onRemove={vi.fn()} />);
    expect(screen.queryByText('file')).toBeNull();
    expect(document.body.textContent).toBe('');
  });

  /* eslint-disable testing-library/no-container, testing-library/no-node-access -- class hooks sit on role-less wrappers, see the file header */
  describe('public class names', () => {
    it('marks the tray root and one item per attachment', () => {
      const { container } = render(
        <AttachmentTray
          attachments={[makeFile('a'), makeFile('b'), makeFile('c')]}
          onRemove={vi.fn()}
        />,
      );

      expect(
        screen.getByRole('list', { name: 'Attached files' }).classList,
      ).toContain(ATTACHMENT_INPUT_CLASS.tray);
      expect(
        container.querySelectorAll(`.${ATTACHMENT_INPUT_CLASS.trayItem}`),
      ).toHaveLength(3);
    });

    it('keeps the tray addressable when the host localises its label', () => {
      render(
        <AttachmentTray
          attachments={[makeFile('a')]}
          labels={{ ariaLabel: 'Вложения' }}
          onRemove={vi.fn()}
        />,
      );

      expect(
        screen.getByRole('list', { name: 'Вложения' }).classList,
      ).toContain(ATTACHMENT_INPUT_CLASS.tray);
    });

    it('emits nothing at all for an empty list', () => {
      const { container } = render(
        <AttachmentTray attachments={[]} onRemove={vi.fn()} />,
      );

      expect(container.innerHTML).toBe('');
    });

    it('marks both the file tile and the image tile', () => {
      const { container } = render(
        <AttachmentTray
          attachments={[makeFile('doc'), makeImage('pic')]}
          onRemove={vi.fn()}
        />,
      );

      expect(
        container.querySelectorAll(`.${ATTACHMENT_INPUT_CLASS.tile}`),
      ).toHaveLength(2);
    });

    it('marks the tile name and type row', () => {
      render(<AttachmentTray attachments={[makeFile('doc')]} />);

      const tile = closestWithClass(
        screen.getByText('doc'),
        ATTACHMENT_INPUT_CLASS.tile,
      );

      expect(tile).toBeTruthy();
      expect(
        tile!.querySelector(`.${ATTACHMENT_INPUT_CLASS.tileName}`),
      ).toBeTruthy();
      expect(
        tile!.querySelector(`.${ATTACHMENT_INPUT_CLASS.tileType}`),
      ).toBeTruthy();
    });

    it('keeps the tile marked while the upload is in progress', () => {
      render(
        <AttachmentTray
          attachments={[makeFile('doc', { status: RequestStatus.Loading })]}
        />,
      );

      expect(
        closestWithClass(
          screen.getByRole('progressbar', { name: 'Uploading' }),
          ATTACHMENT_INPUT_CLASS.tile,
        ),
      ).toBeTruthy();
    });

    it('emits the same classes under rtl as under ltr', () => {
      const readTileClasses = (): string[] =>
        Array.from(
          closestWithClass(
            screen.getByText('doc'),
            ATTACHMENT_INPUT_CLASS.tile,
          )!.classList,
        ).filter((name) => name.startsWith('dial-ai-'));

      const view = render(<AttachmentTray attachments={[makeFile('doc')]} />);
      const ltrClasses = readTileClasses();
      view.unmount();

      document.documentElement.dir = 'rtl';
      try {
        render(<AttachmentTray attachments={[makeFile('doc')]} />);
        expect(readTileClasses()).toEqual(ltrClasses);
      } finally {
        document.documentElement.dir = 'ltr';
      }
    });
  });

  describe('card style forwarding', () => {
    it('forwards styles.card.className onto every tile', () => {
      const { container } = render(
        <AttachmentTray
          attachments={[makeFile('a'), makeFile('b')]}
          styles={{ card: { className: 'host-tile' } }}
        />,
      );

      expect(container.querySelectorAll('.host-tile')).toHaveLength(2);
    });

    it('forwards styles.card.typography onto the tile type row', () => {
      render(
        <AttachmentTray
          attachments={[makeFile('doc')]}
          styles={{ card: { typography: { metaClassName: 'dial-tiny-text' } } }}
        />,
      );

      const tile = closestWithClass(
        screen.getByText('doc'),
        ATTACHMENT_INPUT_CLASS.tile,
      );

      expect(
        tile!.querySelector(
          `.${ATTACHMENT_INPUT_CLASS.tileType} .dial-tiny-text`,
        ),
      ).toBeTruthy();
    });

    it('leaves the card on its own defaults when styles.card is absent', () => {
      render(
        <AttachmentTray
          attachments={[makeFile('doc')]}
          styles={{ className: 'gap-4' }}
        />,
      );

      const tile = closestWithClass(
        screen.getByText('doc'),
        ATTACHMENT_INPUT_CLASS.tile,
      );

      expect(
        tile!.querySelector(
          `.${ATTACHMENT_INPUT_CLASS.tileType} .dial-tiny-text`,
        ),
      ).toBeTruthy();
    });
  });
  /* eslint-enable testing-library/no-container, testing-library/no-node-access */
});
