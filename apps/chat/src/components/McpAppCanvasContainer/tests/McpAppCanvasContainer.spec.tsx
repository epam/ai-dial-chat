import { AttachmentContentType } from '@epam/ai-dial-attachment-canvas';
import {
  MarkdownImagePolicyProvider,
  type MarkdownImagePolicy,
} from '@epam/ai-dial-chat-shared';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import McpAppCanvasContainer from '../McpAppCanvasContainer';

const containerSpy = vi.fn();
const hostAdapterSpy = vi.fn();
const closeCanvas = vi.fn();
let canvasContent: {
  type: string;
  url?: string;
  attachments?: { mimeType: string; url: string }[];
} = { type: 'text' };

vi.mock('@epam/ai-dial-attachment-canvas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-attachment-canvas')>()),
  AttachmentCanvasContainer: (props: unknown) => {
    containerSpy(props);
    return null;
  },
  useAttachmentCanvas: () => ({ content: canvasContent, closeCanvas }),
}));

vi.mock('../../../hooks/attachment/useMcpAppHostAdapter', () => ({
  useMcpAppHostAdapter: (displayMode: string) => hostAdapterSpy(displayMode),
}));

const renderWithPolicy = (policy: MarkdownImagePolicy, node: ReactNode) =>
  render(
    <MarkdownImagePolicyProvider policy={policy}>
      {node}
    </MarkdownImagePolicyProvider>,
  );

describe('McpAppCanvasContainer', () => {
  beforeEach(() => {
    containerSpy.mockClear();
    hostAdapterSpy.mockReset();
    closeCanvas.mockClear();
    canvasContent = { type: 'text' };
  });

  it('passes the live fullscreen host context and forwards the other props', () => {
    const hostContext = { theme: 'dark' };
    hostAdapterSpy.mockReturnValue({ hostContext });

    render(<McpAppCanvasContainer isMobile />);

    expect(hostAdapterSpy).toHaveBeenCalledWith('fullscreen');
    expect(containerSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        isMobile: true,
        mcpAppHostContext: hostContext,
      }),
    );
  });

  it('hands over the new host context when the theme changes', () => {
    hostAdapterSpy.mockReturnValue({ hostContext: { theme: 'dark' } });
    const { rerender } = render(<McpAppCanvasContainer />);

    hostAdapterSpy.mockReturnValue({ hostContext: { theme: 'light' } });
    rerender(<McpAppCanvasContainer isMobile={false} />);

    expect(containerSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ mcpAppHostContext: { theme: 'light' } }),
    );
  });

  describe('image revocation', () => {
    beforeEach(() => {
      hostAdapterSpy.mockReturnValue({ hostContext: {} });
    });

    it('renders an image from an allowed origin', () => {
      canvasContent = {
        type: AttachmentContentType.Image,
        url: 'https://cdn.example/a.png',
      };

      renderWithPolicy(
        { isImageAllowed: () => true },
        <McpAppCanvasContainer />,
      );

      expect(containerSpy).toHaveBeenCalledOnce();
      expect(closeCanvas).not.toHaveBeenCalled();
    });

    it('closes and does not render an image whose origin is no longer allowed', () => {
      canvasContent = {
        type: AttachmentContentType.Image,
        url: 'https://cdn.example/a.png',
      };

      renderWithPolicy(
        { isImageAllowed: () => false },
        <McpAppCanvasContainer />,
      );

      expect(containerSpy).not.toHaveBeenCalled();
      expect(closeCanvas).toHaveBeenCalledOnce();
    });

    it('drops a saved mixed group before the frame can render with a revoked image', () => {
      canvasContent = {
        type: AttachmentContentType.GroupedVisualizer,
        attachments: [
          { mimeType: 'application/pdf', url: 'https://files.example/a.pdf' },
          { mimeType: 'Image/PNG', url: 'https://cdn.example/asset' },
        ],
      };
      const view = (allowed: boolean) => (
        <MarkdownImagePolicyProvider policy={{ isImageAllowed: () => allowed }}>
          <McpAppCanvasContainer />
        </MarkdownImagePolicyProvider>
      );
      const { rerender } = render(view(true));
      expect(containerSpy).toHaveBeenCalledOnce();
      expect(closeCanvas).not.toHaveBeenCalled();

      containerSpy.mockClear();
      rerender(view(false));
      expect(containerSpy).not.toHaveBeenCalled();
      expect(closeCanvas).toHaveBeenCalledOnce();
    });

    it('keeps a local blob image open regardless of policy', () => {
      canvasContent = {
        type: AttachmentContentType.Image,
        url: 'blob:http://localhost/abc',
      };

      renderWithPolicy(
        { isImageAllowed: () => false },
        <McpAppCanvasContainer />,
      );

      expect(containerSpy).toHaveBeenCalledOnce();
      expect(closeCanvas).not.toHaveBeenCalled();
    });

    it('does not touch non-image content', () => {
      renderWithPolicy(
        { isImageAllowed: () => false },
        <McpAppCanvasContainer />,
      );

      expect(containerSpy).toHaveBeenCalledOnce();
      expect(closeCanvas).not.toHaveBeenCalled();
    });
  });
});
