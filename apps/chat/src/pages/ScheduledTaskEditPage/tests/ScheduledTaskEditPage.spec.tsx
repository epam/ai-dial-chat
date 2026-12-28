import { TextRefinementPurpose } from '@epam/ai-dial-chat-api-client';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactElement, type ReactNode } from 'react';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NotFoundI18nKeys,
  UnsavedChangesI18nKeys,
} from '../../../constants/translation-keys';
import {
  useAppConfig as useAppConfigMock,
  useFeatureFlag as useFeatureFlagMock,
} from '../../../context/tests/app-config-context-mock';
import { createNotificationContextValue } from '../../../context/tests/notification-context-mock';
import {
  holdBudgets,
  makeBudget,
} from '../../../context/tests/user-budgets-context-mock';
import { renderWithLeaveGuard } from '../../../hooks/unsaved-changes/tests/render-with-leave-guard';
import ScheduledTaskEditPage from '../ScheduledTaskEditPage';

const availability = vi.hoisted(() => ({
  skillUnavailable: false,
  modelUnavailable: false,
  loading: false,
}));
vi.mock(
  '../../../hooks/scheduled-tasks/useUnavailableScheduledTaskSkills',
  () => ({
    useScheduledTaskSkillDetails: (urls: string[] = []) =>
      urls.map((url) => ({
        url,
        name: url,
        isUnavailable: availability.skillUnavailable,
        isLoading: availability.loading,
      })),
  }),
);
vi.mock('../../../hooks/scheduled-tasks/useScheduledTaskModelPreview', () => ({
  useScheduledTaskModelPreview: () => ({
    isUnavailable: availability.modelUnavailable,
    isLoading: availability.loading,
  }),
}));

vi.mock(
  '../../../components/ScheduledTaskSkillField/ScheduledTaskSkillField',
  () => ({
    default: ({
      value,
      onChange,
      isSkillsSupported,
      error,
    }: {
      value: string[];
      onChange: (value: string[]) => void;
      isSkillsSupported: boolean;
      error?: string;
    }) => (
      <>
        <input
          aria-label="skillUrls"
          aria-invalid={!isSkillsSupported}
          value={value.join(',')}
          onChange={(event) =>
            onChange(event.target.value ? event.target.value.split(',') : [])
          }
        />
        {error && <span data-testid="skill-field-error">{error}</span>}
      </>
    ),
  }),
);

vi.mock(
  '../../../context/AppConfigContext',
  async () => import('../../../context/tests/app-config-context-mock'),
);

const useDeploymentsMock = vi.fn();
vi.mock(
  '../../../context/UserBudgetsContext',
  async () => import('../../../context/tests/user-budgets-context-mock'),
);

vi.mock('../../../context/DeploymentsContext', () => ({
  useDeployments: () => useDeploymentsMock(),
}));

const showNotificationMock = vi.fn();
const dismissNotificationMock = vi.fn();
vi.mock('../../../context/NotificationContext', () => ({
  useNotification: () =>
    createNotificationContextValue(showNotificationMock, {
      dismissNotification: dismissNotificationMock,
    }),
}));

const useThemeMock = vi.fn();
vi.mock('../../../context/ThemeContext', () => ({
  useTheme: () => useThemeMock(),
}));

const getScheduledTaskMock = vi.fn();
const updateScheduledTaskMock = vi.fn();
vi.mock('../../../server-api/scheduled-tasks.api', () => ({
  getScheduledTask: (scheduleId: string) => getScheduledTaskMock(scheduleId),
  updateScheduledTask: (...args: unknown[]) => updateScheduledTaskMock(...args),
}));

const getApiErrorStatusMock = vi.fn();
const getApiErrorDetailsMock = vi.fn();
const checkScheduledTaskAuthSessionErrorMock = vi.fn();
vi.mock('@epam/ai-dial-chat-hooks/utils', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-chat-hooks/utils')>();
  return {
    ...actual,
    getApiErrorStatus: (error: unknown) => getApiErrorStatusMock(error),
    getApiErrorDetails: (error: unknown) => getApiErrorDetailsMock(error),
  };
});
vi.mock('@epam/ai-dial-chat-hooks/scheduled-tasks', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('@epam/ai-dial-chat-hooks/scheduled-tasks')
    >();
  return {
    ...actual,
    checkScheduledTaskAuthSessionError: (...args: unknown[]) =>
      checkScheduledTaskAuthSessionErrorMock(...args),
  };
});

const autoLoginMock = vi.fn();
vi.mock('../../../hooks/scheduled-tasks/useScheduledTaskAuthAutoLogin', () => ({
  useScheduledTaskAuthAutoLogin: () => ({
    autoLogin: (...args: unknown[]) => autoLoginMock(...args),
  }),
}));

const CONNECT = {
  clientId: 'dial-apps',
  authorizationEndpoint: 'https://identity.example.com/authorize',
  scopes: ['openid', 'offline_access'],
};

vi.mock(
  '../../../components/DeploymentSelector/DeploymentSelectorFieldTrigger',
  () => ({
    default: ({
      selectedId,
      onSelect,
      labelledById,
    }: {
      selectedId: string | null;
      onSelect: (id: string) => void;
      labelledById?: string;
    }) => (
      <>
        <select
          aria-label="modelId"
          value={selectedId ?? ''}
          onChange={(e) => onSelect(e.target.value)}
        >
          <option value="" />
          <option value="gpt-4o">GPT-4o</option>
          <option value="unsupported">Unsupported</option>
          <option value="claude-3">Claude 3</option>
        </select>
        <output aria-label="triggerLabelledById">{labelledById}</output>
      </>
    ),
  }),
);

const refineTextMock = vi.fn();
vi.mock('../../../server-api/text-refinement.api', () => ({
  refineText: (...args: unknown[]) => refineTextMock(...args),
}));

interface FormProps {
  onRefineDescription?: (value: string, signal: AbortSignal) => Promise<string>;
  onRefineInstructions?: (
    value: string,
    signal: AbortSignal,
  ) => Promise<string>;
  labels: { cancelButtonLabel: string; createButtonLabel: string };
  values: {
    displayName: string;
    modelId: string;
    prompt: string;
    description?: string;
    repeat: string;
    time: string;
    minute?: string;
    daysOfWeek?: string[];
    dayOfWeek?: string;
    startDate?: string;
    endDate?: string;
    budget?: string | null;
  };
  budget?: {
    options: { id: string }[];
    defaultBudget?: { id: string };
    isReadOnly?: boolean;
  };
  errors: Record<string, string | undefined>;
  skillSelector?: ReactNode;
  modelSelector: ReactNode;
  modelLabelId: string;
  onFieldChange: (field: string, value: unknown) => void;
  onBack: () => void;
  onCancel: () => void;
  onSubmit: () => void;
  isSubmitting?: boolean;
  isSubmitDisabled?: boolean;
}

vi.mock('@epam/ai-dial-scheduled-tasks', async (importOriginal) => ({
  getZonedNow: (
    await importOriginal<typeof import('@epam/ai-dial-scheduled-tasks')>()
  ).getZonedNow,
  instantToZonedDateTime: (
    await importOriginal<typeof import('@epam/ai-dial-scheduled-tasks')>()
  ).instantToZonedDateTime,
  isAbsoluteInstant: (
    await importOriginal<typeof import('@epam/ai-dial-scheduled-tasks')>()
  ).isAbsoluteInstant,
  hasScheduledTaskFormChanges: (
    await importOriginal<typeof import('@epam/ai-dial-scheduled-tasks')>()
  ).hasScheduledTaskFormChanges,
  ScheduledTaskRepeat: {
    OneTime: 'oneTime',
    Hourly: 'hourly',
    Daily: 'daily',
    Weekly: 'weekly',
    Monthly: 'monthly',
    Custom: 'custom',
  },
  DESCRIPTION_MAX_LENGTH: 500,
  TIME_OF_DAY_PATTERN: /^([01]\d|2[0-3]):([0-5]\d)$/,
  ScheduledTaskCreateForm: ({
    labels,
    values,
    budget,
    errors,
    skillSelector,
    modelSelector,
    modelLabelId,
    onFieldChange,
    onBack,
    onCancel,
    onSubmit,
    isSubmitting,
    isSubmitDisabled,
    onRefineDescription,
    onRefineInstructions,
  }: FormProps): ReactNode => (
    <div>
      {onRefineDescription && (
        <button
          onClick={async () =>
            onFieldChange(
              'description',
              await onRefineDescription(
                values.description ?? '',
                new AbortController().signal,
              ),
            )
          }
        >
          refine description
        </button>
      )}
      {onRefineInstructions && (
        <button
          onClick={async () =>
            onFieldChange(
              'prompt',
              await onRefineInstructions(
                values.prompt,
                new AbortController().signal,
              ),
            )
          }
        >
          refine instructions
        </button>
      )}
      <span>displayName:{values.displayName}</span>
      <span>modelId:{values.modelId}</span>
      <span>prompt:{values.prompt}</span>
      <span>minute:{values.minute ?? ''}</span>
      <span>repeat:{values.repeat}</span>
      <span>daysOfWeek:{values.daysOfWeek?.join(',') ?? ''}</span>
      <button onClick={onBack}>back</button>
      <input
        aria-label="displayName"
        value={values.displayName}
        onChange={(e) => onFieldChange('displayName', e.target.value)}
      />
      <input
        aria-label="time"
        value={values.time}
        onChange={(e) => onFieldChange('time', e.target.value)}
      />
      <input
        aria-label="startDate"
        value={values.startDate ?? ''}
        onChange={(e) => onFieldChange('startDate', e.target.value)}
      />
      <output aria-label="modelLabelId">{modelLabelId}</output>
      {modelSelector}
      {skillSelector}
      {budget && (
        <>
          <span>
            budgetGroup:{budget.isReadOnly ? 'readOnly' : 'select'}:
            {budget.defaultBudget?.id ?? 'none'}
          </span>
          <span>
            budget:
            {values.budget === undefined ? 'unset' : String(values.budget)}
          </span>
          <select
            aria-label="budget"
            value={values.budget ?? ''}
            onChange={(e) => onFieldChange('budget', e.target.value || null)}
          >
            <option value="" />
            {budget.options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.id}
              </option>
            ))}
          </select>
        </>
      )}
      {errors.displayName && <span>{errors.displayName}</span>}
      {errors.startDate && <span>{errors.startDate}</span>}
      <button onClick={onCancel}>{labels.cancelButtonLabel}</button>
      <button onClick={onSubmit}>submit directly</button>
      <button
        onClick={onSubmit}
        disabled={
          isSubmitting ||
          isSubmitDisabled ||
          Boolean(errors.skillUrls) ||
          Boolean(errors.modelId)
        }
      >
        {labels.createButtonLabel}
      </button>
    </div>
  ),
}));

const DetailTargetStub = () => <div>scheduled task detail page</div>;

/* A factory, so `rerenderRoutes` re-renders the page after a mock changes. */
const renderEditPage = (scheduleId = 'sched_123') =>
  renderWithLeaveGuard(
    () => (
      <Routes>
        <Route
          path="/scheduled-tasks/:scheduleId/edit"
          element={<ScheduledTaskEditPage />}
        />
        <Route
          path="/scheduled-tasks/:scheduleId"
          element={<DetailTargetStub />}
        />
        <Route path="/catalog" element={<div>catalog page</div>} />
      </Routes>
    ),
    [`/scheduled-tasks/${scheduleId}/edit`],
  );

const baseTask = {
  id: 'sched_123',
  displayName: 'Daily summary',
  model: 'gpt-4o',
  prompt: 'Summarize my inbox',
  trigger: { cron: { fields: { hour: '9', minute: '0' } } },
};

describe('ScheduledTaskEditPage', () => {
  beforeEach(() => {
    availability.skillUnavailable = false;
    availability.modelUnavailable = false;
    availability.loading = false;
  });
  it.each(['skill', 'model', 'loading'])(
    'blocks saving an unavailable or pending %s selection and recovers',
    async (kind) => {
      availability.skillUnavailable = kind === 'skill';
      availability.modelUnavailable = kind === 'model';
      availability.loading = kind === 'loading';
      getScheduledTaskMock.mockResolvedValue({
        ...baseTask,
        skillUrls: ['skills/public/report'],
      });
      updateScheduledTaskMock.mockResolvedValue(baseTask);
      const view = renderEditPage();
      const save = await screen.findByRole('button', { name: 'buttons.save' });
      expect((save as HTMLButtonElement).disabled).toBe(true);
      if (kind === 'skill') {
        expect(screen.queryByTestId('skill-field-error')).toBeNull();
      }
      await userEvent.click(save);
      await userEvent.click(
        screen.getByRole('button', { name: 'submit directly' }),
      );
      expect(updateScheduledTaskMock).not.toHaveBeenCalled();
      availability.skillUnavailable = false;
      availability.modelUnavailable = false;
      availability.loading = false;
      view.rerenderRoutes();
      await userEvent.click(
        screen.getByRole('button', { name: 'buttons.save' }),
      );
      await waitFor(() =>
        expect(updateScheduledTaskMock).toHaveBeenCalledTimes(1),
      );
    },
  );

  it('supplies both purpose callbacks only when available and saves their results', async () => {
    useAppConfigMock.mockReturnValue({
      status: 'ready',
      config: { aiTextRefinementAvailable: true },
    });
    refineTextMock
      .mockResolvedValueOnce('Better description')
      .mockResolvedValueOnce('Better instructions');
    getScheduledTaskMock.mockResolvedValue(baseTask);
    updateScheduledTaskMock.mockResolvedValue({ id: 'sched_123' });
    renderEditPage();
    await screen.findByText('displayName:Daily summary');
    await userEvent.click(
      screen.getByRole('button', { name: 'refine description' }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'refine instructions' }),
    );
    expect(refineTextMock).toHaveBeenNthCalledWith(
      1,
      TextRefinementPurpose.ScheduledTaskDescription,
      expect.any(String),
      expect.any(AbortSignal),
    );
    expect(refineTextMock).toHaveBeenNthCalledWith(
      2,
      TextRefinementPurpose.ScheduledTaskInstructions,
      'Summarize my inbox',
      expect.any(AbortSignal),
    );
    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));
    expect(updateScheduledTaskMock.mock.calls[0][1]).toMatchObject({
      description: 'Better description',
      prompt: 'Better instructions',
    });
  });
  it('omits both actions when the optional capability is missing', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    renderEditPage();
    await screen.findByText('displayName:Daily summary');
    expect(
      screen.queryByRole('button', { name: 'refine description' }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'refine instructions' }),
    ).toBeNull();
  });
  it('allows retry after support recovers', async () => {
    getScheduledTaskMock.mockResolvedValue({
      ...baseTask,
      skillUrls: ['skills/public/report'],
    });
    updateScheduledTaskMock.mockRejectedValueOnce(new Error('Unsupported'));
    getApiErrorDetailsMock.mockResolvedValue({
      code: 'scheduledTaskSkillUnsupported',
    });
    const view = renderEditPage();
    fireEvent.change(await screen.findByLabelText('displayName'), {
      target: { value: 'Retained draft' },
    });
    const submit = screen.getByRole('button', { name: 'buttons.save' });
    await userEvent.click(submit);
    await screen.findByText('skillSelector.unsupportedTooltipLabel');
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    view.rerenderRoutes();
    expect((submit as HTMLButtonElement).disabled).toBe(true);

    useDeploymentsMock.mockReturnValue({
      items: [{ id: 'gpt-4o', features: { skillsSupported: false } }],
    });
    view.rerenderRoutes();
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    useDeploymentsMock.mockReturnValue({
      items: [{ id: 'gpt-4o', features: { skillsSupported: true } }],
    });
    view.rerenderRoutes();
    expect(
      screen.queryByText('skillSelector.unsupportedTooltipLabel'),
    ).toBeNull();
    expect((submit as HTMLButtonElement).disabled).toBe(false);

    updateScheduledTaskMock.mockResolvedValueOnce(baseTask);
    await userEvent.click(submit);
    expect(updateScheduledTaskMock).toHaveBeenCalledTimes(2);
    expect(updateScheduledTaskMock.mock.calls[1]).toEqual(
      updateScheduledTaskMock.mock.calls[0],
    );
  });

  it('hydrates a skill-only task and preserves the saved reference on save', async () => {
    getScheduledTaskMock.mockResolvedValue({
      ...baseTask,
      prompt: '',
      skillUrls: ['skills/public/report', 'skills/public/summary'],
    });
    updateScheduledTaskMock.mockResolvedValue(baseTask);
    renderEditPage();
    await screen.findByRole('button', { name: 'buttons.save' });
    expect((screen.getByLabelText('skillUrls') as HTMLInputElement).value).toBe(
      'skills/public/report,skills/public/summary',
    );
    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));
    await vi.waitFor(() =>
      expect(updateScheduledTaskMock).toHaveBeenCalledWith(
        'sched_123',
        expect.objectContaining({
          prompt: '',
          skillUrls: ['skills/public/report', 'skills/public/summary'],
        }),
      ),
    );
  });

  it('sends an empty array on explicit removal and keeps the draft on deployment lookup failure', async () => {
    getScheduledTaskMock.mockResolvedValue({
      ...baseTask,
      skillUrls: ['skills/public/report'],
    });
    updateScheduledTaskMock.mockRejectedValue(
      new Error('Deployment unavailable'),
    );
    getApiErrorStatusMock.mockReturnValue(404);
    getApiErrorDetailsMock.mockResolvedValue({
      code: 'scheduledTaskDeploymentUnavailable',
    });
    renderEditPage();
    fireEvent.change(await screen.findByLabelText('skillUrls'), {
      target: { value: '' },
    });
    fireEvent.change(screen.getByLabelText('displayName'), {
      target: { value: 'Retained draft' },
    });
    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));
    await vi.waitFor(() =>
      expect(updateScheduledTaskMock).toHaveBeenCalledWith(
        'sched_123',
        expect.objectContaining({
          skillUrls: [],
          displayName: 'Retained draft',
        }),
      ),
    );
    expect(
      (screen.getByLabelText('displayName') as HTMLInputElement).value,
    ).toBe('Retained draft');
    expect(
      screen.queryByRole('region', { name: NotFoundI18nKeys.Title }),
    ).toBeNull();
  });

  it('blocks a saved skill when the selected model is unsupported', async () => {
    getScheduledTaskMock.mockResolvedValue({
      ...baseTask,
      model: 'unsupported',
      skillUrls: ['skills/public/report'],
    });
    renderEditPage();
    expect(
      await screen.findByText('skillSelector.unsupportedTooltipLabel'),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));
    expect(updateScheduledTaskMock).not.toHaveBeenCalled();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    holdBudgets([]);
    useFeatureFlagMock.mockReturnValue(true);
    useDeploymentsMock.mockReturnValue({
      items: [
        {
          id: 'gpt-4o',
          displayName: 'GPT-4o',
          features: { skillsSupported: true },
        },
        {
          id: 'unsupported',
          displayName: 'Unsupported',
          features: { skillsSupported: false },
        },
      ],
    });
    useThemeMock.mockReturnValue({
      currentTheme: 'light',
      colorScheme: 'light',
    });
    useAppConfigMock.mockReturnValue({ status: 'ready', config: {} });
    getApiErrorStatusMock.mockReturnValue(undefined);
    getApiErrorDetailsMock.mockResolvedValue({ traceId: undefined });
    /*
     * Matches the real check's non-throwing contract — it never resolves
     * undefined, so an unconfigured mock must not model that impossible
     * state (the handler dereferences the result unguarded).
     */
    checkScheduledTaskAuthSessionErrorMock.mockResolvedValue({
      isAuthSessionError: false,
    });
  });
  /*
   * Always restores real timers, even when a fake-timer test times out
   * and skips its own cleanup.
   */
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders the NotFound page when scheduledTasksEnabled is false, without calling getScheduledTask', () => {
    useFeatureFlagMock.mockReturnValue(false);
    renderEditPage();

    expect(
      screen.getByRole('region', { name: NotFoundI18nKeys.Title }),
    ).toBeTruthy();
    expect(getScheduledTaskMock).not.toHaveBeenCalled();
  });

  it('fetches the task on mount', () => {
    getScheduledTaskMock.mockReturnValue(new Promise(() => undefined));
    renderEditPage();

    expect(getScheduledTaskMock).toHaveBeenCalledWith('sched_123');
  });

  it('renders NotFoundPage when getScheduledTask resolves with a 404', async () => {
    getScheduledTaskMock.mockRejectedValue(new Error('not found'));
    getApiErrorStatusMock.mockReturnValue(404);
    renderEditPage();

    expect(
      await screen.findByRole('region', { name: NotFoundI18nKeys.Title }),
    ).toBeTruthy();
  });

  it('shows a retryable error state on a non-404 task fetch failure', async () => {
    getScheduledTaskMock.mockRejectedValue(new Error('network down'));
    renderEditPage();

    expect(
      await screen.findByRole('button', {
        name: 'buttons.retry',
      }),
    ).toBeTruthy();

    getScheduledTaskMock.mockResolvedValue(baseTask);
    await userEvent.click(
      screen.getByRole('button', { name: 'buttons.retry' }),
    );

    await waitFor(() => expect(getScheduledTaskMock).toHaveBeenCalledTimes(2));
  });

  it('prefills the form once the task has loaded successfully', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();
    expect(screen.getByText('modelId:gpt-4o')).toBeTruthy();
    expect(screen.getByText('prompt:Summarize my inbox')).toBeTruthy();
  });

  it('links the model field label to the trigger via a generated id, not a hardcoded literal', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();

    const modelLabelId = screen.getByLabelText('modelLabelId').textContent;
    const triggerLabelledById = screen.getByLabelText(
      'triggerLabelledById',
    ).textContent;

    expect(modelLabelId).toBeTruthy();
    expect(triggerLabelledById).toBe(modelLabelId);
  });

  it('preselects the task current deployment in the model selector', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();

    const select = screen.getByRole('combobox', {
      name: 'modelId',
    }) as HTMLSelectElement;
    expect(select.value).toBe('gpt-4o');
  });

  it('allows changing the preselected deployment and sends it via PUT on save', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    updateScheduledTaskMock.mockResolvedValue({ id: 'sched_123' });
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();

    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'modelId' }),
      'claude-3',
    );
    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));

    expect(updateScheduledTaskMock).toHaveBeenCalledOnce();
    const body = updateScheduledTaskMock.mock.calls[0][1];
    expect(body.model).toBe('claude-3');
  });

  it('defaults minute to 0 for a non-hourly task, so switching Repeat to Hourly does not start with an empty field', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();
    expect(screen.getByText('minute:0')).toBeTruthy();
  });

  it('shows a non-destructive message and does not mount the form when the trigger is unsupported', async () => {
    getScheduledTaskMock.mockResolvedValue({
      ...baseTask,
      trigger: { cron: { fields: { hour: '9', minute: '0', week: '2' } } },
    });
    renderEditPage();

    expect(
      await screen.findByText('scheduledTasks.edit.invalidScheduleLabel'),
    ).toBeTruthy();
    expect(screen.queryByText(/displayName:/)).not.toBeTruthy();
  });

  it('hydrates a custom weekday-list task into the form instead of the unsupported state', async () => {
    getScheduledTaskMock.mockResolvedValue({
      ...baseTask,
      trigger: {
        cron: {
          fields: { hour: '9', minute: '0', day_of_week: '0,2' },
        },
      },
    });
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();
    expect(await screen.findByText('repeat:custom')).toBeTruthy();
    expect(await screen.findByText('daysOfWeek:0,2')).toBeTruthy();
    expect(
      screen.queryByText('scheduledTasks.edit.invalidScheduleLabel'),
    ).not.toBeTruthy();
  });

  it('shows the unsupported state for a task with a week step', async () => {
    getScheduledTaskMock.mockResolvedValue({
      ...baseTask,
      trigger: {
        cron: {
          fields: { week: '*/2', hour: '9', minute: '0', day_of_week: '0' },
        },
      },
    });
    renderEditPage();

    expect(
      await screen.findByText('scheduledTasks.edit.invalidScheduleLabel'),
    ).toBeTruthy();
    expect(screen.queryByText(/displayName:/)).not.toBeTruthy();
  });

  it('shows a non-destructive message when required fields are missing', async () => {
    getScheduledTaskMock.mockResolvedValue({ ...baseTask, model: undefined });
    renderEditPage();

    expect(
      await screen.findByText('scheduledTasks.edit.invalidScheduleLabel'),
    ).toBeTruthy();
  });

  it('navigates to the detail route without a network call when Back is activated', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'back' }));

    expect(screen.getByText('scheduled task detail page')).toBeTruthy();
    expect(updateScheduledTaskMock).not.toHaveBeenCalled();
  });

  it('sends the edited time unshifted, with the task zone', async () => {
    getScheduledTaskMock.mockResolvedValue({
      ...baseTask,
      timezone: 'Europe/Berlin',
    });
    updateScheduledTaskMock.mockResolvedValue({ id: 'sched_123' });
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();
    const timeInput = screen.getByLabelText('time');
    await userEvent.clear(timeInput);
    await userEvent.type(timeInput, '08:45');
    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));

    expect(updateScheduledTaskMock).toHaveBeenCalledOnce();
    const body = updateScheduledTaskMock.mock.calls[0][1];
    expect(body.trigger.cron.fields).toEqual({ hour: '8', minute: '45' });
    expect(body.timezone).toBe('Europe/Berlin');
  });

  it('opens a task saved without a zone as UTC and resends UTC on save', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    updateScheduledTaskMock.mockResolvedValue({ id: 'sched_123' });
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));

    const body = updateScheduledTaskMock.mock.calls[0][1];
    expect(body.timezone).toBe('UTC');
    expect(body.trigger.cron.fields).toEqual({ hour: '9', minute: '0' });
  });

  it('saves an older task whose activity window already started, preserving the boundary', async () => {
    getScheduledTaskMock.mockResolvedValue({
      ...baseTask,
      timezone: 'Europe/Berlin',
      trigger: {
        cron: {
          fields: { hour: '9', minute: '0' },
          startDate: '2019-12-31T23:00:00.000Z',
          endDate: '2099-12-31T23:59:59.999Z',
        },
      },
    });
    updateScheduledTaskMock.mockResolvedValue({ id: 'sched_123' });
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));

    expect(updateScheduledTaskMock).toHaveBeenCalledOnce();
    /* The older UTC instant is Berlin's 2020-01-01 midnight; it is resent as that local day. */
    expect(updateScheduledTaskMock.mock.calls[0][1].trigger.cron).toMatchObject(
      {
        startDate: '2020-01-01T00:00:00.000',
      },
    );
  });

  it('blocks save when the start date is changed to a different past date', async () => {
    getScheduledTaskMock.mockResolvedValue({
      ...baseTask,
      trigger: {
        cron: {
          fields: { hour: '9', minute: '0' },
          startDate: '2020-01-01T00:00:00.000Z',
          endDate: '2099-12-31T23:59:59.999Z',
        },
      },
    });
    renderEditPage();

    const startDateInput = await screen.findByLabelText('startDate');
    await userEvent.clear(startDateInput);
    await userEvent.type(startDateInput, '2019-06-15');
    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));

    expect(updateScheduledTaskMock).not.toHaveBeenCalled();
    expect(
      screen.getByText('scheduledTasks.create.startDateInPast'),
    ).toBeTruthy();
  });

  it('navigates to the detail route without a network call when Cancel is activated', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();
    await userEvent.click(
      screen.getByRole('button', { name: 'buttons.cancel' }),
    );

    expect(screen.getByText('scheduled task detail page')).toBeTruthy();
    expect(updateScheduledTaskMock).not.toHaveBeenCalled();
  });

  it('calls updateScheduledTask and navigates to the detail route on success', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    updateScheduledTaskMock.mockResolvedValue({ id: 'sched_123' });
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));

    expect(updateScheduledTaskMock).toHaveBeenCalledOnce();
    expect(updateScheduledTaskMock.mock.calls[0][0]).toBe('sched_123');
    expect(await screen.findByText('scheduled task detail page')).toBeTruthy();
    expect(showNotificationMock).toHaveBeenCalledOnce();
  });

  it('prevents a second submit while the first call is still pending', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    updateScheduledTaskMock.mockReturnValue(new Promise(() => undefined));
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();
    const saveButton = screen.getByRole('button', { name: 'buttons.save' });
    await userEvent.click(saveButton);
    await userEvent.click(saveButton);

    expect(updateScheduledTaskMock).toHaveBeenCalledOnce();
  });

  it('preserves entered values, shows an error notification, and re-enables Save on submit failure', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    updateScheduledTaskMock.mockRejectedValue(new Error('upstream failure'));
    getApiErrorStatusMock.mockReturnValue(400);
    getApiErrorDetailsMock.mockResolvedValue({ traceId: 'trace-1' });
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();
    await userEvent.type(
      screen.getByRole('textbox', { name: 'displayName' }),
      ' edited',
    );
    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));

    await waitFor(() => expect(showNotificationMock).toHaveBeenCalledOnce());
    expect(showNotificationMock).toHaveBeenCalledWith(
      expect.objectContaining({ requestId: 'trace-1' }),
    );
    expect(screen.queryByText('scheduled task detail page')).not.toBeTruthy();
    expect(
      screen
        .getByRole('button', { name: 'buttons.save' })
        .hasAttribute('disabled'),
    ).toBe(false);
  });

  it('renders NotFoundPage when updateScheduledTask rejects with a 404', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    updateScheduledTaskMock.mockRejectedValue(new Error('not found'));
    getApiErrorStatusMock.mockReturnValue(404);
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));

    expect(
      await screen.findByRole('region', { name: NotFoundI18nKeys.Title }),
    ).toBeTruthy();
  });

  it('keeps the draft and asks to contact an administrator when consent was revoked', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    updateScheduledTaskMock.mockRejectedValue(new Error('forbidden'));
    getApiErrorStatusMock.mockReturnValue(403);
    getApiErrorDetailsMock.mockResolvedValue({
      status: 403,
      code: 'scheduledTaskAdminConsentRequired',
    });
    renderEditPage();
    fireEvent.change(await screen.findByLabelText('displayName'), {
      target: { value: 'Retained draft' },
    });

    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));

    await vi.waitFor(() =>
      expect(showNotificationMock).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'toolsetSignin.adminConsentRequired',
        }),
      ),
    );
    expect(
      (screen.getByLabelText('displayName') as HTMLInputElement).value,
    ).toBe('Retained draft');
    expect(
      screen.queryByRole('region', { name: NotFoundI18nKeys.Title }),
    ).toBeNull();
  });

  it("shows DIAL Scheduler's reason when the update fails with one", async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    updateScheduledTaskMock.mockRejectedValue(new Error('upstream'));
    getApiErrorStatusMock.mockReturnValue(502);
    getApiErrorDetailsMock.mockResolvedValue({
      status: 502,
      message: 'DIAL Core returned a server error',
      upstreamMessage: 'Quota exceeded for schedules',
    });
    renderEditPage();
    await screen.findByLabelText('displayName');

    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));

    await vi.waitFor(() =>
      expect(showNotificationMock).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Quota exceeded for schedules' }),
      ),
    );
  });

  describe('leave guard', () => {
    it('opens the shared dialog when the loaded task was edited and Cancel is activated', async () => {
      getScheduledTaskMock.mockResolvedValue(baseTask);
      renderEditPage();
      fireEvent.change(await screen.findByLabelText('displayName'), {
        target: { value: 'Renamed' },
      });

      await userEvent.click(
        screen.getByRole('button', { name: 'buttons.cancel' }),
      );

      expect(
        screen.getAllByRole('dialog', { name: UnsavedChangesI18nKeys.Title }),
      ).toHaveLength(1);
      expect(screen.queryByText('scheduled task detail page')).toBeNull();
    });

    it('lands on the chosen route when changes are discarded', async () => {
      getScheduledTaskMock.mockResolvedValue(baseTask);
      const { router } = renderEditPage();
      fireEvent.change(await screen.findByLabelText('displayName'), {
        target: { value: 'Renamed' },
      });
      await act(() => router.navigate('/catalog'));

      await userEvent.click(
        screen.getByRole('button', {
          name: UnsavedChangesI18nKeys.ConfirmLabel,
        }),
      );

      expect(await screen.findByText('catalog page')).toBeTruthy();
      expect(updateScheduledTaskMock).not.toHaveBeenCalled();
    });

    it('leaves immediately once an edit was reverted to the loaded value', async () => {
      getScheduledTaskMock.mockResolvedValue(baseTask);
      renderEditPage();
      const name = await screen.findByLabelText('displayName');
      const loadedName = (name as HTMLInputElement).value;
      fireEvent.change(name, { target: { value: 'Renamed' } });
      fireEvent.change(name, { target: { value: loadedName } });

      await userEvent.click(
        screen.getByRole('button', { name: 'buttons.cancel' }),
      );

      expect(screen.getByText('scheduled task detail page')).toBeTruthy();
    });

    it('exits after a successful update without the dialog', async () => {
      getScheduledTaskMock.mockResolvedValue(baseTask);
      updateScheduledTaskMock.mockResolvedValue({ id: 'sched_123' });
      renderEditPage();
      fireEvent.change(await screen.findByLabelText('displayName'), {
        target: { value: 'Renamed' },
      });

      await userEvent.click(
        screen.getByRole('button', { name: 'buttons.save' }),
      );

      expect(
        await screen.findByText('scheduled task detail page'),
      ).toBeTruthy();
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  /*
   * The login-required toast itself is not rendered by this harness (the
   * notification context is mocked), so its action element mounts on its own
   * for the click — the latest shown notification carries the live one.
   */
  const clickLoginAndRetryAction = async () => {
    const lastCall = showNotificationMock.mock.calls.at(-1);
    if (lastCall == null) {
      throw new Error('no notification shown yet');
    }
    const { action } = lastCall[0] as { action: ReactElement };
    const { unmount } = render(action);
    try {
      await userEvent.click(
        screen.getByRole('button', {
          name: 'scheduledTasks.loginAndRetryAction',
        }),
      );
    } finally {
      unmount();
    }
  };

  it('shows the login-required toast with a Log in and retry action when a 403 is attributed to the logged-out scheduler service', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    updateScheduledTaskMock.mockRejectedValue(new Error('forbidden'));
    getApiErrorStatusMock.mockReturnValue(403);
    getApiErrorDetailsMock.mockResolvedValue({ traceId: 'trace-403' });
    checkScheduledTaskAuthSessionErrorMock.mockResolvedValue({
      isAuthSessionError: true,
      connect: CONNECT,
    });
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));

    await waitFor(() => expect(showNotificationMock).toHaveBeenCalledOnce());
    const payload = showNotificationMock.mock.calls[0][0];
    expect(payload.message).toBe('scheduledTasks.loginRequiredNotification');
    expect(payload.requestId).toBe('trace-403');
    expect(payload.action).toBeTruthy();
    /* The login waits for the user's consent — nothing is invoked automatically. */
    expect(autoLoginMock).not.toHaveBeenCalled();
    /* One submit attempt only — the retry happens after the login. */
    expect(updateScheduledTaskMock).toHaveBeenCalledOnce();
  });

  it('logs in through the toast action, retries the save, and navigates to the detail route', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    updateScheduledTaskMock
      .mockRejectedValueOnce(new Error('forbidden'))
      .mockResolvedValueOnce({ id: 'sched_123' });
    getApiErrorStatusMock.mockReturnValue(403);
    getApiErrorDetailsMock.mockResolvedValue({ traceId: 'trace-403' });
    checkScheduledTaskAuthSessionErrorMock.mockResolvedValue({
      isAuthSessionError: true,
      connect: CONNECT,
    });
    autoLoginMock.mockResolvedValue({ type: 'success' });
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));

    await waitFor(() => expect(showNotificationMock).toHaveBeenCalledOnce());
    await clickLoginAndRetryAction();

    /* The login runs on the action's fresh user activation — the page never unloads. */
    expect(autoLoginMock).toHaveBeenCalledOnce();
    expect(autoLoginMock).toHaveBeenCalledWith(CONNECT);
    /* The actionable toast is dismissed once its action runs. */
    expect(dismissNotificationMock).toHaveBeenCalledOnce();
    /* The submit is retried once after the successful login. */
    await waitFor(() =>
      expect(updateScheduledTaskMock).toHaveBeenCalledTimes(2),
    );
    expect(await screen.findByText('scheduled task detail page')).toBeTruthy();
    /* The login-required toast plus the normal success toast. */
    expect(showNotificationMock).toHaveBeenCalledTimes(2);
  });

  it('shows the login-failed toast and keeps the form when the login from the toast action fails', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    updateScheduledTaskMock.mockRejectedValue(new Error('forbidden'));
    getApiErrorStatusMock.mockReturnValue(403);
    getApiErrorDetailsMock.mockResolvedValue({ traceId: 'trace-403' });
    checkScheduledTaskAuthSessionErrorMock.mockResolvedValue({
      isAuthSessionError: true,
      connect: CONNECT,
    });
    autoLoginMock.mockResolvedValue({ type: 'failure' });
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();
    await userEvent.type(
      screen.getByRole('textbox', { name: 'displayName' }),
      ' edited',
    );
    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));

    await waitFor(() => expect(showNotificationMock).toHaveBeenCalledOnce());
    await clickLoginAndRetryAction();

    await waitFor(() => expect(showNotificationMock).toHaveBeenCalledTimes(2));
    expect(showNotificationMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        message: 'scheduledTasks.autoLoginFailedNotification',
        requestId: 'trace-403',
      }),
    );
    /* One submit attempt only — a failed login never triggers the retry. */
    expect(updateScheduledTaskMock).toHaveBeenCalledOnce();
    /* The form and its unsaved edit stay intact — no navigation, no reset. */
    expect(
      (
        screen.getByRole('textbox', {
          name: 'displayName',
        }) as HTMLInputElement
      ).value,
    ).toBe('Daily summary edited');
    expect(screen.queryByText('scheduled task detail page')).not.toBeTruthy();
    expect(
      screen
        .getByRole('button', { name: 'buttons.save' })
        .hasAttribute('disabled'),
    ).toBe(false);
  });

  it('stays silent and keeps the form when the user cancels the login from the toast action', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    updateScheduledTaskMock.mockRejectedValue(new Error('forbidden'));
    getApiErrorStatusMock.mockReturnValue(403);
    getApiErrorDetailsMock.mockResolvedValue({ traceId: 'trace-403' });
    checkScheduledTaskAuthSessionErrorMock.mockResolvedValue({
      isAuthSessionError: true,
      connect: CONNECT,
    });
    autoLoginMock.mockResolvedValue({ type: 'cancelled' });
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));

    await waitFor(() => expect(showNotificationMock).toHaveBeenCalledOnce());
    await clickLoginAndRetryAction();

    await waitFor(() => expect(autoLoginMock).toHaveBeenCalledOnce());
    /* A user-cancelled login is not a failure — no login-failed toast, no retry. */
    expect(showNotificationMock).toHaveBeenCalledOnce();
    expect(updateScheduledTaskMock).toHaveBeenCalledOnce();
  });

  it('re-runs the full login path when Save is activated again after a failed login', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    updateScheduledTaskMock.mockRejectedValue(new Error('forbidden'));
    getApiErrorStatusMock.mockReturnValue(403);
    getApiErrorDetailsMock.mockResolvedValue({ traceId: 'trace-403' });
    checkScheduledTaskAuthSessionErrorMock.mockResolvedValue({
      isAuthSessionError: true,
      connect: CONNECT,
    });
    autoLoginMock.mockResolvedValue({ type: 'failure' });
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();
    const save = screen.getByRole('button', { name: 'buttons.save' });
    await userEvent.click(save);
    await waitFor(() => expect(showNotificationMock).toHaveBeenCalledOnce());
    await clickLoginAndRetryAction();
    await waitFor(() => {
      expect(autoLoginMock).toHaveBeenCalledOnce();
    });

    /* A fresh Save activation gets a fresh login-required toast. */
    await userEvent.click(save);
    await waitFor(() => {
      expect(showNotificationMock).toHaveBeenCalledTimes(3);
    });
    await clickLoginAndRetryAction();

    await waitFor(() => {
      expect(autoLoginMock).toHaveBeenCalledTimes(2);
    });
    expect(updateScheduledTaskMock).toHaveBeenCalledTimes(2);
  });

  it('keeps the generic error toast when a 403 is attributed but no usable client settings exist', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    updateScheduledTaskMock.mockRejectedValue(new Error('forbidden'));
    getApiErrorStatusMock.mockReturnValue(403);
    getApiErrorDetailsMock.mockResolvedValue({ traceId: 'trace-403' });
    checkScheduledTaskAuthSessionErrorMock.mockResolvedValue({
      isAuthSessionError: true,
      connect: undefined,
    });
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));

    await waitFor(() => expect(showNotificationMock).toHaveBeenCalledOnce());
    expect(showNotificationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'scheduledTasks.edit.errorNotification',
        requestId: 'trace-403',
      }),
    );
    expect(autoLoginMock).not.toHaveBeenCalled();
  });

  it('keeps the generic error toast when a 403 is not attributed to the auth session', async () => {
    getScheduledTaskMock.mockResolvedValue(baseTask);
    updateScheduledTaskMock.mockRejectedValue(new Error('forbidden'));
    getApiErrorStatusMock.mockReturnValue(403);
    getApiErrorDetailsMock.mockResolvedValue({ traceId: 'trace-403' });
    checkScheduledTaskAuthSessionErrorMock.mockResolvedValue({
      isAuthSessionError: false,
    });
    renderEditPage();

    expect(await screen.findByText('displayName:Daily summary')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'buttons.save' }));

    await waitFor(() => expect(showNotificationMock).toHaveBeenCalledOnce());
    expect(showNotificationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'scheduledTasks.edit.errorNotification',
        requestId: 'trace-403',
      }),
    );
    expect(showNotificationMock).not.toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'scheduledTasks.autoLoginFailedNotification',
      }),
    );
  });

  describe('Budget field', () => {
    const personal = makeBudget('ORG/personal', 'Personal');
    const teamA = makeBudget('PRJ/team-a', 'Team A');
    const lastUpdateBody = () =>
      updateScheduledTaskMock.mock.calls.at(-1)?.[1] as Record<string, unknown>;

    it('sends no budget when the user holds none', async () => {
      getScheduledTaskMock.mockResolvedValue({
        ...baseTask,
        properties: { dial: { budget: 'ORG/personal' } },
      });
      updateScheduledTaskMock.mockResolvedValue({ id: 'sched_123' });
      renderEditPage();
      await screen.findByText('displayName:Daily summary');

      expect(screen.queryByText(/^budgetGroup:/)).toBeNull();
      await userEvent.click(
        screen.getByRole('button', { name: 'buttons.save' }),
      );

      expect(lastUpdateBody()).not.toHaveProperty('properties');
    });

    it('shows no field and sends no budget while the scheduled-task budgets feature is off', async () => {
      useFeatureFlagMock.mockImplementation(
        (key?: string) => key !== 'scheduledTaskBudgetsEnabled',
      );
      holdBudgets([personal, teamA]);
      getScheduledTaskMock.mockResolvedValue({
        ...baseTask,
        properties: { dial: { budget: 'ORG/personal' } },
      });
      updateScheduledTaskMock.mockResolvedValue({ id: 'sched_123' });
      renderEditPage();
      await screen.findByText('displayName:Daily summary');

      expect(screen.queryByText(/^budgetGroup:/)).toBeNull();
      await userEvent.click(
        screen.getByRole('button', { name: 'buttons.save' }),
      );

      expect(lastUpdateBody()).not.toHaveProperty('properties');
    });

    it('hydrates a task that follows Default and omits the unchanged budget on save', async () => {
      holdBudgets([personal, teamA]);
      getScheduledTaskMock.mockResolvedValue({
        ...baseTask,
        properties: { dial: { budget: null } },
      });
      updateScheduledTaskMock.mockResolvedValue({ id: 'sched_123' });
      renderEditPage();

      expect(await screen.findByText('budget:null')).toBeTruthy();
      await userEvent.click(
        screen.getByRole('button', { name: 'buttons.save' }),
      );

      expect(lastUpdateBody()).not.toHaveProperty('properties');
    });

    it('hydrates an explicit budget and sends the new choice when it changes', async () => {
      holdBudgets([personal, teamA]);
      getScheduledTaskMock.mockResolvedValue({
        ...baseTask,
        properties: { dial: { budget: 'ORG/personal' } },
      });
      updateScheduledTaskMock.mockResolvedValue({ id: 'sched_123' });
      renderEditPage();
      expect(await screen.findByText('budget:ORG/personal')).toBeTruthy();

      await userEvent.selectOptions(
        screen.getByRole('combobox', { name: 'budget' }),
        'PRJ/team-a',
      );
      await userEvent.click(
        screen.getByRole('button', { name: 'buttons.save' }),
      );

      expect(lastUpdateBody().properties).toEqual({
        dial: { budget: 'PRJ/team-a' },
      });
    });

    it('sends null when the user moves an explicit task back to Default', async () => {
      holdBudgets([personal, teamA]);
      getScheduledTaskMock.mockResolvedValue({
        ...baseTask,
        properties: { dial: { budget: 'ORG/personal' } },
      });
      updateScheduledTaskMock.mockResolvedValue({ id: 'sched_123' });
      renderEditPage();
      await screen.findByText('budget:ORG/personal');

      await userEvent.selectOptions(
        screen.getByRole('combobox', { name: 'budget' }),
        '',
      );
      await userEvent.click(
        screen.getByRole('button', { name: 'buttons.save' }),
      );

      expect(lastUpdateBody().properties).toEqual({
        dial: { budget: null },
      });
    });

    it('keeps a revoked budget as the field value and sends nothing for it', async () => {
      holdBudgets([personal, teamA]);
      getScheduledTaskMock.mockResolvedValue({
        ...baseTask,
        properties: { dial: { budget: 'PRJ/old' } },
      });
      updateScheduledTaskMock.mockResolvedValue({ id: 'sched_123' });
      renderEditPage();

      expect(await screen.findByText('budget:PRJ/old')).toBeTruthy();
      await userEvent.click(
        screen.getByRole('button', { name: 'buttons.save' }),
      );

      expect(lastUpdateBody()).not.toHaveProperty('properties');
    });

    it('shows one budget read-only and sends no budget', async () => {
      holdBudgets([personal]);
      getScheduledTaskMock.mockResolvedValue({
        ...baseTask,
        properties: { dial: { budget: 'ORG/personal' } },
      });
      updateScheduledTaskMock.mockResolvedValue({ id: 'sched_123' });
      renderEditPage();

      expect(await screen.findByText(/^budgetGroup:readOnly/)).toBeTruthy();
      await userEvent.click(
        screen.getByRole('button', { name: 'buttons.save' }),
      );

      expect(lastUpdateBody()).not.toHaveProperty('properties');
    });
  });

  describe('a paused task that could not be paused again', () => {
    it('warns instead of confirming and still opens the detail page', async () => {
      getScheduledTaskMock.mockResolvedValue(baseTask);
      updateScheduledTaskMock.mockResolvedValue({
        id: 'sched_123',
        isActive: true,
        repauseFailed: true,
      });
      renderEditPage();
      await screen.findByText('displayName:Daily summary');

      await userEvent.click(
        screen.getByRole('button', { name: 'buttons.save' }),
      );

      expect(
        await screen.findByText('scheduled task detail page'),
      ).toBeTruthy();
      expect(showNotificationMock).toHaveBeenCalledOnce();
      expect(showNotificationMock).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: 'warning',
          message: 'scheduledTasks.edit.repauseFailed',
        }),
      );
    });

    it('confirms with the success notification when the task is paused again', async () => {
      getScheduledTaskMock.mockResolvedValue(baseTask);
      updateScheduledTaskMock.mockResolvedValue({
        id: 'sched_123',
        isActive: false,
      });
      renderEditPage();
      await screen.findByText('displayName:Daily summary');

      await userEvent.click(
        screen.getByRole('button', { name: 'buttons.save' }),
      );

      await screen.findByText('scheduled task detail page');
      expect(showNotificationMock).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: 'success',
          message: 'scheduledTasks.edit.successNotification',
        }),
      );
    });
  });
});
