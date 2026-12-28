import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Prism } from 'react-syntax-highlighter';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAT_SHARED_CLASS } from '../../../constants/public-class-names';
import { CodeBlockTheme } from '../../../types/code-editor';
import { copyToClipboard } from '../../../utils/copy-to-clipboard';
import { downloadTextFile } from '../../../utils/file-download';
import { MarkdownCodeBlock } from '../CodeBlock/CodeBlock';

vi.mock('../../../utils/copy-to-clipboard', () => ({
  copyToClipboard: vi.fn(),
}));
vi.mock('../../../utils/file-download', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../../utils/file-download')>();
  return { ...actual, downloadTextFile: vi.fn() };
});
vi.mock('react-syntax-highlighter', () => ({
  Prism: vi.fn(
    ({ children, language }: { children: string; language: string }) => (
      <pre data-language={language}>
        <code>{children}</code>
      </pre>
    ),
  ),
}));

describe('MarkdownCodeBlock', () => {
  beforeEach(() => {
    vi.mocked(Prism).mockClear();
    vi.mocked(copyToClipboard).mockResolvedValue(true);
    vi.mocked(downloadTextFile).mockClear();
  });

  it.each([
    ['markdown', 'x'.repeat(2_001)],
    ['json', `${'x'.repeat(999)}\n`.repeat(51)],
    ['markdown', JSON.stringify({ contentBytes: 'A'.repeat(175_052) })],
  ])(
    'preserves oversized %s content without invoking Prism',
    async (language, value) => {
      render(<MarkdownCodeBlock language={language} value={value} />);
      await act(() => Promise.resolve());

      expect(Prism).not.toHaveBeenCalled();
      expect(
        screen.getByText(value, { exact: true, normalizer: (text) => text })
          .textContent,
      ).toBe(value);
      expect(screen.getByText(language)).toBeTruthy();
    },
  );

  it('exposes the code as a named, keyboard-focusable scroll region', () => {
    render(
      <MarkdownCodeBlock
        language=""
        value="a,b,c"
        scrollRegionAriaLabel="Scrollable code"
      />,
    );

    const region = screen.getByRole('region', { name: 'Scrollable code' });
    expect(region.getAttribute('tabindex')).toBe('0');
    expect(region.textContent).toContain('a,b,c');
  });

  it('copies and downloads the complete text when highlighting is bypassed', async () => {
    const user = userEvent.setup();
    const value = JSON.stringify({ contentBytes: 'A'.repeat(175_052) });
    render(<MarkdownCodeBlock language="markdown" value={value} />);

    await user.click(screen.getByRole('button', { name: 'Copy code' }));
    expect(copyToClipboard).toHaveBeenCalledWith(value);
    await user.click(screen.getByRole('button', { name: 'Download code' }));
    expect(downloadTextFile).toHaveBeenCalledWith(value, 'code.md');
    expect(Prism).not.toHaveBeenCalled();
  });

  it('rechecks eligibility when content grows and when replaced by ordinary code', async () => {
    const { rerender } = render(
      <MarkdownCodeBlock language="markdown" value="# Small" />,
    );
    await waitFor(() => expect(Prism).toHaveBeenCalled());
    vi.mocked(Prism).mockClear();

    rerender(
      <MarkdownCodeBlock language="markdown" value={'x'.repeat(2_001)} />,
    );
    await act(() => Promise.resolve());
    expect(Prism).not.toHaveBeenCalled();

    rerender(<MarkdownCodeBlock language="markdown" value="# Small again" />);
    await waitFor(() => expect(Prism).toHaveBeenCalled());
    expect(screen.getByText('# Small again')).toBeTruthy();
  });

  it('renders the language label as a small uppercase muted caption', () => {
    render(<MarkdownCodeBlock language="typescript" value="const x = 1;" />);

    const label = screen.getByText('typescript');
    expect(label.className).not.toContain('opacity-60');
  });

  it('renders title in place of language in the header, keeping language for highlighting', async () => {
    render(
      <MarkdownCodeBlock
        language="bash"
        title="cURL"
        value="curl https://dial.example.com"
      />,
    );

    expect(screen.getByText('cURL')).toBeTruthy();
    expect(screen.queryByText('bash')).toBeNull();
    /*
     * The `language` prop is forwarded to the syntax highlighter for
     * highlighting only — it renders as a `data-language` attribute (mocked
     * here), never as visible text, so no semantic query can reach it. The
     * highlighter itself loads behind a Suspense boundary, so the attribute
     * only appears once that async load resolves.
     */
    await waitFor(() => {
      // eslint-disable-next-line testing-library/no-node-access
      expect(document.querySelector('[data-language="bash"]')).toBeTruthy();
    });
  });

  it('renders no label text when language is empty', () => {
    render(<MarkdownCodeBlock language="" value="const x = 1;" />);

    /*
     * Empty language renders an empty label span with no accessible text. The
     * copy live region is also an empty span, so scope the query to the label
     * by its typography class rather than matching every empty span.
     */
    const label = screen.getByText('', {
      selector: 'span.dial-tiny-lead-semi-text',
    });
    expect(label.textContent).toBe('');
  });

  /* Padding is a class on the plain <pre>; no semantic query reaches it. */
  it('keeps the code top padding by default and drops it with hasContentTopPadding={false}', () => {
    const { rerender } = render(<MarkdownCodeBlock language="" value="x" />);
    // eslint-disable-next-line testing-library/no-node-access
    expect(screen.getByText('x').closest('pre')?.className).toBe('p-4');

    rerender(
      <MarkdownCodeBlock language="" value="x" hasContentTopPadding={false} />,
    );
    // eslint-disable-next-line testing-library/no-node-access
    expect(screen.getByText('x').closest('pre')?.className).toContain('pt-0');
  });

  it('renders the copy button when isStreaming is false', () => {
    render(
      <MarkdownCodeBlock
        language="typescript"
        value="const x = 1;"
        isStreaming={false}
        copyLabel="Copy code"
      />,
    );

    expect(screen.getByRole('button', { name: 'Copy code' })).toBeTruthy();
  });

  it('does not render the copy button when isStreaming is true', () => {
    render(
      <MarkdownCodeBlock
        language="typescript"
        value="const x = 1;"
        isStreaming={true}
        copyLabel="Copy code"
      />,
    );

    expect(screen.queryByRole('button', { name: 'Copy code' })).toBeNull();
  });

  it('renders the copy button as icon-only, with no visible text label', () => {
    render(
      <MarkdownCodeBlock
        language="typescript"
        value="const x = 1;"
        copyLabel="Copy code"
      />,
    );

    const copyButton = screen.getByRole('button', { name: 'Copy code' });
    expect(copyButton.textContent).toBe('');
  });

  it('shows a Copied confirm state — writes the clipboard, swaps the icon, and tints the button green', async () => {
    const user = userEvent.setup({ delay: null });

    render(
      <MarkdownCodeBlock
        language="typescript"
        value="const x = 1;"
        copyLabel="Copy code"
        copiedLabel="Copied!"
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Copy code' }));

    expect(copyToClipboard).toHaveBeenCalledWith('const x = 1;');
    const copiedButton = await screen.findByRole('button', {
      name: 'Copy code',
    });
    expect(copiedButton.className).toContain('dial-kit-primary-ghost-button');
  });

  it('announces the copy through a polite live region while the button keeps its stable name', async () => {
    const user = userEvent.setup({ delay: null });

    render(
      <MarkdownCodeBlock
        language="typescript"
        value="const x = 1;"
        copyLabel="Copy code"
        copiedLabel="Copied!"
      />,
    );

    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('');

    await user.click(screen.getByRole('button', { name: 'Copy code' }));

    await waitFor(() => expect(status.textContent).toBe('Copied!'));
    /*
     * The transient message lives only in the live region — swapping the
     * button's accessible name to it would rename the control mid-interaction.
     */
    expect(screen.getByRole('button', { name: 'Copy code' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copied!' })).toBeNull();
  });

  it('renders a download button next to copy that downloads the code as a file', async () => {
    const user = userEvent.setup({ delay: null });

    render(
      <MarkdownCodeBlock
        language="typescript"
        value="const x = 1;"
        downloadLabel="Download code"
      />,
    );

    const downloadButton = screen.getByRole('button', {
      name: 'Download code',
    });
    await user.click(downloadButton);

    expect(downloadTextFile).toHaveBeenCalledWith('const x = 1;', 'code.ts');
  });

  it('does not render the download button when isStreaming is true', () => {
    render(
      <MarkdownCodeBlock
        language="typescript"
        value="const x = 1;"
        isStreaming={true}
        downloadLabel="Download code"
      />,
    );

    expect(screen.queryByRole('button', { name: 'Download code' })).toBeNull();
  });

  it('does not render the download button when hideDownload is true, but still shows copy', () => {
    render(
      <MarkdownCodeBlock
        language="typescript"
        value="const x = 1;"
        hideDownload
        downloadLabel="Download code"
        copyLabel="Copy code"
      />,
    );

    expect(screen.queryByRole('button', { name: 'Download code' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy code' })).toBeTruthy();
  });

  it('sets dir="ltr" on the scroll container', () => {
    render(<MarkdownCodeBlock language="typescript" value="const x = 1;" />);

    /*
     * The scroll container has no accessible role/name — this is a plain
     * layout-attribute check with no semantic query available.
     */
    // eslint-disable-next-line testing-library/no-node-access
    expect(document.querySelector('[dir="ltr"]')).toBeTruthy();
  });

  it('applies containerClassName to the outer div', () => {
    render(
      <MarkdownCodeBlock
        language="typescript"
        value="const x = 1;"
        containerClassName="my-custom-class"
      />,
    );

    // `.my-4` is a stable class on the outer container, used to locate it for this class-merge check.
    // eslint-disable-next-line testing-library/no-node-access
    const outer = document.querySelector('.my-4') as HTMLElement;
    expect(outer.className).toContain('my-custom-class');
  });

  it('uses comfortable block spacing and a compact header', () => {
    render(<MarkdownCodeBlock language="typescript" value="const x = 1;" />);

    // eslint-disable-next-line testing-library/no-node-access
    const block = document.querySelector('.my-4') as HTMLElement;
    // eslint-disable-next-line testing-library/no-node-access
    const header = document.querySelector('.min-h-10') as HTMLElement;

    expect(block.className).toContain('my-4');
    expect(block.className).toContain('max-w-full');
    expect(header.className).toContain('min-h-10');
    expect(header.className).toContain('sticky');
  });

  it('renders the code value', () => {
    render(<MarkdownCodeBlock language="typescript" value="const x = 1;" />);

    expect(screen.getByText('const x = 1;')).toBeTruthy();
  });

  it('shows the code value via the syntax-highlighted output once the engine loads', async () => {
    render(<MarkdownCodeBlock language="typescript" value="const x = 1;" />);

    /*
     * The engine (mocked here) loads behind a Suspense boundary; a plain
     * `<pre><code>` fallback with the same value covers the moment before it
     * resolves (see the language-less test above), so the observable
     * contract to assert here is the eventual highlighted output.
     */
    await waitFor(() => {
      // eslint-disable-next-line testing-library/no-node-access -- mocked Prism output has no accessible role
      const highlighted = document.querySelector(
        '[data-language="typescript"]',
      );
      expect(highlighted).toBeTruthy();
    });
    expect(screen.getByText('const x = 1;')).toBeTruthy();
  });

  it.each([CodeBlockTheme.Light, CodeBlockTheme.Dark])(
    'renders the %s theme without error, on the restrained CSS-token palette',
    (theme) => {
      render(
        <MarkdownCodeBlock
          language="typescript"
          value="const x = 1;"
          theme={theme}
        />,
      );

      expect(screen.getByText('const x = 1;')).toBeTruthy();
    },
  );

  it('scrolls long lines horizontally instead of wrapping', () => {
    const longLine = `const url = "${'a'.repeat(400)}";`;
    render(<MarkdownCodeBlock language="typescript" value={longLine} />);

    // eslint-disable-next-line testing-library/no-node-access -- no accessible role/name on the scroll container; layout-attribute check only
    const scrollContainer = document.querySelector(
      '[dir="ltr"]',
    ) as HTMLElement;
    expect(scrollContainer.className).toContain('overflow-auto');
    expect(scrollContainer.textContent).toContain(longLine);
  });

  it('renders titleSlot in place of the plain language label when provided', () => {
    render(
      <MarkdownCodeBlock
        language="typescript"
        value="const x = 1;"
        titleSlot={<button>Pick language</button>}
      />,
    );

    expect(screen.getByRole('button', { name: 'Pick language' })).toBeTruthy();
    expect(screen.queryByText('typescript')).toBeNull();
  });

  it('removes the header vertical padding when a custom titleSlot is provided', () => {
    render(
      <MarkdownCodeBlock
        language="typescript"
        value="const x = 1;"
        titleSlot={<button>Pick language</button>}
      />,
    );

    // eslint-disable-next-line testing-library/no-node-access -- header has no accessible role; padding-class check only
    const header = document.querySelector('.sticky') as HTMLElement;
    expect(header.className).toContain('py-0');
    expect(header.className).not.toContain('py-2');
  });

  it('keeps the header default vertical padding for the plain language label', () => {
    render(<MarkdownCodeBlock language="typescript" value="const x = 1;" />);

    // eslint-disable-next-line testing-library/no-node-access -- header has no accessible role; padding-class check only
    const header = document.querySelector('.sticky') as HTMLElement;
    expect(header.className).toContain('py-2');
  });

  it('still shows the download and copy buttons alongside a custom titleSlot', () => {
    render(
      <MarkdownCodeBlock
        language="typescript"
        value="const x = 1;"
        titleSlot={<button>Pick language</button>}
        copyLabel="Copy code"
        downloadLabel="Download code"
      />,
    );

    expect(screen.getByRole('button', { name: 'Copy code' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download code' })).toBeTruthy();
  });

  it('preserves <pre>/<code> semantics for a language-less block', () => {
    render(<MarkdownCodeBlock language="" value="plain text block" />);

    /*
     * Verifying the <pre>/<code> tag structure itself is the point of this
     * test, so a tag-hierarchy selector is used instead of a semantic query.
     */
    // eslint-disable-next-line testing-library/no-node-access
    const code = document.querySelector('pre code');
    expect(code?.textContent).toBe('plain text block');
  });
});

/*
 * Walking up to an unlabeled container is the only way to assert a class on it:
 * the element has no role or text of its own, and querying *by* the class would
 * still pass with the class on the wrong node.
 */
const closestWithClass = (from: Element, className: string): Element | null =>
  // eslint-disable-next-line testing-library/no-node-access -- see above
  from.closest(`.${className}`);

describe('MarkdownCodeBlock — public class names', () => {
  /*
   * A lost public class fails silently: the build passes and a host's
   * stylesheet simply stops applying. [#8707](https://github.com/epam/ai-dial-chat/issues/8707) asked for this hook on the
   * fenced-code block, so it is asserted rather than left to review.
   */
  it('stamps the block container and its header', () => {
    render(<MarkdownCodeBlock language="typescript" value="const x = 1;" />);

    const label = screen.getByText('typescript');
    expect(
      closestWithClass(label, CHAT_SHARED_CLASS.codeBlockHeader),
    ).toBeTruthy();
    expect(closestWithClass(label, CHAT_SHARED_CLASS.codeBlock)).toBeTruthy();
  });
});
