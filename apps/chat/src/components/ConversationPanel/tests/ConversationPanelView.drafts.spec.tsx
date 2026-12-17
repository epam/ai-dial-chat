import type { ConversationListItemDto } from '@epam/ai-dial-chat-api-client';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import type {
  ConversationItem,
  PinnedProjects,
} from '@epam/ai-dial-conversation-panel';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from '@testing-library/react';
import type { ComponentType } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConversationPanelI18nKeys } from '../../../constants/translation-keys';
import { useConversations } from '../../../context/ConversationsContext';
import { useConversationDraftStore } from '../../../hooks/conversation/useConversationDraftStore';
import { useUiFeature } from '../../../hooks/useUiFeature';
import en from '../../../i18n/locales/en.json';
import ConversationPanelView from '../ConversationPanelView';
import {
  baseContextValue,
  defaultProps,
  setupConversationPanelView,
} from './conversation-panel-view-fixtures';

const userState = vi.hoisted(() => ({
  user: { sub: 'alice', bucket: 'bucket', isAdmin: false } as {
    sub: string;
    bucket: string;
    isAdmin: boolean;
  } | null,
}));
const rowRenderIds = vi.hoisted((): string[] => []);
const projectState = vi.hoisted(() => ({
  pinnedProjects: undefined as PinnedProjects | undefined,
}));
vi.mock('../../../hooks/catalog/useResolveCatalogIconUrl', async () =>
  (
    await import('./conversation-panel-view-mocks')
  ).mockUseResolveCatalogIconUrl(),
);
vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) =>
  (await import('./conversation-panel-view-mocks')).mockUiKit(importOriginal),
);
vi.mock('@tabler/icons-react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tabler/icons-react')>()),
  ...(await import('./conversation-panel-view-mocks')).mockTablerIcons(),
}));
vi.mock('react-i18next', async () =>
  (await import('./conversation-panel-view-mocks')).mockReactI18next(),
);
vi.mock('react-router', async () =>
  (await import('./conversation-panel-view-mocks')).mockReactRouter(),
);
vi.mock(
  '../../../context/AppConfigContext',
  async () => import('../../../context/tests/app-config-context-mock'),
);
vi.mock('../../../context/ConversationsContext');
vi.mock('../../../context/NotificationContext');
vi.mock('../../../server-api/share.api');
vi.mock('../../../server-api/conversation-publish.api', async () =>
  (
    await import('./conversation-panel-view-mocks')
  ).mockConversationPublishApi(),
);
vi.mock(
  '../../PinnedProjectActionOverlays/PinnedProjectActionOverlays',
  async () =>
    (
      await import('./conversation-panel-view-mocks')
    ).mockPinnedProjectActionOverlays(),
);
vi.mock('../../../server-api/api-client', async () =>
  (await import('./conversation-panel-view-mocks')).mockApiClient(),
);
vi.mock('../../../context/DeploymentsContext', async () =>
  (await import('./conversation-panel-view-mocks')).mockDeploymentsContext(),
);
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) =>
  (await import('./conversation-panel-view-mocks')).mockChatShared(
    importOriginal,
  ),
);
vi.mock('../../../hooks/useUiFeature');
vi.mock('../../../utils/icon-path', async () =>
  (await import('./conversation-panel-view-mocks')).mockIconPath(),
);
vi.mock(
  '../../PublishConversationPanelContainer/load-publish-conversation-panel',
  async (importOriginal) =>
    (
      await import('./conversation-panel-view-mocks')
    ).mockLoadPublishConversationPanel(importOriginal),
);
vi.mock(
  '../../PublishConversationPanelContainer/PublishConversationPanelContainer',
  async () =>
    (
      await import('./conversation-panel-view-mocks')
    ).mockPublishConversationPanelContainer(),
);
vi.mock(
  '@epam/ai-dial-chat-hooks/conversation-transfer',
  async (importOriginal) =>
    (await import('./conversation-panel-view-mocks')).mockConversationTransfer(
      importOriginal,
    ),
);
vi.mock('../../../context/OrgUnitsContext', async () =>
  (await import('./conversation-panel-view-mocks')).mockOrgUnitsContext(),
);
vi.mock('../get-conversation-source', async () =>
  (await import('./conversation-panel-view-mocks')).mockGetConversationSource(),
);
vi.mock(
  '../../ShareConversationPopoverContainer/ShareConversationPopoverContainer',
  async () =>
    (
      await import('./conversation-panel-view-mocks')
    ).mockShareConversationPopoverContainer(),
);

vi.mock('../../../context/auth/UserContext', () => ({
  useUser: () => ({ user: userState.user }),
}));
vi.mock('../../../hooks/projects/usePinnedProjectsPanel', () => ({
  usePinnedProjectsPanel: () => ({
    pinnedProjects: projectState.pinnedProjects,
    activeConversationId: undefined,
    actionOverlay: {},
  }),
}));
vi.mock(
  '../../../../../../libs/conversation-panel/src/hooks/useRowActions',
  async (importOriginal) => {
    const actual = await importOriginal<{
      useRowActions: (
        subject: unknown,
        getActions: unknown,
        onActionMenuOpen: unknown,
      ) => unknown;
    }>();
    return {
      ...actual,
      useRowActions: (...args: Parameters<typeof actual.useRowActions>) => {
        rowRenderIds.push((args[0] as { id: string }).id);
        return actual.useRowActions(...args);
      },
    };
  },
);
vi.mock('react-window', () => ({
  List: ({
    rowComponent: Row,
    rowCount,
    rowProps,
    listRef,
    role,
  }: {
    rowComponent: ComponentType<Record<string, unknown>>;
    rowCount: number;
    rowProps: Record<string, unknown>;
    listRef?: { current: unknown };
    role?: string;
  }) => {
    if (listRef) listRef.current = { scrollToRow: () => undefined };
    return (
      <div role={role}>
        {Array.from({ length: rowCount }, (_, index) => (
          <Row
            key={index}
            index={index}
            style={{}}
            ariaAttributes={{}}
            {...rowProps}
          />
        ))}
      </div>
    );
  },
}));

const draft = { text: 'compare these two plans', skills: [], updatedAt: 1 };
const items: ConversationListItemDto[] = ['a', 'b', 'c', 'd'].map((id) => ({
  id: `conversations/bucket/${id}`,
  title: `Chat ${id.toUpperCase()}`,
  isPinned: false,
  updatedAt: 0,
  sharedWithMe: false,
  publishedWithMe: false,
  isReadonly: false,
  isScheduledTask: false,
}));
const setItems = (conversations = items) =>
  vi.mocked(useConversations).mockReturnValue({
    ...baseContextValue,
    conversations,
  } as unknown as ReturnType<typeof useConversations>);
const row = (title: string) =>
  screen.getByRole('link', { name: new RegExp(title) });

describe('ConversationPanelView draft markers', () => {
  beforeEach(() => {
    setupConversationPanelView();
    window.sessionStorage.clear();
    userState.user = { sub: 'alice', bucket: 'bucket', isAdmin: false };
    projectState.pinnedProjects = undefined;
    rowRenderIds.length = 0;
    setItems();
  });
  afterEach(() => {
    window.sessionStorage.clear();
  });

  it('resolves the draft translation key to the English default', () => {
    const value = ConversationPanelI18nKeys.DraftLabel.split(
      '.',
    ).reduce<unknown>(
      (current, key) =>
        current && typeof current === 'object'
          ? (current as Record<string, unknown>)[key]
          : undefined,
      en,
    );
    expect(value).toBe('(draft)');
  });

  it('marks A on leaving for B and removes the marker when A is opened', () => {
    const { result: writer } = renderHook(() => useConversationDraftStore());
    writer.current?.write('conversations/bucket/a', draft);
    const { rerender } = render(
      <ConversationPanelView
        {...defaultProps}
        activeConversationId="bucket/a"
      />,
    );
    expect(within(row('Chat A')).queryByText('(draft)')).toBeNull();
    rerender(
      <ConversationPanelView
        {...defaultProps}
        activeConversationId="bucket/b"
      />,
    );
    expect(within(row('Chat A')).getByText('(draft)')).toBeTruthy();
    expect(within(row('Chat B')).queryByText('(draft)')).toBeNull();
    rerender(
      <ConversationPanelView
        {...defaultProps}
        activeConversationId="bucket/a"
      />,
    );
    expect(within(row('Chat A')).queryByText('(draft)')).toBeNull();
  });

  it.each([
    'conversations/bucket/a',
    '/conversations/bucket/a',
    'conversations%2Fbucket%2Fa',
  ])('canonicalises the stored id %s', (id) => {
    const { result: writer } = renderHook(() => useConversationDraftStore());
    writer.current?.write(id, draft);
    render(
      <ConversationPanelView
        {...defaultProps}
        activeConversationId="bucket/b"
      />,
    );
    expect(within(row('Chat A')).getByText('(draft)')).toBeTruthy();
  });

  it('updates a mounted panel through another store instance without reloading or re-rendering unrelated rows', () => {
    const { result: writer } = renderHook(() => useConversationDraftStore());
    render(
      <ConversationPanelView
        {...defaultProps}
        activeConversationId="bucket/b"
      />,
    );
    rowRenderIds.length = 0;
    act(() => writer.current?.write('bucket/a', draft));
    expect(within(row('Chat A')).getByText('(draft)')).toBeTruthy();
    expect(rowRenderIds).toEqual(['bucket/a']);
    rowRenderIds.length = 0;
    act(() => writer.current?.write('bucket/a', { ...draft, text: 'edited' }));
    expect(rowRenderIds).toEqual([]);
    act(() => writer.current?.write('bucket/d', draft));
    expect(rowRenderIds).toEqual(['bucket/d']);
    expect(within(row('Chat A')).getByText('(draft)')).toBeTruthy();
  });

  it('keeps the cleared unread state of the active row stable when another draft changes', () => {
    setItems(
      items.map((item) =>
        item.id.endsWith('/b') ? { ...item, isUnread: true } : item,
      ),
    );
    const { result: writer } = renderHook(() => useConversationDraftStore());
    render(
      <ConversationPanelView
        {...defaultProps}
        activeConversationId="bucket/b"
      />,
    );
    rowRenderIds.length = 0;
    act(() => writer.current?.write('bucket/a', draft));
    expect(rowRenderIds).toEqual(['bucket/a']);
  });

  it.each(['send', 'empty', 'delete', 'clear'])(
    'removes the marker after %s',
    (operation) => {
      const { result: writer } = renderHook(() => useConversationDraftStore());
      writer.current?.write('bucket/a', draft);
      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="bucket/b"
        />,
      );
      expect(within(row('Chat A')).getByText('(draft)')).toBeTruthy();
      act(() => {
        if (operation === 'empty')
          writer.current?.write('bucket/a', { ...draft, text: '  ' });
        else if (operation === 'clear') writer.current?.clear();
        else writer.current?.remove('bucket/a');
      });
      expect(within(row('Chat A')).queryByText('(draft)')).toBeNull();
    },
  );

  it('shows no marker and writes no key while conversation-drafts is off', () => {
    vi.mocked(useUiFeature).mockImplementation(
      (feature) =>
        feature !== OverlayFeature.ConversationDrafts &&
        feature !== OverlayFeature.HideConversationExport &&
        feature !== OverlayFeature.HideConversationImport,
    );
    const { result: writer } = renderHook(() => useConversationDraftStore());
    writer.current?.write('bucket/a', draft);
    render(
      <ConversationPanelView
        {...defaultProps}
        activeConversationId="bucket/b"
      />,
    );
    expect(screen.queryByText('(draft)')).toBeNull();
    expect(
      window.sessionStorage.getItem('conversationDrafts:v2:alice'),
    ).toBeNull();
  });

  it('does not expose another user’s drafts or markers to a signed-out user', () => {
    const { result: writer } = renderHook(() => useConversationDraftStore());
    writer.current?.write('bucket/a', draft);
    userState.user = { sub: 'bob', bucket: 'bucket', isAdmin: false };
    const { rerender } = render(
      <ConversationPanelView
        {...defaultProps}
        activeConversationId="bucket/b"
      />,
    );
    expect(screen.queryByText('(draft)')).toBeNull();
    userState.user = null;
    rerender(
      <ConversationPanelView
        {...defaultProps}
        activeConversationId="bucket/c"
      />,
    );
    expect(screen.queryByText('(draft)')).toBeNull();
  });

  it('re-renders only A and B on navigation, retaining A on subsequent B-to-C navigation', () => {
    const { result: writer } = renderHook(() => useConversationDraftStore());
    writer.current?.write('bucket/a', draft);
    const { rerender } = render(
      <ConversationPanelView
        {...defaultProps}
        activeConversationId="bucket/a"
      />,
    );
    rowRenderIds.length = 0;
    rerender(
      <ConversationPanelView
        {...defaultProps}
        activeConversationId="bucket/b"
      />,
    );
    expect([...rowRenderIds].sort()).toEqual(['bucket/a', 'bucket/b']);
    rowRenderIds.length = 0;
    rerender(
      <ConversationPanelView
        {...defaultProps}
        activeConversationId="bucket/c"
      />,
    );
    expect([...rowRenderIds].sort()).toEqual(['bucket/b', 'bucket/c']);
  });

  it('searches and highlights titles only, not the marker', () => {
    setItems(
      items.map((item) =>
        item.id.endsWith('/c') ? { ...item, title: 'Draft planning' } : item,
      ),
    );
    const { result: writer } = renderHook(() => useConversationDraftStore());
    writer.current?.write('bucket/a', draft);
    writer.current?.write('bucket/c', draft);
    render(
      <ConversationPanelView
        {...defaultProps}
        activeConversationId="bucket/b"
      />,
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: ConversationPanelI18nKeys.SearchOpen,
      }),
    );
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'draft' },
    });
    expect(screen.queryByRole('link', { name: /Chat A/ })).toBeNull();
    const result = row('Draft planning');
    expect(within(result).getByText('(draft)').tagName).toBe('SPAN');
    expect(within(result).getByText('Draft').tagName).toBe('MARK');
  });

  it('keeps pinned-project rows untouched when a main-list draft appears', () => {
    projectState.pinnedProjects = {
      projects: [
        {
          id: 'projects/bucket/project',
          name: 'Project',
          conversations: [
            {
              id: 'projects/bucket/project/.conversations/chat',
              title: 'Project chat',
              href: '/projects/chat',
            },
          ],
          hasMore: true,
          isExpanded: true,
        },
      ],
      onSelectProject: vi.fn(),
      onSelectConversation: vi.fn(),
      onSeeAll: vi.fn(),
    };
    const { result: writer } = renderHook(() => useConversationDraftStore());
    render(
      <ConversationPanelView
        {...defaultProps}
        activeConversationId="bucket/b"
      />,
    );
    rowRenderIds.length = 0;
    act(() => writer.current?.write('bucket/a', draft));
    expect(rowRenderIds).toEqual(['bucket/a']);
    expect(within(row('Project chat')).queryByText('(draft)')).toBeNull();
  });

  it('does not mark a chat in the pinned-project tree', () => {
    const projectChat: ConversationItem = {
      id: 'projects/bucket/project/.conversations/chat',
      title: 'Project chat',
      href: '/projects/chat',
    };
    projectState.pinnedProjects = {
      projects: [
        {
          id: 'projects/bucket/project',
          name: 'Project',
          conversations: [projectChat],
          hasMore: false,
          isExpanded: true,
        },
      ],
      onSelectProject: vi.fn(),
      onSelectConversation: vi.fn(),
      onSeeAll: vi.fn(),
    };
    const { result: writer } = renderHook(() => useConversationDraftStore());
    writer.current?.write(projectChat.id, draft);
    render(
      <ConversationPanelView
        {...defaultProps}
        activeConversationId="bucket/b"
      />,
    );
    expect(within(row('Project chat')).queryByText('(draft)')).toBeNull();
  });
});
