import { AttachmentContentType } from '@epam/ai-dial-attachment-canvas';
import { AttachmentType, RequestStatus } from '@epam/ai-dial-chat-shared';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAttachmentCanvasResolvers } from '../useAttachmentCanvasResolvers';

const mocks = vi.hoisted(() => ({
  closeSourcesPanel: vi.fn(),
  closePanel: vi.fn(),
  theme: { currentTheme: 'acme-night', colorScheme: 'dark', isLoading: false },
}));

vi.mock('../../../context/SourcesSidebarContext', () => ({
  useSourcesSidebar: () => ({ handleClose: mocks.closeSourcesPanel }),
}));

vi.mock('../../../context/ConversationPanelContext', () => ({
  useConversationPanel: () => ({ closePanel: mocks.closePanel }),
}));

vi.mock('../../../context/ThemeContext', () => ({
  useTheme: () => mocks.theme,
}));

vi.mock('../useCustomVisualizers', () => ({
  useCustomVisualizers: () => [],
}));

describe('useAttachmentCanvasResolvers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.theme = {
      currentTheme: 'acme-night',
      colorScheme: 'dark',
      isLoading: false,
    };
  });

  it('closes the sources panel before the canvas opens', () => {
    const { result } = renderHook(() => useAttachmentCanvasResolvers());

    result.current.options.onBeforeOpen?.();

    expect(mocks.closeSourcesPanel).toHaveBeenCalledOnce();
  });

  it('keeps the resolvers identity across re-renders with the same scheme', () => {
    const { result, rerender } = renderHook(() =>
      useAttachmentCanvasResolvers(),
    );
    const initial = result.current.resolvers;

    rerender();

    expect(result.current.resolvers).toBe(initial);
  });

  it('leaves the navigation sidebar as the user set it', () => {
    const { result } = renderHook(() => useAttachmentCanvasResolvers());

    result.current.options.onBeforeOpen?.();

    expect(mocks.closePanel).not.toHaveBeenCalled();
  });

  describe('a generated file in a project conversation', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('fetches the Core-encoded artifact id once, without encoding it twice', async () => {
      const fetchMock = vi.fn(
        async () => new Response('# Report', { status: 200 }),
      );
      vi.stubGlobal('fetch', fetchMock);
      const { result } = renderHook(() => useAttachmentCanvasResolvers());

      const content = await result.current.resolvers.resolveMarkdownContent({
        id: 'attachment-1',
        name: 'report v2.md',
        contentType: 'text/markdown',
        type: AttachmentType.File,
        status: RequestStatus.Idle,
        url: 'projects/a1b2c3/Q4%20launch/files/artifacts/report%20v2.md',
      });

      expect(fetchMock).toHaveBeenCalledOnce();
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/projects/projects%2Fa1b2c3%2FQ4%20launch/artifacts/report%20v2.md',
      );
      expect(content).toEqual({
        type: AttachmentContentType.Markdown,
        text: '# Report',
      });
    });
  });

  it('sends the resolved scheme to a custom visualizer with the theme id', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    );
    const { result } = renderHook(() => useAttachmentCanvasResolvers());

    const content = await result.current.resolvers.resolveVisualizerContent?.(
      {
        id: 'attachment-2',
        name: 'chart.viz',
        contentType: 'application/x-viz',
        type: AttachmentType.File,
        status: RequestStatus.Idle,
        url: 'files/bucket/chart.viz',
      },
      {
        title: 'viz',
        contentType: 'application/x-viz',
        url: 'https://viz.test',
      },
      result.current.options.themeId,
    );

    expect(content?.layout).toEqual(
      expect.objectContaining({ themeId: 'acme-night', colorScheme: 'dark' }),
    );
    vi.unstubAllGlobals();
  });

  it('waits for the theme catalog before resolving a visualizer opened early', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    );
    /* Before the catalog the custom theme's scheme is only guessed. */
    mocks.theme = {
      currentTheme: 'acme-night',
      colorScheme: 'light',
      isLoading: true,
    };
    const { result, rerender } = renderHook(() =>
      useAttachmentCanvasResolvers(),
    );

    let isSettled = false;
    const pending = result.current.resolvers
      .resolveVisualizerContent?.(
        {
          id: 'attachment-3',
          name: 'chart.viz',
          contentType: 'application/x-viz',
          type: AttachmentType.File,
          status: RequestStatus.Idle,
          url: 'files/bucket/chart.viz',
        },
        {
          title: 'viz',
          contentType: 'application/x-viz',
          url: 'https://viz.test',
        },
        result.current.options.themeId,
      )
      .then((content) => {
        isSettled = true;
        return content;
      });
    await act(async () => undefined);
    expect(isSettled).toBe(false);

    mocks.theme = {
      currentTheme: 'acme-night',
      colorScheme: 'dark',
      isLoading: false,
    };
    rerender();

    const content = await pending;
    expect(content?.layout).toEqual(
      expect.objectContaining({ themeId: 'acme-night', colorScheme: 'dark' }),
    );
    vi.unstubAllGlobals();
  });
});
