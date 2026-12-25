import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
  SKELETON_REVEAL_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSkeletonRevealClassName } from '../../../../../../../tools/testing/skeleton.mjs';
import type {
  CatalogContentFilePreview,
  CatalogContentTreeNode,
} from '../../../../models/item-details-data';
import {
  CatalogContentNodeType,
  CatalogContentPreviewType,
} from '../../../../types/catalog-content-type';
import { ContentTab, type ContentTabProps } from '../Content';
import styles from '../Content.module.scss';

vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-ui-kit')>()),
  InlineSelectTrigger: ({
    id,
    label,
    onClick,
  }: {
    id?: string;
    label: string;
    onClick?: () => void;
  }) => (
    <button id={id} onClick={onClick}>
      {label}
    </button>
  ),
  Dropdown: ({
    children,
    open,
    renderOverlay,
  }: {
    children: ReactNode;
    open?: boolean;
    renderOverlay?: () => ReactNode;
  }) => (
    <div>
      {children}
      {open && renderOverlay?.()}
    </div>
  ),
}));
vi.mock('@tabler/icons-react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tabler/icons-react')>()),
  IconChevronDown: () => <svg />,
  IconFolder: () => <svg />,
}));

/** Wraps `ContentTab` with local state so the fully-controlled selector props behave interactively in tests. */
const ControlledContentTab = (props: ContentTabProps) => {
  const [isFileSelectorOpen, setIsFileSelectorOpen] = useState(
    props.isFileSelectorOpen ?? false,
  );
  const [expandedFolderIds, setExpandedFolderIds] = useState<Set<string>>(
    new Set(props.expandedFolderIds ?? []),
  );

  return (
    <ContentTab
      {...props}
      isFileSelectorOpen={isFileSelectorOpen}
      onFileSelectorOpenChange={setIsFileSelectorOpen}
      expandedFolderIds={expandedFolderIds}
      onToggleFolder={(folderId) =>
        setExpandedFolderIds((prev) => {
          const next = new Set(prev);
          if (next.has(folderId)) {
            next.delete(folderId);
          } else {
            next.add(folderId);
          }
          return next;
        })
      }
    />
  );
};

describe('ContentTab', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders the body as markdown', () => {
    render(
      <ContentTab content={'## Instructions\n\n- first step\n- second step'} />,
    );

    expect(screen.getByRole('heading', { name: 'Instructions' })).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('keeps markdown blocks within the direct-child spacing selector', () => {
    render(
      <ContentTab
        content={'## Instructions\n\nFirst paragraph.\n\nSecond paragraph.'}
      />,
    );
    const selector = `.${styles.body} > div > * + *`;

    /* The margin belongs to this structural CSS selector, not to the markdown blocks themselves. */
    expect(screen.getByText('First paragraph.').matches(selector)).toBe(true);
    expect(screen.getByText('Second paragraph.').matches(selector)).toBe(true);
  });

  it('renders the description above the body when present', () => {
    render(
      <ContentTab content="Summarize:" description="Writes a short summary." />,
    );

    expect(screen.getByText('Writes a short summary.')).toBeTruthy();
  });

  it('separates the description from the body with a divider', () => {
    const { container } = render(
      <ContentTab content="Summarize:" description="Writes a short summary." />,
    );

    /*
     * The divider is a bare styled div with no role/text; only a CSS-class
     * check can detect it.
     */
    // eslint-disable-next-line testing-library/no-node-access, testing-library/no-container
    expect(container.querySelector('[class*="divider"]')).toBeTruthy();
  });

  it('omits the description block when it is empty', () => {
    const { container } = render(<ContentTab content="Summarize:" />);

    /*
     * Counting bare <p> elements and checking for the divider class are
     * CSS-level checks with no semantic query available.
     */
    // eslint-disable-next-line testing-library/no-node-access, testing-library/no-container
    expect(container.querySelectorAll('p')).toHaveLength(1);
    // eslint-disable-next-line testing-library/no-node-access, testing-library/no-container
    expect(container.querySelector('[class*="divider"]')).toBeNull();
  });

  it('highlights a {{placeholder}} apart from the surrounding prose', () => {
    render(<ContentTab content="Reply to {{original_email}} politely." />);

    const variable = screen.getByText('{{original_email}}');
    expect(variable.tagName).toBe('SPAN');
    expect(variable.className).toContain('cat-prompt-variable');
  });

  it('leaves a placeholder inside a code fence unhighlighted', () => {
    render(<ContentTab content={'```\n{{original_email}}\n```'} />);

    expect(
      screen.queryByText(
        (_, element) =>
          element?.className?.includes?.('cat-prompt-variable') ?? false,
      ),
    ).toBeNull();
  });

  it('scrolls the description and body together instead of confining scrolling to the body', () => {
    render(
      <ContentTab
        content="a very long prompt body"
        description="a very long description"
      />,
    );

    /* Scroll ownership is a CSS layout contract; jsdom cannot measure overflow. */
    /* eslint-disable testing-library/no-node-access */
    const scrollArea = screen
      .getByText('a very long description')
      .closest('.overflow-y-auto');
    expect(scrollArea).toBeTruthy();
    const body = screen.getByText('a very long prompt body');
    expect(body.closest('.overflow-y-auto')).toBe(scrollArea);
    expect(body.closest('.overflow-auto')).toBeNull();
    /* eslint-enable testing-library/no-node-access */
  });

  it('renders no copy control', () => {
    render(<ContentTab content="Summarize:" />);

    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('ContentTab — file selector', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const file = (id: string, name = id): CatalogContentTreeNode => ({
    type: CatalogContentNodeType.File,
    id,
    name,
  });
  const folder = (
    id: string,
    items: CatalogContentTreeNode[],
    name = id,
  ): CatalogContentTreeNode => ({
    type: CatalogContentNodeType.Folder,
    id,
    name,
    items,
  });

  const flatFiles: CatalogContentTreeNode[] = [
    file('SKILL.md'),
    file('analyzer.md'),
  ];
  const nestedFiles: CatalogContentTreeNode[] = [
    file('SKILL.md'),
    folder('scripts', [file('scripts/run.py', 'run.py')]),
  ];

  it('places the file selector after the description and before the file content', () => {
    render(
      <ContentTab
        content="File content"
        description="Skill description"
        files={flatFiles}
        selectedFileId="SKILL.md"
      />,
    );

    const selector = screen.getByRole('button', { name: 'SKILL.md' });
    expect(
      screen.getByText('Skill description').compareDocumentPosition(selector) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      selector.compareDocumentPosition(screen.getByText('File content')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('keeps the file selector sticky at the top of the shared scroll area', () => {
    render(
      <ContentTab content="Body" files={flatFiles} selectedFileId="SKILL.md" />,
    );

    /* Sticky positioning has no semantic query or layout engine in jsdom. */
    /* eslint-disable testing-library/no-node-access */
    const stickyRow = screen
      .getByRole('button', { name: 'SKILL.md' })
      .closest('.sticky');
    expect(stickyRow).toBeTruthy();
    expect(stickyRow?.className).toContain('top-0');
    expect(stickyRow?.closest('.overflow-y-auto')).toBeTruthy();
    /* eslint-enable testing-library/no-node-access */
  });

  it('renders no selector when the item carries no files', () => {
    render(<ContentTab content="Body" />);

    expect(screen.queryByRole('button')).toBeNull();
  });

  /* One file, at any depth, is the body itself — a selector with a single option is noise. */
  it('renders no selector for exactly one file nested inside two folders', () => {
    render(
      <ContentTab
        content="Body"
        files={[folder('a', [folder('b', [file('a/b/only.md', 'only.md')])])]}
        selectedFileId="a/b/only.md"
      />,
    );

    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText('1 files')).toBeNull();
  });

  it('renders the selector and the file count, counting files only, not folders', () => {
    render(
      <ContentTab
        content="Body"
        files={nestedFiles}
        selectedFileId="SKILL.md"
      />,
    );

    expect(screen.getByRole('button')).toBeTruthy();
    expect(screen.getByText('2 files')).toBeTruthy();
  });

  it('names the preview region after the selected file, via the trigger', () => {
    render(
      <ContentTab
        content="Body"
        files={nestedFiles}
        selectedFileId="scripts/run.py"
      />,
    );

    const region = screen.getByRole('region', { name: 'run.py' });
    expect(region.getAttribute('aria-labelledby')).toBe(
      screen.getByRole('button').id,
    );
    expect(region.textContent).toContain('Body');
  });

  it('exposes no unnamed region when there is no file choice', () => {
    render(<ContentTab content="Body" />);

    expect(screen.queryByRole('region')).toBeNull();
  });

  it('shows the open file basename on the trigger', () => {
    render(
      <ContentTab
        content="Body"
        files={nestedFiles}
        selectedFileId="scripts/run.py"
      />,
    );

    expect(screen.getByRole('button').textContent).toContain('run.py');
  });

  it('shows and selects a nested base file whose opaque id is a prefixed path', async () => {
    const manifestId = 'hello-with-file/files/SKILL.md';
    const files = [
      folder('hello-with-file', [
        folder('hello-with-file/files', [
          file(manifestId, 'SKILL.md'),
          file('hello-with-file/files/notes.md', 'notes.md'),
        ]),
      ]),
    ];
    render(
      <ControlledContentTab
        content="Instructions"
        files={files}
        selectedFileId={manifestId}
        expandedFolderIds={
          new Set(['hello-with-file', 'hello-with-file/files'])
        }
      />,
    );

    expect(screen.getByRole('button').textContent).toContain('SKILL.md');

    await userEvent.click(screen.getByRole('button'));

    expect(
      screen
        .getByRole('treeitem', { name: 'SKILL.md' })
        .getAttribute('aria-selected'),
    ).toBe('true');
  });

  it('uses the supplied file-count label', () => {
    render(
      <ContentTab
        content="Body"
        files={flatFiles}
        selectedFileId="SKILL.md"
        fileCountLabel={(count) => `${count} файла`}
      />,
    );

    expect(screen.getByText('2 файла')).toBeTruthy();
  });

  it('opening the selector reveals a collapsed folder without its children', async () => {
    render(
      <ControlledContentTab
        content="Body"
        files={nestedFiles}
        selectedFileId="SKILL.md"
      />,
    );

    await userEvent.click(screen.getByRole('button'));

    expect(screen.getByText('scripts')).toBeTruthy();
    expect(screen.queryByText('run.py')).toBeNull();
  });

  it('expanding a folder reveals its children', async () => {
    render(
      <ControlledContentTab
        content="Body"
        files={nestedFiles}
        selectedFileId="SKILL.md"
      />,
    );

    await userEvent.click(screen.getByRole('button'));
    await userEvent.click(screen.getByText('scripts'));

    expect(screen.getByText('run.py')).toBeTruthy();
  });

  it('still renders an empty folder, expandable but revealing no children', async () => {
    render(
      <ControlledContentTab
        content="Body"
        files={[file('SKILL.md'), folder('empty', []), file('other.md')]}
        selectedFileId="SKILL.md"
      />,
    );

    await userEvent.click(screen.getByRole('button'));
    expect(screen.getByText('empty')).toBeTruthy();

    await userEvent.click(screen.getByText('empty'));
    expect(screen.getByText('empty')).toBeTruthy();
  });

  it('calls onSelectFile with a nested file id unchanged', async () => {
    const onSelectFile = vi.fn();
    render(
      <ControlledContentTab
        content="Body"
        files={nestedFiles}
        selectedFileId="SKILL.md"
        onSelectFile={onSelectFile}
      />,
    );

    await userEvent.click(screen.getByRole('button'));
    await userEvent.click(screen.getByText('scripts'));
    await userEvent.click(screen.getByText('run.py'));

    expect(onSelectFile).toHaveBeenCalledWith('scripts/run.py');
  });

  it('closes the selector once a file is picked', async () => {
    render(
      <ControlledContentTab
        content="Body"
        files={flatFiles}
        selectedFileId="SKILL.md"
      />,
    );

    await userEvent.click(screen.getByRole('button'));
    await userEvent.click(screen.getByText('analyzer.md'));

    expect(screen.queryByText('analyzer.md')).toBeNull();
  });

  it('announces a loading file through a status region once the skeleton is drawn', () => {
    vi.useFakeTimers();
    render(
      <ContentTab
        content=""
        files={flatFiles}
        selectedFileId="analyzer.md"
        isFileLoading
        fileLoadingLabel="Loading file"
      />,
    );
    expect(screen.queryByText('Loading file')).toBeNull();

    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });

    /*
     * Queried by its text rather than by the bare status role: the shimmer
     * adds a status region of its own, so the role alone is not unique here.
     */
    const status = screen.getByText('Loading file');
    expect(status.getAttribute('role')).toBe('status');
  });

  it('keeps the loading status region mounted and fills it when a file starts loading', () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <ContentTab
        content=""
        files={flatFiles}
        selectedFileId="analyzer.md"
        fileLoadingLabel="Loading file"
      />,
    );
    /* The loading region precedes the preview, which may carry live regions of its own. */
    const status = screen.getAllByRole('status')[0];
    expect(status.textContent).toBe('');

    rerender(
      <ContentTab
        content=""
        files={flatFiles}
        selectedFileId="analyzer.md"
        isFileLoading
        fileLoadingLabel="Loading file"
      />,
    );

    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });

    expect(screen.getAllByRole('status')[0]).toBe(status);
    expect(status.textContent).toBe('Loading file');
  });

  it('announces nothing once the file has loaded', () => {
    render(
      <ContentTab
        content="Body"
        files={flatFiles}
        selectedFileId="analyzer.md"
        fileLoadingLabel="Loading file"
      />,
    );

    expect(screen.queryByText('Loading file')).toBeNull();
  });

  it('renders a host-supplied file tree in place of the built-in one', async () => {
    const renderFileTree = vi.fn(() => <div>host tree</div>);
    render(
      <ControlledContentTab
        content="Body"
        files={nestedFiles}
        selectedFileId="SKILL.md"
        expandedFolderIds={new Set(['scripts'])}
        fileSelectorAriaLabel="Pick a file"
        renderFileTree={renderFileTree}
      />,
    );

    await userEvent.click(screen.getByRole('button'));

    expect(screen.getByText('host tree')).toBeTruthy();
    expect(screen.queryByRole('tree')).toBeNull();
    expect(renderFileTree).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodes: nestedFiles,
        selectedFileId: 'SKILL.md',
        expandedFolderIds: new Set(['scripts']),
        ariaLabel: 'Pick a file',
        rowNameClassName: 'dial-small-text',
      }),
    );
  });

  it('closes the selector when a host-supplied tree picks a file or closes', async () => {
    const onSelectFile = vi.fn();
    render(
      <ControlledContentTab
        content="Body"
        files={flatFiles}
        selectedFileId="SKILL.md"
        onSelectFile={onSelectFile}
        renderFileTree={({ onSelectFile: pick, onClose }) => (
          <div>
            <button onClick={() => pick('analyzer.md')}>pick</button>
            <button onClick={onClose}>dismiss</button>
          </div>
        )}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'SKILL.md' }));
    await userEvent.click(screen.getByRole('button', { name: 'pick' }));
    expect(onSelectFile).toHaveBeenCalledWith('analyzer.md');
    expect(screen.queryByRole('button', { name: 'pick' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'SKILL.md' }));
    await userEvent.click(screen.getByRole('button', { name: 'dismiss' }));
    expect(onSelectFile).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'dismiss' })).toBeNull();
  });
});

describe('ContentTab — file preview', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders a host-owned preview surface ahead of the built-in preview types', () => {
    const preview: CatalogContentFilePreview = {
      type: CatalogContentPreviewType.Text,
      text: 'built-in preview',
    };
    render(
      <ContentTab
        content="Base"
        filePreview={preview}
        filePreviewContent={<div>Attachment canvas preview</div>}
      />,
    );

    expect(screen.getByText('Attachment canvas preview')).toBeTruthy();
    expect(screen.queryByText('built-in preview')).toBeNull();
  });

  it('stretches a full-height host viewer wrapper across the sized preview slot', () => {
    render(
      <ContentTab
        content="Base"
        filePreviewContent={
          <div
            role="region"
            aria-label="Host file preview"
            className="h-full"
          />
        }
      />,
    );
    const preview = screen.getByRole('region', { name: 'Host file preview' });
    /* Layout classes on unlabeled wrappers: jsdom does no layout, so the sizing basis is asserted from them. */
    // eslint-disable-next-line testing-library/no-node-access
    const wrapper = preview.parentElement;
    // eslint-disable-next-line testing-library/no-node-access
    const slot = wrapper?.parentElement;

    /* A percentage-height viewer needs a definite parent: the grid slot's one row fills its minimum height and stretches the wrapper. */
    expect(slot?.className).toContain('min-h-full');
    expect(slot?.className).toContain('grid');
    expect(wrapper?.className).not.toContain('min-h-full');
  });

  it('applies the reveal to the preview wrapper, never to the sized slot', () => {
    vi.useFakeTimers();
    const revealClassName = getSkeletonRevealClassName();
    const previewContent = (
      <div role="region" aria-label="Host file preview" className="h-full" />
    );
    const { rerender } = render(
      <ContentTab
        content="Base"
        filePreviewContent={previewContent}
        isFileLoading
      />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(<ContentTab content="Base" filePreviewContent={previewContent} />);
    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));

    const preview = screen.getByRole('region', { name: 'Host file preview' });
    // eslint-disable-next-line testing-library/no-node-access
    const wrapper = preview.parentElement;
    // eslint-disable-next-line testing-library/no-node-access
    const slot = wrapper?.parentElement;
    expect(wrapper?.className).toContain(revealClassName);
    expect(slot?.className).not.toContain(revealClassName);
  });

  it('crossfades the file skeleton into the loaded preview', () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <ContentTab
        content="## Body"
        isFileLoading
        fileLoadingLabel="Loading file"
      />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    /* The kit shimmer marks the loading region `aria-busy`; it has no role or text of its own. */
    // eslint-disable-next-line testing-library/no-node-access
    const getBusyRegions = () => document.querySelectorAll('[aria-busy]');
    expect(getBusyRegions()).toHaveLength(1);

    rerender(<ContentTab content="## Body" fileLoadingLabel="Loading file" />);
    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));

    /* Both are mounted while the skeleton fades out over the preview. */
    expect(screen.getByRole('heading', { name: 'Body' })).toBeTruthy();
    expect(getBusyRegions()).toHaveLength(1);
    expect(screen.queryByText('Loading file')).toBeNull();

    act(() => vi.advanceTimersByTime(SKELETON_REVEAL_DURATION_MS));
    expect(getBusyRegions()).toHaveLength(0);
    expect(screen.getByRole('heading', { name: 'Body' })).toBeTruthy();
  });

  it('renders a markdown preview through the safe markdown path', () => {
    const preview: CatalogContentFilePreview = {
      type: CatalogContentPreviewType.Markdown,
      text: '## Notes\n\nSee it.',
    };
    render(<ContentTab content="Base" filePreview={preview} />);

    expect(screen.getByRole('heading', { name: 'Notes' })).toBeTruthy();
  });

  it('renders a text preview as read-only code, with the download control hidden', () => {
    const preview: CatalogContentFilePreview = {
      type: CatalogContentPreviewType.Text,
      text: 'def f():\n    return 1',
      language: 'python',
    };
    const { container } = render(
      <ContentTab content="Base" filePreview={preview} />,
    );

    /*
     * Syntax highlighting splits the code into per-token <span> elements, so
     * only the container's combined text content can be matched.
     */

    expect(container.textContent).toContain('def f():');
    expect(screen.queryByLabelText('Download code')).toBeNull();
  });

  it('renders an image preview with alt text from the selected file name', () => {
    const files: CatalogContentTreeNode[] = [
      { type: CatalogContentNodeType.File, id: 'SKILL.md', name: 'SKILL.md' },
      { type: CatalogContentNodeType.File, id: 'logo.png', name: 'logo.png' },
    ];
    const preview: CatalogContentFilePreview = {
      type: CatalogContentPreviewType.Image,
      url: 'blob:mock-url',
    };
    render(
      <ContentTab
        content="Base"
        files={files}
        selectedFileId="logo.png"
        filePreview={preview}
      />,
    );

    const image = screen.getByRole('img') as HTMLImageElement;
    expect(image.src).toContain('blob:mock-url');
    expect(image.alt).toBe('logo.png');
  });

  it('renders the unsupported label without attempting to decode content', () => {
    const preview: CatalogContentFilePreview = {
      type: CatalogContentPreviewType.Unsupported,
    };
    render(
      <ContentTab
        content="Base"
        filePreview={preview}
        fileUnsupportedLabel="Preview is not supported for this file"
      />,
    );

    expect(
      screen.getByText('Preview is not supported for this file'),
    ).toBeTruthy();
  });

  it('renders the base content as markdown when no preview is picked', () => {
    render(<ContentTab content="## Base heading" />);

    expect(screen.getByRole('heading', { name: 'Base heading' })).toBeTruthy();
  });

  it('hides a stale preview while loading and announces the loading label', () => {
    vi.useFakeTimers();
    const preview: CatalogContentFilePreview = {
      type: CatalogContentPreviewType.Markdown,
      text: '## Stale',
    };
    render(
      <ContentTab
        content="Base"
        filePreview={preview}
        isFileLoading
        fileLoadingLabel="Loading file"
      />,
    );

    expect(screen.queryByRole('heading', { name: 'Stale' })).toBeNull();

    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });

    expect(screen.queryByRole('heading', { name: 'Stale' })).toBeNull();
    expect(screen.getByText('Loading file').getAttribute('role')).toBe(
      'status',
    );
  });

  it('reveals a fast response without showing or announcing a skeleton', () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <ContentTab
        content="## Body"
        isFileLoading
        fileLoadingLabel="Loading file"
      />,
    );

    rerender(<ContentTab content="## Body" fileLoadingLabel="Loading file" />);

    expect(screen.getByRole('heading', { name: 'Body' })).toBeTruthy();
    expect(screen.queryByText('Loading file')).toBeNull();
  });

  it('keeps the skeleton for the minimum duration, then shows the loaded preview', () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <ContentTab
        content="## Body"
        isFileLoading
        fileLoadingLabel="Loading file"
      />,
    );
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });

    rerender(<ContentTab content="## Body" fileLoadingLabel="Loading file" />);
    expect(screen.queryByRole('heading', { name: 'Body' })).toBeNull();

    act(() => {
      vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS);
    });

    expect(screen.getByRole('heading', { name: 'Body' })).toBeTruthy();
  });
});
