import { SIDEBAR_CLASS } from '@epam/ai-dial-sidebar';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ATTACHMENT_CANVAS_CLASS } from '../../../constants/public-class-names';
import type { AttachmentCanvasContent } from '../../../models/attachment-canvas';
import {
  AttachmentContentType,
  AttachmentErrorType,
} from '../../../types/attachment-canvas';
import { AttachmentCanvas } from '../AttachmentCanvas';

vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-chat-shared')>();
  return {
    ...actual,
    MarkdownRenderer: ({ content }: { content: string }) => (
      <section aria-label="markdown-renderer">{content}</section>
    ),
  };
});

vi.mock('react-json-view-lite', () => ({
  JsonView: ({ data }: { data: object }) => (
    <section aria-label="json-viewer">{JSON.stringify(data)}</section>
  ),
  defaultStyles: {},
}));

vi.mock('@epam/ai-dial-visualizer-connector', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@epam/ai-dial-visualizer-connector')
  >()),
  VisualizerConnector: vi.fn().mockImplementation(function () {
    return {
      ready: vi.fn().mockReturnValue(new Promise(() => undefined)),
      send: vi.fn(),
      destroy: vi.fn(),
      subscribe: vi.fn(() => vi.fn()),
    };
  }),
}));

const plainTextContent: AttachmentCanvasContent = {
  type: AttachmentContentType.PlainText,
  text: 'Hello, world!\nSecond line.',
};

const defaultProps = {
  isOpen: true,
  onClose: vi.fn(),
  content: plainTextContent,
  fileName: 'notes.txt',
  labels: { ariaLabel: 'Attachment canvas' },
};

describe('AttachmentCanvas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the panel region when isOpen is true', () => {
    render(<AttachmentCanvas {...defaultProps} />);
    expect(
      screen.getByRole('complementary', { name: 'Attachment canvas' }),
    ).toBeDefined();
  });

  it('hides the panel when isOpen is false', () => {
    render(<AttachmentCanvas {...defaultProps} isOpen={false} />);
    const panel = screen.getByRole('complementary', { hidden: true });
    expect(panel.getAttribute('aria-hidden')).toBeNull();
  });

  it('shows the file name as the panel title', () => {
    render(<AttachmentCanvas {...defaultProps} />);
    expect(screen.getByText('notes.txt')).toBeDefined();
  });

  it.each([false, true])(
    'renders the header without a divider when isMobile is %s',
    (isMobile) => {
      render(<AttachmentCanvas {...defaultProps} isMobile={isMobile} />);
      const header = closestWithClass(
        screen.getByRole('button', { name: /close/i }),
        SIDEBAR_CLASS.header,
      );
      expect(header).not.toBeNull();
      expect(header?.classList.contains('border-b')).toBe(false);
    },
  );

  it('preserves a host-supplied header border', () => {
    render(
      <AttachmentCanvas
        {...defaultProps}
        styles={{ panelStyles: { headerClassName: 'border-b' } }}
      />,
    );
    const header = closestWithClass(
      screen.getByRole('button', { name: /close/i }),
      SIDEBAR_CLASS.header,
    );
    expect(header?.classList.contains('border-b')).toBe(true);
  });

  it('renders plain text content', () => {
    render(<AttachmentCanvas {...defaultProps} />);
    expect(screen.getByText(/Hello, world!/)).toBeDefined();
  });

  it('calls onClose when the close button is clicked', () => {
    render(<AttachmentCanvas {...defaultProps} />);
    fireEvent.click(screen.getByRole('button', { name: /close/i }));
    expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
  });

  it('renders host-supplied leftActions in the header', async () => {
    const onBack = vi.fn();
    render(
      <AttachmentCanvas
        {...defaultProps}
        leftActions={
          <button type="button" onClick={onBack}>
            Open panel
          </button>
        }
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Open panel' }));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('does not render a download button when onDownload is not provided', () => {
    render(<AttachmentCanvas {...defaultProps} />);
    expect(screen.queryByRole('button', { name: /download/i })).toBeNull();
  });

  it('renders a download button when onDownload is provided', () => {
    const onDownload = vi.fn();
    render(<AttachmentCanvas {...defaultProps} onDownload={onDownload} />);
    expect(screen.getByRole('button', { name: /download/i })).toBeDefined();
  });

  it('calls onDownload when the download button is clicked', () => {
    const onDownload = vi.fn();
    render(<AttachmentCanvas {...defaultProps} onDownload={onDownload} />);
    fireEvent.click(screen.getByRole('button', { name: /download/i }));
    expect(onDownload).toHaveBeenCalledTimes(1);
  });

  it('uses a custom downloadLabel for the download button aria-label', () => {
    render(
      <AttachmentCanvas
        {...defaultProps}
        onDownload={vi.fn()}
        labels={{ ...defaultProps.labels, downloadLabel: 'Save file' }}
      />,
    );
    expect(screen.getByRole('button', { name: 'Save file' })).toBeDefined();
  });

  it('uses a custom closeLabel for the close button aria-label', () => {
    render(
      <AttachmentCanvas
        {...defaultProps}
        labels={{ ...defaultProps.labels, closeLabel: 'Dismiss' }}
      />,
    );
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeDefined();
  });

  it('renders MarkdownRenderer for Markdown content', () => {
    const markdownContent: AttachmentCanvasContent = {
      type: AttachmentContentType.Markdown,
      text: '# Hello\n\nThis is **markdown**.',
    };
    render(<AttachmentCanvas {...defaultProps} content={markdownContent} />);
    expect(
      screen.getByRole('region', { name: 'markdown-renderer' }),
    ).toBeDefined();
  });

  it('renders JsonView for Json content', () => {
    const jsonContent: AttachmentCanvasContent = {
      type: AttachmentContentType.Json,
      value: { key: 'value', count: 42 },
    };
    render(<AttachmentCanvas {...defaultProps} content={jsonContent} />);
    expect(screen.getByRole('region', { name: 'json-viewer' })).toBeDefined();
  });

  it('renders the Json container with dir="ltr"', () => {
    const jsonContent: AttachmentCanvasContent = {
      type: AttachmentContentType.Json,
      value: { nested: true },
    };
    const { container } = render(
      <AttachmentCanvas {...defaultProps} content={jsonContent} />,
    );
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- dir="ltr" is a plain DOM attribute with no accessible role/text to query
    expect(container.querySelector('[dir="ltr"]')).toBeTruthy();
  });

  describe('Error content', () => {
    it('renders the default load-error message for a LoadFailed error', () => {
      const errorContent: AttachmentCanvasContent = {
        type: AttachmentContentType.Error,
        errorType: AttachmentErrorType.LoadFailed,
        url: 'https://example.com/doc.pdf',
      };
      render(<AttachmentCanvas {...defaultProps} content={errorContent} />);
      expect(screen.getByText('Failed to load file')).toBeDefined();
    });

    it('renders the default forbidden message for a Forbidden error', () => {
      const errorContent: AttachmentCanvasContent = {
        type: AttachmentContentType.Error,
        errorType: AttachmentErrorType.Forbidden,
        url: 'https://example.com/doc.pdf',
      };
      render(<AttachmentCanvas {...defaultProps} content={errorContent} />);
      expect(
        screen.getByText("You don't have permission to access this file"),
      ).toBeDefined();
    });

    it('renders custom loadErrorLabel and forbiddenErrorLabel', () => {
      const errorContent: AttachmentCanvasContent = {
        type: AttachmentContentType.Error,
        errorType: AttachmentErrorType.Forbidden,
      };
      render(
        <AttachmentCanvas
          {...defaultProps}
          content={errorContent}
          labels={{ ...defaultProps.labels, forbiddenErrorLabel: 'No access' }}
        />,
      );
      expect(screen.getByText('No access')).toBeDefined();
    });

    it('shows the download button for a LoadFailed error with a url', () => {
      const errorContent: AttachmentCanvasContent = {
        type: AttachmentContentType.Error,
        errorType: AttachmentErrorType.LoadFailed,
        url: 'https://example.com/doc.pdf',
      };
      render(
        <AttachmentCanvas
          {...defaultProps}
          content={errorContent}
          onDownload={vi.fn()}
        />,
      );
      expect(screen.getByRole('button', { name: /download/i })).toBeDefined();
    });

    it('hides the download button for a Forbidden error even when a url is present', () => {
      const errorContent: AttachmentCanvasContent = {
        type: AttachmentContentType.Error,
        errorType: AttachmentErrorType.Forbidden,
        url: 'https://example.com/doc.pdf',
      };
      render(
        <AttachmentCanvas
          {...defaultProps}
          content={errorContent}
          onDownload={vi.fn()}
        />,
      );
      expect(screen.queryByRole('button', { name: /download/i })).toBeNull();
    });
  });

  describe('Visualizer content', () => {
    const visualizerContent: AttachmentCanvasContent = {
      type: AttachmentContentType.Visualizer,
      url: 'https://viz.example.com',
      mimeType: 'application/x-my-viz',
      data: { series: [1, 2, 3] },
      layout: { themeId: 'dark' },
      visualizerName: 'my-viz',
    };

    it('mounts the visualizer renderer inside the panel body', () => {
      render(
        <AttachmentCanvas {...defaultProps} content={visualizerContent} />,
      );
      expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
    });

    it('still renders the fileName as the panel title', () => {
      render(
        <AttachmentCanvas {...defaultProps} content={visualizerContent} />,
      );
      expect(screen.getByText('notes.txt')).toBeDefined();
    });

    it('does not render a download button even when onDownload is provided', () => {
      render(
        <AttachmentCanvas
          {...defaultProps}
          content={visualizerContent}
          onDownload={vi.fn()}
        />,
      );
      expect(screen.queryByRole('button', { name: /download/i })).toBeNull();
    });
  });
});

/*
 * `SidebarPanel` puts `styles.className` on the wrapper that owns the panel's
 * width and transition, while `dial-sb-aside` sits on the `aside` inside it —
 * so the class is asserted by walking up from the element that has the role.
 */
const closestWithClass = (from: Element, className: string): Element | null =>
  // eslint-disable-next-line testing-library/no-node-access -- see above
  from.closest(`.${className}`);

describe('AttachmentCanvas — full width', () => {
  const expandButton = () =>
    screen.queryByRole('button', { name: 'Expand to full width' });
  const exitButton = () =>
    screen.queryByRole('button', { name: 'Exit full width' });
  const resizeHandle = () =>
    screen.queryByRole('separator', { name: 'Resize panel' });

  it('offers full width on desktop and reports the click', async () => {
    const onToggleFullWidth = vi.fn();
    render(
      <AttachmentCanvas
        {...defaultProps}
        onToggleFullWidth={onToggleFullWidth}
      />,
    );

    await userEvent.click(expandButton() as HTMLElement);

    expect(onToggleFullWidth).toHaveBeenCalledTimes(1);
    expect(resizeHandle()).not.toBeNull();
  });

  it('offers full width while the content is still loading', () => {
    render(
      <AttachmentCanvas
        {...defaultProps}
        isLoading
        onToggleFullWidth={vi.fn()}
      />,
    );

    expect(expandButton()).not.toBeNull();
  });

  it('offers to exit full width and drops the resize handle while full width', () => {
    render(
      <AttachmentCanvas
        {...defaultProps}
        isFullWidth
        onToggleFullWidth={vi.fn()}
      />,
    );

    expect(exitButton()).not.toBeNull();
    expect(expandButton()).toBeNull();
    expect(resizeHandle()).toBeNull();
  });

  it('keeps the panel content mounted when full width flips', () => {
    const { rerender } = render(
      <AttachmentCanvas {...defaultProps} onToggleFullWidth={vi.fn()} />,
    );
    const panel = screen.getByRole('complementary');

    rerender(
      <AttachmentCanvas
        {...defaultProps}
        isFullWidth
        onToggleFullWidth={vi.fn()}
      />,
    );
    expect(screen.getByRole('complementary')).toBe(panel);
    expect(resizeHandle()).toBeNull();

    rerender(
      <AttachmentCanvas {...defaultProps} onToggleFullWidth={vi.fn()} />,
    );
    expect(screen.getByRole('complementary')).toBe(panel);
    expect(resizeHandle()).not.toBeNull();
  });

  it('places the toggle directly before the close button', () => {
    render(
      <AttachmentCanvas
        {...defaultProps}
        labels={{ ariaLabel: 'Attachment canvas', closeLabel: 'Close' }}
        onToggleFullWidth={vi.fn()}
      />,
    );

    const buttons = screen.getAllByRole('button');
    const toggleIndex = buttons.indexOf(expandButton() as HTMLElement);
    expect(buttons[toggleIndex + 1]).toBe(
      screen.getByRole('button', { name: 'Close' }),
    );
  });

  it('uses the labels the host passes', () => {
    const { rerender } = render(
      <AttachmentCanvas
        {...defaultProps}
        labels={{
          ariaLabel: 'Attachment canvas',
          fullWidthLabel: 'Plein écran',
          exitFullWidthLabel: 'Quitter le plein écran',
        }}
        onToggleFullWidth={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Plein écran' })).toBeDefined();

    rerender(
      <AttachmentCanvas
        {...defaultProps}
        isFullWidth
        labels={{
          ariaLabel: 'Attachment canvas',
          fullWidthLabel: 'Plein écran',
          exitFullWidthLabel: 'Quitter le plein écran',
        }}
        onToggleFullWidth={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Quitter le plein écran' }),
    ).toBeDefined();
  });

  it('offers the same unmirrored toggle in a right-to-left page', () => {
    render(
      <div dir="rtl">
        <AttachmentCanvas {...defaultProps} onToggleFullWidth={vi.fn()} />
      </div>,
    );

    const toggle = expandButton() as HTMLElement;
    expect(toggle).not.toBeNull();
    expect(toggle.innerHTML).not.toContain('scale-x');
  });

  it('has no toggle without a handler', () => {
    render(<AttachmentCanvas {...defaultProps} />);

    expect(expandButton()).toBeNull();
  });

  it('has no toggle on mobile, even when full width was set on desktop', () => {
    render(
      <AttachmentCanvas
        {...defaultProps}
        isMobile
        isFullWidth
        onToggleFullWidth={vi.fn()}
      />,
    );

    expect(expandButton()).toBeNull();
    expect(exitButton()).toBeNull();
  });

  it('has no toggle in the tablet overlay and keeps it resizable', () => {
    render(
      <AttachmentCanvas
        {...defaultProps}
        isMobile
        isBoundedOverlay
        isFullWidth
        onToggleFullWidth={vi.fn()}
      />,
    );

    expect(expandButton()).toBeNull();
    expect(exitButton()).toBeNull();
    expect(resizeHandle()).not.toBeNull();
  });
});

describe('AttachmentCanvas — public class names', () => {
  it('stamps the canvas panel, open or closed', () => {
    const { unmount } = render(<AttachmentCanvas {...defaultProps} />);
    expect(
      closestWithClass(
        screen.getByRole('complementary', { name: 'Attachment canvas' }),
        ATTACHMENT_CANVAS_CLASS.panel,
      ),
    ).toBeTruthy();
    unmount();

    render(<AttachmentCanvas {...defaultProps} isOpen={false} />);
    expect(
      closestWithClass(
        screen.getByRole('complementary', { hidden: true }),
        ATTACHMENT_CANVAS_CLASS.panel,
      ),
    ).toBeTruthy();
  });
});
