import {
  AttachmentType,
  MarkdownImagePolicyProvider,
  RequestStatus,
  type DisplayAttachment,
} from '@epam/ai-dial-chat-shared';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGroupedVisualizer } from '../useGroupedVisualizer';

const mockOpenCanvas = vi.fn();
const EMPTY_REGISTRY = vi.hoisted(() => ({}));
const entry = { url: 'https://viz.example/app', title: 'Viz', height: 300 };

vi.mock('@epam/ai-dial-attachment-canvas', () => ({
  AttachmentContentType: { GroupedVisualizer: 'grouped-visualizer' },
  findVisualizerForApplication: () => entry,
  groupedVisualizerCanvasKey: (index: number) => `grouped:${index}`,
  partitionAttachmentsForApplicationVisualizer: (
    attachments: DisplayAttachment[],
  ) => ({ claimed: attachments, unclaimed: [] }),
  useAttachmentCanvas: () => ({ openCanvas: mockOpenCanvas }),
}));
vi.mock('../../../context/ThemeContext', () => ({
  useTheme: () => ({
    currentTheme: 'light',
    colorScheme: 'light',
    isLoading: false,
  }),
}));
vi.mock('../../attachment/useApplicationVisualizers', () => ({
  useApplicationVisualizers: () => EMPTY_REGISTRY,
}));

const image = (id: string, overrides: Partial<DisplayAttachment> = {}) =>
  ({
    id,
    name: `${id}.png`,
    contentType: 'image/png',
    type: AttachmentType.Image,
    status: RequestStatus.Idle,
    url: `files/b/${id}.png`,
    ...overrides,
  }) as DisplayAttachment;

const renderGrouped = (
  attachments: DisplayAttachment[],
  isImageAllowed: (url: URL) => boolean = () => true,
) =>
  renderHook(
    () =>
      useGroupedVisualizer({
        effectiveDeploymentId: 'app',
        index: 2,
        nonReferenceDisplayAttachments: attachments,
      }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <MarkdownImagePolicyProvider policy={{ isImageAllowed }}>
          {children}
        </MarkdownImagePolicyProvider>
      ),
    },
  );

const sentUrls = (
  result: ReturnType<typeof renderGrouped>['result'],
): string[] =>
  (
    result.current.groupedVisualizer?.content as {
      attachments: { url: string }[];
    }
  ).attachments.map((item) => item.url);

describe('useGroupedVisualizer — image policy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sends only permitted images and keeps refused ones as tiles, in order', () => {
    const ok = image('ok');
    const blocked = image('blocked', {
      url: 'https://evil.example/b.png',
      isPreviewBlocked: true,
    });
    const ok2 = image('ok2');

    const { result } = renderGrouped([ok, blocked, ok2]);

    expect(sentUrls(result)).toEqual([
      `${window.location.origin}/api/v1/files/download?bucket=b&path=ok.png`,
      `${window.location.origin}/api/v1/files/download?bucket=b&path=ok2.png`,
    ]);
    expect(result.current.bubbleAttachments).toEqual([blocked]);
  });

  it('sends nothing when every image is refused and leaves them all as tiles', () => {
    const external = image('x', { url: 'https://evil.example/x.png' });

    const { result } = renderGrouped([external], () => false);

    expect(result.current.groupedVisualizer).toBeNull();
    expect(result.current.bubbleAttachments).toEqual([external]);
  });

  it('keeps one payload identity across renders and drops a revoked origin from a rebuilt one', () => {
    const external = image('x', { url: 'https://cdn.example/x.png' });
    const attachments = [external];
    const allow = () => true;
    const deny = () => false;
    let isImageAllowed = allow;
    const { result, rerender } = renderHook(
      () =>
        useGroupedVisualizer({
          effectiveDeploymentId: 'app',
          index: 0,
          nonReferenceDisplayAttachments: attachments,
        }),
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <MarkdownImagePolicyProvider policy={{ isImageAllowed }}>
            {children}
          </MarkdownImagePolicyProvider>
        ),
      },
    );
    const first = result.current.groupedVisualizer;
    expect(first).not.toBeNull();

    rerender();
    expect(result.current.groupedVisualizer).toBe(first);

    isImageAllowed = deny;
    rerender();
    expect(result.current.groupedVisualizer).toBeNull();
    expect(result.current.bubbleAttachments).toEqual([external]);
  });
});
