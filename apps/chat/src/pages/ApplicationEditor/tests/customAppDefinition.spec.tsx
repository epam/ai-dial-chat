import {
  CatalogCreationType,
  ResourceNameConflictCode,
  TextRefinementPurpose,
  type DeploymentDetailsDto,
} from '@epam/ai-dial-chat-api-client';
import {
  isResourceCreateAdapter,
  type ResourceSaveAdapter,
  ResourceSaveOutcome,
  type ResourceSaveResult,
} from '@epam/ai-dial-chat-hooks/catalog';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AppsEditorI18nKeys,
  ButtonsI18nKeys,
  CatalogI18nKeys,
  CustomAppI18nKeys,
  EditorI18nKeys,
  TextRefinementI18nKeys,
  UnsavedChangesI18nKeys,
} from '../../../constants/translation-keys';
import { useNotification } from '../../../context/NotificationContext';
import {
  resetCatalogCreationState,
  setCatalogCreationState,
} from '../../../context/tests/catalog-creation-state';
import { createNotificationContextValue } from '../../../context/tests/notification-context-mock';
import { renderWithLeaveGuard } from '../../../hooks/unsaved-changes/tests/render-with-leave-guard';
import {
  createApplication,
  updateApplication,
} from '../../../server-api/applications';
import { getDeploymentDetails } from '../../../server-api/deployments';
import { ApplicationEditorKind } from '../../../types/application-editor';
import { ROUTES } from '../../../types/routes';
import ApplicationEditorPage from '../ApplicationEditorPage';

const { refinementConfig, mockRefineText, mockGenerateDescription } =
  vi.hoisted(() => ({
    refinementConfig: {
      aiTextRefinementAvailable: false,
      additionalContentLocales: [] as string[],
    },
    mockRefineText: vi.fn(),
    mockGenerateDescription: vi.fn(),
  }));
vi.mock('../../../hooks/useCanEditUnitEntity', () => {
  const rights = {
    canEdit: () => false,
    isEnabled: false,
    refresh: () => undefined,
  };
  return { useCanEditUnitEntity: () => rights };
});
vi.mock('../../../context/AppConfigContext', async () => {
  const { useCatalogCreationState } =
    await import('../../../context/tests/catalog-creation-state');
  return {
    useAppConfig: () => ({
      status: 'ready',
      config: refinementConfig,
      ...useCatalogCreationState(),
    }),
  };
});
vi.mock('../../../server-api/text-refinement.api', () => ({
  refineText: mockRefineText,
}));
vi.mock('../../../server-api/metadata-generation.api', () => ({
  generateDescription: mockGenerateDescription,
}));
vi.mock('../../../context/NotificationContext');
vi.mock('../../../context/auth/UserContext', () => ({
  useUser: () => ({ user: { bucket: 'b' } }),
}));
vi.mock('../../../context/DeploymentsContext', () => ({
  useDeployments: () => ({
    items: mockDeploymentItems.current,
    refetchDeployments: mockRefetchDeployments,
    isLoading: false,
  }),
}));
vi.mock(
  '../../../components/ResourceSavePanelContainer/ResourceSavePanelContainer',
  () => ({
    default: (props: {
      isOpen: boolean;
      typeLabel: string;
      adapter: ResourceSaveAdapter;
      onSaved: (result: ResourceSaveResult) => void;
    }) => {
      const [createError, setCreateError] = useState('');
      /* A create adapter runs the real create into the root folder, the way the panel does. */
      const handleFinish = async () => {
        if (!isResourceCreateAdapter(props.adapter)) return;
        try {
          const { id } = await props.adapter.createIn([]);
          props.onSaved({
            outcome: ResourceSaveOutcome.Saved,
            savedId: id,
            isCreated: true,
            isNewVersion: false,
            isPublished: false,
            isWrittenToOrgUnit: false,
          });
        } catch {
          setCreateError('Create failed');
        }
      };
      const handleSaveNewVersion = () => {
        if (isResourceCreateAdapter(props.adapter)) return;
        void props.adapter.saveAsNewVersion?.('2.0.0', ['Design']);
      };
      return props.isOpen ? (
        <div role="dialog" aria-label={`Save ${props.typeLabel}`}>
          <button onClick={handleSaveNewVersion}>Save new version</button>
          <button onClick={handleFinish}>Finish save</button>
          <p>{createError}</p>
        </div>
      ) : null;
    },
  }),
);
vi.mock('../../../hooks/useOperationNotification', () => ({
  useOperationNotification: () => ({
    notifyOperationSuccess: mockNotifyOperationSuccess,
  }),
}));
vi.mock(
  '../../../components/DialFileManagerModal/DialFileManagerModal',
  () => ({ default: () => null }),
);
vi.mock('../../../server-api/applications', () => ({
  createApplication: vi.fn(),
  updateApplication: vi.fn(),
  deleteApplication: vi.fn(),
  listApplicationFolders: vi.fn(),
}));
vi.mock('../../../server-api/deployments', () => ({
  getDeploymentDetails: vi.fn(),
}));

const mockShowNotification = vi.fn();
const mockDeploymentItems: { current: unknown[] } = { current: [] };
const mockRefetchDeployments = vi.fn();
const mockNotifyOperationSuccess = vi.fn();

const APP_ID = 'applications/bucket/my-app__1.0.0';

const renderPage = (initialEntry: string = ROUTES.CustomAppEditor) =>
  renderWithLeaveGuard(
    <Routes>
      <Route
        path={ROUTES.CustomAppEditor}
        element={
          <ApplicationEditorPage kind={ApplicationEditorKind.CustomApp} />
        }
      />
      <Route path={ROUTES.Catalog} element={<div>Catalog</div>} />
      <Route path={ROUTES.ScheduledTasks} element={<div>Scheduler</div>} />
    </Routes>,
    [initialEntry],
  );

/* The layout renders its actions in the header and again in the mobile bar; take the header copy. */
const getAction = (name: string) => screen.getAllByRole('button', { name })[0];

/* Required labels carry an sr-only "(required)" suffix, hence the loose match. */
const getNameInput = () =>
  screen.getByLabelText(EditorI18nKeys.NameLabel, { exact: false });
const getCompletionUrlInput = () =>
  screen.getByLabelText(CustomAppI18nKeys.CompletionUrlLabel, { exact: false });

describe('ApplicationEditorPage — custom app', () => {
  const user = userEvent.setup({ delay: null });

  beforeEach(() => {
    vi.clearAllMocks();
    resetCatalogCreationState();
    vi.mocked(useNotification).mockReturnValue(
      createNotificationContextValue(mockShowNotification),
    );
    vi.mocked(createApplication).mockResolvedValue({ id: APP_ID } as never);
    vi.mocked(updateApplication).mockResolvedValue({} as never);
    mockDeploymentItems.current = [];
    mockRefetchDeployments.mockResolvedValue(undefined);
    refinementConfig.aiTextRefinementAvailable = false;
  });

  it('hides Refine with AI on the Description when refinement is unavailable', () => {
    renderPage();

    expect(
      screen.queryByRole('button', { name: TextRefinementI18nKeys.Action }),
    ).toBeNull();
  });

  it('refines the Description with the application purpose', async () => {
    refinementConfig.aiTextRefinementAvailable = true;
    mockRefineText.mockResolvedValue('Refined description');
    renderPage();

    const description = screen.getByRole<HTMLTextAreaElement>('textbox', {
      name: EditorI18nKeys.DescriptionLabel,
    });
    await user.type(description, 'Draft');
    await user.click(
      screen.getByRole('button', { name: TextRefinementI18nKeys.Action }),
    );

    expect(mockRefineText).toHaveBeenCalledWith(
      TextRefinementPurpose.ApplicationDescription,
      'Draft',
      expect.any(AbortSignal),
    );
    await waitFor(() => expect(description.value).toBe('Refined description'));
  });

  it('generates the Description from the name on the create form without saving', async () => {
    refinementConfig.aiTextRefinementAvailable = true;
    mockGenerateDescription.mockResolvedValue('Generated description');
    renderPage();

    await user.type(getNameInput(), 'My app');
    await user.click(
      screen.getByRole('button', {
        name: TextRefinementI18nKeys.GenerateAction,
      }),
    );

    expect(mockGenerateDescription).toHaveBeenCalledWith(
      'application',
      'My app',
      [],
      'en',
      expect.any(AbortSignal),
    );
    await waitFor(() =>
      expect(
        screen.getByRole<HTMLTextAreaElement>('textbox', {
          name: EditorI18nKeys.DescriptionLabel,
        }).value,
      ).toBe('Generated description'),
    );
    expect(createApplication).not.toHaveBeenCalled();
    expect(updateApplication).not.toHaveBeenCalled();
  });

  /*
   * Fills a field the case only needs filled. One paste commits the value in a
   * single input event: typing it key by key re-renders the whole editor once
   * per character, which under a loaded parallel run pushed these cases past
   * the 5 s test timeout. Cases that test typing itself still type.
   */
  const fillField = async (field: HTMLElement, value: string) => {
    await user.click(field);
    await user.paste(value);
  };

  const fillValidForm = async () => {
    await fillField(getNameInput(), 'My app');
    await fillField(getCompletionUrlInput(), 'https://api.example.com/chat');
  };

  it('renders the Metadata and Setup sections together with no step navigation', () => {
    renderPage();

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: CustomAppI18nKeys.CreateTitle,
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: EditorI18nKeys.MetadataSectionTitle,
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: EditorI18nKeys.SetupSectionTitle,
      }),
    ).toBeTruthy();
    expect(getNameInput()).toBeTruthy();
    expect(
      screen.getByLabelText(CustomAppI18nKeys.FeaturesDataLabel),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'editor.nextButton' }),
    ).toBeNull();
  });

  it('opens the create form with version 1.0.0 and an empty name', () => {
    renderPage();

    expect(
      (
        screen.getByLabelText(EditorI18nKeys.VersionLabel, {
          exact: false,
        }) as HTMLInputElement
      ).value,
    ).toBe('1.0.0');
    expect((getNameInput() as HTMLInputElement).value).toBe('');
  });

  it('shows the name-required error on blur', async () => {
    renderPage();

    await user.click(getNameInput());
    await user.tab();

    expect(screen.getByText(EditorI18nKeys.NameRequired)).toBeTruthy();
  });

  it('blocks the request, shows the error and focuses Name when Create is clicked with a blank name', async () => {
    renderPage();

    await user.click(getAction(ButtonsI18nKeys.Create));

    expect(screen.getByText(EditorI18nKeys.NameRequired)).toBeTruthy();
    expect(getNameInput().matches(':focus')).toBe(true);
    expect(createApplication).not.toHaveBeenCalled();
  });

  it('shows the completion url error when the field loses focus with an invalid value', async () => {
    renderPage();

    await user.type(getCompletionUrlInput(), 'not a url');
    await user.tab();

    expect(
      screen.getByText(CustomAppI18nKeys.CompletionUrlInvalid),
    ).toBeTruthy();
  });

  it('blocks the request when an attachment type is not a MIME type', async () => {
    renderPage();
    await fillValidForm();
    await user.type(
      screen.getByLabelText(CustomAppI18nKeys.AttachmentTypesLabel),
      'not-a-mime{Enter}',
    );

    await user.click(getAction(ButtonsI18nKeys.Create));

    expect(
      screen.getAllByText(CustomAppI18nKeys.InvalidMimeType).length,
    ).toBeGreaterThan(0);
    expect(createApplication).not.toHaveBeenCalled();
  });

  const finishSaveInPanel = async () => {
    await screen.findByRole('dialog', {
      name: `Save ${CatalogI18nKeys.CreateCustomApp}`,
    });
    await user.click(screen.getByRole('button', { name: 'Finish save' }));
  };

  it('creates the application in one request through the Save panel and returns to the catalog', async () => {
    renderPage();
    await fillValidForm();

    await user.click(getAction(ButtonsI18nKeys.Create));

    expect(
      await screen.findByRole('dialog', {
        name: `Save ${CatalogI18nKeys.CreateCustomApp}`,
      }),
    ).toBeTruthy();
    expect(createApplication).not.toHaveBeenCalled();

    await finishSaveInPanel();

    await screen.findByText('Catalog');
    expect(createApplication).toHaveBeenCalledOnce();
    expect(createApplication).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'My app',
        applicationProperties: expect.objectContaining({
          endpoint: 'https://api.example.com/chat',
        }),
      }),
    );
    expect(mockRefetchDeployments).toHaveBeenCalled();
    /* The panel confirms the create; the editor adds no second notification. */
    expect(mockNotifyOperationSuccess).not.toHaveBeenCalled();
  });

  it('asks for confirmation before saving invalid features data', async () => {
    renderPage();
    await fillValidForm();
    await user.type(
      screen.getByLabelText(CustomAppI18nKeys.FeaturesDataLabel),
      'not json',
    );

    await user.click(getAction(ButtonsI18nKeys.Create));

    expect(
      screen.queryByRole('dialog', {
        name: `Save ${CatalogI18nKeys.CreateCustomApp}`,
      }),
    ).toBeNull();
    await user.click(
      await screen.findByRole('button', {
        name: ButtonsI18nKeys.Save,
      }),
    );
    await finishSaveInPanel();

    await waitFor(() => expect(createApplication).toHaveBeenCalledOnce());
  });

  it('stays on the page with the panel showing the error when the create fails', async () => {
    vi.mocked(createApplication).mockRejectedValue(new Error('boom'));
    renderPage();
    await fillValidForm();

    await user.click(getAction(ButtonsI18nKeys.Create));
    await finishSaveInPanel();

    expect(await screen.findByText('Create failed')).toBeTruthy();
    expect(screen.queryByText('Catalog')).toBeNull();
    expect(mockRefetchDeployments).not.toHaveBeenCalled();
    expect(mockNotifyOperationSuccess).not.toHaveBeenCalled();
    expect(mockShowNotification).not.toHaveBeenCalled();
  });

  describe('creation permissions', () => {
    const denyCustomApps = () =>
      setCatalogCreationState({
        allowedTypes: Object.values(CatalogCreationType).filter(
          (type) => type !== CatalogCreationType.CustomApp,
        ),
        restrictedSchemaIds: [],
      });

    it('shows the denied state instead of the create form', () => {
      denyCustomApps();
      renderPage();

      expect(
        screen.getByRole('heading', {
          level: 1,
          name: CatalogI18nKeys.CreationDenied,
        }),
      ).toBeTruthy();
      expect(
        screen.queryByLabelText(EditorI18nKeys.NameLabel, { exact: false }),
      ).toBeNull();
    });

    it('still saves an existing custom app', async () => {
      denyCustomApps();
      vi.mocked(getDeploymentDetails).mockResolvedValue({
        id: APP_ID,
        type: 'application',
        applicationDetails: { endpoint: 'https://api.example.com/chat' },
      } as DeploymentDetailsDto);
      renderPage(`${ROUTES.CustomAppEditor}?id=${encodeURIComponent(APP_ID)}`);
      await waitFor(() =>
        expect((getCompletionUrlInput() as HTMLInputElement).value).toBe(
          'https://api.example.com/chat',
        ),
      );
      await user.type(getNameInput(), 'My app');

      await user.click(getAction(ButtonsI18nKeys.Save));

      await waitFor(() => expect(updateApplication).toHaveBeenCalled());
      expect(createApplication).not.toHaveBeenCalled();
    });
  });

  describe('edit mode', () => {
    const editEntry = `${ROUTES.CustomAppEditor}?id=${encodeURIComponent(APP_ID)}`;

    it('loads the Features textarea from customAppFeatures', async () => {
      vi.mocked(getDeploymentDetails).mockResolvedValue({
        id: APP_ID,
        type: 'application',
        applicationDetails: {
          applicationProperties: { someUnrelatedKey: 'value' },
          customAppFeatures: { rate: true },
          endpoint: 'https://api.example.com/chat',
        },
      } as DeploymentDetailsDto);

      renderPage(editEntry);

      await waitFor(() =>
        expect(
          (
            screen.getByLabelText(
              CustomAppI18nKeys.FeaturesDataLabel,
            ) as HTMLTextAreaElement
          ).value,
        ).toBe(JSON.stringify({ rate: true }, null, '\t')),
      );
      expect(
        screen.getByRole('heading', {
          level: 1,
          name: CustomAppI18nKeys.EditTitle,
        }),
      ).toBeTruthy();
    });

    it('saves through updateApplication', async () => {
      vi.mocked(getDeploymentDetails).mockResolvedValue({
        id: APP_ID,
        type: 'application',
        applicationDetails: { endpoint: 'https://api.example.com/chat' },
      } as DeploymentDetailsDto);
      renderPage(editEntry);
      await waitFor(() =>
        expect((getCompletionUrlInput() as HTMLInputElement).value).toBe(
          'https://api.example.com/chat',
        ),
      );
      await user.type(getNameInput(), 'My app');

      await user.click(getAction(ButtonsI18nKeys.Save));

      await waitFor(() =>
        expect(updateApplication).toHaveBeenCalledWith(
          APP_ID,
          expect.objectContaining({
            name: 'My app',
            endpoint: 'https://api.example.com/chat',
          }),
        ),
      );
      expect(createApplication).not.toHaveBeenCalled();
    });

    it('shows the duplicate message on the Name field when a rename takes another identity', async () => {
      vi.mocked(getDeploymentDetails).mockResolvedValue({
        id: APP_ID,
        type: 'application',
        applicationDetails: { endpoint: 'https://api.example.com/chat' },
      } as DeploymentDetailsDto);
      vi.mocked(updateApplication).mockRejectedValue(
        Object.assign(new Error('Conflict'), {
          response: new Response(
            JSON.stringify({
              statusCode: 409,
              code: ResourceNameConflictCode.NameTakenAgent,
            }),
            {
              status: 409,
              headers: { 'Content-Type': 'application/json' },
            },
          ),
        }),
      );
      renderPage(editEntry);
      await waitFor(() =>
        expect((getCompletionUrlInput() as HTMLInputElement).value).toBe(
          'https://api.example.com/chat',
        ),
      );
      await user.type(getNameInput(), 'Taken');

      await user.click(getAction(ButtonsI18nKeys.Save));

      expect(
        await screen.findByText(AppsEditorI18nKeys.ErrorNameConflictAgent),
      ).toBeTruthy();
    });

    describe('Save panel for an own custom app', () => {
      beforeEach(() => {
        mockDeploymentItems.current = [
          { id: APP_ID, displayName: 'My app', isMy: true },
        ];
        vi.mocked(getDeploymentDetails).mockResolvedValue({
          id: APP_ID,
          type: 'application',
          applicationDetails: { endpoint: 'https://api.example.com/chat' },
        } as DeploymentDetailsDto);
      });

      const openPanel = async () => {
        renderPage(editEntry);
        await waitFor(() =>
          expect((getCompletionUrlInput() as HTMLInputElement).value).toBe(
            'https://api.example.com/chat',
          ),
        );
        await user.click(getAction(ButtonsI18nKeys.Save));
        return screen.findByRole('dialog', {
          name: `Save ${CatalogI18nKeys.CreateCustomApp}`,
        });
      };

      it('opens the Save panel instead of updating in place', async () => {
        await openPanel();
        expect(updateApplication).not.toHaveBeenCalled();
      });

      it('renders the Version read-only', async () => {
        renderPage(editEntry);
        /* The Metadata form replaces the loading skeleton once the setup has loaded. */
        expect(
          (
            (await screen.findByLabelText(
              EditorI18nKeys.VersionLabel,
            )) as HTMLInputElement
          ).readOnly,
        ).toBe(true);
      });

      it('saves a new version as a create-only write into the chosen folder', async () => {
        vi.mocked(createApplication).mockResolvedValue({
          id: 'applications/bucket/Design/my-app__2.0.0',
        } as never);
        await openPanel();

        await user.click(
          screen.getByRole('button', { name: 'Save new version' }),
        );

        await waitFor(() =>
          expect(createApplication).toHaveBeenCalledWith(
            expect.objectContaining({
              version: '2.0.0',
              folderPath: 'Design',
              applicationProperties: expect.objectContaining({
                endpoint: 'https://api.example.com/chat',
              }),
            }),
          ),
        );
        expect(updateApplication).not.toHaveBeenCalled();
      });
    });

    it('returns to the catalog with an error when the settings cannot be loaded', async () => {
      vi.mocked(getDeploymentDetails).mockRejectedValue(new Error('404'));

      renderPage(editEntry);

      await screen.findByText('Catalog');
      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: NotificationVariant.Error,
          message: CustomAppI18nKeys.ErrorLoadFailed,
        }),
      );
    });
  });

  describe('leave guard', () => {
    const navigateAway = (router: ReturnType<typeof renderPage>['router']) =>
      act(() => router.navigate(ROUTES.ScheduledTasks));
    const editEntry = `${ROUTES.CustomAppEditor}?id=${encodeURIComponent(APP_ID)}`;

    it('leaves a pristine create form without the dialog', async () => {
      const { router } = renderPage();

      await navigateAway(router);

      expect(await screen.findByText('Scheduler')).toBeTruthy();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('asks before leaving once a Setup field was edited', async () => {
      const { router } = renderPage();
      await user.type(getCompletionUrlInput(), 'https://x');

      await navigateAway(router);

      expect(
        screen.getByRole('dialog', { name: UnsavedChangesI18nKeys.Title }),
      ).toBeTruthy();
      expect(router.state.location.pathname).toBe(ROUTES.CustomAppEditor);
    });

    it('lands on the chosen route without a request when changes are discarded', async () => {
      const { router } = renderPage();
      await fillValidForm();
      await navigateAway(router);

      await user.click(
        screen.getByRole('button', {
          name: UnsavedChangesI18nKeys.ConfirmLabel,
        }),
      );

      expect(await screen.findByText('Scheduler')).toBeTruthy();
      expect(createApplication).not.toHaveBeenCalled();
    });

    it('keeps the edits when Keep editing is chosen', async () => {
      const { router } = renderPage();
      await user.type(getNameInput(), 'My app');
      await navigateAway(router);

      await user.click(
        screen.getByRole('button', {
          name: UnsavedChangesI18nKeys.CancelLabel,
        }),
      );

      expect(router.state.location.pathname).toBe(ROUTES.CustomAppEditor);
      expect((getNameInput() as HTMLInputElement).value).toBe('My app');
    });

    it('routes Cancel through the same dialog', async () => {
      renderPage();
      await user.type(getNameInput(), 'My app');

      await user.click(getAction(ButtonsI18nKeys.Cancel));

      expect(screen.getByRole('dialog')).toBeTruthy();
      expect(screen.queryByText('Catalog')).toBeNull();
    });

    it('treats a freshly loaded edited app as clean', async () => {
      vi.mocked(getDeploymentDetails).mockResolvedValue({
        id: APP_ID,
        type: 'application',
        applicationDetails: {
          customAppFeatures: { rate: true },
          endpoint: 'https://api.example.com/chat',
        },
      } as DeploymentDetailsDto);
      const { router } = renderPage(editEntry);
      await waitFor(() =>
        expect((getCompletionUrlInput() as HTMLInputElement).value).toBe(
          'https://api.example.com/chat',
        ),
      );

      await navigateAway(router);

      expect(await screen.findByText('Scheduler')).toBeTruthy();
    });
  });
});
