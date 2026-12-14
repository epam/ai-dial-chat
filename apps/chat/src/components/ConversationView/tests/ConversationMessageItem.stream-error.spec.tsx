import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import {
  MessageRole,
  type ApplicationVisualizerRegistry,
  type Message,
} from '@epam/ai-dial-chat-shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ButtonsI18nKeys,
  ChatI18nKeys,
} from '../../../constants/translation-keys';
import * as useUiFeatureModule from '../../../hooks/useUiFeature';
import ConversationMessageItem from '../ConversationMessageItem';
import { defaultProps } from './conversation-message-item-fixtures';
import { resetCapturedMessageItemProps } from './conversation-message-item-mocks';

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

  describe('ConversationMessageItem — stream error banner (issue #8979)', () => {
    const failedMessage = (streamErrorMessage: string): Message => ({
      role: MessageRole.Assistant,
      content: 'Partial answer',
      timestamp: '2024-01-01T00:00:02Z',
      streamErrorMessage,
    });

    const renderFailed = (
      streamErrorMessage: string,
      props: Partial<ComponentProps<typeof ConversationMessageItem>> = {},
    ) =>
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={failedMessage(streamErrorMessage)}
          index={3}
          onRegenerateMessage={vi.fn()}
          {...props}
        />,
      );

    it('shows the title and the localized fallback when the error carries no text', () => {
      renderFailed('');

      const alert = screen.getByRole('alert');
      expect(alert.textContent).toContain(ChatI18nKeys.StreamErrorTitle);
      expect(alert.textContent).toContain(ChatI18nKeys.StreamError);
    });

    it('shows upstream error text under the same title', () => {
      renderFailed('Rate limit exceeded');

      const alert = screen.getByRole('alert');
      expect(alert.textContent).toContain(ChatI18nKeys.StreamErrorTitle);
      expect(alert.textContent).toContain('Rate limit exceeded');
      expect(screen.queryByText(ChatI18nKeys.StreamError)).toBeNull();
    });

    it('lets a long unbroken error text wrap instead of overflowing the banner', () => {
      const longPath =
        'Access denied to the skill skills/5Cky3SaEsMKzmtxBLUw5gTUHRyoqLL3J13vRDkn3x4QtubPvqJ6gSSLknbMRBB8vcn/english-wording-check';
      renderFailed(longPath);

      const { className } = screen.getByText(longPath);

      expect(className).toContain('min-w-0');
      expect(className).toContain('wrap-anywhere');
    });

    it.each([
      { mobile: false, direction: 'ltr' },
      { mobile: true, direction: 'ltr' },
      { mobile: false, direction: 'rtl' },
      { mobile: true, direction: 'rtl' },
    ])(
      'keeps an unsaved answer beside its accessible warning ($mobile, $direction)',
      ({ mobile, direction }) => {
        isMobileMock = mobile;
        const warning =
          'The response could not be saved. Copy it before continuing.';
        render(
          <div dir={direction}>
            <ConversationMessageItem
              {...defaultProps}
              msg={failedMessage(warning)}
              index={3}
            />
          </div>,
        );
        expect(screen.getByText('Partial answer')).toBeTruthy();
        expect(screen.getByRole('alert').textContent).toContain(warning);
      },
    );

    it('renders no error banner for a successful message', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={{
            role: MessageRole.Assistant,
            content: 'Done',
            timestamp: '2024-01-01T00:00:02Z',
          }}
          onRegenerateMessage={vi.fn()}
        />,
      );

      expect(screen.queryByRole('alert')).toBeNull();
      expect(
        screen.queryByRole('button', { name: ButtonsI18nKeys.TryAgain }),
      ).toBeNull();
    });

    it('regenerates the failed message when Try again is clicked', async () => {
      const onRegenerateMessage = vi.fn();
      renderFailed('', { onRegenerateMessage });

      const alert = screen.getByRole('alert');
      const retry = screen.getByRole('button', {
        name: ButtonsI18nKeys.TryAgain,
      });
      expect(alert.contains(retry)).toBe(true);

      await userEvent.click(retry);

      expect(onRegenerateMessage).toHaveBeenCalledOnce();
      expect(onRegenerateMessage).toHaveBeenCalledWith(3);
    });

    it('regenerates the failed message when Try again is activated with the keyboard', async () => {
      const onRegenerateMessage = vi.fn();
      renderFailed('', { onRegenerateMessage });

      screen.getByRole('button', { name: ButtonsI18nKeys.TryAgain }).focus();
      await userEvent.keyboard('{Enter}');

      expect(onRegenerateMessage).toHaveBeenCalledWith(3);
    });

    it('hides Try again when hide-regenerate-assistant-message is enabled', () => {
      vi.mocked(useUiFeatureModule.useUiFeature).mockImplementation(
        (feature) => feature === OverlayFeature.HideRegenerateAssistantMessage,
      );
      renderFailed('');

      expect(screen.getByRole('alert')).toBeTruthy();
      expect(
        screen.queryByRole('button', { name: ButtonsI18nKeys.TryAgain }),
      ).toBeNull();
    });

    it('hides Try again when no regenerate handler is provided', () => {
      renderFailed('', { onRegenerateMessage: undefined });

      expect(
        screen.queryByRole('button', { name: ButtonsI18nKeys.TryAgain }),
      ).toBeNull();
    });

    it('disables Try again while the assistant is typing', async () => {
      const onRegenerateMessage = vi.fn();
      renderFailed('', { onRegenerateMessage, isAssistantTyping: true });

      const retry = screen.getByRole('button', {
        name: ButtonsI18nKeys.TryAgain,
      }) as HTMLButtonElement;
      expect(retry.disabled).toBe(true);

      await userEvent.click(retry);

      expect(onRegenerateMessage).not.toHaveBeenCalled();
    });

    it('keeps Try again reachable in a right-to-left layout without physical-direction classes', () => {
      render(
        <div dir="rtl">
          <ConversationMessageItem
            {...defaultProps}
            msg={failedMessage('')}
            index={3}
            onRegenerateMessage={vi.fn()}
          />
        </div>,
      );

      expect(
        screen.getByRole('button', { name: ButtonsI18nKeys.TryAgain }),
      ).toBeTruthy();
      const alertMarkup = screen.getByRole('alert').innerHTML;
      expect(alertMarkup).not.toMatch(/\b(ml|mr|pl|pr|left|right)-/);
      expect(alertMarkup).not.toMatch(/\btext-(left|right)\b/);
    });
  });
});
