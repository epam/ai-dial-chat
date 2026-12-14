import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import {
  MessageRole,
  triggerAnchorDownload,
  type Message,
} from '@epam/ai-dial-chat-shared';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as useUiFeatureModule from '../../../hooks/useUiFeature';
import ConversationMessageItem from '../ConversationMessageItem';
import { defaultProps } from './conversation-message-item-fixtures';
import { resetCapturedMessageItemProps } from './conversation-message-item-mocks';

const mockResolveText = vi.fn();

vi.mock('@epam/ai-dial-chat-hooks/attachments', async (importOriginal) =>
  (await import('./conversation-message-item-mocks')).mockChatHooks(
    importOriginal,
  ),
);

vi.mock(
  '@epam/ai-dial-chat-hooks/file-manager-canvas',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('@epam/ai-dial-chat-hooks/file-manager-canvas')
    >()),
    resolveInlineHtmlWidgetText: (...args: unknown[]) =>
      mockResolveText(...args),
  }),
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

vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-shared')>()),
  useIsMobile: () => false,
  triggerAnchorDownload: vi.fn(),
}));

vi.mock('../../../hooks/attachment/useApplicationVisualizers', () => ({
  useApplicationVisualizers: () => ({}),
}));

vi.mock('@epam/ai-dial-conversation-stages', async () =>
  (await import('./conversation-message-item-mocks')).mockConversationStages(),
);

vi.mock('@epam/ai-dial-conversation-input', async (importOriginal) =>
  (await import('./conversation-message-item-mocks')).mockConversationInput(
    importOriginal,
  ),
);

const WIDGET_TYPE = 'text/html;profile=dial-inline';
const ACTIONS_LABEL = 'attachmentCanvas.inlineHtmlActionsLabel';

const assistantWith = (
  attachments: NonNullable<Message['custom_content']>['attachments'],
): Message => ({
  role: MessageRole.Assistant,
  content: 'Here you go.',
  timestamp: '2024-01-01T00:00:02Z',
  custom_content: { attachments },
});

const widgetDto = (title: string) => ({
  title,
  type: WIDGET_TYPE,
  url: `files/bucket/${title}`,
});

describe('ConversationMessageItem — inline HTML widgets', () => {
  const onAttachmentClick = vi.fn();

  const renderItem = (props?: Record<string, unknown>) =>
    render(
      <ConversationMessageItem
        {...defaultProps}
        msg={assistantWith([widgetDto('report.html')])}
        index={1}
        isInlineHtmlWidgetsEnabled
        onAttachmentClick={onAttachmentClick}
        {...props}
      />,
    );

  beforeEach(() => {
    resetCapturedMessageItemProps();
    mockResolveText.mockResolvedValue('<p>hello</p>');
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

  it('shows the widget and no tray tile for a finished assistant message', async () => {
    renderItem();

    expect(await screen.findByTitle('report.html')).toBeTruthy();
    expect(screen.getByRole('toolbar', { name: ACTIONS_LABEL })).toBeTruthy();
    expect(screen.queryByTitle('report')).toBeNull();
  });

  it('loads the widget text through the host resolver for that attachment', async () => {
    renderItem();

    await screen.findByTitle('report.html');

    expect(mockResolveText).toHaveBeenCalledOnce();
    expect(mockResolveText.mock.calls[0][0]).toMatchObject({
      name: 'report.html',
      contentType: WIDGET_TYPE,
    });
  });

  it('keeps the attachment as a tile when the feature is off', () => {
    renderItem({ isInlineHtmlWidgetsEnabled: false });

    expect(screen.getByTitle('report')).toBeTruthy();
    expect(screen.queryByRole('toolbar', { name: ACTIONS_LABEL })).toBeNull();
    expect(mockResolveText).not.toHaveBeenCalled();
  });

  it('shows widgets in a message loaded from history, not only the last one', async () => {
    renderItem({ index: 0, totalCount: 4 });

    expect(await screen.findByTitle('report.html')).toBeTruthy();
  });

  it('shows no widget while the message streams and shows it once it finishes', async () => {
    const { rerender } = renderItem({ isAssistantTyping: true, totalCount: 2 });

    expect(screen.getByTitle('report')).toBeTruthy();
    expect(screen.queryByRole('toolbar', { name: ACTIONS_LABEL })).toBeNull();

    rerender(
      <ConversationMessageItem
        {...defaultProps}
        msg={assistantWith([widgetDto('report.html')])}
        index={1}
        isAssistantTyping={false}
        isInlineHtmlWidgetsEnabled
        onAttachmentClick={onAttachmentClick}
      />,
    );

    expect(await screen.findByTitle('report.html')).toBeTruthy();
    expect(screen.queryByTitle('report')).toBeNull();
  });

  it('keeps the loaded widget when the conversation is reloaded into equal but new message objects', async () => {
    const { rerender } = renderItem();
    const iframe = await screen.findByTitle('report.html');

    rerender(
      <ConversationMessageItem
        {...defaultProps}
        msg={assistantWith([widgetDto('report.html')])}
        index={1}
        isInlineHtmlWidgetsEnabled
        onAttachmentClick={onAttachmentClick}
      />,
    );
    await act(async () => undefined);

    expect(mockResolveText).toHaveBeenCalledOnce();
    expect(screen.getByTitle('report.html')).toBe(iframe);
  });

  it('renders several widgets in attachment order', async () => {
    renderItem({
      msg: assistantWith([widgetDto('a.html'), widgetDto('b.html')]),
    });

    await screen.findAllByRole('toolbar', { name: ACTIONS_LABEL });

    expect(
      screen.getAllByText(/^[ab]\.html$/).map((node) => node.textContent),
    ).toEqual(['a.html', 'b.html']);
  });

  it('keeps other attachments as tiles in their original order', async () => {
    renderItem({
      msg: assistantWith([
        {
          title: 'notes.pdf',
          type: 'application/pdf',
          url: 'files/bucket/n.pdf',
        },
        widgetDto('report.html'),
        { title: 'page.html', type: 'text/html', url: 'files/bucket/p.html' },
      ]),
    });

    await screen.findByTitle('report.html');

    const tiles = [screen.getByTitle('notes'), screen.getByTitle('page')];
    expect(tiles[0].compareDocumentPosition(tiles[1])).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(screen.queryByTitle('report')).toBeNull();
  });

  it('puts the attachment back in the tray when its text is over the limit or missing', async () => {
    mockResolveText.mockResolvedValue(null);

    renderItem();

    expect(await screen.findByTitle('report')).toBeTruthy();
    expect(screen.queryByRole('toolbar', { name: ACTIONS_LABEL })).toBeNull();
  });

  it('shows the load error and keeps the actions when the text cannot be fetched', async () => {
    mockResolveText.mockRejectedValue(new Error('boom'));

    renderItem();

    expect(
      await screen.findAllByText('attachmentCanvas.inlineHtmlLoadErrorLabel'),
    ).not.toHaveLength(0);
    const toolbar = screen.getByRole('toolbar', { name: ACTIONS_LABEL });
    expect(
      within(toolbar).getByRole('button', { name: 'buttons.download' }),
    ).toBeTruthy();
  });

  it('downloads the attachment with an .html name when its title has no extension', async () => {
    renderItem({ msg: assistantWith([widgetDto('report')]) });

    const toolbar = await screen.findByRole('toolbar', { name: ACTIONS_LABEL });
    await userEvent.click(
      within(toolbar).getByRole('button', { name: 'buttons.download' }),
    );

    expect(triggerAnchorDownload).toHaveBeenCalledOnce();
    expect(vi.mocked(triggerAnchorDownload).mock.calls[0][1]).toBe(
      'report.html',
    );
  });

  it('opens the same attachment in the canvas with the message-scoped handler', async () => {
    renderItem();

    const toolbar = await screen.findByRole('toolbar', { name: ACTIONS_LABEL });
    await userEvent.click(
      within(toolbar).getByRole('button', { name: 'buttons.openInCanvas' }),
    );

    expect(onAttachmentClick).toHaveBeenCalledOnce();
    expect(onAttachmentClick.mock.calls[0][0]).toMatchObject({
      name: 'report.html',
      contentType: WIDGET_TYPE,
    });
    expect(onAttachmentClick.mock.calls[0][1]).toBe(1);
  });

  it('replaces the iframe with the opened-in-canvas message when its canvas key is selected', async () => {
    const { rerender } = renderItem();
    const toolbar = await screen.findByRole('toolbar', { name: ACTIONS_LABEL });
    await userEvent.click(
      within(toolbar).getByRole('button', { name: 'buttons.openInCanvas' }),
    );
    const { id } = onAttachmentClick.mock.calls[0][0] as { id: string };
    expect(screen.getByTitle('report.html')).toBeTruthy();

    rerender(
      <ConversationMessageItem
        {...defaultProps}
        msg={assistantWith([widgetDto('report.html')])}
        index={1}
        isInlineHtmlWidgetsEnabled
        onAttachmentClick={onAttachmentClick}
        selectedAttachmentKey={`1:${id}`}
      />,
    );

    expect(screen.queryByTitle('report.html')).toBeNull();
    expect(
      screen.getAllByText('attachmentCanvas.openedInCanvasLabel').length,
    ).toBeGreaterThan(0);
  });

  it('does not treat another message key as opened in the canvas', async () => {
    renderItem({ selectedAttachmentKey: '0:whatever' });

    expect(await screen.findByTitle('report.html')).toBeTruthy();
    expect(
      screen.queryByText('attachmentCanvas.openedInCanvasLabel'),
    ).toBeNull();
  });

  it('never makes a widget of a user message attachment', () => {
    renderItem({
      msg: {
        role: MessageRole.User,
        content: 'Hi',
        timestamp: '2024-01-01T00:00:00Z',
        custom_content: { attachments: [widgetDto('report.html')] },
      },
      index: 0,
    });

    expect(screen.getByTitle('report')).toBeTruthy();
    expect(screen.queryByRole('toolbar', { name: ACTIONS_LABEL })).toBeNull();
  });

  it('keeps the tile when the host gives no canvas handler', () => {
    renderItem({ onAttachmentClick: undefined });

    expect(screen.getByTitle('report')).toBeTruthy();
    expect(screen.queryByRole('toolbar', { name: ACTIONS_LABEL })).toBeNull();
  });
});
