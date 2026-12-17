import {
  ResponseError,
  ShareInvitationErrorCode,
} from '@epam/ai-dial-chat-api-client';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ShareI18nKeys } from '../../../constants/translation-keys';
import { useDeployments } from '../../../context/DeploymentsContext';
import { useNotification } from '../../../context/NotificationContext';
import { usePrompts } from '../../../context/PromptsContext';
import { useSkills } from '../../../context/SkillsContext';
import { createNotificationContextValue } from '../../../context/tests/notification-context-mock';
import { acceptInvitation } from '../../../server-api/share.api';
import { ROUTES } from '../../../types/routes';
import SharedInvitationPage from '../SharedInvitation';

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
  useNotification: vi.fn(),
}));

vi.mock('../../../context/DeploymentsContext', () => ({
  useDeployments: vi.fn(),
}));

vi.mock('../../../context/SkillsContext', () => ({
  useSkills: vi.fn(),
}));

vi.mock('../../../context/PromptsContext', () => ({
  usePrompts: vi.fn(),
}));

vi.mock('../../../server-api/share.api', () => ({
  acceptInvitation: vi.fn(),
}));

const makeCodedError = (
  status: number,
  code: string,
  body: Record<string, unknown> = {},
) =>
  new ResponseError(
    new Response(JSON.stringify({ statusCode: status, code, ...body }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );

describe('SharedInvitationPage', () => {
  const showNotification = vi.fn();
  const refetchDeployments = vi.fn();
  const refetchToolsets = vi.fn();
  const mergeSharedItem = vi.fn();
  const refetchSkills = vi.fn();
  const mergeSharedSkill = vi.fn();
  const refetchPrompts = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockInvitationId = 'abc123';
    mockSearch = '';
    vi.mocked(useNotification).mockReturnValue(
      createNotificationContextValue(showNotification),
    );
    refetchDeployments.mockResolvedValue(undefined);
    refetchToolsets.mockResolvedValue(undefined);
    refetchSkills.mockResolvedValue(undefined);
    refetchPrompts.mockResolvedValue(undefined);
    vi.mocked(useDeployments).mockReturnValue({
      items: [],
      selectedItemId: null,
      setSelectedItemId: vi.fn(),
      restoreSelectedItemId: vi.fn(),
      restoreDefaultSelection: vi.fn(),
      selectedDeploymentConfiguration: null,
      selectedDeploymentDetails: null,
      isDeploymentDetailsLoading: false,
      isLoading: false,
      error: null,
      schemas: [],
      toolsets: [],
      refetchToolsets,
      refetchDeployments,
      mergeSharedItem,
    });
    vi.mocked(useSkills).mockReturnValue({
      skills: [],
      publicSkills: [],
      sharedWithMe: [],
      isLoading: false,
      error: null,
      refetchSkills,
      mergeSharedSkill,
    });
    vi.mocked(usePrompts).mockReturnValue({
      prompts: [],
      folders: [],
      sharedWithMe: [],
      publicPrompts: [],
      publicFolders: [],
      isLoading: false,
      error: null,
      refetchPrompts,
      refetchPublicPrompts: vi.fn(),
    });
  });

  it('accepts the invitation and redirects to the catalog with the shared item selected', async () => {
    vi.mocked(acceptInvitation).mockResolvedValue({ itemId: 'gpt-4o' });

    render(<SharedInvitationPage />);

    await waitFor(() =>
      expect(acceptInvitation).toHaveBeenCalledWith('abc123', undefined),
    );
    expect(mockNavigate).toHaveBeenCalledWith(
      `${ROUTES.Catalog}?itemId=gpt-4o`,
      { replace: true },
    );
    expect(showNotification).not.toHaveBeenCalled();
  });

  it('sends the item of the link as the itemId hint', async () => {
    mockSearch = `item=${encodeURIComponent('applications/b/My%20App__1.0')}`;
    vi.mocked(acceptInvitation).mockResolvedValue({
      itemId: 'applications/b/My%20App__1.0',
    });

    render(<SharedInvitationPage />);

    await waitFor(() =>
      expect(acceptInvitation).toHaveBeenCalledWith(
        'abc123',
        'applications/b/My%20App__1.0',
      ),
    );
    expect(acceptInvitation).toHaveBeenCalledOnce();
  });

  it('sends no hint for an old link without an item parameter or with an empty one', async () => {
    mockSearch = 'item=';
    vi.mocked(acceptInvitation).mockResolvedValue({ itemId: 'gpt-4o' });

    render(<SharedInvitationPage />);

    await waitFor(() =>
      expect(acceptInvitation).toHaveBeenCalledWith('abc123', undefined),
    );
  });

  it('skips the catalog refresh when the host opts out', async () => {
    vi.mocked(acceptInvitation).mockResolvedValue({
      itemId: 'projects/b/q4',
    });

    render(
      <SharedInvitationPage
        getTargetRoute={(itemId) => `/view/${itemId}`}
        shouldRefreshCatalog={false}
      />,
    );

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith('/view/projects/b/q4', {
        replace: true,
      }),
    );
    expect(refetchDeployments).not.toHaveBeenCalled();
    expect(refetchToolsets).not.toHaveBeenCalled();
    expect(refetchSkills).not.toHaveBeenCalled();
    expect(refetchPrompts).not.toHaveBeenCalled();
  });

  it('shows an error notification and redirects to the catalog when the invitation is invalid', async () => {
    vi.mocked(acceptInvitation).mockRejectedValue(new Error('not found'));

    render(<SharedInvitationPage />);

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith(ROUTES.Catalog, {
        replace: true,
      }),
    );
    expect(showNotification).toHaveBeenCalledWith({
      variant: NotificationVariant.Error,
      message: 'not found',
    });
  });

  it('falls back to a generic error message when the error has no message', async () => {
    vi.mocked(acceptInvitation).mockRejectedValue({});

    render(<SharedInvitationPage />);

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith(ROUTES.Catalog, {
        replace: true,
      }),
    );
    expect(showNotification).toHaveBeenCalledWith({
      variant: NotificationVariant.Error,
      message: ShareI18nKeys.InvitationAcceptError,
    });
  });

  it('shows the expired-link message when the invitation no longer exists', async () => {
    vi.mocked(acceptInvitation).mockRejectedValue(
      makeCodedError(404, ShareInvitationErrorCode.ShareInvitationNotFound),
    );

    render(<SharedInvitationPage />);

    await waitFor(() =>
      expect(showNotification).toHaveBeenCalledWith({
        variant: NotificationVariant.Error,
        message: ShareI18nKeys.InvitationNotFound,
      }),
    );
    expect(mockNavigate).toHaveBeenCalledWith(ROUTES.Catalog, {
      replace: true,
    });
  });

  it('shows the named users-limit message when the backend sends the shared item name', async () => {
    vi.mocked(acceptInvitation).mockRejectedValue(
      makeCodedError(
        400,
        ShareInvitationErrorCode.ShareInvitationAcceptedUsersLimitReached,
        { itemName: 'Quarterly plan' },
      ),
    );

    render(<SharedInvitationPage />);

    await waitFor(() =>
      expect(showNotification).toHaveBeenCalledWith({
        variant: NotificationVariant.Error,
        message: ShareI18nKeys.InvitationUsersLimitReached,
      }),
    );
  });

  it('shows the unnamed users-limit message when the backend sends no item name', async () => {
    vi.mocked(acceptInvitation).mockRejectedValue(
      makeCodedError(
        400,
        ShareInvitationErrorCode.ShareInvitationAcceptedUsersLimitReached,
      ),
    );

    render(<SharedInvitationPage />);

    await waitFor(() =>
      expect(showNotification).toHaveBeenCalledWith({
        variant: NotificationVariant.Error,
        message: ShareI18nKeys.InvitationUsersLimitReachedUnnamed,
      }),
    );
  });

  it('does not call acceptInvitation when invitationId is missing', () => {
    mockInvitationId = undefined;

    render(<SharedInvitationPage />);

    expect(acceptInvitation).not.toHaveBeenCalled();
  });

  it('renders the route fallback spinner', () => {
    vi.mocked(acceptInvitation).mockResolvedValue({ itemId: 'gpt-4o' });

    render(<SharedInvitationPage />);

    expect(screen.getByRole('status')).toBeTruthy();
  });

  it('merges the resolved sharedDeployment before refetching and navigating', async () => {
    const sharedDeployment = {
      id: 'gpt-4o',
      displayName: 'GPT-4o',
      type: 'model' as const,
    };
    vi.mocked(acceptInvitation).mockResolvedValue({
      itemId: 'gpt-4o',
      sharedDeployment,
    });

    render(<SharedInvitationPage />);

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith(
        `${ROUTES.Catalog}?itemId=gpt-4o`,
        { replace: true },
      ),
    );
    expect(mergeSharedItem).toHaveBeenCalledWith(sharedDeployment);
    expect(refetchDeployments).toHaveBeenCalled();
  });

  it('merges the resolved sharedToolset before refetching and navigating', async () => {
    const sharedToolset = {
      id: 'toolsets/b/search__0.0.1',
      toolset: 'toolsets/b/search__0.0.1',
      displayName: 'Search',
    };
    vi.mocked(acceptInvitation).mockResolvedValue({
      itemId: 'toolsets/b/search__0.0.1',
      sharedToolset,
    });

    render(<SharedInvitationPage />);

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith(
        `${ROUTES.Catalog}?itemId=${encodeURIComponent('toolsets/b/search__0.0.1')}`,
        { replace: true },
      ),
    );
    expect(mergeSharedItem).toHaveBeenCalledWith(sharedToolset);
  });

  it('does not call mergeSharedItem when the backend could not resolve the item', async () => {
    vi.mocked(acceptInvitation).mockResolvedValue({ itemId: 'gpt-4o' });

    render(<SharedInvitationPage />);

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith(
        `${ROUTES.Catalog}?itemId=gpt-4o`,
        { replace: true },
      ),
    );
    expect(mergeSharedItem).not.toHaveBeenCalled();
    expect(refetchDeployments).toHaveBeenCalled();
  });

  it('merges the resolved sharedSkill before refetching and navigating', async () => {
    const sharedSkill = {
      name: 'search',
      path: 'search',
      url: 'skills/b/search',
      bucket: 'b',
      nodeType: 'item' as const,
    };
    vi.mocked(acceptInvitation).mockResolvedValue({
      itemId: 'skills/b/search',
      sharedSkill,
    });

    render(<SharedInvitationPage />);

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith(
        `${ROUTES.Catalog}?itemId=${encodeURIComponent('skills/b/search')}`,
        { replace: true },
      ),
    );
    expect(mergeSharedSkill).toHaveBeenCalledWith(sharedSkill);
    expect(refetchSkills).toHaveBeenCalled();
  });

  it('refetches the skills listing before merging the resolved sharedSkill (acceptance order unchanged)', async () => {
    const sharedSkill = {
      name: 'search',
      path: 'search',
      url: 'skills/b/search',
      bucket: 'b',
      nodeType: 'item' as const,
      author: 'jane.doe@example.com',
      updatedAt: 1752100000000,
    };
    vi.mocked(acceptInvitation).mockResolvedValue({
      itemId: 'skills/b/search',
      sharedSkill,
    });

    render(<SharedInvitationPage />);

    await waitFor(() => expect(mergeSharedSkill).toHaveBeenCalled());

    const refetchOrder = refetchSkills.mock.invocationCallOrder[0];
    const mergeOrder = mergeSharedSkill.mock.invocationCallOrder[0];
    expect(refetchOrder).toBeLessThan(mergeOrder);
  });

  it('merges the invitation-resolved sharedSkill with full provenance even though the refetched listing carries a sparse entry (the regression this change fixes)', async () => {
    /*
     * `refetchSkills` in this test double never actually replaces
     * `useSkills()`'s data — it mirrors the real `useSkillsState.refetch`,
     * which can settle with a sparse `sharedWithMe` entry (no author/
     * updatedAt) right after a share is accepted. `mergeSharedSkill` still
     * receives the invitation's own fully-resolved `sharedSkill`, which is
     * what the details panel's authoritative `getSkillMetadata` fetch no
     * longer even depends on, but which this page must still forward
     * unchanged regardless of what the listing refetch settled with.
     */
    const sparseListingEntry = {
      name: 'search',
      path: 'search',
      url: 'skills/b/search',
      bucket: 'b',
      nodeType: 'item' as const,
    };
    vi.mocked(useSkills).mockReturnValue({
      skills: [],
      publicSkills: [],
      sharedWithMe: [sparseListingEntry],
      isLoading: false,
      error: null,
      refetchSkills,
      mergeSharedSkill,
    });

    const sharedSkill = {
      ...sparseListingEntry,
      author: 'jane.doe@example.com',
      updatedAt: 1752100000000,
    };
    vi.mocked(acceptInvitation).mockResolvedValue({
      itemId: 'skills/b/search',
      sharedSkill,
    });

    render(<SharedInvitationPage />);

    await waitFor(() =>
      expect(mergeSharedSkill).toHaveBeenCalledWith(sharedSkill),
    );
  });

  it('refetches prompts and redirects to the shared prompt id', async () => {
    vi.mocked(acceptInvitation).mockResolvedValue({
      itemId: 'prompts/owner-bucket/Work/tone of voice',
    });

    render(<SharedInvitationPage />);

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith(
        `${ROUTES.Catalog}?itemId=${encodeURIComponent('prompts/owner-bucket/Work/tone of voice').replace(/%20/g, '+')}`,
        { replace: true },
      ),
    );
    expect(refetchPrompts).toHaveBeenCalled();
  });
});
