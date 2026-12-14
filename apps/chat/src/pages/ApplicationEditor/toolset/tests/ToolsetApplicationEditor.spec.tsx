import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import type { ToolsetEditorProps } from '@epam/ai-dial-toolset-editor';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDeployments } from '../../../../context/DeploymentsContext';
import { useNotification } from '../../../../context/NotificationContext';
import { createNotificationContextValue } from '../../../../context/tests/notification-context-mock';
import { getToolset, updateToolset } from '../../../../server-api/toolsets';
import ToolsetApplicationEditor from '../ToolsetApplicationEditor';

const PUBLIC_ID = 'toolsets/public/Delivery/Teams/search__1.0.0';
const OWN_ID = 'toolsets/my-bucket/search__1.0.0';

const mockNavigate = vi.fn();
let mockSearchParams = new URLSearchParams();
vi.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => [mockSearchParams, vi.fn()],
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en' },
  }),
}));

vi.mock('../../../../context/AppConfigContext', async () => {
  const { useCatalogCreationState } =
    await import('../../../../context/tests/catalog-creation-state');
  return {
    useAppConfig: () => ({
      status: 'ready',
      config: { additionalContentLocales: [] },
      ...useCatalogCreationState(),
    }),
  };
});
vi.mock('../../../../context/DeploymentsContext', () => ({
  useDeployments: vi.fn(),
}));
vi.mock('../../../../context/NotificationContext', () => ({
  useNotification: vi.fn(),
}));

const mockUnitRights = {
  canEdit: vi.fn((_url: string, _type: string) => false),
  isEnabled: false,
  refresh: vi.fn(),
};
vi.mock('../../../../hooks/useCanEditUnitEntity', () => ({
  useCanEditUnitEntity: () => mockUnitRights,
}));

const mockAllowNextNavigation = vi.fn();
vi.mock('../../../../hooks/unsaved-changes/useBuilderLeaveGuard', () => ({
  useBuilderLeaveGuard: () => ({
    allowNextNavigation: mockAllowNextNavigation,
  }),
}));
vi.mock(
  '../../../../hooks/application-editor/useApplicationAvatarPicker',
  () => ({
    useApplicationAvatarPicker: () => ({
      avatarPicker: { resolveIconUrl: undefined },
      avatarPickerLabels: {},
    }),
  }),
);
vi.mock('../../../../hooks/application-editor/useMetadataLabels', () => ({
  useMetadataLabels: () => ({}),
}));
vi.mock('../../../../hooks/toolsets/useToolsetEditorOAuthLogin', () => ({
  useToolsetEditorOAuthLogin: () => vi.fn(),
}));
vi.mock('../../../../hooks/useTextRefinementCallback', () => ({
  useIsTextRefinementAvailable: () => false,
  useTextRefinementCallback: () => undefined,
}));
vi.mock('../../../../hooks/useTextRefinementLabels', () => ({
  useTextRefinementLabels: () => ({}),
}));
vi.mock('../../../../server-api/api-client', () => ({
  toolsetsApi: { createToolset: vi.fn() },
}));
vi.mock('../../../../server-api/mcp-apps', () => ({
  mcpAppsApiClient: { listToolNames: vi.fn() },
}));
vi.mock('../../../../server-api/publish.api', () => ({
  publishApiClient: {},
}));
vi.mock('../../../../server-api/toolsets', () => ({
  getToolset: vi.fn(),
  listToolsetFolders: vi.fn(),
  loginToolset: vi.fn(),
  logoutToolset: vi.fn(),
  updateToolset: vi.fn(),
}));

const mockSavePanelProps = vi.fn();
vi.mock(
  '../../../../components/ResourceSavePanelContainer/ResourceSavePanelContainer',
  () => ({
    default: (props: { isOpen: boolean }) => {
      mockSavePanelProps(props);
      return props.isOpen ? (
        <div role="dialog" aria-label="Save panel" />
      ) : null;
    },
  }),
);

/*
 * The editor library is covered by its own spec; this stub follows its host
 * contract (`onPersist`, then `onToolsetsChanged`, `onSaveSuccess` and
 * `onSaveComplete` for a saved id) and shows the read-only and Save-disabled
 * props the page hands it.
 */
vi.mock('@epam/ai-dial-toolset-editor', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-toolset-editor')>();
  return {
    ...actual,
    ToolsetEditor: (props: ToolsetEditorProps) => (
      <div>
        <label>
          Name
          <input
            readOnly
            value={props.initialForm.name}
            disabled={props.isNameReadOnly}
          />
        </label>
        <label>
          Version
          <input
            readOnly
            value={props.initialForm.version}
            disabled={props.isVersionReadOnly}
          />
        </label>
        <button
          type="button"
          disabled={props.isSaveDisabled}
          onClick={async () => {
            const id = await props.onPersist(
              props.initialForm,
              props.toolsetId ?? '',
              actual.ToolsetPersistReason.Save,
            );
            if (id == null) return;
            await props.onToolsetsChanged?.();
            props.onSaveSuccess?.(props.initialForm);
            props.onSaveComplete?.();
          }}
        >
          Save
        </button>
        <button
          type="button"
          onClick={() =>
            props.onPersist(
              props.initialForm,
              props.toolsetId ?? '',
              actual.ToolsetPersistReason.LogIn,
            )
          }
        >
          Log In
        </button>
      </div>
    ),
  };
});

const showNotification = vi.fn();
const refetchToolsets = vi.fn();

const toolsetDto = (id: string, overrides = {}) => ({
  id,
  toolset: id,
  displayName: 'search',
  displayVersion: '1.0.0',
  description: 'Searches',
  endpoint: 'https://example.com/mcp',
  transport: 'HTTP',
  authSettings: { authenticationType: 'NONE' },
  isMy: false,
  ...overrides,
});

const nameField = () => screen.getByLabelText('Name') as HTMLInputElement;
const versionField = () => screen.getByLabelText('Version') as HTMLInputElement;
const save = () => screen.getByRole('button', { name: 'Save' });
const logIn = () => screen.getByRole('button', { name: 'Log In' });

describe('ToolsetApplicationEditor — public toolset inside an org unit', () => {
  const user = userEvent.setup({ delay: null });

  beforeEach(() => {
    vi.clearAllMocks();
    mockUnitRights.isEnabled = false;
    mockUnitRights.canEdit.mockReturnValue(false);
    mockSearchParams = new URLSearchParams({ id: PUBLIC_ID });
    refetchToolsets.mockResolvedValue(undefined);
    vi.mocked(useDeployments).mockReturnValue({
      refetchToolsets,
    } as unknown as ReturnType<typeof useDeployments>);
    vi.mocked(useNotification).mockReturnValue(
      createNotificationContextValue(showNotification),
    );
    vi.mocked(getToolset).mockResolvedValue(
      toolsetDto(PUBLIC_ID) as unknown as Awaited<
        ReturnType<typeof getToolset>
      >,
    );
    vi.mocked(updateToolset).mockResolvedValue({ id: PUBLIC_ID });
  });

  const allowEdit = () => {
    mockUnitRights.isEnabled = true;
    mockUnitRights.canEdit.mockReturnValue(true);
  };

  describe('with the edit feature on and the write right', () => {
    beforeEach(allowEdit);

    it('overwrites the toolset at its own public id with the stored name and version and opens no panel', async () => {
      render(<ToolsetApplicationEditor />);
      await screen.findByDisplayValue('search');

      await user.click(save());

      await waitFor(() => expect(updateToolset).toHaveBeenCalledOnce());
      const [id, body] = vi.mocked(updateToolset).mock.calls[0];
      expect(id).toBe(PUBLIC_ID);
      expect(body).toMatchObject({ name: 'search', version: '1.0.0' });
      expect(screen.queryByRole('dialog', { name: 'Save panel' })).toBeNull();
      expect(mockSavePanelProps).not.toHaveBeenCalled();
    });

    it('refreshes the list, reports an edit and leaves for the catalog', async () => {
      render(<ToolsetApplicationEditor />);
      await screen.findByDisplayValue('search');

      await user.click(save());

      await waitFor(() =>
        expect(mockNavigate).toHaveBeenCalledWith('/catalog'),
      );
      expect(refetchToolsets).toHaveBeenCalled();
      expect(showNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: 'success',
          title: 'entityNotifications.toolset.editedTitle',
        }),
      );
    });

    it('renders the Name and Version read-only with Save enabled', async () => {
      render(<ToolsetApplicationEditor />);
      await screen.findByDisplayValue('search');

      expect(nameField().disabled).toBe(true);
      expect(versionField().disabled).toBe(true);
      expect((save() as HTMLButtonElement).disabled).toBe(false);
    });

    it('asks the rights for the toolset id as a toolset and refreshes them when the editor opens', async () => {
      render(<ToolsetApplicationEditor />);
      await screen.findByDisplayValue('search');

      expect(mockUnitRights.canEdit).toHaveBeenCalledWith(
        PUBLIC_ID,
        CatalogEntityType.Toolset,
      );
      expect(mockUnitRights.refresh).toHaveBeenCalled();
    });

    it.each([403, 409, 500])(
      'shows the existing update error and stays when Core answers %s',
      async (status) => {
        vi.mocked(updateToolset).mockRejectedValue(
          Object.assign(new Error('Core refused'), { status }),
        );
        render(<ToolsetApplicationEditor />);
        await screen.findByDisplayValue('search');

        await user.click(save());

        await waitFor(() =>
          expect(showNotification).toHaveBeenCalledWith(
            expect.objectContaining({
              variant: 'error',
              message: 'toolsetEditor.error.updateFailed',
            }),
          ),
        );
        expect(mockNavigate).not.toHaveBeenCalled();
        expect(nameField().disabled).toBe(true);
      },
    );
  });

  it('keeps today’s behaviour with the edit feature off: Save is offered and the in-place write is attempted', async () => {
    render(<ToolsetApplicationEditor />);
    await screen.findByDisplayValue('search');

    expect(nameField().disabled).toBe(false);
    expect((save() as HTMLButtonElement).disabled).toBe(false);
    await user.click(save());

    await waitFor(() =>
      expect(updateToolset).toHaveBeenCalledWith(PUBLIC_ID, expect.anything()),
    );
    expect(mockSavePanelProps).not.toHaveBeenCalled();
  });

  it('offers no Save with the feature on but no write right, and writes nothing', async () => {
    mockUnitRights.isEnabled = true;
    mockUnitRights.canEdit.mockReturnValue(false);
    render(<ToolsetApplicationEditor />);
    await screen.findByDisplayValue('search');

    expect((save() as HTMLButtonElement).disabled).toBe(true);
    expect(updateToolset).not.toHaveBeenCalled();
    expect(mockSavePanelProps).not.toHaveBeenCalled();
  });

  it('renders the Name read-only while the write right is not held, so nothing typed can be locked in later', async () => {
    mockUnitRights.isEnabled = true;
    mockUnitRights.canEdit.mockReturnValue(false);
    render(<ToolsetApplicationEditor />);
    await screen.findByDisplayValue('search');

    expect(nameField().disabled).toBe(true);
  });

  it('answers Log In with the update-failed notification and writes nothing when the feature is on but there is no write right', async () => {
    mockUnitRights.isEnabled = true;
    mockUnitRights.canEdit.mockReturnValue(false);
    render(<ToolsetApplicationEditor />);
    await screen.findByDisplayValue('search');

    await user.click(logIn());

    expect(showNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'error',
        message: 'toolsetEditor.error.updateFailed',
      }),
    );
    expect(updateToolset).not.toHaveBeenCalled();
  });

  it('lets Log In persist the toolset in place when the write right is held', async () => {
    allowEdit();
    render(<ToolsetApplicationEditor />);
    await screen.findByDisplayValue('search');

    await user.click(logIn());

    await waitFor(() =>
      expect(updateToolset).toHaveBeenCalledWith(PUBLIC_ID, expect.anything()),
    );
  });

  it('lets Log In reach the update with the edit feature off, as before', async () => {
    render(<ToolsetApplicationEditor />);
    await screen.findByDisplayValue('search');

    await user.click(logIn());

    await waitFor(() =>
      expect(updateToolset).toHaveBeenCalledWith(PUBLIC_ID, expect.anything()),
    );
  });

  it('does not refresh the unit rights for a toolset outside the public bucket', async () => {
    mockUnitRights.isEnabled = true;
    mockSearchParams = new URLSearchParams({ id: OWN_ID });
    vi.mocked(getToolset).mockResolvedValue(
      toolsetDto(OWN_ID, { isMy: true }) as unknown as Awaited<
        ReturnType<typeof getToolset>
      >,
    );
    render(<ToolsetApplicationEditor />);
    await screen.findByDisplayValue('search');

    expect(mockUnitRights.refresh).not.toHaveBeenCalled();
    expect((save() as HTMLButtonElement).disabled).toBe(false);
  });
});
