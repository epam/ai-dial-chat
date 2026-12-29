import {
  MarkdownImagePolicyProvider,
  type Annotation,
} from '@epam/ai-dial-chat-shared';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useMessageCitations } from '../useMessageCitations';

const mockOpenCanvas = vi.fn();
const handleAttachmentClick = vi.fn();
const mockOpenAnnotationAttachment = vi.hoisted(() => vi.fn());
const mockResolveCanvas = vi.hoisted(() => vi.fn());
const captured = vi.hoisted(() => ({
  callbacks: undefined as
    | {
        onPreview: (annotation: Annotation) => void;
        isPreviewable: (annotation: Annotation) => boolean;
        onOpenInBrowser: (annotation: Annotation) => void;
      }
    | undefined,
}));

vi.mock('@epam/ai-dial-attachment-canvas', () => ({
  useAttachmentCanvas: () => ({ openCanvas: mockOpenCanvas, isOpen: false }),
}));
vi.mock('@epam/ai-dial-chat-hooks/conversation', () => ({}));
vi.mock('@epam/ai-dial-chat-hooks/conversation-sources', () => ({
  prepareStageCitations: () => [],
}));
vi.mock('@epam/ai-dial-chat-hooks/file-manager', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@epam/ai-dial-chat-hooks/file-manager')
  >()),
  openAnnotationAttachment: mockOpenAnnotationAttachment,
}));
vi.mock('@epam/ai-dial-chat-hooks/file-manager-canvas', () => ({
  resolveAnnotationCanvasContent: mockResolveCanvas,
}));
vi.mock('@epam/ai-dial-quotations', () => ({
  groupAnnotations: () => [],
  replaceCitTagsWithSourceNames: (content: string) => content,
  useAnnotations: () => [],
  useCitationCard: () => ({}),
  useCitationMarkdownComponents: (
    _content: string,
    _groups: unknown,
    callbacks: typeof captured.callbacks,
  ) => {
    captured.callbacks = callbacks;
    return { processedContent: '', markdownComponents: {} };
  },
  useCitationTagRenderer: () => () => null,
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const annotation = (url: string, type: string): Annotation =>
  ({
    body: { source: { attachment: { url, type, title: 'img' } } },
  }) as unknown as Annotation;

const renderCitations = (isImageAllowed: () => boolean) =>
  renderHook(
    () =>
      useMessageCitations({
        msg: { role: 'assistant', content: '' },
        isStreaming: false,
        stages: [],
        fallbackCitationGroups: [],
        isCompactTypography: false,
        handleAttachmentClick,
      } as never),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <MarkdownImagePolicyProvider policy={{ isImageAllowed }}>
          {children}
        </MarkdownImagePolicyProvider>
      ),
    },
  );

describe('useMessageCitations — image policy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockResolveCanvas.mockReturnValue({
      content: { type: 'image', url: 'https://evil.example/a.png' },
      fileName: 'a.png',
    });
  });

  it('blocks the preview and preserves the explicit open-in-browser action', () => {
    renderCitations(() => false);
    const refused = annotation('https://evil.example/a.png', 'image/png');

    expect(captured.callbacks?.isPreviewable(refused)).toBe(false);
    captured.callbacks?.onPreview(refused);

    expect(mockResolveCanvas).not.toHaveBeenCalled();
    expect(mockOpenCanvas).not.toHaveBeenCalled();
    expect(handleAttachmentClick).not.toHaveBeenCalled();
    expect(mockOpenAnnotationAttachment).not.toHaveBeenCalled();
    captured.callbacks?.onOpenInBrowser(refused);
    expect(mockOpenAnnotationAttachment).toHaveBeenCalledOnce();
  });

  it.each(['image/png', 'text/markdown', ''])(
    'uses a checked preview for an approved image with type "%s"',
    (type) => {
      renderCitations(() => true);
      const allowed = annotation('https://CDN.example/a.png', type);

      expect(captured.callbacks?.isPreviewable(allowed)).toBe(true);
      captured.callbacks?.onPreview(allowed);

      expect(mockResolveCanvas).not.toHaveBeenCalled();
      expect(handleAttachmentClick).toHaveBeenCalledWith(
        expect.objectContaining({
          contentType: 'image/png',
          previewUrl: 'https://cdn.example/a.png',
        }),
      );
    },
  );

  it('keeps non-image citations previewable and openable regardless of the image policy', () => {
    renderCitations(() => false);
    const pdf = annotation('files/b/a.pdf', 'application/pdf');
    mockResolveCanvas.mockReturnValue({
      content: { type: 'pdf', url: '/x' },
      fileName: 'a.pdf',
    });

    expect(captured.callbacks?.isPreviewable(pdf)).toBe(true);
    captured.callbacks?.onPreview(pdf);
    captured.callbacks?.onOpenInBrowser(pdf);

    expect(mockOpenCanvas).toHaveBeenCalledOnce();
    expect(mockOpenAnnotationAttachment).toHaveBeenCalledOnce();
  });
});
