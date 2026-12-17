import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createNotificationContextValue } from '../../../context/tests/notification-context-mock';
import { acceptInvitation } from '../../../server-api/share.api';
import { ROUTES } from '../../../types/routes';
import ConversationSharedInvitationPage from '../ConversationSharedInvitation';

const mockNavigate = vi.fn();
let mockInvitationId: string | undefined = 'abc123';
let mockSearch = '';

vi.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useParams: () => ({ invitationId: mockInvitationId }),
  useSearchParams: () => [new URLSearchParams(mockSearch)],
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../context/NotificationContext', () => ({
  useNotification: () => createNotificationContextValue(vi.fn()),
}));

vi.mock('../../../context/DeploymentsContext', () => ({
  useDeployments: () => ({
    items: [],
    selectedItemId: null,
    setSelectedItemId: vi.fn(),
    restoreSelectedItemId: vi.fn(),
    restoreDefaultSelection: vi.fn(),
    selectedDeploymentConfiguration: null,
    isLoading: false,
    error: null,
    schemas: [],
    toolsets: [],
    refetchToolsets: vi.fn().mockResolvedValue(undefined),
    refetchDeployments: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('../../../context/SkillsContext', () => ({
  useSkills: () => ({
    skills: [],
    publicSkills: [],
    sharedWithMe: [],
    isLoading: false,
    error: null,
    refetchSkills: vi.fn().mockResolvedValue(undefined),
    mergeSharedSkill: vi.fn(),
  }),
}));

vi.mock('../../../context/PromptsContext', () => ({
  usePrompts: () => ({
    prompts: [],
    folders: [],
    sharedWithMe: [],
    publicPrompts: [],
    publicFolders: [],
    isLoading: false,
    error: null,
    refetchPrompts: vi.fn().mockResolvedValue(undefined),
    refetchPublicPrompts: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('../../../server-api/share.api', () => ({
  acceptInvitation: vi.fn(),
}));

describe('ConversationSharedInvitationPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockInvitationId = 'abc123';
    mockSearch = '';
  });

  it('accepts the invitation and redirects into the conversation route', async () => {
    vi.mocked(acceptInvitation).mockResolvedValue({
      itemId: 'conversations/bucket/my-chat.json',
    });

    render(<ConversationSharedInvitationPage />);

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith(
        '/conversations/bucket/my-chat.json',
        { replace: true },
      ),
    );
  });

  it('sends the item of the link as the itemId hint', async () => {
    mockSearch = `item=${encodeURIComponent('conversations/bucket/my-chat.json')}`;
    vi.mocked(acceptInvitation).mockResolvedValue({
      itemId: 'conversations/bucket/my-chat.json',
    });

    render(<ConversationSharedInvitationPage />);

    await waitFor(() =>
      expect(acceptInvitation).toHaveBeenCalledWith(
        'abc123',
        'conversations/bucket/my-chat.json',
      ),
    );
  });

  it('falls back to the root route when accepting the invitation fails', async () => {
    vi.mocked(acceptInvitation).mockRejectedValue(new Error('not found'));

    render(<ConversationSharedInvitationPage />);

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith(ROUTES.Root, {
        replace: true,
      }),
    );
  });
});
