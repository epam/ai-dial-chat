import { AttachmentContentType } from '@epam/ai-dial-attachment-canvas';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import {
  MessageRole,
  type ApplicationVisualizerRegistry,
  type Message,
} from '@epam/ai-dial-chat-shared';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ButtonsI18nKeys,
  ChatI18nKeys,
} from '../../../constants/translation-keys';
import * as useUiFeatureModule from '../../../hooks/useUiFeature';
import ConversationMessageItem from '../ConversationMessageItem';
import {
  USER_MESSAGE,
  defaultProps,
} from './conversation-message-item-fixtures';
import {
  capturedActions,
  capturedLabels,
  mockOpenCanvas,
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

  describe('ConversationMessageItem — form buttons', () => {
    const ASSISTANT_WITH_BUTTONS: Message = {
      role: MessageRole.Assistant,
      content: 'Pick one',
      timestamp: '2024-01-01T00:00:01Z',
      custom_content: {
        form_schema: {
          type: 'object',
          properties: {
            button: {
              'dial:widget': 'buttons',
              oneOf: [
                {
                  const: 0,
                  title: 'Approve',
                  'dial:widgetOptions': {
                    populateText: 'Approve',
                    submit: true,
                    confirmationMessage: null,
                  },
                },
              ],
            },
          },
        },
      },
    } as Message;

    const renderWithButtons = (
      onSelectStarter: () => void,
      isStarterSelectionDisabled?: boolean,
    ) =>
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={ASSISTANT_WITH_BUTTONS}
          index={1}
          onSelectStarter={onSelectStarter}
          isStarterSelectionDisabled={isStarterSelectionDisabled}
        />,
      );

    it('forwards a form button click to onSelectStarter', async () => {
      const onSelectStarter = vi.fn();
      renderWithButtons(onSelectStarter);

      await userEvent.click(screen.getByRole('button', { name: 'Approve' }));

      expect(onSelectStarter).toHaveBeenCalledOnce();
    });

    it('renders the form buttons disabled when isStarterSelectionDisabled is set (#6878)', async () => {
      const onSelectStarter = vi.fn();
      renderWithButtons(onSelectStarter, true);

      const button = screen.getByRole('button', { name: 'Approve' });
      await userEvent.click(button);

      expect((button as HTMLButtonElement).disabled).toBe(true);
      expect(onSelectStarter).not.toHaveBeenCalled();
    });
  });

  describe('ConversationMessageItem — message action gates', () => {
    const ASSISTANT_MESSAGE: Message = {
      role: MessageRole.Assistant,
      content: 'Hello there',
      timestamp: '2024-01-01T00:00:03Z',
    };

    it('includes edit/delete for a user message and like/dislike for an assistant message by default', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={USER_MESSAGE}
          onStartEdit={vi.fn()}
          onDeleteMessage={vi.fn()}
        />,
      );
      expect(capturedActions?.onEdit).toBeDefined();
      expect(capturedActions?.onDelete).toBeDefined();

      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={ASSISTANT_MESSAGE}
          index={1}
          onRegenerateMessage={vi.fn()}
          onRateMessage={vi.fn()}
          onDislikeMessage={vi.fn()}
        />,
      );
      expect(capturedActions?.onRegenerate).toBeDefined();
      expect(capturedActions?.onLike).toBeDefined();
      expect(capturedActions?.onDislike).toBeDefined();
    });

    it('omits onEdit when hide-edit-user-message is enabled', () => {
      vi.mocked(useUiFeatureModule.useUiFeature).mockImplementation(
        (feature) => feature === OverlayFeature.HideEditUserMessage,
      );
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={USER_MESSAGE}
          onStartEdit={vi.fn()}
        />,
      );
      expect(capturedActions?.onEdit).toBeUndefined();
    });

    it('omits onDelete when hide-delete-user-message is enabled', () => {
      vi.mocked(useUiFeatureModule.useUiFeature).mockImplementation(
        (feature) => feature === OverlayFeature.HideDeleteUserMessage,
      );
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={USER_MESSAGE}
          onDeleteMessage={vi.fn()}
        />,
      );
      expect(capturedActions?.onDelete).toBeUndefined();
    });

    it('omits onRegenerate when hide-regenerate-assistant-message is enabled', () => {
      vi.mocked(useUiFeatureModule.useUiFeature).mockImplementation(
        (feature) => feature === OverlayFeature.HideRegenerateAssistantMessage,
      );
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={ASSISTANT_MESSAGE}
          onRegenerateMessage={vi.fn()}
        />,
      );
      expect(capturedActions?.onRegenerate).toBeUndefined();
    });

    it('omits onLike and onDislike when likes is disabled', () => {
      vi.mocked(useUiFeatureModule.useUiFeature).mockImplementation(
        (feature) => feature !== OverlayFeature.Likes,
      );
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={ASSISTANT_MESSAGE}
          onRateMessage={vi.fn()}
          onDislikeMessage={vi.fn()}
        />,
      );
      expect(capturedActions?.onLike).toBeUndefined();
      expect(capturedActions?.onDislike).toBeUndefined();
    });
  });

  describe('ConversationMessageItem — send time in the action row', () => {
    it('shows a user message send time in the action toolbar when hasTimestamp is set', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={{ ...USER_MESSAGE, custom_content: undefined }}
          hasTimestamp
        />,
      );

      const time = within(screen.getByRole('toolbar')).getByRole('time');
      expect(time.getAttribute('datetime')).toBe(USER_MESSAGE.timestamp);
    });

    it('shows an assistant response send time after its action buttons', () => {
      const assistantMessage: Message = {
        role: MessageRole.Assistant,
        content: 'Hello there',
        timestamp: '2024-01-01T00:00:03Z',
      };
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={assistantMessage}
          index={1}
          onRegenerateMessage={vi.fn()}
          hasTimestamp
        />,
      );

      const toolbar = screen.getByRole('toolbar');
      const time = within(toolbar).getByRole('time');
      expect(time.getAttribute('datetime')).toBe(assistantMessage.timestamp);
      expect(toolbar.textContent?.endsWith(time.textContent ?? '')).toBe(true);
    });

    it('shows no send time by default', () => {
      render(<ConversationMessageItem {...defaultProps} msg={USER_MESSAGE} />);

      expect(screen.queryByRole('time')).toBeNull();
    });
  });

  describe('ConversationMessageItem — user message Copy action', () => {
    const writeText = vi.fn(() => Promise.resolve());

    beforeEach(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText },
      });
    });

    it('renders a Copy message button on a user message', () => {
      render(<ConversationMessageItem {...defaultProps} msg={USER_MESSAGE} />);
      expect(screen.getByRole('button', { name: 'Copy message' })).toBeTruthy();
    });

    it('keeps Copy message enabled while the assistant is typing', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={USER_MESSAGE}
          isAssistantTyping
        />,
      );
      expect(
        (
          screen.getByRole('button', {
            name: 'Copy message',
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false);
    });

    it('renders Copy message when edit and delete are hidden', () => {
      vi.mocked(useUiFeatureModule.useUiFeature).mockImplementation(
        (feature) =>
          feature === OverlayFeature.HideEditUserMessage ||
          feature === OverlayFeature.HideDeleteUserMessage,
      );
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={USER_MESSAGE}
          onStartEdit={vi.fn()}
          onDeleteMessage={vi.fn()}
        />,
      );
      expect(screen.queryByRole('button', { name: 'Edit message' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Copy message' })).toBeTruthy();
    });

    it('copies the full multiline content without editing or deleting the message', () => {
      const onStartEdit = vi.fn();
      const onDeleteMessage = vi.fn();
      const content = 'Line one\n\n- item a\n- item b';
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={{ ...USER_MESSAGE, content }}
          onStartEdit={onStartEdit}
          onDeleteMessage={onDeleteMessage}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Copy message' }));

      expect(writeText).toHaveBeenCalledWith(content);
      expect(onStartEdit).not.toHaveBeenCalled();
      expect(onDeleteMessage).not.toHaveBeenCalled();
      expect(screen.getByText(/Line one/)).toBeTruthy();
    });
  });

  describe('ConversationMessageItem — Markdown table actions', () => {
    const TABLE_MARKDOWN = '| Name | Value |\n| --- | --- |\n| Alpha | 1 |';

    it('passes localized table action labels to assistant tables', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={{
            role: MessageRole.Assistant,
            content: TABLE_MARKDOWN,
            timestamp: '2024-01-01T00:00:04Z',
          }}
          index={1}
        />,
      );

      expect(
        screen.getByRole('button', { name: ButtonsI18nKeys.Copy }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', { name: ButtonsI18nKeys.DownloadAsCsv }),
      ).toBeTruthy();
      expect(capturedLabels).toMatchObject({
        tableCopyLabel: ButtonsI18nKeys.Copy,
        tableCopiedLabel: ButtonsI18nKeys.Copied,
        tableDownloadCsvLabel: ButtonsI18nKeys.DownloadAsCsv,
        tableOpenInCanvasLabel: ButtonsI18nKeys.OpenInCanvas,
      });
      expect(capturedLabels?.tableScrollRegionAriaLabel).toBe(
        ChatI18nKeys.ScrollableTable,
      );
    });

    it('opens the canvas with only the selected table and a localized title when Open in Canvas is activated', () => {
      /*
       * The action button's Tooltip mounts via floating-ui, which requires
       * IntersectionObserver — absent by default in jsdom.
       */
      vi.stubGlobal(
        'IntersectionObserver',
        class {
          observe() {
            // No-op in JSDOM.
          }
          unobserve() {
            // No-op in JSDOM.
          }
          disconnect() {
            // No-op in JSDOM.
          }
        },
      );

      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={{
            role: MessageRole.Assistant,
            content: TABLE_MARKDOWN,
            timestamp: '2024-01-01T00:00:04Z',
          }}
          index={1}
        />,
      );

      fireEvent.click(
        screen.getByRole('button', { name: ButtonsI18nKeys.OpenInCanvas }),
      );

      expect(mockOpenCanvas).toHaveBeenCalledWith(
        {
          type: AttachmentContentType.MarkdownTable,
          text: '| Name | Value |\n| :-- | :-- |\n| Alpha | 1 |',
        },
        ChatI18nKeys.MarkdownTableTitle,
      );
      vi.unstubAllGlobals();
    });
  });
});
