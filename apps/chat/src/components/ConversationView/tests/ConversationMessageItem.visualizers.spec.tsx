import { AttachmentContentType } from '@epam/ai-dial-attachment-canvas';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import {
  MarkdownImagePolicyProvider,
  MessageRole,
  type ApplicationVisualizer,
  type ApplicationVisualizerRegistry,
  type Message,
} from '@epam/ai-dial-chat-shared';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as useUiFeatureModule from '../../../hooks/useUiFeature';
import ConversationMessageItem from '../ConversationMessageItem';
import { defaultProps } from './conversation-message-item-fixtures';
import {
  mockOpenCanvas,
  mockThemeState,
  resetCapturedMessageItemProps,
  visualizerSubscriptions,
} from './conversation-message-item-mocks';

vi.mock('@epam/ai-dial-chat-hooks/attachments', async (importOriginal) =>
  (await import('./conversation-message-item-mocks')).mockChatHooks(
    importOriginal,
  ),
);

vi.mock('@epam/ai-dial-mcp-apps', async (importOriginal) =>
  (await import('./conversation-message-item-mocks')).mockMcpApps(
    importOriginal,
  ),
);

vi.mock('../../../hooks/useUiFeature');

vi.mock('../../../hooks/attachment/useMcpAppHostAdapter', async () =>
  (await import('./conversation-message-item-mocks')).mockMcpAppHostAdapter(),
);

vi.mock('@epam/ai-dial-conversation-messages', async (importOriginal) =>
  (await import('./conversation-message-item-mocks')).mockConversationMessages(
    importOriginal,
  ),
);

vi.mock('@epam/ai-dial-attachment-canvas', async (importOriginal) =>
  (await import('./conversation-message-item-mocks')).mockAttachmentCanvas(
    importOriginal,
  ),
);

vi.mock('../../../context/ThemeContext', async () =>
  (await import('./conversation-message-item-mocks')).mockThemeContext(),
);

let isMobileMock = false;

vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-shared')>()),
  useIsMobile: () => isMobileMock,
}));

let applicationVisualizersMock: ApplicationVisualizerRegistry = {};

vi.mock('../../../hooks/attachment/useApplicationVisualizers', () => ({
  useApplicationVisualizers: () => applicationVisualizersMock,
}));

vi.mock('@epam/ai-dial-visualizer-connector', async (importOriginal) =>
  (await import('./conversation-message-item-mocks')).mockVisualizerConnector(
    importOriginal,
  ),
);

vi.mock('@epam/ai-dial-conversation-stages', async () =>
  (await import('./conversation-message-item-mocks')).mockConversationStages(),
);

vi.mock('@epam/ai-dial-conversation-input', async (importOriginal) =>
  (await import('./conversation-message-item-mocks')).mockConversationInput(
    importOriginal,
  ),
);

describe('ConversationMessageItem', () => {
  beforeEach(() => {
    applicationVisualizersMock = {};
    isMobileMock = false;
    resetCapturedMessageItemProps();
    vi.mocked(useUiFeatureModule.useUiFeature).mockImplementation(
      (feature) =>
        feature !== OverlayFeature.HideEditUserMessage &&
        feature !== OverlayFeature.HideRegenerateAssistantMessage &&
        feature !== OverlayFeature.HideDeleteUserMessage &&
        feature !== OverlayFeature.AlwaysShowCitationCard,
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('ConversationMessageItem — application visualizers', () => {
    const ASSISTANT_WITH_ATTACHMENTS: Message = {
      role: MessageRole.Assistant,
      content: 'Here is the figure.',
      timestamp: '2024-01-01T00:00:02Z',
      custom_content: {
        attachments: [
          {
            title: 'figure.viz',
            type: 'application/x-my-viz',
            url: 'files/bucket/figure.viz',
          },
          {
            title: 'notes.pdf',
            type: 'application/pdf',
            url: 'files/bucket/notes.pdf',
          },
        ],
      },
    };

    const registryWith = (
      overrides?: Partial<ApplicationVisualizer>,
    ): ApplicationVisualizerRegistry => ({
      'app-1': {
        title: 'my-viz',
        url: 'https://viz.example.com',
        contentType: 'application/x-my-viz',
        height: 600,
        ...overrides,
      },
    });

    const renderItem = (props?: Record<string, unknown>) =>
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={ASSISTANT_WITH_ATTACHMENTS}
          index={1}
          effectiveDeploymentId="app-1"
          openedInCanvasLabel="Opened in Canvas"
          {...props}
        />,
      );

    it('renders the inline visualizer when the deployment matches an entry', () => {
      applicationVisualizersMock = registryWith();

      renderItem();

      expect(screen.getByText('my-viz')).toBeTruthy();
      expect(screen.getByTitle('my-viz')).toBeTruthy();
    });

    it('keeps the frame for appends and replaces it when a mixed group loses an image', () => {
      applicationVisualizersMock = registryWith({ contentType: undefined });
      const view = (allowed: boolean, append: boolean) => (
        <MarkdownImagePolicyProvider
          policy={{
            isImageAllowed: (_url, { isSameOrigin }) => isSameOrigin || allowed,
          }}
        >
          <ConversationMessageItem
            {...defaultProps}
            msg={{
              ...ASSISTANT_WITH_ATTACHMENTS,
              custom_content: {
                attachments: [
                  {
                    title: 'chart.png',
                    type: 'image/png',
                    url: 'https://cdn.example/chart.png',
                  },
                  {
                    title: 'notes.pdf',
                    type: 'application/pdf',
                    url: 'files/b/notes.pdf',
                  },
                  ...(append
                    ? [
                        {
                          title: 'extra.pdf',
                          type: 'application/pdf',
                          url: 'files/b/extra.pdf',
                        },
                      ]
                    : []),
                ],
              },
            }}
            index={1}
            effectiveDeploymentId="app-1"
          />
        </MarkdownImagePolicyProvider>
      );
      const { rerender } = render(view(true, false));
      const first = screen.getByTitle('my-viz');
      rerender(view(true, true));
      expect(screen.getByTitle('my-viz')).toBe(first);
      rerender(view(false, true));
      expect(screen.getByTitle('my-viz')).not.toBe(first);
    });

    it('hides the inline header title when the entry sets withoutTitle', () => {
      applicationVisualizersMock = registryWith({ withoutTitle: true });

      renderItem();

      expect(screen.queryByText('my-viz')).toBeNull();
      expect(screen.getByTitle('my-viz')).toBeTruthy();
      expect(
        screen.getByRole('button', { name: 'attachmentCanvas.expandAppLabel' }),
      ).toBeTruthy();
    });

    it('renders the inline frame without its border when the entry sets borderless', () => {
      applicationVisualizersMock = registryWith({ borderless: true });

      renderItem();

      const toolbar = screen.getByRole('toolbar', {
        name: 'attachmentCanvas.visualizerActionsAriaLabel',
      });
      // eslint-disable-next-line testing-library/no-node-access -- the frame root is a presentational wrapper with no accessible role to query
      const frame = toolbar.closest('.overflow-hidden');

      expect(frame?.classList.contains('border')).toBe(false);
    });

    it('forwards a SEND_MESSAGE from the inline visualizer to onVisualizerSendMessage', () => {
      applicationVisualizersMock = registryWith();
      const onVisualizerSendMessage = vi.fn();

      renderItem({ onVisualizerSendMessage });
      act(() => {
        visualizerSubscriptions.get('my-viz/SEND_MESSAGE')?.({
          message: 'Next page',
        });
      });

      expect(onVisualizerSendMessage).toHaveBeenCalledWith('Next page');
    });

    it('renders no inline visualizer when the registry is empty', () => {
      renderItem();

      expect(screen.queryByText('my-viz')).toBeNull();
    });

    it('renders no inline visualizer when the deployment id is absent from the registry', () => {
      applicationVisualizersMock = registryWith();

      renderItem({ effectiveDeploymentId: 'other-app' });

      expect(screen.queryByText('my-viz')).toBeNull();
    });

    it('keeps the unclaimed attachment in the tray and drops the claimed one', () => {
      applicationVisualizersMock = registryWith();

      renderItem();

      /*
       * The tile splits the name — `DialFileName` renders the base name as the
       * element's text and title, with the extension alongside it.
       */
      expect(screen.getByTitle('notes')).toBeTruthy();
      expect(screen.queryByTitle('figure')).toBeNull();
    });

    it('mounts no inline visualizer until the theme catalog has loaded', () => {
      applicationVisualizersMock = registryWith();
      Object.assign(mockThemeState, { isLoading: true });

      renderItem();

      /*
       * Before the catalog a custom theme's scheme is only a guess, and the
       * frame reads its payload once, after the handshake.
       */
      expect(screen.queryByTitle('my-viz')).toBeNull();
    });

    it('claims every URL attachment when the entry declares no contentType', () => {
      applicationVisualizersMock = registryWith({ contentType: undefined });

      renderItem();

      expect(screen.queryByTitle('notes')).toBeNull();
      expect(screen.queryByTitle('figure')).toBeNull();
    });

    it('opens the canvas with the grouped content and its message-scoped key', async () => {
      applicationVisualizersMock = registryWith();

      renderItem();
      await userEvent.click(
        screen.getByRole('button', { name: 'attachmentCanvas.expandAppLabel' }),
      );

      expect(mockOpenCanvas).toHaveBeenCalledOnce();
      const [content, panelTitle, canvasKey] = mockOpenCanvas.mock.calls[0];
      expect(content).toMatchObject({
        type: AttachmentContentType.GroupedVisualizer,
        url: 'https://viz.example.com',
        visualizerName: 'my-viz',
      });
      expect(content.attachments).toHaveLength(1);
      expect(content.attachments[0].mimeType).toBe('application/x-my-viz');
      /*
       * Absolute, not the host-relative path the same resolver hands same-origin
       * callers: a relative URL posted into the iframe would resolve against the
       * visualizer's own origin.
       */
      expect(content.attachments[0].url).toBe(
        'http://localhost:3000/api/v1/files/download?bucket=bucket&path=figure.viz',
      );
      expect(content.layout).toMatchObject({
        themeId: 'dark',
        colorScheme: 'dark',
        height: 600,
      });
      expect(panelTitle).toBe('my-viz');
      expect(canvasKey).toBe('1:grouped-visualizer');
    });

    it('replaces the inline frame with the opened-in-canvas placeholder', () => {
      applicationVisualizersMock = registryWith();

      renderItem({ selectedAttachmentKey: '1:grouped-visualizer' });

      expect(screen.getAllByText('Opened in Canvas')).toHaveLength(2);
      expect(screen.queryByTitle('my-viz')).toBeNull();
    });

    it('keeps the opened-in-canvas status region mounted and fills it once the visualizer opens in the canvas', () => {
      applicationVisualizersMock = registryWith();

      const { rerender } = renderItem();
      const statusesBefore = screen.getAllByRole('status');
      expect(
        statusesBefore.some((node) => node.textContent === 'Opened in Canvas'),
      ).toBe(false);

      rerender(
        <ConversationMessageItem
          {...defaultProps}
          msg={ASSISTANT_WITH_ATTACHMENTS}
          index={1}
          effectiveDeploymentId="app-1"
          openedInCanvasLabel="Opened in Canvas"
          selectedAttachmentKey="1:grouped-visualizer"
        />,
      );

      const announcement = screen
        .getAllByRole('status')
        .find((node) => node.textContent === 'Opened in Canvas');
      expect(announcement).toBeTruthy();
      expect(statusesBefore).toContain(announcement);
    });
  });

  describe('ConversationMessageItem — application visualizer sizing and fallbacks', () => {
    const registry = (
      overrides?: Partial<ApplicationVisualizer>,
    ): ApplicationVisualizerRegistry => ({
      'app-1': {
        title: 'my-viz',
        url: 'https://viz.example.com',
        contentType: 'application/x-my-viz',
        height: 600,
        ...overrides,
      },
    });

    const renderWith = (
      attachments: { title: string; type: string; url: string }[],
      props?: Record<string, unknown>,
    ) =>
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={{
            role: MessageRole.Assistant,
            content: 'Here it is.',
            timestamp: '2024-01-01T00:00:02Z',
            custom_content: { attachments },
          }}
          index={1}
          effectiveDeploymentId="app-1"
          {...props}
        />,
      );

    it('uses mobileHeight on a mobile viewport', () => {
      isMobileMock = true;
      applicationVisualizersMock = registry({ mobileHeight: 320 });

      const { container } = renderWith([
        {
          title: 'figure.viz',
          type: 'application/x-my-viz',
          url: 'files/bucket/figure.viz',
        },
      ]);

      // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- asserting an inline pixel height on the unlabeled frame wrapper, which has no accessible role or text to query
      expect(container.querySelector('[style*="height: 320px"]')).toBeTruthy();
    });

    it('falls back to height on mobile when the entry declares no mobileHeight', () => {
      isMobileMock = true;
      applicationVisualizersMock = registry();

      const { container } = renderWith([
        {
          title: 'figure.viz',
          type: 'application/x-my-viz',
          url: 'files/bucket/figure.viz',
        },
      ]);

      // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- same unlabeled frame wrapper
      expect(container.querySelector('[style*="height: 600px"]')).toBeTruthy();
    });

    it('keeps a claimed attachment in the tray when no URL can be resolved for it', () => {
      applicationVisualizersMock = registry();

      renderWith([
        {
          title: 'resolvable.viz',
          type: 'application/x-my-viz',
          url: 'files/bucket/resolvable.viz',
        },
        {
          title: 'unresolvable.viz',
          type: 'application/x-my-viz',
          url: 'attachments/unresolvable.viz',
        },
      ]);

      /*
       * The inline surface still renders for the attachment that did resolve,
       * and the one that did not falls back to an ordinary tile rather than
       * disappearing from the message.
       */
      expect(screen.getByTitle('my-viz')).toBeTruthy();
      expect(screen.getByTitle('unresolvable')).toBeTruthy();
      expect(screen.queryByTitle('resolvable')).toBeNull();
    });

    it('renders no inline surface when nothing claimed resolves to a URL', () => {
      applicationVisualizersMock = registry();

      renderWith([
        {
          title: 'unresolvable.viz',
          type: 'application/x-my-viz',
          url: 'attachments/unresolvable.viz',
        },
      ]);

      expect(screen.queryByText('my-viz')).toBeNull();
      expect(screen.getByTitle('unresolvable')).toBeTruthy();
    });
  });
});
