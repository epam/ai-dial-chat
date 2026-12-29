import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import {
  CodeBlockTheme,
  MarkdownImagePolicyProvider,
  MessageRole,
  type ApplicationVisualizerRegistry,
  type Message,
} from '@epam/ai-dial-chat-shared';
import {
  findMcpAppForMessage,
  type McpAppToolRef,
} from '@epam/ai-dial-mcp-apps';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AttachmentsI18nKeys,
  BasicI18nKeys,
  ButtonsI18nKeys,
  ChatI18nKeys,
  CitationsI18nKeys,
} from '../../../constants/translation-keys';
import * as useUiFeatureModule from '../../../hooks/useUiFeature';
import ConversationMessageItem from '../ConversationMessageItem';
import {
  USER_MESSAGE,
  defaultProps,
} from './conversation-message-item-fixtures';
import {
  capturedCodeBlockTheme,
  capturedLabels,
  mockOpenCanvas,
  mockThemeState,
  resetCapturedMessageItemProps,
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

  describe('ConversationMessageItem — code block scheme', () => {
    it.each([
      ['a light custom theme', 'acme-day', 'light', CodeBlockTheme.Light],
      ['a dark custom theme', 'acme-night', 'dark', CodeBlockTheme.Dark],
    ])(
      'renders code blocks in the scheme of %s',
      (_case, currentTheme, colorScheme, expected) => {
        Object.assign(mockThemeState, { currentTheme, colorScheme });

        render(<ConversationMessageItem {...defaultProps} />);

        expect(capturedCodeBlockTheme).toBe(expected);
      },
    );
  });

  /*
   * A file tile that opens the canvas and its corner download button are two
   * controls; giving both the download label made them indistinguishable to
   * assistive technology.
   */
  describe('ConversationMessageItem — attachment tile labels', () => {
    it('names a canvas-opening tile and its download button separately', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          onAttachmentClick={vi.fn()}
        />,
      );

      expect(
        screen.getByRole('button', { name: ButtonsI18nKeys.OpenInCanvas }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', { name: AttachmentsI18nKeys.Download }),
      ).toBeTruthy();
      expect(capturedLabels).toMatchObject({
        attachmentClickLabel: ButtonsI18nKeys.OpenInCanvas,
        attachmentDownloadLabel: AttachmentsI18nKeys.Download,
      });
    });

    it('names a tile that downloads by the download label', () => {
      render(<ConversationMessageItem {...defaultProps} />);

      expect(capturedLabels).toMatchObject({
        attachmentClickLabel: AttachmentsI18nKeys.Download,
        attachmentDownloadLabel: AttachmentsI18nKeys.Download,
      });
    });

    it('translates the image tile loading announcement', () => {
      render(<ConversationMessageItem {...defaultProps} />);

      expect(capturedLabels?.attachmentImageLoadingLabel).toBe(
        AttachmentsI18nKeys.ImageLoadingLabel,
      );
    });

    it('translates the message regions and the avatar fallback', () => {
      render(<ConversationMessageItem {...defaultProps} />);

      expect(capturedLabels).toMatchObject({
        userMessageAriaLabel: ChatI18nKeys.UserMessageAriaLabel,
        assistantMessageAriaLabel: ChatI18nKeys.AssistantMessageAriaLabel,
        deploymentIconFallbackLabel: ChatI18nKeys.DeploymentIconFallback,
      });
    });

    it('translates the image tile loading announcement of a message being edited', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          editingMessageIndexes={new Set([defaultProps.index])}
        />,
      );

      /* The edit composer suspends in these tests, so the bubble rendered is its fallback. */
      expect(capturedLabels?.attachmentImageLoadingLabel).toBe(
        AttachmentsI18nKeys.ImageLoadingLabel,
      );
    });
  });

  describe('ConversationMessageItem — reference-only attachments', () => {
    const ASSISTANT_WITH_REFERENCE: Message = {
      role: MessageRole.Assistant,
      content: 'Dinosaurs first appeared in the Triassic.',
      timestamp: '2024-01-01T00:00:02Z',
      custom_content: {
        attachments: [
          {
            title: 'livescience.com',
            type: 'text/markdown',
            data: 'Dinosaurs first appeared in the Triassic Period.',
            reference_url: 'https://example.com/redirect/a',
            reference_type: 'text/markdown',
          },
        ],
      },
    };

    it('excludes the reference-only attachment from the tray', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={ASSISTANT_WITH_REFERENCE}
          index={1}
        />,
      );
      expect(screen.queryByLabelText(AttachmentsI18nKeys.Download)).toBeNull();
    });

    it('keeps the citation card for a PDF-page reference chip', async () => {
      const onPreviewReference = vi.fn();
      const message: Message = {
        role: MessageRole.Assistant,
        content: 'Dinosaurs first appeared in the Triassic.',
        timestamp: '2024-01-01T00:00:02Z',
        custom_content: {
          attachments: [
            {
              title: 'report.pdf',
              type: 'application/pdf',
              reference_url: 'files/bucket/report.pdf#page=2',
              reference_type: 'application/pdf',
            },
          ],
        },
      };
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={message}
          index={1}
          onPreviewReference={onPreviewReference}
        />,
      );

      await userEvent.click(
        screen.getByRole('button', {
          name: CitationsI18nKeys.MarkerAriaLabelWithPage,
        }),
      );

      expect(screen.getByRole('dialog')).toBeTruthy();
      expect(
        screen.getByRole('button', { name: BasicI18nKeys.Preview }),
      ).toBeTruthy();
      expect(onPreviewReference).not.toHaveBeenCalled();
      expect(mockOpenCanvas).not.toHaveBeenCalled();
    });

    it('keeps both reference links available without loading the external image', () => {
      const msg = {
        ...ASSISTANT_WITH_REFERENCE,
        custom_content: {
          attachments: [
            ...(ASSISTANT_WITH_REFERENCE.custom_content?.attachments ?? []),
            {
              title: 'Image',
              reference_url: 'https://cdn.example/picture.png',
            },
          ],
        },
      };
      const view = (allowed: boolean) => (
        <MarkdownImagePolicyProvider policy={{ isImageAllowed: () => allowed }}>
          <ConversationMessageItem {...defaultProps} msg={msg} index={1} />
        </MarkdownImagePolicyProvider>
      );
      const { rerender } = render(view(true));
      const markers = () =>
        screen.getAllByRole('button', {
          name: CitationsI18nKeys.MarkerAriaLabel,
        });
      expect(markers()).toHaveLength(2);
      rerender(view(false));
      expect(markers()).toHaveLength(2);
      expect(screen.queryByRole('img', { name: 'Image' })).toBeNull();
    });

    it('renders a chip for the reference group', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={ASSISTANT_WITH_REFERENCE}
          index={1}
        />,
      );
      expect(
        screen.getByRole('button', { name: CitationsI18nKeys.MarkerAriaLabel }),
      ).toBeTruthy();
    });
  });

  describe('ConversationMessageItem — stopped generation', () => {
    const STOPPED_EMPTY_ASSISTANT: Message = {
      role: MessageRole.Assistant,
      content: '',
      timestamp: '2024-01-01T00:00:01Z',
      wasStoppedByUser: true,
    };

    it('matches the message to an MCP app once per message, not on every re-render', () => {
      const tools: McpAppToolRef[] = [];
      const assistantMessage: Message = {
        ...STOPPED_EMPTY_ASSISTANT,
        content: 'Hi',
      };
      const matchSpy = vi.mocked(findMcpAppForMessage);
      const { rerender } = render(
        <ConversationMessageItem
          {...defaultProps}
          msg={assistantMessage}
          index={1}
          mcpAppTools={tools}
        />,
      );
      const callsAfterMount = matchSpy.mock.calls.length;

      rerender(
        <ConversationMessageItem
          {...defaultProps}
          msg={assistantMessage}
          index={1}
          mcpAppTools={tools}
          isAssistantTyping
        />,
      );
      expect(matchSpy.mock.calls.length).toBe(callsAfterMount);

      rerender(
        <ConversationMessageItem
          {...defaultProps}
          msg={{ ...assistantMessage, content: 'Hi again' }}
          index={1}
          mcpAppTools={tools}
          isAssistantTyping
        />,
      );
      expect(matchSpy.mock.calls.length).toBe(callsAfterMount + 1);
    });

    it('shows the stopped-generating label for an empty stopped assistant message', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={STOPPED_EMPTY_ASSISTANT}
          index={1}
        />,
      );
      expect(screen.getByText('Stopped generating')).toBeTruthy();
    });

    it('shows the partial content (not the stopped label) when a stopped message has text', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={{ ...STOPPED_EMPTY_ASSISTANT, content: 'Partial answer' }}
          index={1}
        />,
      );
      expect(screen.getByText('Partial answer')).toBeTruthy();
      expect(screen.queryByText('Stopped generating')).toBeNull();
    });
  });

  describe('ConversationMessageItem — markdown file URLs', () => {
    it('rewrites DIAL file ids in assistant markdown images to download URLs', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={{
            role: MessageRole.Assistant,
            content:
              '![Silver Lake chart](files/9gRuhxHb/appdata/applications/public/demo/chart.png)',
            timestamp: '2024-01-01T00:00:02Z',
          }}
          index={1}
        />,
      );

      expect(
        screen
          .getByRole('img', { name: 'Silver Lake chart' })
          .getAttribute('src'),
      ).toBe(
        '/api/v1/files/download?bucket=9gRuhxHb&path=appdata%2Fapplications%2Fpublic%2Fdemo%2Fchart.png',
      );
    });

    it('replaces an external image in assistant markdown with the blocked placeholder', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={{
            role: MessageRole.Assistant,
            content: '![leak](https://attacker.example/x.png?d=secret)',
            timestamp: '2024-01-01T00:00:02Z',
          }}
          index={1}
        />,
      );

      expect(screen.queryByRole('img', { name: 'leak' })).toBeNull();
      expect(screen.getByText('External image blocked: leak')).toBeTruthy();
    });
  });

  describe('ConversationMessageItem — user message markdown', () => {
    const writeText = vi.fn(() => Promise.resolve());

    beforeEach(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText },
      });
    });

    it('renders a fenced code block in a user message', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={{ ...USER_MESSAGE, content: '```ts\nconst x = 1;\n```' }}
        />,
      );

      expect(screen.getByText('ts')).toBeTruthy();
      expect(screen.queryByText(/```/)).toBeNull();
    });

    it('copies the raw markdown source of a rendered user message', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={{ ...USER_MESSAGE, content: '**bold**' }}
        />,
      );

      expect(screen.getByText('bold').tagName).toBe('STRONG');
      fireEvent.click(screen.getByRole('button', { name: 'Copy message' }));

      expect(writeText).toHaveBeenCalledWith('**bold**');
    });

    it('rewrites DIAL file ids in user markdown links to download URLs', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={{
            ...USER_MESSAGE,
            content: '[the chart](files/9gRuhxHb/uploads/chart.png)',
          }}
        />,
      );

      expect(
        screen.getByRole('link', { name: 'the chart' }).getAttribute('href'),
      ).toBe('/api/v1/files/download?bucket=9gRuhxHb&path=uploads%2Fchart.png');
    });
  });
});
