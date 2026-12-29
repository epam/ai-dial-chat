import { AttachmentType, RequestStatus } from '@epam/ai-dial-chat-shared';
import { SKELETON_DELAY_MS } from '@epam/ai-dial-ui-kit';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SendOnEnter, type InputAttachmentLabels } from '../../../models/Input';
import { EditMessageInput } from '../EditMessageInput';

describe('EditMessageInput — external pendingDropFiles', () => {
  beforeEach(() => {
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn().mockReturnValue('blob:mock'),
      revokeObjectURL: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('adds attachment card when pendingDropFiles prop is provided', async () => {
    const file = new File(['content'], 'report.pdf', {
      type: 'application/pdf',
    });
    render(
      <EditMessageInput
        onCancel={vi.fn()}
        onSave={vi.fn()}
        pendingDropFiles={[file]}
        onDropFilesConsumed={vi.fn()}
      />,
    );
    expect(await screen.findByText('report')).toBeTruthy();
  });

  it('calls onDropFilesConsumed after consuming external files', async () => {
    const onConsumed = vi.fn();
    const file = new File(['content'], 'report.pdf', {
      type: 'application/pdf',
    });
    render(
      <EditMessageInput
        onCancel={vi.fn()}
        onSave={vi.fn()}
        pendingDropFiles={[file]}
        onDropFilesConsumed={onConsumed}
      />,
    );
    await waitFor(() => expect(onConsumed).toHaveBeenCalledOnce());
  });

  it('does not call onDropFilesConsumed when pendingDropFiles is empty', () => {
    const onConsumed = vi.fn();
    render(
      <EditMessageInput
        onCancel={vi.fn()}
        onSave={vi.fn()}
        pendingDropFiles={[]}
        onDropFilesConsumed={onConsumed}
      />,
    );
    expect(onConsumed).not.toHaveBeenCalled();
  });
});

describe('EditMessageInput — DIAL file system menu item', () => {
  it('does not render the "DIAL file system" item when onDialFileSystemClick is absent', async () => {
    render(<EditMessageInput onCancel={vi.fn()} onSave={vi.fn()} />);
    fireEvent.click(screen.getByLabelText('Add'));
    expect(await screen.findByText('Attach file')).toBeTruthy();
    expect(screen.queryByText('DIAL file system')).toBeNull();
  });

  it('renders the "DIAL file system" item when onDialFileSystemClick is provided', async () => {
    render(
      <EditMessageInput
        onCancel={vi.fn()}
        onSave={vi.fn()}
        onDialFileSystemClick={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByLabelText('Add'));
    expect(await screen.findByText('DIAL file system')).toBeTruthy();
  });

  it('calls onDialFileSystemClick when the item is clicked', async () => {
    const handleClick = vi.fn();
    render(
      <EditMessageInput
        onCancel={vi.fn()}
        onSave={vi.fn()}
        onDialFileSystemClick={handleClick}
      />,
    );
    fireEvent.click(screen.getByLabelText('Add'));
    fireEvent.click(await screen.findByText('DIAL file system'));
    expect(handleClick).toHaveBeenCalledOnce();
  });
});

describe('EditMessageInput — message length cap', () => {
  const MAX = 10;

  /*
   * The cap used to be checked only when attachments were disabled, so an
   * oversized edit was submitted silently on attachment-enabled models.
   */
  it('blocks Save & Submit at the cap when attachments are enabled', () => {
    const onSave = vi.fn();
    const onMessageTooLong = vi.fn();
    render(
      <EditMessageInput
        onCancel={vi.fn()}
        onSave={onSave}
        isAttachmentsEnabled
        maxMessageLength={MAX}
        message={'x'.repeat(MAX)}
        onMessageTooLong={onMessageTooLong}
      />,
    );

    fireEvent.click(screen.getByText('Save & Submit'));

    expect(onMessageTooLong).toHaveBeenCalledWith(MAX, MAX);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('submits below the cap', () => {
    const onSave = vi.fn();
    const onMessageTooLong = vi.fn();
    render(
      <EditMessageInput
        onCancel={vi.fn()}
        onSave={onSave}
        isAttachmentsEnabled
        maxMessageLength={MAX}
        message={'x'.repeat(MAX - 1)}
        onMessageTooLong={onMessageTooLong}
      />,
    );

    fireEvent.click(screen.getByText('Save & Submit'));

    expect(onMessageTooLong).not.toHaveBeenCalled();
    expect(onSave).toHaveBeenCalled();
  });
});

describe('EditMessageInput — skill mentions', () => {
  it('renders a seeded activeMentions range as a highlighted run', () => {
    render(
      <EditMessageInput
        onCancel={vi.fn()}
        onSave={vi.fn()}
        message="hello /report world"
        activeMentions={[{ start: 6, length: 7 }]}
      />,
    );

    /*
     * The textarea is aria-hidden while a mention is active — the mirror's
     * un-hidden ChatSkill chip carries the accessible name instead — so the
     * role query must opt into hidden elements here.
     */
    const textarea = screen.getByRole('textbox', {
      hidden: true,
    }) as HTMLTextAreaElement;
    expect(textarea.value).toBe('hello /report world');
    expect(screen.getByText('/report')).toBeTruthy();
  });

  it('forwards commandMenu so the slash palette opens inside the edit textarea', async () => {
    render(
      <EditMessageInput
        onCancel={vi.fn()}
        onSave={vi.fn()}
        commandMenu={{
          triggerPrefix: '/',
          renderMenu: () => <div>Skills palette</div>,
        }}
      />,
    );

    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, { target: { value: '/' } });

    expect(await screen.findByText('Skills palette')).toBeTruthy();
  });

  it('forwards menuOverlays to the external add button, even when hideAttachFile is set', async () => {
    render(
      <EditMessageInput
        onCancel={vi.fn()}
        onSave={vi.fn()}
        hideAttachFile
        menuOverlays={[
          {
            key: 'skills',
            title: 'Skills',
            icon: null,
            renderOverlay: () => <div>Skills overlay</div>,
          },
        ]}
      />,
    );

    expect(screen.getByLabelText('Add')).toBeTruthy();
    expect(screen.queryByText('Attach file')).toBeNull();

    fireEvent.click(screen.getByLabelText('Add'));
    fireEvent.click(await screen.findByText('Skills'));

    expect(await screen.findByText('Skills overlay')).toBeTruthy();
  });

  it('renders no add button at all when both hideAttachFile and menuOverlays are absent-equivalent', () => {
    render(
      <EditMessageInput onCancel={vi.fn()} onSave={vi.fn()} hideAttachFile />,
    );

    expect(screen.queryByLabelText('Add')).toBeNull();
  });
});

describe('EditMessageInput — pasted attachment label', () => {
  beforeEach(() => {
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn().mockReturnValue('blob:mock'),
      revokeObjectURL: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('forwards expandLabel to the pasted card it creates', () => {
    render(
      <EditMessageInput
        onCancel={vi.fn()}
        onSave={vi.fn()}
        pasteTextThreshold={5}
        expandLabel="Развернуть текст"
      />,
    );

    fireEvent.paste(screen.getByRole('textbox'), {
      clipboardData: {
        items: [] as unknown as DataTransferItemList,
        getData: () => 'This is long enough to become a pasted attachment',
      },
    });

    expect(
      screen.getByRole('button', { name: 'Развернуть текст' }),
    ).toBeTruthy();
  });
});

describe('EditMessageInput — attachment click label', () => {
  it('forwards clickLabel to a kept attachment tile opened via onAttachmentClick', () => {
    render(
      <EditMessageInput
        onCancel={vi.fn()}
        onSave={vi.fn()}
        initialAttachments={[
          {
            id: 'report',
            name: 'report.pdf',
            contentType: 'application/pdf',
            type: AttachmentType.File,
            status: RequestStatus.Idle,
            url: 'files/report.pdf',
          },
        ]}
        onAttachmentClick={vi.fn()}
        clickLabel="Открыть в холсте"
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Открыть в холсте' }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Download attachment' }),
    ).toBeNull();
  });
});

describe('EditMessageInput — image preview loading label', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('forwards imageLoadingLabel to a kept image tile whose preview is still loading', () => {
    vi.useFakeTimers();
    render(
      <EditMessageInput
        onCancel={vi.fn()}
        onSave={vi.fn()}
        initialAttachments={[
          {
            id: 'photo',
            name: 'photo.png',
            contentType: 'image/png',
            type: AttachmentType.Image,
            status: RequestStatus.Idle,
            url: 'files/photo.png',
          },
        ]}
        imageLoadingLabel="Изображение загружается"
      />,
    );

    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });

    expect(
      screen
        .getAllByRole('status')
        .map((region) => region.textContent)
        .includes('Изображение загружается'),
    ).toBe(true);
  });
});

describe('EditMessageInput — markdown source', () => {
  it('pre-fills the textarea with the raw markdown source of the message', () => {
    const source = '```ts\nconst x = 1;\n```\n\n**bold**';
    render(
      <EditMessageInput onCancel={vi.fn()} onSave={vi.fn()} message={source} />,
    );

    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(
      source,
    );
  });
});

describe('EditMessageInput — send shortcut', () => {
  it('submits on bare Enter by default', () => {
    const onSave = vi.fn();
    render(
      <EditMessageInput message="hello" onCancel={vi.fn()} onSave={onSave} />,
    );

    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });

    expect(onSave).toHaveBeenCalledWith('hello', [], []);
  });

  it('does not submit on bare Enter when sendOnEnter is MetaEnter', () => {
    const onSave = vi.fn();
    render(
      <EditMessageInput
        message="hello"
        sendOnEnter={SendOnEnter.MetaEnter}
        onCancel={vi.fn()}
        onSave={onSave}
      />,
    );

    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });

    expect(onSave).not.toHaveBeenCalled();
  });

  it('submits on Ctrl/⌘+Enter when sendOnEnter is MetaEnter', () => {
    const onSave = vi.fn();
    render(
      <EditMessageInput
        message="hello"
        sendOnEnter={SendOnEnter.MetaEnter}
        onCancel={vi.fn()}
        onSave={onSave}
      />,
    );

    fireEvent.keyDown(screen.getByRole('textbox'), {
      key: 'Enter',
      ctrlKey: true,
    });

    expect(onSave).toHaveBeenCalledWith('hello', [], []);
  });
});

describe('EditMessageInput — attachmentLabels', () => {
  const REPORT = {
    id: 'report',
    name: 'report.pdf',
    contentType: 'application/pdf',
    type: AttachmentType.File,
    status: RequestStatus.Idle,
    url: 'files/report.pdf',
  };

  it('forwards attachmentLabels to the attachment tray', () => {
    render(
      <EditMessageInput
        onCancel={vi.fn()}
        onSave={vi.fn()}
        initialAttachments={[REPORT]}
        attachmentLabels={{ ariaLabel: 'Fichiers joints' }}
      />,
    );

    expect(screen.getByRole('list', { name: 'Fichiers joints' })).toBeTruthy();
  });

  it('keeps clickLabel when attachmentLabels carries an undefined clickLabel', () => {
    // @ts-expect-error clickLabel has its own prop, so attachmentLabels cannot set it
    const labels: InputAttachmentLabels = { clickLabel: undefined };
    render(
      <EditMessageInput
        onCancel={vi.fn()}
        onSave={vi.fn()}
        initialAttachments={[REPORT]}
        onAttachmentClick={vi.fn()}
        clickLabel="Открыть в холсте"
        attachmentLabels={labels}
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Открыть в холсте' }),
    ).toBeTruthy();
  });
});

describe('EditMessageInput — refreshed initialAttachments', () => {
  const remote = {
    id: 'files/b/pic.png',
    name: 'pic.png',
    contentType: 'image/png',
    type: AttachmentType.Image,
    status: RequestStatus.Idle,
    url: 'files/b/pic.png',
  };
  const other = { ...remote, id: 'files/b/other.png', name: 'other.png' };

  it('swaps a kept preview for a blocked tile without resetting removals or draft', () => {
    const onSave = vi.fn();
    const { rerender } = render(
      <EditMessageInput
        message="draft"
        onCancel={vi.fn()}
        onSave={onSave}
        initialAttachments={[remote, other]}
      />,
    );
    fireEvent.click(screen.getAllByRole('button', { name: /remove/i })[1]);

    rerender(
      <EditMessageInput
        message="draft"
        onCancel={vi.fn()}
        onSave={onSave}
        initialAttachments={[
          { ...remote, previewUrl: undefined, isPreviewBlocked: true },
          other,
        ]}
      />,
    );

    expect(screen.getByText('External image blocked')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(onSave).toHaveBeenCalledWith(
      'draft',
      [expect.objectContaining({ id: remote.id, isPreviewBlocked: true })],
      [],
    );
  });

  it('removes a blocked tile through its own remove button', () => {
    const onSave = vi.fn();
    render(
      <EditMessageInput
        message="keep"
        onCancel={vi.fn()}
        onSave={onSave}
        initialAttachments={[{ ...remote, isPreviewBlocked: true }]}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /remove/i }));
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    expect(onSave).toHaveBeenCalledWith('keep', [], []);
  });
});
