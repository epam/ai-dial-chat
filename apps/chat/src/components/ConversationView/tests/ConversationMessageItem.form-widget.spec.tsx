import { MessageRole, type Message } from '@epam/ai-dial-chat-shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ChatI18nKeys } from '../../../constants/translation-keys';
import ConversationMessageItem from '../ConversationMessageItem';
import { defaultProps } from './conversation-message-item-fixtures';

vi.mock('../../../context/ThemeContext', async () =>
  (await import('./conversation-message-item-mocks')).mockThemeContext(),
);
vi.mock('../../../hooks/useUiFeature');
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
vi.mock('../../../hooks/attachment/useMcpAppHostAdapter', () => ({
  useMcpAppHostAdapter: () => ({ apiClient: {}, theme: 'dark', locale: 'en' }),
}));

vi.mock('../../../hooks/attachment/useApplicationVisualizers', () => ({
  useApplicationVisualizers: () => ({ visualizers: [], isLoading: false }),
}));
vi.mock('@epam/ai-dial-visualizer-connector', async (importOriginal) =>
  (await import('./conversation-message-item-mocks')).mockVisualizerConnector(
    importOriginal,
  ),
);
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-shared')>()),
}));

describe('ConversationMessageItem — message form_schema widgets', () => {
  const ASSISTANT_WITH_FORM_AND_BUTTONS: Message = {
    role: MessageRole.Assistant,
    content: 'Pick one',
    timestamp: '2024-01-01T00:00:01Z',
    custom_content: {
      form_schema: {
        type: 'object',
        title: 'Choose',
        properties: {
          button: {
            'dial:widget': 'buttons',
            oneOf: [
              {
                const: 0,
                title: 'Approve',
                'dial:widgetOptions': {
                  populateText: 'Approve it',
                  submit: true,
                  confirmationMessage: null,
                },
              },
              {
                const: 1,
                title: 'Decline',
                'dial:widgetOptions': {
                  populateText: null,
                  submit: true,
                  confirmationMessage: null,
                },
              },
            ],
          },
          note: { type: 'string', title: 'Note' },
        },
      },
    },
  } as Message;

  const props = {
    ...defaultProps,
    msg: ASSISTANT_WITH_FORM_AND_BUTTONS,
    index: 1,
    onSelectStarter: vi.fn(),
    onSubmitForm: vi.fn(),
  };

  it('keeps a single suggestion independent of a form in the same message', async () => {
    const onSubmitForm = vi.fn();
    const onSelectStarter = vi.fn();
    render(
      <ConversationMessageItem
        {...props}
        onSubmitForm={onSubmitForm}
        onSelectStarter={onSelectStarter}
      />,
    );
    await userEvent.type(
      screen.getByRole('textbox', { name: /Note/ }),
      'Reviewed',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(onSelectStarter).toHaveBeenCalledWith(
      expect.objectContaining({ const: 0 }),
      'button',
      undefined,
    );
    expect(onSubmitForm).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole('button', { name: ChatI18nKeys.FormSubmitLabel }),
    );
    expect(onSubmitForm).toHaveBeenCalledWith({ note: 'Reviewed' }, 'Choose');
    expect(onSelectStarter).toHaveBeenCalledOnce();
  });

  it('waits for the stream and preserves edits across re-renders', async () => {
    const { rerender } = render(
      <ConversationMessageItem {...props} isAssistantTyping />,
    );
    expect(screen.queryByText('Note')).toBeNull();
    rerender(<ConversationMessageItem {...props} />);
    await userEvent.type(
      screen.getByRole('textbox', { name: /Note/ }),
      'Draft',
    );
    rerender(<ConversationMessageItem {...props} msg={{ ...props.msg }} />);
    expect(screen.getByDisplayValue('Draft')).toBeTruthy();
  });

  it('restores only submitted fields and locks a historical form', () => {
    render(
      <ConversationMessageItem
        {...props}
        totalCount={3}
        submittedFormValues={{ note: 'Saved', button: 1 }}
      />,
    );
    expect(screen.getByDisplayValue('Saved')).toBeTruthy();
    expect(
      (
        screen.getByRole('button', {
          name: ChatI18nKeys.FormSubmitLabel,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
  });

  it('locks suggestions on submission and when reopening the saved turn', async () => {
    const onSelectStarter = vi.fn();
    const onSubmitForm = vi.fn();
    const { rerender, unmount } = render(
      <ConversationMessageItem
        {...props}
        onSubmitForm={onSubmitForm}
        onSelectStarter={onSelectStarter}
      />,
    );
    await userEvent.type(
      screen.getByRole('textbox', { name: /Note/ }),
      'Saved',
    );
    await userEvent.click(
      screen.getByRole('button', { name: ChatI18nKeys.FormSubmitLabel }),
    );
    expect(onSubmitForm).toHaveBeenCalledOnce();
    const history = (
      <ConversationMessageItem
        {...props}
        totalCount={4}
        submittedFormValues={onSubmitForm.mock.calls[0][0]}
        onSelectStarter={onSelectStarter}
      />
    );
    rerender(history);
    for (const name of ['Approve', 'Decline']) {
      const button = screen.getByRole('button', { name }) as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      await userEvent.click(button);
    }
    unmount();
    render(history);
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(onSelectStarter).not.toHaveBeenCalled();
  });

  it('locks the form and all suggestions after choosing a suggestion, including after reload', async () => {
    const onSelectStarter = vi.fn();
    const onSubmitForm = vi.fn();
    const item = (
      <ConversationMessageItem
        {...props}
        onSubmitForm={onSubmitForm}
        onSelectStarter={onSelectStarter}
      />
    );
    const { rerender, unmount } = render(item);
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(onSelectStarter).toHaveBeenCalledOnce();
    const history = (
      <ConversationMessageItem
        {...props}
        totalCount={4}
        submittedFormValues={{ button: 0 }}
        onSubmitForm={onSubmitForm}
        onSelectStarter={onSelectStarter}
      />
    );
    rerender(history);
    for (const name of ['Approve', 'Decline', ChatI18nKeys.FormSubmitLabel]) {
      const button = screen.getByRole('button', { name }) as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      await userEvent.click(button);
    }
    unmount();
    render(history);
    await userEvent.click(screen.getByRole('button', { name: 'Decline' }));
    expect(onSelectStarter).toHaveBeenCalledOnce();
    expect(onSubmitForm).not.toHaveBeenCalled();
  });

  it('preserves suggestions after a free-text reply', async () => {
    const onSelectStarter = vi.fn();
    render(
      <ConversationMessageItem
        {...props}
        totalCount={4}
        onSelectStarter={onSelectStarter}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(onSelectStarter).toHaveBeenCalledOnce();
  });

  it('disables both controls in a shared conversation', () => {
    render(<ConversationMessageItem {...props} isStarterSelectionDisabled />);
    for (const name of ['Approve', ChatI18nKeys.FormSubmitLabel]) {
      expect(
        (screen.getByRole('button', { name }) as HTMLButtonElement).disabled,
      ).toBe(true);
    }
  });

  it('keeps standalone suggestions active after a button reply', async () => {
    const onSelectStarter = vi.fn();
    const button = props.msg.custom_content?.form_schema?.properties?.button;
    if (!button) throw new Error('Missing button fixture');
    render(
      <ConversationMessageItem
        {...props}
        onSelectStarter={onSelectStarter}
        totalCount={4}
        submittedFormValues={{ button: 0 }}
        msg={{
          ...props.msg,
          custom_content: { form_schema: { properties: { button } } },
        }}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(onSelectStarter).toHaveBeenCalledOnce();
    expect(
      screen.queryByRole('button', { name: ChatI18nKeys.FormSubmitLabel }),
    ).toBeNull();
  });
});
