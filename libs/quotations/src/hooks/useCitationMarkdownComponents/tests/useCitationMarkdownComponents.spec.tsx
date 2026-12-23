import type { Annotation } from '@epam/ai-dial-chat-shared';
import { render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import { describe, expect, it, vi } from 'vitest';
import { CitationCardProvider } from '../../../context/CitationCardContext';
import type { AnnotationGroup } from '../../../utils/group-annotations-by-source';
import { useCitationCard } from '../../../utils/useCitationCard';
import {
  useCitationMarkdownComponents,
  type UseCitationMarkdownComponentsCallbacks,
} from '../useCitationMarkdownComponents';

/** Mirrors the `cit`/`dataId` allowlist extension `MarkdownRenderer` applies in production. */
const citSanitizeSchema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), 'cit'],
  attributes: { ...defaultSchema.attributes, cit: ['dataId'] },
};

const makeAnnotation = (
  url = 'https://example.com/a',
  end?: number,
): Annotation => ({
  target:
    end != null
      ? { selector: { type: 'text_character_range', start: 0, end } }
      : undefined,
  body: {
    title: 'Example',
    source: {
      type: 'attachment',
      attachment: { type: 'text/markdown', url },
    },
  },
});

const makeGroup = (
  overrides: Partial<AnnotationGroup> = {},
): AnnotationGroup => {
  const annotation = overrides.primaryAnnotation ?? makeAnnotation();
  const sourceUrl = overrides.sourceUrl ?? 'https://example.com/a';
  return {
    groupKey: sourceUrl,
    sourceUrl,
    sourceName: 'example.com',
    annotations: [annotation],
    primaryAnnotation: annotation,
    ...overrides,
  };
};

const buildLabelsForGroup = (group: AnnotationGroup) => ({
  cardLabels: {
    ariaLabel: `Citation from ${group.sourceName}`,
    previousCitation: 'Previous',
    nextCitation: 'Next',
    formatSwitcherText: (current: number, total: number) =>
      `${current} / ${total}`,
    preview: 'Preview',
    openInBrowser: 'Open in browser',
    download: 'Download',
    showMore: 'Show more',
    showLess: 'Show less',
  },
  markerLabels: {
    ariaLabel: `Citation from ${group.sourceName}`,
    label: group.sourceName,
    labelWithOverflow: `${group.sourceName} +${group.annotations.length - 1}`,
  },
});

const makeCallbacks = (
  overrides: Partial<UseCitationMarkdownComponentsCallbacks> = {},
): UseCitationMarkdownComponentsCallbacks => ({
  onPreview: vi.fn(),
  onOpenInBrowser: vi.fn(),
  buildLabels: vi.fn(buildLabelsForGroup),
  ...overrides,
});

interface HostProps {
  content: string;
  groups: AnnotationGroup[];
  callbacks: UseCitationMarkdownComponentsCallbacks;
  isStreaming?: boolean;
  isCompactTypography?: boolean;
  fallbackGroups?: AnnotationGroup[];
}

const Host = ({
  content,
  groups,
  callbacks,
  isStreaming,
  isCompactTypography,
  fallbackGroups,
}: HostProps) => {
  const citationCard = useCitationCard();
  const { processedContent, markdownComponents } =
    useCitationMarkdownComponents(
      content,
      groups,
      callbacks,
      isStreaming,
      isCompactTypography,
      fallbackGroups,
    );
  return (
    <CitationCardProvider value={citationCard}>
      <ReactMarkdown
        rehypePlugins={[rehypeRaw, [rehypeSanitize, citSanitizeSchema]]}
        components={markdownComponents}
      >
        {processedContent}
      </ReactMarkdown>
    </CitationCardProvider>
  );
};

describe('useCitationMarkdownComponents', () => {
  it('returns content unchanged and renders no marker for uncited content without calling buildLabels', () => {
    const callbacks = makeCallbacks();
    render(<Host content="Hello world" groups={[]} callbacks={callbacks} />);

    expect(screen.getByText('Hello world')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeFalsy();
    expect(callbacks.buildLabels).not.toHaveBeenCalled();
  });

  it('reports the input content unchanged and empty overrides directly from the hook for uncited content', () => {
    const callbacks = makeCallbacks();
    const { result } = renderHook(() =>
      useCitationMarkdownComponents('Hello world', [], callbacks),
    );

    expect(result.current.processedContent).toBe('Hello world');
    expect(result.current.markdownComponents).toEqual({});
  });

  it('injects a sentinel and renders a citation marker for cited content', () => {
    const group = makeGroup();
    const callbacks = makeCallbacks();
    render(
      <Host content="Hello world" groups={[group]} callbacks={callbacks} />,
    );

    expect(
      screen.getByRole('button', { name: `Citation from ${group.sourceName}` }),
    ).toBeTruthy();
  });

  it('renders nothing for a sentinel index with no corresponding group entry, without throwing', () => {
    const group = makeGroup();
    const callbacks = makeCallbacks();

    /*
     * The literal "⟦C5⟧" is adversarial/malformed content already present in the
     * raw markdown — index 5 has no entry in this single-group array.
     */
    expect(() =>
      render(
        <Host
          content="Hello ⟦C5⟧ world"
          groups={[group]}
          callbacks={callbacks}
        />,
      ),
    ).not.toThrow();

    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('defaults the sentinel injection point to the end of content when the primary annotation has no character-range selector', () => {
    const annotationWithoutSelector = makeAnnotation();
    const group = makeGroup({
      primaryAnnotation: annotationWithoutSelector,
      annotations: [annotationWithoutSelector],
    });
    const callbacks = makeCallbacks();
    const { result } = renderHook(() =>
      useCitationMarkdownComponents('Hello world', [group], callbacks),
    );

    expect(result.current.processedContent).toBe('Hello world⟦C0⟧');
  });

  it('keeps the same markdownComponents reference across re-renders with unchanged groups emptiness', () => {
    const group = makeGroup();
    const groups = [group];
    const callbacks = makeCallbacks();
    const { result, rerender } = renderHook(
      (props: { groups: AnnotationGroup[] }) =>
        useCitationMarkdownComponents('Hello world', props.groups, callbacks),
      { initialProps: { groups } },
    );

    const first = result.current.markdownComponents;
    /* Same groups reference, simulating an unrelated re-render of the host component. */
    rerender({ groups });
    expect(result.current.markdownComponents).toBe(first);
  });

  it('recomputes markdownComponents when groups transitions from empty to non-empty', () => {
    const group = makeGroup();
    const callbacks = makeCallbacks();
    const { result, rerender } = renderHook(
      ({ groups }: { groups: AnnotationGroup[] }) =>
        useCitationMarkdownComponents('Hello world', groups, callbacks),
      { initialProps: { groups: [] as AnnotationGroup[] } },
    );

    const empty = result.current.markdownComponents;
    expect(empty).toEqual({});

    rerender({ groups: [group] });
    expect(result.current.markdownComponents).not.toBe(empty);
    expect(result.current.markdownComponents.p).toBeDefined();
  });

  it('recomputes markdownComponents when groups transitions from non-empty to empty', () => {
    const group = makeGroup();
    const callbacks = makeCallbacks();
    const { result, rerender } = renderHook(
      ({ groups }: { groups: AnnotationGroup[] }) =>
        useCitationMarkdownComponents('Hello world', groups, callbacks),
      { initialProps: { groups: [group] } },
    );

    const nonEmpty = result.current.markdownComponents;
    rerender({ groups: [] });
    expect(result.current.markdownComponents).not.toBe(nonEmpty);
    expect(result.current.markdownComponents).toEqual({});
  });

  it('delegates the preview action to onPreview without internal content-type branching', async () => {
    const annotation = makeAnnotation();
    const group = makeGroup({
      primaryAnnotation: annotation,
      annotations: [annotation],
    });
    const callbacks = makeCallbacks();
    render(
      <Host content="Hello world" groups={[group]} callbacks={callbacks} />,
    );

    await userEvent.click(
      screen.getByRole('button', { name: `Citation from ${group.sourceName}` }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Preview' }));

    expect(callbacks.onPreview).toHaveBeenCalledWith(annotation, group);
  });

  it('delegates the open-in-browser action to onOpenInBrowser directly', async () => {
    const annotation: Annotation = {
      body: {
        title: 'Example',
        source: {
          type: 'attachment',
          attachment: { type: 'text/html', url: 'https://example.com/a' },
        },
      },
    };
    const group = makeGroup({
      primaryAnnotation: annotation,
      annotations: [annotation],
    });
    const callbacks = makeCallbacks();
    render(
      <Host content="Hello world" groups={[group]} callbacks={callbacks} />,
    );

    await userEvent.click(
      screen.getByRole('button', { name: `Citation from ${group.sourceName}` }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Open in browser' }),
    );

    expect(callbacks.onOpenInBrowser).toHaveBeenCalledWith(annotation);
  });

  it('previews directly on marker click without opening the card when isPreviewOpen is set', async () => {
    const annotation = makeAnnotation();
    const group = makeGroup({
      primaryAnnotation: annotation,
      annotations: [annotation],
    });
    const callbacks = makeCallbacks({ isPreviewOpen: true });
    render(
      <Host content="Hello world" groups={[group]} callbacks={callbacks} />,
    );

    await userEvent.click(
      screen.getByRole('button', { name: `Citation from ${group.sourceName}` }),
    );

    expect(callbacks.onPreview).toHaveBeenCalledExactlyOnceWith(
      annotation,
      group,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('calls buildLabels once per rendered marker with the correct group', () => {
    const annotationA = makeAnnotation('https://example.com/a', 5);
    const annotationB = makeAnnotation('https://example.com/b', 11);
    const groupA = makeGroup({
      sourceUrl: 'https://example.com/a',
      sourceName: 'a.pdf',
      primaryAnnotation: annotationA,
      annotations: [annotationA],
    });
    const groupB = makeGroup({
      sourceUrl: 'https://example.com/b',
      sourceName: 'b.pdf',
      primaryAnnotation: annotationB,
      annotations: [annotationB],
    });
    const callbacks = makeCallbacks();
    render(
      <Host
        content="Hello world"
        groups={[groupA, groupB]}
        callbacks={callbacks}
      />,
    );

    expect(callbacks.buildLabels).toHaveBeenCalledTimes(2);
    expect(callbacks.buildLabels).toHaveBeenCalledWith(groupA);
    expect(callbacks.buildLabels).toHaveBeenCalledWith(groupB);
  });
});

describe('useCitationMarkdownComponents — cit element rendering', () => {
  const makeCitGroup = (
    id: string,
    url = 'https://example.com/doc.pdf',
  ): AnnotationGroup => {
    const annotation: Annotation = {
      target: { selector: { type: 'html_tag', tag: 'cit', id } },
      body: {
        title: 'doc.pdf',
        source: {
          type: 'attachment',
          attachment: { type: 'application/pdf', url },
        },
      },
    };
    return {
      groupKey: `cit:${id}`,
      sourceUrl: url,
      sourceName: 'doc.pdf',
      annotations: [annotation],
      primaryAnnotation: annotation,
    };
  };

  it('renders a citation marker for a matched <cit> element when not streaming', () => {
    const group = makeCitGroup('e1');
    const callbacks = makeCallbacks();
    render(
      <Host
        content='Patient meets criteria<cit data-id="e1"></cit>.'
        groups={[group]}
        callbacks={callbacks}
      />,
    );

    expect(
      screen.getByRole('button', { name: `Citation from ${group.sourceName}` }),
    ).toBeTruthy();
  });

  it('renders an unmatched supported <cit> element as literal text', () => {
    const callbacks = makeCallbacks();
    render(
      <Host
        content='Patient meets criteria<cit data-id="unknown"></cit>.'
        groups={[]}
        callbacks={callbacks}
      />,
    );

    expect(screen.queryByRole('button')).toBeFalsy();
    expect(
      screen.getByText('Patient meets criteria<cit data-id="unknown"></cit>.'),
    ).toBeTruthy();
  });

  it('hides a supported <cit> citation while streaming', () => {
    const group = makeCitGroup('e1');
    const callbacks = makeCallbacks();
    render(
      <Host
        content='Patient meets criteria<cit data-id="e1"></cit>.'
        groups={[group]}
        callbacks={callbacks}
        isStreaming
      />,
    );

    expect(screen.queryByRole('button')).toBeFalsy();
    expect(screen.getByText('Patient meets criteria.')).toBeTruthy();
  });

  it('renders a dangling open <cit> tag and the text after it literally', () => {
    const callbacks = makeCallbacks();
    render(
      <Host
        content='Patient meets criteria<cit data-id="e438">and more streaming text'
        groups={[]}
        callbacks={callbacks}
        isStreaming
      />,
    );

    expect(
      screen.getByText(
        'Patient meets criteria<cit data-id="e438">and more streaming text',
      ),
    ).toBeTruthy();
  });

  it('renders an unsupported id-based cit tag literally', () => {
    const callbacks = makeCallbacks();
    render(
      <Host
        content='Patient meets criteria<cit id="legacy"></cit>.'
        groups={[]}
        callbacks={callbacks}
      />,
    );

    expect(screen.queryByRole('button')).toBeFalsy();
    expect(
      screen.getByText('Patient meets criteria<cit id="legacy"></cit>.'),
    ).toBeTruthy();
  });

  it('activating one occurrence of a repeated cit id opens exactly one card', async () => {
    const group = makeCitGroup('e1');
    const callbacks = makeCallbacks();
    render(
      <Host
        content='Alice did X<cit data-id="e1"></cit> Bob did X<cit data-id="e1"></cit>'
        groups={[group]}
        callbacks={callbacks}
      />,
    );

    const markers = screen.getAllByRole('button', {
      name: `Citation from ${group.sourceName}`,
    });
    expect(markers).toHaveLength(2);

    await userEvent.click(markers[0]);

    /*
     * F1, fixed: each occurrence owns its popup by its own `useId()` key
     * rather than the shared `group.groupKey`, so activating one occurrence
     * opens exactly one dialog instead of both.
     */
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('forwards previewFilesOnMarkerClick so a file marker previews without a card', async () => {
    const group = makeCitGroup('e1');
    const callbacks = makeCallbacks({ previewFilesOnMarkerClick: true });
    render(
      <Host
        content='Alice did X<cit data-id="e1"></cit>'
        groups={[group]}
        callbacks={callbacks}
      />,
    );

    await userEvent.click(
      screen.getByRole('button', { name: `Citation from ${group.sourceName}` }),
    );

    expect(callbacks.onPreview).toHaveBeenCalledExactlyOnceWith(
      group.primaryAnnotation,
      group,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('previews the reference-identical annotation once from a repeated file marker when previewFilesOnMarkerClick is set', async () => {
    const group = makeCitGroup('e1');
    const callbacks = makeCallbacks({ previewFilesOnMarkerClick: true });
    render(
      <Host
        content='Alice did X<cit data-id="e1"></cit> Bob did X<cit data-id="e1"></cit>'
        groups={[group]}
        callbacks={callbacks}
      />,
    );

    const markers = screen.getAllByRole('button', {
      name: `Citation from ${group.sourceName}`,
    });
    await userEvent.click(markers[1]);

    expect(callbacks.onPreview).toHaveBeenCalledOnce();
    expect(vi.mocked(callbacks.onPreview).mock.calls[0][0]).toBe(
      group.primaryAnnotation,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('previewing a card opened from a repeated marker invokes onPreview exactly once', async () => {
    const group = makeCitGroup('e1');
    const callbacks = makeCallbacks();
    render(
      <Host
        content='Alice did X<cit data-id="e1"></cit> Bob did X<cit data-id="e1"></cit>'
        groups={[group]}
        callbacks={callbacks}
      />,
    );

    const markers = screen.getAllByRole('button', {
      name: `Citation from ${group.sourceName}`,
    });
    await userEvent.click(markers[0]);

    /*
     * Before the fix (F2, observed empirically with a debug assertion during
     * development): clicking one occurrence's "Preview" delivered a
     * `pointerdown` that the sibling occurrence's still-mounted `Tooltip`
     * treated as an outside press, closing the shared `openGroupKey` before
     * the synthetic `click` reached the (by then unmounted) button — zero
     * `onPreview` calls and zero dialogs left mounted. Occurrence-scoped
     * ownership (D1) eliminates the race structurally: only one occurrence's
     * `isOpen` is ever true, so only one `Tooltip` is ever mounted with
     * `open`, and there is no sibling to receive the outside press.
     */
    await userEvent.click(screen.getByRole('button', { name: 'Preview' }));

    expect(callbacks.onPreview).toHaveBeenCalledOnce();
  });

  it('keeps the same occurrence open, at the same switcher index, across an unrelated rerender', async () => {
    const selector = { type: 'html_tag' as const, tag: 'cit', id: 'e1' };
    const url = 'https://example.com/doc.pdf';
    const annotationA: Annotation = {
      target: { selector },
      body: {
        title: 'A',
        source: {
          type: 'attachment',
          attachment: { type: 'application/pdf', url },
        },
      },
    };
    const annotationB: Annotation = {
      target: { selector },
      body: {
        title: 'B',
        source: {
          type: 'attachment',
          attachment: { type: 'application/pdf', url },
        },
      },
    };
    const group: AnnotationGroup = {
      groupKey: 'cit:e1',
      sourceUrl: url,
      sourceName: 'doc.pdf',
      annotations: [annotationA, annotationB],
      primaryAnnotation: annotationA,
    };
    const groups = [group];
    const content =
      'Alice did X<cit data-id="e1"></cit> Bob did X<cit data-id="e1"></cit>';
    const callbacks = makeCallbacks();
    const { rerender } = render(
      <Host
        content={content}
        groups={groups}
        callbacks={callbacks}
        isCompactTypography={false}
      />,
    );

    const markers = screen.getAllByRole('button', {
      name: `Citation from ${group.sourceName}`,
    });
    await userEvent.click(markers[1]);
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('B')).toBeTruthy();

    /*
     * Same `groups` (and `content`) reference, simulating an unrelated
     * rerender of the host message component — `markdownComponents` must not
     * recompute (D2), so the second occurrence's `useId` value survives and
     * its card stays open at the same switcher index.
     */
    rerender(
      <Host
        content={content}
        groups={groups}
        callbacks={callbacks}
        isCompactTypography={false}
      />,
    );

    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByText('B')).toBeTruthy();
  });

  it('renders a non-empty data-id element literally even when its annotation matches', () => {
    const callbacks = makeCallbacks();
    render(
      <Host
        content='Patient meets criteria<cit data-id="e1">source</cit>.'
        groups={[makeCitGroup('e1')]}
        callbacks={callbacks}
      />,
    );

    expect(screen.queryByRole('button')).toBeFalsy();
    expect(
      screen.getByText('Patient meets criteria<cit data-id="e1">source</cit>.'),
    ).toBeTruthy();
  });

  it('resolves an id absent from the message from the fallback pool', () => {
    const poolGroup = makeCitGroup('e43864');
    const callbacks = makeCallbacks();
    render(
      <Host
        content='Patient meets criteria<cit data-id="e43864"></cit>.'
        groups={[]}
        fallbackGroups={[poolGroup]}
        callbacks={callbacks}
      />,
    );

    expect(
      screen.getByRole('button', {
        name: `Citation from ${poolGroup.sourceName}`,
      }),
    ).toBeTruthy();
  });

  it('resolves preview and open-in-browser against the pooled group for a fallback-only match', async () => {
    const poolGroup = makeCitGroup('e43864');
    const callbacks = makeCallbacks();
    render(
      <Host
        content='Patient meets criteria<cit data-id="e43864"></cit>.'
        groups={[]}
        fallbackGroups={[poolGroup]}
        callbacks={callbacks}
      />,
    );

    await userEvent.click(
      screen.getByRole('button', {
        name: `Citation from ${poolGroup.sourceName}`,
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Preview' }));

    expect(callbacks.onPreview).toHaveBeenCalledWith(
      poolGroup.primaryAnnotation,
      poolGroup,
    );
  });

  it("prefers the message's own group over a colliding id in the fallback pool", () => {
    const messageGroup = makeCitGroup('e1', 'https://example.com/message.pdf');
    const poolGroup = makeCitGroup('e1', 'https://example.com/pool.pdf');
    const callbacks = makeCallbacks();
    render(
      <Host
        content='Patient meets criteria<cit data-id="e1"></cit>.'
        groups={[messageGroup]}
        fallbackGroups={[poolGroup]}
        callbacks={callbacks}
      />,
    );

    expect(callbacks.buildLabels).toHaveBeenCalledWith(messageGroup);
    expect(callbacks.buildLabels).not.toHaveBeenCalledWith(poolGroup);
  });

  it('leaves processedContent byte-identical whether the fallback pool is empty or has three foreign groups', () => {
    const offsetGroup = makeGroup({
      primaryAnnotation: makeAnnotation('https://example.com/a', 5),
      annotations: [makeAnnotation('https://example.com/a', 5)],
    });
    const callbacks = makeCallbacks();
    const content = 'Hello world';

    const { result: resultWithoutPool } = renderHook(() =>
      useCitationMarkdownComponents(
        content,
        [offsetGroup],
        callbacks,
        false,
        false,
        [],
      ),
    );
    const { result: resultWithPool } = renderHook(() =>
      useCitationMarkdownComponents(
        content,
        [offsetGroup],
        callbacks,
        false,
        false,
        [makeCitGroup('f1'), makeCitGroup('f2'), makeCitGroup('f3')],
      ),
    );

    expect(resultWithPool.current.processedContent).toBe(
      resultWithoutPool.current.processedContent,
    );
  });

  it('gets a cit override for a pool-only match even when the message groups are empty', () => {
    const poolGroup = makeCitGroup('e1');
    const callbacks = makeCallbacks();
    const { result } = renderHook(() =>
      useCitationMarkdownComponents(
        'Patient meets criteria<cit data-id="e1"></cit>.',
        [],
        callbacks,
        false,
        false,
        [poolGroup],
      ),
    );

    expect(
      (result.current.markdownComponents as Record<string, unknown>).cit,
    ).toBeDefined();
  });

  it('degrades to literal text when an id is present in neither groups nor the fallback pool', () => {
    const callbacks = makeCallbacks();
    render(
      <Host
        content='Patient meets criteria<cit data-id="zz"></cit>.'
        groups={[]}
        fallbackGroups={[makeCitGroup('e1')]}
        callbacks={callbacks}
      />,
    );

    expect(screen.queryByRole('button')).toBeFalsy();
    expect(
      screen.getByText('Patient meets criteria<cit data-id="zz"></cit>.'),
    ).toBeTruthy();
  });
});
