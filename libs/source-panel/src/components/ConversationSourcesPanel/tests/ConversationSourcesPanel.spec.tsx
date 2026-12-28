import type { DisplayAttachment } from '@epam/ai-dial-chat-shared';
import { AttachmentType, RequestStatus } from '@epam/ai-dial-chat-shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MouseEventHandler, ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConversationSourcesPanelLabels } from '../../../models/conversation-sources-panel-props';
import type { QuotationSource } from '../../../models/quotation-source';
import ConversationSourcesPanel from '../ConversationSourcesPanel';

/*
 * jsdom has no layout; report every table as wider than its scroll container
 * so `MarkdownTable` exposes its labelled scroll region.
 */
const mockOverflowingTables = () => {
  vi.spyOn(HTMLDivElement.prototype, 'scrollWidth', 'get').mockReturnValue(400);
  vi.spyOn(HTMLDivElement.prototype, 'clientWidth', 'get').mockReturnValue(200);
  vi.spyOn(HTMLDivElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    right: 200,
  } as DOMRect);
  vi.spyOn(HTMLTableElement.prototype, 'getBoundingClientRect').mockReturnValue(
    { left: 0, right: 400 } as DOMRect,
  );
};

vi.mock('@epam/ai-dial-sidebar', () => ({
  PanelNoResults: ({ label }: { label: string }) => <div>{label}</div>,
  SidebarOrientation: { Left: 'left', Right: 'right' },
  SidebarPanel: ({
    children,
    isOpen,
    ariaLabel,
    onClose,
    leftActions,
    rightActions,
    title,
  }: {
    children: ReactNode;
    isOpen?: boolean;
    ariaLabel: string;
    onClose: () => void;
    leftActions?: ReactNode;
    rightActions?: ReactNode;
    title?: ReactNode;
  }) => (
    <aside aria-label={ariaLabel}>
      {title && <h1>{title}</h1>}
      {leftActions}
      {rightActions}
      <button aria-label="Close" onClick={onClose} />
      {isOpen ? <div>{children}</div> : null}
    </aside>
  ),
}));

vi.mock('@epam/ai-dial-ui-kit', async () => ({
  /* The real live region: a hand-rolled stub would hide its always-mounted markup. */
  ...(await vi
    .importActual<typeof import('@epam/ai-dial-ui-kit')>('@epam/ai-dial-ui-kit')
    .then(({ LiveRegion, LiveRegionElement, LiveRegionPoliteness }) => ({
      LiveRegion,
      LiveRegionElement,
      LiveRegionPoliteness,
    }))),
  DIAL_KIT_ICON_STROKE: 1.5,
  DIAL_ICON_SIZE: { LG: 24, SM: 16 },
  ElementSize: { Small: 'small' },
  mergeClasses: (...classes: (string | undefined)[]) =>
    classes.filter(Boolean).join(' '),
  GhostIconButton: ({
    'aria-label': ariaLabel,
    disabled,
    onClick,
  }: {
    'aria-label': string;
    disabled?: boolean;
    onClick?: () => void;
  }) => (
    <button
      type="button"
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
    />
  ),
  NoDataContent: ({ title }: { title: string }) => <div>{title}</div>,
  EllipsisTooltip: ({ text }: { text: ReactNode }) => <span>{text}</span>,
  Search: ({
    placeholder,
    value,
    onChange,
  }: {
    placeholder?: string;
    value?: string;
    onChange?: (v?: string) => void;
  }) => (
    <input
      type="search"
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
    />
  ),
  Highlight: ({ text }: { text: string }) => <span>{text}</span>,
  LinkButton: ({
    href,
    target,
    label,
    onClick,
  }: {
    href?: string;
    target?: string;
    label?: ReactNode;
    onClick?: MouseEventHandler<HTMLAnchorElement>;
  }) => (
    <a href={href} target={target} onClick={onClick}>
      {label}
    </a>
  ),
}));

vi.mock('@epam/ai-dial-attachment-input', () => ({
  /* The real hook only collects which tiles draw a skeleton; the stub tiles draw none. */
  usePreviewSkeletonAnnouncement: () => ({
    hasDrawnPreviewSkeleton: false,
    handlePreviewSkeletonChange: () => undefined,
  }),
  AttachmentCard: ({
    attachment,
    onClick,
  }: {
    attachment: DisplayAttachment;
    onClick?: () => void;
  }) =>
    onClick ? (
      <button type="button" aria-label={attachment.name} onClick={onClick}>
        {attachment.name}
      </button>
    ) : (
      <div>{attachment.name}</div>
    ),
}));

const LABELS: ConversationSourcesPanelLabels = {
  ariaLabel: 'Sources panel',
  closeLabel: 'Close',
  searchPlaceholder: 'Search',
  searchClearLabel: 'Clear search',
  noDataLabel: 'No data',
  noResultsLabel: 'No results',
  downloadAllLabel: 'Download all',
  uploadedSectionTitle: 'Uploaded files',
  generatedSectionTitle: 'Generated files',
  sourcesSectionTitle: 'Sources',
  copySourceLabel: 'Copy',
  attachmentClickLabel: 'Download',
};

const makeAttachment = (name: string): DisplayAttachment => ({
  id: name,
  name,
  contentType: 'application/pdf',
  type: AttachmentType.File,
  status: RequestStatus.Idle,
});

const makeSource = (
  url: string,
  title: string,
  quote?: string,
): QuotationSource => ({
  url,
  title,
  contentType: 'application/pdf',
  quote,
});

const renderPanel = ({
  isOpen = true,
  uploaded = [] as DisplayAttachment[],
  generated = [] as DisplayAttachment[],
  sources = [] as QuotationSource[],
  onAttachmentClick = vi.fn(),
  onClose = vi.fn(),
  onDownloadAll = undefined as (() => void) | undefined,
  title = undefined as ReactNode,
  additionalSections = undefined as ReactNode,
  sectionClassName = undefined as string | undefined,
} = {}) =>
  render(
    <ConversationSourcesPanel
      isOpen={isOpen}
      onClose={onClose}
      uploaded={uploaded}
      generated={generated}
      sources={sources}
      onAttachmentClick={onAttachmentClick}
      onDownloadAll={onDownloadAll}
      isMobile={false}
      labels={LABELS}
      title={title}
      additionalSections={additionalSections}
      styles={sectionClassName ? { sectionClassName } : undefined}
    />,
  );

/** The list inside a panel section, found through its heading since the section has no role of its own. */
const listOf = (heading: string): HTMLElement => {
  const section = screen
    .getByRole('heading', { name: heading })
    // eslint-disable-next-line testing-library/no-node-access -- the section element has no semantic query; the list is read from inside it
    .closest('section');
  if (!section) throw new Error(`No section around heading "${heading}"`);
  return within(section).getByRole('list');
};

describe('ConversationSourcesPanel', () => {
  it('renders uploaded attachments', () => {
    renderPanel({ uploaded: [makeAttachment('upload.pdf')] });
    expect(screen.getByText('upload.pdf')).toBeTruthy();
  });

  it('renders generated attachments', () => {
    renderPanel({ generated: [makeAttachment('result.csv')] });
    expect(screen.getByText('result.csv')).toBeTruthy();
  });

  it('close button calls onClose', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    renderPanel({ onClose });
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('renders empty state when no data', () => {
    renderPanel();
    expect(screen.getByText('No data')).toBeTruthy();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Download all' })).toBeNull();
  });

  it('renders uploaded and generated sections in order', () => {
    renderPanel({
      uploaded: [makeAttachment('upload.pdf')],
      generated: [makeAttachment('result.csv')],
    });
    const headings = screen.getAllByRole('heading');
    const texts = headings.map((h) => h.textContent);
    expect(texts).toContain('Uploaded files');
    expect(texts).toContain('Generated files');
    expect(texts.indexOf('Uploaded files')).toBeLessThan(
      texts.indexOf('Generated files'),
    );
  });

  it('renders sources section', () => {
    renderPanel({ sources: [makeSource('https://example.com', 'Example')] });
    expect(screen.getByText('Example')).toBeTruthy();
  });

  it('indents every file and source section through styles.sectionClassName, leaving the default unindented', () => {
    const { rerender } = renderPanel({
      uploaded: [makeAttachment('upload.pdf')],
      generated: [makeAttachment('result.csv')],
      sources: [makeSource('https://example.com', 'Example')],
    });

    for (const name of ['Uploaded files', 'Generated files', 'Sources']) {
      // eslint-disable-next-line testing-library/no-node-access -- the section element has no semantic query; only its class is asserted
      const section = screen.getByRole('heading', { name }).closest('section');
      /* The lib default keeps its sections at the body padding — the host opts into the accordion gutter. */
      expect(section?.className).not.toContain('px-4');
    }

    rerender(
      <ConversationSourcesPanel
        isOpen
        onClose={vi.fn()}
        uploaded={[makeAttachment('upload.pdf')]}
        generated={[makeAttachment('result.csv')]}
        sources={[makeSource('https://example.com', 'Example')]}
        isMobile={false}
        labels={LABELS}
        styles={{ sectionClassName: 'px-4' }}
      />,
    );

    for (const name of ['Uploaded files', 'Generated files', 'Sources']) {
      // eslint-disable-next-line testing-library/no-node-access -- the section element has no semantic query; only its class is asserted
      const section = screen.getByRole('heading', { name }).closest('section');
      /* The host's History/Details accordions add the kit's own px-4 on top of the body padding, so the host passes sectionClassName to line up with them. */
      expect(section?.className).toContain('px-4');
    }
  });

  it('passes styles.filesListClassName to the uploaded and the generated lists, and to nothing else', () => {
    render(
      <ConversationSourcesPanel
        isOpen
        onClose={vi.fn()}
        uploaded={[makeAttachment('upload.pdf')]}
        generated={[makeAttachment('result.csv')]}
        sources={[makeSource('https://example.com', 'Example')]}
        isMobile={false}
        labels={LABELS}
        styles={{ filesListClassName: 'grid-cols-2' }}
      />,
    );

    expect(listOf('Uploaded files').className).toContain('grid-cols-2');
    expect(listOf('Generated files').className).toContain('grid-cols-2');
    expect(listOf('Sources').className).not.toContain('grid-cols-2');
  });

  it('keeps the default auto-fill file grid without styles.filesListClassName', () => {
    renderPanel({
      uploaded: [makeAttachment('upload.pdf')],
      generated: [makeAttachment('result.csv')],
    });

    for (const name of ['Uploaded files', 'Generated files']) {
      expect(listOf(name).className).toContain('auto-fill');
    }
  });

  it('hides the download-all button when onDownloadAll is omitted', () => {
    renderPanel({ uploaded: [makeAttachment('upload.pdf')] });
    expect(screen.queryByRole('button', { name: 'Download all' })).toBeNull();
  });

  it('renders the download-all button enabled and wired to onDownloadAll', async () => {
    const user = userEvent.setup();
    const onDownloadAll = vi.fn();
    renderPanel({
      uploaded: [makeAttachment('upload.pdf')],
      onDownloadAll,
    });

    const button = screen.getByRole('button', {
      name: 'Download all',
    }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);

    await user.click(button);
    expect(onDownloadAll).toHaveBeenCalledOnce();
  });
});

describe('ConversationSourcesPanel — search', () => {
  it('typing a partial name filters uploaded and generated sections', async () => {
    const user = userEvent.setup();
    renderPanel({
      uploaded: [
        makeAttachment('Annual Report.pdf'),
        makeAttachment('Budget.xlsx'),
      ],
      generated: [
        makeAttachment('Summary Report.csv'),
        makeAttachment('Chart.png'),
      ],
    });

    await user.type(screen.getByRole('searchbox'), 'report');

    expect(screen.getByText('Annual Report.pdf')).toBeTruthy();
    expect(screen.getByText('Summary Report.csv')).toBeTruthy();
    expect(screen.queryByText('Budget.xlsx')).toBeNull();
    expect(screen.queryByText('Chart.png')).toBeNull();
  });

  it('shows no-results state when query matches nothing', async () => {
    const user = userEvent.setup();
    renderPanel({
      uploaded: [makeAttachment('upload.pdf')],
      generated: [makeAttachment('result.csv')],
    });

    await user.type(screen.getByRole('searchbox'), 'zzznomatch');

    expect(screen.getAllByText('No results')).toBeTruthy();
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('clearing the query restores all attachments', async () => {
    const user = userEvent.setup();
    renderPanel({
      uploaded: [makeAttachment('upload.pdf')],
      generated: [makeAttachment('result.csv')],
    });

    const input = screen.getByRole('searchbox');
    await user.type(input, 'zzznomatch');
    expect(screen.getAllByText('No results')).toBeTruthy();

    await user.clear(input);
    expect(screen.getByText('upload.pdf')).toBeTruthy();
    expect(screen.getByText('result.csv')).toBeTruthy();
    expect(screen.queryByText('No results')).toBeNull();
  });

  it('filters sources by title, url, and quote', async () => {
    const user = userEvent.setup();
    renderPanel({
      sources: [
        makeSource('https://match.com', 'Keep me', 'relevant quote'),
        makeSource('https://other.com', 'Hide me'),
      ],
    });

    await user.type(screen.getByRole('searchbox'), 'keep');

    expect(screen.getByRole('link', { name: /keep me/i })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /hide me/i })).toBeNull();
  });
});

describe('ConversationSourcesPanel — title and additionalSections (optional, additive)', () => {
  it("omitting title and additionalSections reproduces today's exact empty-state output", () => {
    renderPanel();
    expect(screen.getByText('No data')).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  });

  it('renders the supplied title in the panel header', () => {
    renderPanel({ title: 'Weekly AI Research Digest' });
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Weekly AI Research Digest',
      }),
    ).toBeTruthy();
  });

  it('renders additionalSections ahead of the existing file/source sections', () => {
    renderPanel({
      uploaded: [makeAttachment('upload.pdf')],
      additionalSections: <div data-testid="history">History content</div>,
    });

    const headings = screen.getAllByRole('heading');
    expect(headings.map((h) => h.textContent)).toContain('Uploaded files');
    expect(screen.getByText('History content')).toBeTruthy();

    const bodyText = document.body.textContent ?? '';
    expect(bodyText.indexOf('History content')).toBeLessThan(
      bodyText.indexOf('Uploaded files'),
    );
  });

  it('renders additionalSections instead of the global empty state when there are no files or sources', () => {
    renderPanel({
      additionalSections: <div>History content</div>,
    });

    expect(screen.getByText('History content')).toBeTruthy();
    expect(screen.queryByText('No data')).toBeNull();
  });

  it('does not render search or download-all when only additionalSections is present', () => {
    renderPanel({
      additionalSections: <div>History content</div>,
    });

    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Download all' })).toBeNull();
  });

  it('keeps additionalSections visible when a search query matches no files or sources', async () => {
    const user = userEvent.setup();
    renderPanel({
      uploaded: [makeAttachment('upload.pdf')],
      additionalSections: <div>History content</div>,
    });

    await user.type(screen.getByRole('searchbox'), 'zzznomatch');

    expect(screen.getByText('History content')).toBeTruthy();
    expect(screen.getAllByText('No results')).toBeTruthy();
  });

  it('forwards code-block labels to the markdown renderer of a source quote', () => {
    render(
      <ConversationSourcesPanel
        isOpen
        onClose={vi.fn()}
        uploaded={[]}
        generated={[]}
        sources={[
          {
            url: 'https://example.com',
            title: 'Example',
            contentType: 'text/html',
            quote: '```ts\nconst a = 1;\n```',
          },
        ]}
        isMobile={false}
        labels={{
          ...LABELS,
          codeBlockCopyLabel: 'Kopieren',
          codeBlockDownloadLabel: 'Herunterladen',
        }}
      />,
    );

    expect(screen.getByRole('button', { name: 'Kopieren' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Herunterladen' })).toBeTruthy();
  });
});

describe('ConversationSourcesPanel — source quote table label', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('names an overflowing source quote table scroll region with the host label', () => {
    mockOverflowingTables();
    render(
      <ConversationSourcesPanel
        isOpen
        onClose={vi.fn()}
        uploaded={[]}
        generated={[]}
        sources={[
          {
            url: 'https://example.com',
            title: 'Example',
            contentType: 'text/html',
            quote: '| a | b |\n| - | - |\n| 1 | 2 |',
          },
        ]}
        isMobile={false}
        labels={{ ...LABELS, tableScrollRegionAriaLabel: 'Scrollbare Tabelle' }}
      />,
    );

    expect(
      screen.getByRole('region', { name: 'Scrollbare Tabelle' }),
    ).toBeTruthy();
  });
});
