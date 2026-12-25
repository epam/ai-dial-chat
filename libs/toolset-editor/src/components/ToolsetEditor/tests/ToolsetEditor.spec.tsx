import type {
  EntityEditorProps,
  MetadataFormAvatarPicker,
  MetadataFormProps,
} from '@epam/ai-dial-builder-form';
import {
  ToolsetAuthTypes,
  ToolsetCredentialsLevel,
  WithLogin,
} from '@epam/ai-dial-chat-hooks/oauth';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TOOLSET_EDITOR_CLASS } from '../../../constants/public-class-names';
import { ToolsetTransportType } from '../../../constants/toolsets';
import type { ToolsetEditorProps } from '../../../models/toolset-editor-props';
import type {
  ToolsetAuthActions,
  ToolsetAuthFormData,
  ToolsetFormData,
} from '../../../models/toolset-form';
import { ToolsetPersistReason } from '../../../models/toolset-form';
import { getDefaultToolsetForm } from '../../../utils/toolsets';
import { ToolsetEditor } from '../ToolsetEditor';

vi.mock('@epam/ai-dial-builder-form', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-builder-form')>();
  /*
   * The real shell renders its actions twice (header + mobile bar); the stub
   * renders them once and stamps the section classes it is handed, so class
   * assertions still prove what ToolsetEditor passes in.
   */
  return {
    ...actual,
    EntityEditor: ({
      title,
      onCancel,
      onSubmit,
      submitLabel,
      isSubmitting,
      isSubmitDisabled,
      metadata,
      setup,
      metadataSectionClassName,
      setupSectionClassName,
      labels,
    }: EntityEditorProps) => (
      <div>
        <h1>{title}</h1>
        <button type="button" disabled={isSubmitting} onClick={onCancel}>
          {labels?.cancelLabel ?? 'Cancel'}
        </button>
        <button
          type="button"
          disabled={isSubmitting || isSubmitDisabled}
          onClick={onSubmit}
        >
          {submitLabel}
        </button>
        <div className={metadataSectionClassName}>
          <h2>{labels?.metadataTitle}</h2>
          {metadata}
        </div>
        <div className={setupSectionClassName}>
          <h2>{labels?.setupTitle}</h2>
          {setup}
        </div>
      </div>
    ),
    MetadataForm: ({
      values,
      errors,
      onChange,
      renderDescription,
      avatarPicker,
      avatarGeneration,
      labels,
      isVersionReadOnly,
      isNameReadOnly,
      versionReadOnlyTooltip,
    }: MetadataFormProps) => (
      <div>
        <span>
          {`version-read-only-${String(Boolean(isVersionReadOnly))}-${versionReadOnlyTooltip ?? 'default'}`}
        </span>
        {renderDescription?.(
          <textarea
            id="toolset-description"
            value={values.description}
            onChange={(event) => onChange({ description: event.target.value })}
          />,
          'toolset-description',
        )}
        <span>{`name-read-only-${String(Boolean(isNameReadOnly))}`}</span>
        <span>{`metadata-name-${values.name}`}</span>
        <span>{`metadata-icon-${values.iconUrl}`}</span>
        {avatarGeneration && (
          <button
            type="button"
            onClick={async () =>
              onChange({
                iconUrl: await avatarGeneration.onGenerate(
                  values,
                  new AbortController().signal,
                ),
              })
            }
          >
            generate-icon
          </button>
        )}
        <span>{`name-label-${labels?.form?.name.label}`}</span>
        {errors.name && <p className="field-error">{errors.name}</p>}
        {errors.version && <p className="field-error">{errors.version}</p>}
        <button type="button" onClick={() => onChange({ name: '' })}>
          clear-name
        </button>
        <button type="button" onClick={() => onChange({ name: 'Renamed' })}>
          rename
        </button>
        <button type="button" onClick={() => onChange({ name: 'My toolset' })}>
          restore-name
        </button>
        <button type="button" onClick={() => onChange({ version: 'v 1' })}>
          type-invalid-version
        </button>
        <button
          type="button"
          onClick={() => {
            const iconUrl = avatarPicker?.resolveAttachedIconUrl({
              files: [],
              folderPaths: [],
            });
            if (iconUrl) onChange({ iconUrl });
          }}
        >
          pick-avatar
        </button>
      </div>
    ),
  };
});

const { settingsFormSpy } = vi.hoisted(() => ({
  settingsFormSpy: vi.fn(),
}));

vi.mock('../../SettingsForm/SettingsForm', () => ({
  SettingsForm: ({
    errors,
    onChange,
    onAuthChange,
    onEnsureSaved,
    resolveCredentialsLevel,
  }: {
    form?: ToolsetFormData;
    errors?: {
      endpoint?: string;
      authorizationEndpoint?: string;
      tokenEndpoint?: string;
      resource?: string;
      apiKey?: string;
    };
    isSaving?: boolean;
    toolsetId?: string;
    isEditMode?: boolean;
    onChange: (patch: Partial<ToolsetFormData>) => void;
    onAuthChange: (patch: Partial<ToolsetAuthFormData>) => void;
    onEnsureSaved: () => Promise<string | false>;
    resolveCredentialsLevel?: (toolsetId: string) => ToolsetCredentialsLevel;
  }) => {
    settingsFormSpy({ resolveCredentialsLevel });
    const [ensureSavedResult, setEnsureSavedResult] = useState<string | null>(
      null,
    );
    return (
      <div>
        <button
          type="button"
          onClick={async () => {
            const result = await onEnsureSaved();
            setEnsureSavedResult(result === false ? 'false' : result);
          }}
        >
          invoke-ensure-saved
        </button>
        {ensureSavedResult != null && (
          <span>{`ensure-saved-result-${ensureSavedResult}`}</span>
        )}
        {errors?.endpoint && <p className="field-error">{errors.endpoint}</p>}
        {errors?.authorizationEndpoint && (
          <p className="field-error">{errors.authorizationEndpoint}</p>
        )}
        {errors?.tokenEndpoint && (
          <p className="field-error">{errors.tokenEndpoint}</p>
        )}
        {errors?.resource && <p className="field-error">{errors.resource}</p>}
        {errors?.apiKey && <p className="field-error">{errors.apiKey}</p>}
        <button
          type="button"
          onClick={() => onAuthChange({ apiKey: '', isLoggedIn: false })}
        >
          clear-api-key
        </button>
        <button
          type="button"
          onClick={() => onAuthChange({ apiKey: 'secret' })}
        >
          type-api-key
        </button>
        <button
          type="button"
          onClick={() =>
            onAuthChange({
              authenticationType: ToolsetAuthTypes.ApiKey,
              withLogin: WithLogin.WithLogin,
              keyHeader: 'X-API-Key',
              apiKey: '',
            })
          }
        >
          switch-to-api-key-login
        </button>
        <label>
          resource
          <input
            onChange={(event) => onAuthChange({ resource: event.target.value })}
          />
        </label>
        <button type="button" onClick={() => onChange({ endpoint: '' })}>
          touch-empty-endpoint
        </button>
        <button
          type="button"
          onClick={() => {
            onChange({ endpoint: 'https://example.com/mcp' });
            onAuthChange({
              authenticationType: ToolsetAuthTypes.ApiKey,
              withLogin: WithLogin.WithLogin,
              keyHeader: 'X-API-Key',
              apiKey: 'secret',
            });
          }}
        >
          fill-api-key-toolset
        </button>
        <button
          type="button"
          onClick={() => {
            onChange({ endpoint: 'https://example.com/mcp' });
            onAuthChange({
              authenticationType: ToolsetAuthTypes.ApiKey,
              withLogin: WithLogin.WithoutLogin,
              keyHeader: 'X-API-Key',
              apiKey: '',
            });
          }}
        >
          fill-api-key-without-login-toolset
        </button>
        <button
          type="button"
          onClick={() => {
            onChange({ endpoint: 'https://example.com/mcp' });
            onAuthChange({
              authenticationType: ToolsetAuthTypes.OAuth,
              withLogin: WithLogin.WithConfig,
              clientId: 'client-id',
              clientSecret: 'client-secret',
              authorizationEndpoint: 'https://auth.example.com/oauth/authorize',
              tokenEndpoint: 'https://auth.example.com/oauth/token',
            });
          }}
        >
          fill-oauth-toolset
        </button>
        <button
          type="button"
          onClick={() => {
            onChange({ endpoint: 'https://example.com/mcp' });
            onAuthChange({
              authenticationType: ToolsetAuthTypes.OAuth,
              withLogin: WithLogin.WithLogin,
            });
          }}
        >
          fill-oauth-with-login-toolset
        </button>
        <button
          type="button"
          onClick={() => {
            onChange({ endpoint: 'https://example.com/mcp' });
            onAuthChange({
              authenticationType: ToolsetAuthTypes.OAuth,
              withLogin: WithLogin.WithConfig,
              clientId: 'client-id',
              clientSecret: 'client-secret',
            });
          }}
        >
          fill-oauth-toolset-without-endpoints
        </button>
        <button
          type="button"
          onClick={() =>
            onAuthChange({ authorizationEndpoint: '', tokenEndpoint: '' })
          }
        >
          clear-oauth-endpoints
        </button>
        <button
          type="button"
          onClick={() => {
            onChange({ endpoint: 'https://example.com/mcp' });
            onAuthChange({
              authenticationType: ToolsetAuthTypes.OAuth,
              withLogin: WithLogin.WithConfig,
              clientId: 'client-id',
              clientSecret: 'client-secret',
              authorizationEndpoint: 'not a url',
              tokenEndpoint: 'https://auth.example.com/oauth/token',
            });
          }}
        >
          fill-invalid-oauth-toolset
        </button>
        <button
          type="button"
          onClick={() => onAuthChange({ isLoggedIn: true })}
        >
          report-login-success
        </button>
        <button
          type="button"
          onClick={() => onAuthChange({ isLoggedIn: false })}
        >
          report-logout-success
        </button>
      </div>
    );
  },
}));

/* Partial mock: the kit's real exports stay in place for the transitive imports that read them at module load, while the controls under test are replaced by minimal, queryable equivalents. */
vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-ui-kit')>()),
  DIAL_KIT_ICON_STROKE: 1.5,
  NeutralButton: ({
    label,
    onClick,
    disabled,
  }: {
    label?: string;
    onClick?: () => void;
    disabled?: boolean;
  }) => (
    <button type="button" onClick={onClick} disabled={disabled}>
      {label}
    </button>
  ),
  PrimaryButton: ({
    label,
    onClick,
    disabled,
  }: {
    label?: string;
    onClick?: () => void;
    disabled?: boolean;
  }) => (
    <button type="button" onClick={onClick} disabled={disabled}>
      {label}
    </button>
  ),
}));

const NEW_TOOLSET_ID = 'toolsets/b/my__0.0.1';
const EDIT_TOOLSET_ID = 'toolsets/b/my__1.0.0';

const onPersist = vi.fn();
const onPostSaveLogin = vi.fn();
const onToolsetsChanged = vi.fn();
const onSaveSuccess = vi.fn();
const onSaveComplete = vi.fn();
const onBack = vi.fn();
const onNotifySuccess = vi.fn();
const onNotifyError = vi.fn();

const resolveAttachedIconUrl =
  vi.fn<MetadataFormAvatarPicker['resolveAttachedIconUrl']>();

const avatarPicker: MetadataFormAvatarPicker = {
  bucket: 'bucket',
  FileManagerModal: () => null,
  resolveIconUrl: (url) => url,
  resolveAttachedIconUrl,
  allowedMimeTypes: ['image/png'],
  maxFileSizeBytes: 1024,
};

const authActions: ToolsetAuthActions = {
  login: vi.fn(),
  logout: vi.fn(),
  fetchAuthSettings: vi.fn(),
};

const makeForm = (overrides?: Partial<ToolsetFormData>): ToolsetFormData => ({
  name: 'My toolset',
  version: '1.0.0',
  iconUrl: '',
  description: '',
  topics: [],
  otherLocales: [],
  endpoint: '',
  protocol: ToolsetTransportType.Http,
  allowedTools: [],
  auth: {
    authenticationType: ToolsetAuthTypes.None,
    withLogin: WithLogin.WithoutLogin,
    isLoggedIn: false,
  },
  ...overrides,
});

const makeProps = (
  props: Partial<ToolsetEditorProps> = {},
): ToolsetEditorProps => ({
  initialForm: makeForm(),
  toolsetId: '',
  onPersist,
  onPostSaveLogin,
  onToolsetsChanged,
  onSaveSuccess,
  onSaveComplete,
  onBack,
  authActions,
  onOAuthLogin: vi.fn(),
  onNotifySuccess,
  onNotifyError,
  avatarPicker,
  availableLocaleOptions: [],
  ...props,
});

const renderEditor = (props: Partial<ToolsetEditorProps> = {}) =>
  render(<ToolsetEditor {...makeProps(props)} />);

/* The stubs render field errors as plain paragraphs, like the real kit captions (no live-region role). */
const fieldErrors = () =>
  screen
    .queryAllByText(/.+/, { selector: '.field-error' })
    .map((element) => element.textContent ?? '');

describe('ToolsetEditor', () => {
  const user = userEvent.setup({ delay: null });

  beforeEach(() => {
    vi.clearAllMocks();
    onPersist.mockResolvedValue(NEW_TOOLSET_ID);
    onPostSaveLogin.mockResolvedValue(undefined);
    onToolsetsChanged.mockResolvedValue(undefined);
  });

  it('keeps the Version editable by default', () => {
    renderEditor();
    expect(screen.getByText('version-read-only-false-default')).toBeTruthy();
  });

  it('keeps the Name editable by default and forwards a read-only Name to the metadata form', () => {
    const { unmount } = renderEditor();
    expect(screen.getByText('name-read-only-false')).toBeTruthy();
    unmount();

    renderEditor({ isNameReadOnly: true });
    expect(screen.getByText('name-read-only-true')).toBeTruthy();
  });

  it('disables Save while the host says so, though the same valid form is otherwise saveable', () => {
    const initialForm = makeForm({
      name: 'My toolset',
      endpoint: 'https://example.com/mcp',
    });
    const { unmount } = renderEditor({
      initialForm,
      toolsetId: EDIT_TOOLSET_ID,
    });
    expect(
      (screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
    unmount();

    renderEditor({
      initialForm,
      toolsetId: EDIT_TOOLSET_ID,
      isSaveDisabled: true,
    });

    expect(
      (screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('forwards a read-only Version and its tooltip to the metadata form', () => {
    renderEditor({
      isVersionReadOnly: true,
      labels: { versionReadOnlyTooltip: 'Use Save as new version' },
    });
    expect(
      screen.getByText('version-read-only-true-Use Save as new version'),
    ).toBeTruthy();
  });

  it('renders the create title and actions with the default labels', () => {
    renderEditor();
    expect(screen.getByText('Create toolset')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
  });

  it('renders the edit title and Save action when a toolsetId is provided', () => {
    renderEditor({ toolsetId: EDIT_TOOLSET_ID });
    expect(screen.getByText('Edit toolset')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
  });

  it('calls onBack when Cancel is clicked', async () => {
    renderEditor();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('disables the create action until required Settings fields are valid', async () => {
    renderEditor();

    const saveButton = (await screen.findByRole('button', {
      name: 'Create',
    })) as HTMLButtonElement;

    expect(saveButton.disabled).toBe(true);
    await user.click(saveButton);
    expect(onPersist).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole('button', {
        name: 'fill-api-key-toolset',
      }),
    );

    await waitFor(() => expect(saveButton.disabled).toBe(false));
    expect(onPersist).not.toHaveBeenCalled();
  });

  it('keeps Create disabled on a default form until a name is entered, then persists it with version 1.0.0', async () => {
    renderEditor({ initialForm: getDefaultToolsetForm() });

    await user.click(
      screen.getByRole('button', { name: 'fill-api-key-toolset' }),
    );
    const createButton = screen.getByRole('button', {
      name: 'Create',
    }) as HTMLButtonElement;
    expect(createButton.disabled).toBe(true);

    await user.click(screen.getByRole('button', { name: 'rename' }));
    await waitFor(() => expect(createButton.disabled).toBe(false));
    await user.click(createButton);

    await waitFor(() =>
      expect(onPersist).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Renamed', version: '1.0.0' }),
        '',
        ToolsetPersistReason.Save,
      ),
    );
  });

  it('renders the toolset default metadata labels when the host omits them', () => {
    renderEditor();

    expect(screen.getByText('name-label-Name')).toBeTruthy();
  });

  it('uses the host resolver for a picked avatar and persists the URL it returns', async () => {
    resolveAttachedIconUrl.mockReturnValue('files/bucket/avatar.png');
    renderEditor({ initialForm: getDefaultToolsetForm() });

    await user.click(
      screen.getByRole('button', { name: 'fill-api-key-toolset' }),
    );
    await user.click(screen.getByRole('button', { name: 'rename' }));
    await user.click(screen.getByRole('button', { name: 'pick-avatar' }));
    const createButton = screen.getByRole('button', {
      name: 'Create',
    }) as HTMLButtonElement;
    await waitFor(() => expect(createButton.disabled).toBe(false));
    await user.click(createButton);

    expect(resolveAttachedIconUrl).toHaveBeenCalledOnce();
    await waitFor(() =>
      expect(onPersist).toHaveBeenCalledWith(
        expect.objectContaining({ iconUrl: 'files/bucket/avatar.png' }),
        '',
        ToolsetPersistReason.Save,
      ),
    );
  });

  it('shows validation errors after an invalid field becomes dirty', async () => {
    renderEditor();

    expect(screen.queryByText(/Endpoint is required/)).toBeNull();

    await user.click(
      screen.getByRole('button', {
        name: 'touch-empty-endpoint',
      }),
    );

    expect(screen.getByText(/Endpoint is required/)).toBeTruthy();
  });

  it('keeps the create action disabled when OAuth endpoint URLs are invalid', async () => {
    renderEditor();

    const saveButton = (await screen.findByRole('button', {
      name: 'Create',
    })) as HTMLButtonElement;

    await user.click(
      screen.getByRole('button', {
        name: 'fill-invalid-oauth-toolset',
      }),
    );

    expect(saveButton.disabled).toBe(true);
    expect(fieldErrors()).toContain('Enter a valid http(s) URL');

    await user.click(
      screen.getByRole('button', {
        name: 'fill-oauth-toolset',
      }),
    );

    await waitFor(() => expect(saveButton.disabled).toBe(false));
  });

  it('keeps the create action disabled for configured OAuth without authorization/token endpoints', async () => {
    renderEditor();

    const saveButton = (await screen.findByRole('button', {
      name: 'Create',
    })) as HTMLButtonElement;

    await user.click(
      screen.getByRole('button', {
        name: 'fill-oauth-toolset-without-endpoints',
      }),
    );

    await waitFor(() => expect(saveButton.disabled).toBe(true));
  });

  it('blocks saving with an inline error while the OAuth resource is not an absolute URI without a fragment', async () => {
    renderEditor();

    const saveButton = (await screen.findByRole('button', {
      name: 'Create',
    })) as HTMLButtonElement;
    await user.click(
      screen.getByRole('button', { name: 'fill-oauth-toolset' }),
    );
    await waitFor(() => expect(saveButton.disabled).toBe(false));

    for (const invalid of [
      'mcp.example.com/mcp',
      'https://mcp.example.com/mcp#tools',
    ]) {
      await user.clear(screen.getByLabelText('resource'));
      await user.type(screen.getByLabelText('resource'), invalid);

      await waitFor(() => expect(saveButton.disabled).toBe(true));
      expect(
        screen.getByText('Enter an absolute URI without a fragment'),
      ).toBeTruthy();
    }

    await user.clear(screen.getByLabelText('resource'));
    await user.type(
      screen.getByLabelText('resource'),
      'https://mcp.example.com/mcp',
    );
    await waitFor(() => expect(saveButton.disabled).toBe(false));
    expect(
      screen.queryByText('Enter an absolute URI without a fragment'),
    ).toBeNull();
  });

  it('shows required errors once the OAuth endpoints are cleared', async () => {
    renderEditor();

    await user.click(
      await screen.findByRole('button', { name: 'fill-oauth-toolset' }),
    );
    await user.click(
      screen.getByRole('button', { name: 'clear-oauth-endpoints' }),
    );

    const errors = fieldErrors();
    expect(errors).toContain('Authorization endpoint is required');
    expect(errors).toContain('Token endpoint is required');
  });

  it('runs the post-save login for a newly created API-key toolset using the returned id', async () => {
    renderEditor();

    await user.click(
      await screen.findByRole('button', {
        name: 'fill-api-key-toolset',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() =>
      expect(onPostSaveLogin).toHaveBeenCalledWith(
        NEW_TOOLSET_ID,
        expect.objectContaining({
          authenticationType: ToolsetAuthTypes.ApiKey,
          apiKey: 'secret',
        }),
      ),
    );
  });

  it('resolves onEnsureSaved to the freshly created toolset id for a brand-new toolset', async () => {
    renderEditor();

    await user.click(
      await screen.findByRole('button', {
        name: 'fill-api-key-toolset',
      }),
    );
    await user.click(
      screen.getByRole('button', { name: 'invoke-ensure-saved' }),
    );

    expect(
      await screen.findByText(`ensure-saved-result-${NEW_TOOLSET_ID}`),
    ).toBeTruthy();
    expect(onPersist).toHaveBeenCalledOnce();
    expect(onPersist).toHaveBeenCalledWith(
      expect.anything(),
      '',
      ToolsetPersistReason.LogIn,
    );
    /* Persisting through Log In does not report a save success. */
    expect(onSaveSuccess).not.toHaveBeenCalled();
  });

  it('resolves onEnsureSaved to the already-persisted id without another request when nothing changed', async () => {
    renderEditor();

    await user.click(
      await screen.findByRole('button', {
        name: 'fill-api-key-toolset',
      }),
    );
    await user.click(
      screen.getByRole('button', { name: 'invoke-ensure-saved' }),
    );
    await screen.findByText(`ensure-saved-result-${NEW_TOOLSET_ID}`);

    await user.click(
      screen.getByRole('button', { name: 'invoke-ensure-saved' }),
    );

    await waitFor(() => expect(onPersist).toHaveBeenCalledOnce());
    expect(
      screen.getByText(`ensure-saved-result-${NEW_TOOLSET_ID}`),
    ).toBeTruthy();
  });

  it('persists an API-key toolset without login through onPersist and reports the save success', async () => {
    renderEditor();

    await user.click(
      await screen.findByRole('button', {
        name: 'fill-api-key-without-login-toolset',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() =>
      expect(onPersist).toHaveBeenCalledWith(
        expect.objectContaining({
          auth: expect.objectContaining({
            authenticationType: ToolsetAuthTypes.ApiKey,
            keyHeader: 'X-API-Key',
          }),
        }),
        '',
        ToolsetPersistReason.Save,
      ),
    );
    expect(onSaveSuccess).toHaveBeenCalledOnce();
  });

  it('signals save completion and starts the post-save login after saving a new OAuth toolset', async () => {
    renderEditor();

    await user.click(
      await screen.findByRole('button', {
        name: 'fill-oauth-toolset',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() =>
      expect(onPostSaveLogin).toHaveBeenCalledWith(
        NEW_TOOLSET_ID,
        expect.objectContaining({
          authenticationType: ToolsetAuthTypes.OAuth,
          withLogin: WithLogin.WithConfig,
        }),
      ),
    );
    expect(onSaveComplete).toHaveBeenCalledOnce();
    expect(onBack).not.toHaveBeenCalled();
  });

  it('reports the failure through the post-save login error label and does not complete the save when the post-save login rejects', async () => {
    onPostSaveLogin.mockRejectedValue(new Error('fail'));
    renderEditor();

    await user.click(
      await screen.findByRole('button', {
        name: 'fill-api-key-toolset',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() =>
      expect(onNotifyError).toHaveBeenCalledWith(
        'Failed to log in. Please check your credentials and try again.',
        undefined,
      ),
    );
    expect(onSaveComplete).not.toHaveBeenCalled();
    expect(onSaveSuccess).toHaveBeenCalledOnce();
  });

  it('leaves the failure notification to the host when persisting resolves without an id', async () => {
    onPersist.mockResolvedValue(null);
    renderEditor();

    await user.click(
      await screen.findByRole('button', {
        name: 'fill-api-key-toolset',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(onPersist).toHaveBeenCalledOnce());
    expect(onSaveSuccess).not.toHaveBeenCalled();
    expect(onSaveComplete).not.toHaveBeenCalled();
    expect(onToolsetsChanged).not.toHaveBeenCalled();
    expect(onNotifyError).not.toHaveBeenCalled();
  });

  it('re-seeds the form state when the host supplies a new initialForm identity', async () => {
    const { rerender } = renderEditor();

    await user.click(
      screen.getByRole('button', { name: 'touch-empty-endpoint' }),
    );
    expect(fieldErrors()).toHaveLength(1);

    rerender(<ToolsetEditor {...makeProps()} />);

    await waitFor(() => expect(fieldErrors()).toHaveLength(0));
  });

  it('calls onToolsetsChanged after a successful create so the host list stays in sync', async () => {
    renderEditor();

    await user.click(
      await screen.findByRole('button', {
        name: 'fill-api-key-toolset',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(onToolsetsChanged).toHaveBeenCalledOnce());
  });

  it('calls onToolsetsChanged after the auth section reports a successful login', async () => {
    renderEditor();

    await user.click(
      await screen.findByRole('button', {
        name: 'report-login-success',
      }),
    );

    await waitFor(() => expect(onToolsetsChanged).toHaveBeenCalledOnce());
  });

  it('calls onToolsetsChanged after the auth section reports a successful logout', async () => {
    renderEditor();

    await user.click(
      await screen.findByRole('button', {
        name: 'report-logout-success',
      }),
    );

    await waitFor(() => expect(onToolsetsChanged).toHaveBeenCalledOnce());
  });
});

/*
 * Walking up to an unlabeled container is the only way to assert a class on it:
 * the element has no role or text of its own, and querying *by* the class would
 * still pass with the class on the wrong node.
 */
const closestWithClass = (from: Element, className: string): Element | null =>
  // eslint-disable-next-line testing-library/no-node-access -- see above
  from.closest(`.${className}`);

describe('ToolsetEditor — shared editor shell', () => {
  const user = userEvent.setup({ delay: null });

  beforeEach(() => {
    vi.clearAllMocks();
    onPersist.mockResolvedValue(NEW_TOOLSET_ID);
    onPostSaveLogin.mockResolvedValue(undefined);
    onToolsetsChanged.mockResolvedValue(undefined);
  });

  it('renders the Metadata and Setup section headings with the default labels', () => {
    renderEditor();

    expect(
      screen.getByRole('heading', { level: 2, name: 'Metadata' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Setup' }),
    ).toBeTruthy();
  });

  it('uses host-supplied section titles and action labels', () => {
    renderEditor({
      labels: {
        layout: {
          metadataSectionTitle: 'Metadaten',
          setupSectionTitle: 'Einrichtung',
          cancelLabel: 'Abbrechen',
          createLabel: 'Erstellen',
        },
      },
    });

    expect(
      screen.getByRole('heading', { level: 2, name: 'Metadaten' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Einrichtung' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Abbrechen' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Erstellen' })).toBeTruthy();
  });

  it('shows no metadata error until the user edits the field', async () => {
    renderEditor();

    expect(fieldErrors()).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'clear-name' }));

    expect(fieldErrors()).toEqual(['Name is required']);
  });

  it('shows the invalid-version error only for the edited version field', async () => {
    renderEditor();

    await user.click(
      screen.getByRole('button', { name: 'type-invalid-version' }),
    );

    const errors = fieldErrors();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('Version may only contain');
  });

  it('clears the metadata error once the field becomes valid again', async () => {
    renderEditor();

    await user.click(screen.getByRole('button', { name: 'clear-name' }));
    expect(fieldErrors()).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'rename' }));

    expect(fieldErrors()).toHaveLength(0);
    expect(screen.getByText('metadata-name-Renamed')).toBeTruthy();
  });

  it('persists the edited metadata together with the Setup fields', async () => {
    renderEditor();

    await user.click(screen.getByRole('button', { name: 'rename' }));
    await user.click(
      screen.getByRole('button', { name: 'fill-api-key-toolset' }),
    );
    await user.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() =>
      expect(onPersist).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Renamed',
          endpoint: 'https://example.com/mcp',
        }),
        '',
        ToolsetPersistReason.Save,
      ),
    );
  });

  it('re-seeds the metadata and clears its errors when the host supplies a new initialForm identity', async () => {
    const { rerender } = renderEditor();

    await user.click(screen.getByRole('button', { name: 'clear-name' }));
    expect(fieldErrors()).toHaveLength(1);

    rerender(<ToolsetEditor {...makeProps()} />);

    await waitFor(() => expect(fieldErrors()).toHaveLength(0));
    expect(screen.getByText('metadata-name-My toolset')).toBeTruthy();
  });
});

describe('ToolsetEditor — dirty state', () => {
  const user = userEvent.setup({ delay: null });

  beforeEach(() => {
    vi.clearAllMocks();
    onPersist.mockResolvedValue(NEW_TOOLSET_ID);
    onPostSaveLogin.mockResolvedValue(undefined);
    onToolsetsChanged.mockResolvedValue(undefined);
  });

  it('reports clean on mount', () => {
    const onDirtyChange = vi.fn();
    renderEditor({ onDirtyChange });

    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it('reports dirty after a Metadata edit and clean once it is reverted', async () => {
    const onDirtyChange = vi.fn();
    renderEditor({ onDirtyChange });

    await user.click(screen.getByRole('button', { name: 'rename' }));
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    await user.click(screen.getByRole('button', { name: 'restore-name' }));
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it('reports dirty after a Setup edit', async () => {
    const onDirtyChange = vi.fn();
    renderEditor({ onDirtyChange });

    await user.click(
      screen.getByRole('button', { name: 'fill-api-key-toolset' }),
    );

    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });

  it('reports clean once the Log In draft persist succeeds, before the login continues', async () => {
    const onDirtyChange = vi.fn();
    renderEditor({ onDirtyChange });
    await user.click(
      screen.getByRole('button', { name: 'fill-api-key-toolset' }),
    );
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    let dirtyAtToolsetRefresh: boolean | undefined;
    onToolsetsChanged.mockImplementation(async () => {
      dirtyAtToolsetRefresh = onDirtyChange.mock.lastCall?.[0];
    });

    await user.click(
      screen.getByRole('button', { name: 'invoke-ensure-saved' }),
    );
    await screen.findByText(`ensure-saved-result-${NEW_TOOLSET_ID}`);

    expect(dirtyAtToolsetRefresh).toBe(false);
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it('stays dirty when the Log In draft persist fails', async () => {
    const onDirtyChange = vi.fn();
    onPersist.mockResolvedValue(null);
    renderEditor({ onDirtyChange });
    await user.click(
      screen.getByRole('button', { name: 'fill-api-key-toolset' }),
    );

    await user.click(
      screen.getByRole('button', { name: 'invoke-ensure-saved' }),
    );

    await waitFor(() => expect(onPersist).toHaveBeenCalledOnce());
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });
});

describe('ToolsetEditor — API key optional on save', () => {
  const user = userEvent.setup({ delay: null });

  const savedApiKeyForm = (overrides?: Partial<ToolsetFormData>) =>
    makeForm({
      endpoint: 'https://example.com/mcp',
      auth: {
        authenticationType: ToolsetAuthTypes.ApiKey,
        withLogin: WithLogin.WithLogin,
        isLoggedIn: false,
        keyHeader: 'X-API-Key',
      },
      ...overrides,
    });

  const renderExisting = (initialForm: ToolsetFormData) =>
    renderEditor({ initialForm, toolsetId: EDIT_TOOLSET_ID });

  const getSave = () =>
    screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;

  beforeEach(() => {
    vi.clearAllMocks();
    onPersist.mockResolvedValue(EDIT_TOOLSET_ID);
    onPostSaveLogin.mockResolvedValue(undefined);
    onToolsetsChanged.mockResolvedValue(undefined);
  });

  it('enables Save and shows no API key error for an existing API-key-with-login toolset without a key', () => {
    renderExisting(savedApiKeyForm());

    expect(getSave().disabled).toBe(false);
    expect(fieldErrors()).not.toContain('API key is required');
  });

  it('skips the post-save login and completes the save when no key was typed', async () => {
    renderExisting(savedApiKeyForm());

    await user.click(getSave());

    await waitFor(() => expect(onSaveComplete).toHaveBeenCalledOnce());
    expect(onPersist).toHaveBeenCalledOnce();
    expect(onPostSaveLogin).not.toHaveBeenCalled();
  });

  it('runs the post-save login with the typed key', async () => {
    renderExisting(savedApiKeyForm());

    await user.click(
      await screen.findByRole('button', { name: 'type-api-key' }),
    );
    await user.click(getSave());

    await waitFor(() =>
      expect(onPostSaveLogin).toHaveBeenCalledWith(
        EDIT_TOOLSET_ID,
        expect.objectContaining({ apiKey: 'secret' }),
      ),
    );
    expect(onSaveComplete).toHaveBeenCalledOnce();
  });

  it('keeps Save disabled when an existing OAuth toolset is switched to API-key login without a key', async () => {
    renderExisting(
      makeForm({
        endpoint: 'https://example.com/mcp',
        auth: {
          authenticationType: ToolsetAuthTypes.OAuth,
          withLogin: WithLogin.WithLogin,
          isLoggedIn: false,
        },
      }),
    );
    expect(getSave().disabled).toBe(false);

    await user.click(
      await screen.findByRole('button', { name: 'switch-to-api-key-login' }),
    );

    await waitFor(() => expect(getSave().disabled).toBe(true));
  });

  it('keeps Save disabled when an existing toolset without authentication is switched to API-key login without a key', async () => {
    renderExisting(makeForm({ endpoint: 'https://example.com/mcp' }));

    await user.click(
      await screen.findByRole('button', { name: 'switch-to-api-key-login' }),
    );

    await waitFor(() => expect(getSave().disabled).toBe(true));
  });

  it('keeps Save disabled when an existing API-key-without-login toolset is switched to API-key login without a key', async () => {
    renderExisting(
      makeForm({
        endpoint: 'https://example.com/mcp',
        auth: {
          authenticationType: ToolsetAuthTypes.ApiKey,
          withLogin: WithLogin.WithoutLogin,
          isLoggedIn: false,
          keyHeader: 'X-API-Key',
        },
      }),
    );
    expect(getSave().disabled).toBe(false);

    await user.click(
      await screen.findByRole('button', { name: 'switch-to-api-key-login' }),
    );

    await waitFor(() => expect(getSave().disabled).toBe(true));
  });

  it('keeps the create-mode rule for a toolset created by a Log In persist and then logged out', async () => {
    onPersist.mockResolvedValue(NEW_TOOLSET_ID);
    renderEditor();

    await user.click(
      await screen.findByRole('button', { name: 'fill-api-key-toolset' }),
    );
    await user.click(
      screen.getByRole('button', { name: 'invoke-ensure-saved' }),
    );
    await screen.findByText(`ensure-saved-result-${NEW_TOOLSET_ID}`);
    await user.click(screen.getByRole('button', { name: 'clear-api-key' }));

    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Create' }) as HTMLButtonElement)
          .disabled,
      ).toBe(true),
    );
  });

  it('still requires the key for a toolset being created', async () => {
    renderEditor();

    await user.click(
      await screen.findByRole('button', { name: 'fill-api-key-toolset' }),
    );
    await user.click(screen.getByRole('button', { name: 'clear-api-key' }));

    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Create' }) as HTMLButtonElement)
          .disabled,
      ).toBe(true),
    );
  });
});

describe('ToolsetEditor — credentials level', () => {
  it('passes resolveCredentialsLevel through to the settings form', () => {
    const resolveCredentialsLevel = vi
      .fn<(toolsetId: string) => ToolsetCredentialsLevel>()
      .mockReturnValue(ToolsetCredentialsLevel.Global);
    renderEditor({ resolveCredentialsLevel });

    expect(settingsFormSpy).toHaveBeenCalledWith(
      expect.objectContaining({ resolveCredentialsLevel }),
    );
  });
});

describe('ToolsetEditor — public class names', () => {
  it('stamps both editor columns', () => {
    renderEditor();

    expect(
      closestWithClass(
        screen.getByText('Metadata'),
        TOOLSET_EDITOR_CLASS.metadataSection,
      ),
    ).toBeTruthy();
    expect(
      closestWithClass(
        screen.getByText('Setup'),
        TOOLSET_EDITOR_CLASS.setupSection,
      ),
    ).toBeTruthy();
  });

  describe('description refinement', () => {
    const user = userEvent.setup({ delay: null });

    const validForm = makeForm({
      description: 'Draft',
      endpoint: 'https://example.com/mcp',
    });

    it('hides the Refine with AI action when the host supplies no callback', () => {
      renderEditor({ initialForm: validForm });

      expect(
        screen.queryByRole('button', { name: 'Refine with AI' }),
      ).toBeNull();
    });

    it('refines the description and blocks saving while the request is pending', async () => {
      let resolve!: (text: string) => void;
      const onRefineDescription = vi.fn(
        () => new Promise<string>((done) => (resolve = done)),
      );
      renderEditor({ initialForm: validForm, onRefineDescription });

      await user.click(screen.getByRole('button', { name: 'Refine with AI' }));

      expect(onRefineDescription).toHaveBeenCalledWith(
        'Draft',
        expect.any(AbortSignal),
      );
      expect(
        screen.getByRole<HTMLTextAreaElement>('textbox', {
          name: 'Description',
        }).readOnly,
      ).toBe(true);
      expect(
        screen.getByRole<HTMLButtonElement>('button', { name: 'Refining' })
          .disabled,
      ).toBe(true);
      expect(
        screen.getByRole<HTMLButtonElement>('button', { name: 'Create' })
          .disabled,
      ).toBe(true);

      resolve('Refined draft');

      await waitFor(() =>
        expect(
          screen.getByRole<HTMLTextAreaElement>('textbox', {
            name: 'Description',
          }).value,
        ).toBe('Refined draft'),
      );
      expect(
        screen.getByRole<HTMLButtonElement>('button', { name: 'Create' })
          .disabled,
      ).toBe(false);
      expect(
        screen.getByRole('button', { name: 'Restore original' }),
      ).toBeTruthy();
    });
  });

  describe('description generation', () => {
    const user = userEvent.setup({ delay: null });
    const emptyForm = makeForm({
      name: 'My toolset',
      description: '',
      endpoint: 'https://example.com/mcp',
    });
    const descriptionBox = () =>
      screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Description' });

    it('offers Generate with AI on an empty Description and passes the current Name and tags to the host', async () => {
      const onRefineDescription = vi.fn();
      const onGenerateDescription = vi.fn(async () => 'Generated');
      renderEditor({
        initialForm: emptyForm,
        onRefineDescription,
        onGenerateDescription,
      });

      await user.click(
        screen.getByRole('button', { name: 'Generate with AI' }),
      );

      expect(onGenerateDescription).toHaveBeenCalledWith(
        { name: 'My toolset', topics: [] },
        expect.any(AbortSignal),
      );
      expect(onRefineDescription).not.toHaveBeenCalled();
      await waitFor(() => expect(descriptionBox().value).toBe('Generated'));
      expect(
        screen.getByRole('button', { name: 'Restore original' }),
      ).toBeTruthy();
    });

    it('uses the host generate labels', () => {
      renderEditor({
        initialForm: emptyForm,
        onRefineDescription: vi.fn(),
        onGenerateDescription: vi.fn(),
        labels: { refinement: { generateWithAiLabel: 'Draft with AI' } },
      });

      expect(
        screen.getByRole('button', { name: 'Draft with AI' }),
      ).toBeTruthy();
    });

    it('keeps the empty Description action disabled when generation is off', () => {
      renderEditor({
        initialForm: emptyForm,
        onRefineDescription: vi.fn(),
      });

      expect(
        screen.getByRole<HTMLButtonElement>('button', {
          name: 'Refine with AI',
        }).disabled,
      ).toBe(true);
      expect(
        screen.queryByRole('button', { name: 'Generate with AI' }),
      ).toBeNull();
    });

    it('disables Generate while the Name is blank and enables it again with a Name', async () => {
      renderEditor({
        initialForm: emptyForm,
        onRefineDescription: vi.fn(),
        onGenerateDescription: vi.fn(),
      });

      await user.click(screen.getByRole('button', { name: 'clear-name' }));
      expect(
        screen.getByRole<HTMLButtonElement>('button', {
          name: 'Generate with AI',
        }).disabled,
      ).toBe(true);

      await user.click(screen.getByRole('button', { name: 'restore-name' }));
      expect(
        screen.getByRole<HTMLButtonElement>('button', {
          name: 'Generate with AI',
        }).disabled,
      ).toBe(false);
    });

    it('keeps Refine with AI enabled for a filled Description with a blank Name', async () => {
      renderEditor({
        initialForm: makeForm({
          name: 'My toolset',
          description: 'Draft',
          endpoint: 'https://example.com/mcp',
        }),
        onRefineDescription: vi.fn(),
        onGenerateDescription: vi.fn(),
      });

      await user.click(screen.getByRole('button', { name: 'clear-name' }));

      expect(
        screen.getByRole<HTMLButtonElement>('button', {
          name: 'Refine with AI',
        }).disabled,
      ).toBe(false);
    });

    it('offers Generate with AI with a generation callback alone', () => {
      renderEditor({ initialForm: emptyForm, onGenerateDescription: vi.fn() });

      expect(
        screen.getByRole('button', { name: 'Generate with AI' }),
      ).toBeTruthy();
    });
  });

  describe('avatar generation', () => {
    const user = userEvent.setup({ delay: null });

    it('forwards the generation wiring to the metadata form, which applies the icon like a picked file', async () => {
      const onDirtyChange = vi.fn();
      const onGenerate = vi.fn(async () => 'files/b/generated/icon.svg');
      renderEditor({ avatarGeneration: { onGenerate }, onDirtyChange });
      onDirtyChange.mockClear();

      await user.click(screen.getByRole('button', { name: 'generate-icon' }));

      expect(onGenerate).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'My toolset' }),
        expect.any(AbortSignal),
      );
      expect(
        await screen.findByText('metadata-icon-files/b/generated/icon.svg'),
      ).toBeTruthy();
      expect(onDirtyChange).toHaveBeenLastCalledWith(true);
      expect(onPersist).not.toHaveBeenCalled();
    });

    it('renders no generation action when none is passed', () => {
      renderEditor();

      expect(
        screen.queryByRole('button', { name: 'generate-icon' }),
      ).toBeNull();
    });
  });
});
