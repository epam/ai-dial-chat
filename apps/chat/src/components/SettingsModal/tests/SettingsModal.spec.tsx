import { SendOnEnter } from '@epam/ai-dial-conversation-input';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  SettingsI18nKeys,
} from '../../../constants/translation-keys';
import SettingsModal from '../SettingsModal';

const mocks = vi.hoisted(() => ({
  setTheme: vi.fn(),
  changeLanguage: vi.fn(),
  setKeyboard: vi.fn(),
  setAgent: vi.fn(),
  setIsCelebrationEnabled: vi.fn(),
  isCelebrationEnabled: false,
  storedAgent: null as string | null,
  hasExtensions: true,
  hasPackages: false,
  budgets: [] as { budget: string }[],
  defaultBudget: null as string | null,
  chatBudget: null as string | null,
  schedulerBudget: null as string | null,
  reload: vi.fn(),
  saveBudgets: vi.fn(),
  showError: vi.fn(),
  showWarning: vi.fn(),
  isScheduledTasksEnabled: true,
  isTaskBudgetsEnabled: true,
  saveScheduledTaskBudgets: vi.fn(),
  access: {
    isLoading: false,
    isReadOnly: false,
    isLimitedAccess: false,
    loginBannerState: undefined as string | undefined,
    liveAnnouncement: '',
    onLogIn: undefined as (() => void) | undefined,
  },
  accessOptions: vi.fn(),
  accessReload: vi.fn(),
  listOptions: vi.fn(),
  listRetry: vi.fn(),
  list: {
    tasks: [] as {
      id: string;
      displayName: string;
      budget: string | null;
    }[],
    isLoading: false,
    hasError: false,
  },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

/*
 * The dialog shell and field group have their own specs in the lib; these
 * stand-ins keep the roles the modal's behaviour is asserted through.
 */
vi.mock('@epam/ai-dial-settings-panel', () => ({
  SettingsDialog: ({
    title,
    items,
    activeId,
    onSelect,
    mainButtons,
    onClose,
    children,
  }: {
    title: string;
    items: { id: string; label: string }[];
    activeId: string;
    onSelect: (id: string) => void;
    mainButtons: {
      label: string;
      onClick: () => void;
      disabled?: boolean;
    }[];
    onClose: () => void;
    children: ReactNode;
  }) => (
    <div role="dialog" aria-label={title}>
      <button aria-label="close dialog" onClick={onClose} />
      <div role="tablist">
        {items.map((item) => (
          <button
            key={item.id}
            role="tab"
            aria-selected={item.id === activeId}
            onClick={() => onSelect(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {children}
      {mainButtons.map((button) => (
        <button
          key={button.label}
          onClick={button.onClick}
          disabled={button.disabled}
        >
          {button.label}
        </button>
      ))}
    </div>
  ),
  SettingsFieldGroup: ({
    title,
    children,
  }: {
    title: string;
    children: ReactNode;
  }) => (
    <>
      <h3>{title}</h3>
      {children}
    </>
  ),
}));

vi.mock('../../../hooks/useSettingsTabConfig', () => ({
  useSettingsTabConfig: () => ({
    items: [
      ...(mocks.hasPackages
        ? [{ id: 'package', label: 'Budget Assignments' }]
        : []),
      { id: 'preferences', label: 'Preferences' },
      ...(mocks.hasExtensions
        ? [{ id: 'extensions', label: 'Extensions' }]
        : []),
    ],
    tabComponents: {
      extensions: () => <p>extensions pane</p>,
    },
  }),
}));

vi.mock('../../../context/UserBudgetsContext', () => ({
  useUserBudgetsContext: () => ({
    budgets: mocks.budgets,
    defaultBudget: mocks.defaultBudget,
    reload: mocks.reload,
  }),
}));

vi.mock('../../../context/UserConfigContext', () => ({
  useUserConfig: () => ({
    chatBudget: mocks.chatBudget,
    schedulerBudget: mocks.schedulerBudget,
    saveBudgets: mocks.saveBudgets,
  }),
}));

vi.mock('../../../context/NotificationContext', () => ({
  useNotification: () => ({
    showErrorNotification: mocks.showError,
    showWarningNotification: mocks.showWarning,
  }),
}));

vi.mock('../../../context/AppConfigContext', () => ({
  useFeatureFlag: (key: string) =>
    key === 'scheduledTaskBudgetsEnabled'
      ? mocks.isTaskBudgetsEnabled
      : mocks.isScheduledTasksEnabled,
}));

vi.mock('../../../hooks/budgets/useScheduledTaskBudgetAccess', () => ({
  useScheduledTaskBudgetAccess: (options: unknown) => {
    mocks.accessOptions(options);
    return { ...mocks.access, reload: mocks.accessReload };
  },
}));

vi.mock('../../../hooks/budgets/useScheduledTaskBudgetList', () => ({
  useScheduledTaskBudgetList: (options: unknown) => {
    mocks.listOptions(options);
    return {
      ...mocks.list,
      retry: mocks.listRetry,
      saveBudgets: (body: unknown) => mocks.saveScheduledTaskBudgets(body),
    };
  },
}));

/* The tab has its own spec; this stub shows the drafts it is given and drives the picks. */
vi.mock(
  '../../../pages/SettingsPage/BudgetAssignmentsTab/BudgetAssignmentsTab',
  () => ({
    default: ({
      chatsValue,
      scheduledTasksValue,
      isScheduledTasksEnabled,
      onChatsChange,
      onScheduledTasksChange,
      onOpenTaskList,
      taskList,
    }: {
      chatsValue: string | null;
      scheduledTasksValue: string | null;
      isScheduledTasksEnabled: boolean;
      onChatsChange: (budget: string | null) => void;
      onScheduledTasksChange: (budget: string | null) => void;
      onOpenTaskList: () => void;
      taskList: {
        isOpen: boolean;
        tasks: { id: string; name: string; value: string | null }[];
        defaultBudgetId: string | null;
        isLoading: boolean;
        isReadOnly: boolean;
        access: { isLimitedAccess: boolean };
        hasError: boolean;
        onTaskChange: (taskId: string, budgetId: string | null) => void;
        onResetToDefault: () => void;
        onBack: () => void;
        onRetry: () => void;
      };
    }) => (
      <div>
        <span aria-label="draft chats">{chatsValue ?? 'default'}</span>
        <span aria-label="tasks row enabled">
          {String(isScheduledTasksEnabled)}
        </span>
        <span aria-label="draft tasks">{scheduledTasksValue ?? 'default'}</span>
        <button onClick={() => onChatsChange('PRJ/team-a')}>pick team a</button>
        <button onClick={() => onChatsChange(null)}>pick chats default</button>
        <button onClick={() => onScheduledTasksChange('PRJ/team-a')}>
          pick tasks team a
        </button>
        <button onClick={() => onScheduledTasksChange(null)}>
          pick tasks default
        </button>
        <button onClick={onOpenTaskList}>open task list</button>
        <span aria-label="task list open">{String(taskList.isOpen)}</span>
        <span aria-label="task list default">
          {taskList.defaultBudgetId ?? 'none'}
        </span>
        <span aria-label="task list loading">{String(taskList.isLoading)}</span>
        <span aria-label="task list read only">
          {String(taskList.isReadOnly)}
        </span>
        <span aria-label="task list limited">
          {String(taskList.access.isLimitedAccess)}
        </span>
        <span aria-label="task list error">{String(taskList.hasError)}</span>
        {taskList.tasks.map((task) => (
          <span key={task.id} aria-label={`task ${task.id}`}>
            {task.value ?? 'default'}
          </span>
        ))}
        <button onClick={() => taskList.onTaskChange('t1', 'PRJ/team-a')}>
          set t1 team a
        </button>
        <button onClick={() => taskList.onTaskChange('t2', null)}>
          set t2 default
        </button>
        <button onClick={taskList.onResetToDefault}>reset tasks</button>
        <button onClick={taskList.onBack}>back from tasks</button>
        <button onClick={taskList.onRetry}>retry tasks</button>
      </div>
    ),
  }),
);

vi.mock('@epam/ai-dial-ui-kit', () => ({
  DIAL_ICON_SIZE: { MD: 20 },
  DIAL_KIT_ICON_STROKE: 1.5,
  mergeClasses: (...classes: (string | undefined | false)[]) =>
    classes.filter(Boolean).join(' '),
  ButtonVariant: { Primary: 'primary' },
  /* Read at import time by conversation-input's UsageLimitBannerView. */
  NotificationVariant: { Warning: 'warning', Error: 'error' },
  /* Read at import time by the catalog lib the chat-hooks root barrel pulls in. */
  SKELETON_BAR_WIDTHS: ['100%', '80%', '60%', '40%'],
}));

vi.mock(
  '../../../hooks/keyboard-shortcut/useKeyboardShortcutPreference',
  () => ({
    useKeyboardShortcutPreference: () => ({
      preference: SendOnEnter.Enter,
      setPreference: mocks.setKeyboard,
    }),
  }),
);
vi.mock('../../../hooks/language/useLanguage', () => ({
  useLanguage: () => ({ language: 'en', changeLanguage: mocks.changeLanguage }),
}));
vi.mock('../../../hooks/theme/useThemeOptions', () => ({
  useThemeOptions: () => ({
    options: [],
    selectedTheme: 'light',
    setTheme: mocks.setTheme,
  }),
}));
vi.mock('../../../hooks/default-agent/useDefaultAgentPreference', () => ({
  useDefaultAgentPreference: () => ({
    storedPreference: mocks.storedAgent,
    setPreference: mocks.setAgent,
  }),
}));

vi.mock('../../../hooks/celebration/useCelebrationPreference', () => ({
  useCelebrationPreference: () => ({
    isEnabled: mocks.isCelebrationEnabled,
    setIsEnabled: mocks.setIsCelebrationEnabled,
  }),
}));

/* The rows have their own tests; this stub only drives the draft callbacks. */
vi.mock('../../Settings/PreferencesFields/PreferencesFields', () => ({
  default: ({
    theme,
    onThemeChange,
    onKeyboardChange,
    onDefaultAgentChange,
    isCelebrationEnabled,
    onCelebrationEnabledChange,
  }: {
    theme: string;
    onThemeChange: (value: string) => void;
    onKeyboardChange: (value: SendOnEnter) => void;
    onDefaultAgentChange?: (value: string) => void;
    isCelebrationEnabled: boolean;
    onCelebrationEnabledChange: (value: boolean) => void;
  }) => (
    <div>
      <span aria-label="draft theme">{theme}</span>
      <span aria-label="draft celebrations">
        {String(isCelebrationEnabled)}
      </span>
      <button onClick={() => onCelebrationEnabledChange(true)}>
        enable celebrations
      </button>
      <button onClick={() => onThemeChange('dark')}>pick dark</button>
      <button onClick={() => onKeyboardChange(SendOnEnter.MetaEnter)}>
        pick meta enter
      </button>
      <button onClick={() => onDefaultAgentChange?.('gpt-4o')}>
        pick agent
      </button>
    </div>
  ),
}));

describe('SettingsModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.storedAgent = null;
    mocks.hasExtensions = true;
    mocks.isCelebrationEnabled = false;
    mocks.hasPackages = false;
    mocks.budgets = [];
    mocks.defaultBudget = null;
    mocks.chatBudget = null;
    mocks.schedulerBudget = null;
    mocks.saveBudgets.mockResolvedValue(undefined);
    mocks.isScheduledTasksEnabled = true;
    mocks.isTaskBudgetsEnabled = true;
    mocks.saveScheduledTaskBudgets.mockResolvedValue({
      updated: [],
      repauseFailed: [],
      failed: [],
    });
    mocks.access = {
      isLoading: false,
      isReadOnly: false,
      isLimitedAccess: false,
      loginBannerState: undefined,
      liveAnnouncement: '',
      onLogIn: undefined,
    };
    mocks.list = { tasks: [], isLoading: false, hasError: false };
  });

  it('opens as a dialog named Settings', () => {
    render(<SettingsModal onClose={vi.fn()} />);

    expect(
      screen.getByRole('dialog', { name: BasicI18nKeys.Settings }),
    ).toBeTruthy();
  });

  it('starts the draft from the stored values', () => {
    render(<SettingsModal onClose={vi.fn()} />);

    expect(screen.getByLabelText('draft theme').textContent).toBe('light');
  });

  it('applies nothing while the draft is edited', () => {
    render(<SettingsModal onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'pick dark' }));

    expect(mocks.setTheme).not.toHaveBeenCalled();
  });

  it('writes only the changed preferences on Save and closes', () => {
    const onClose = vi.fn();
    render(<SettingsModal onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'pick dark' }));
    fireEvent.click(screen.getByRole('button', { name: 'pick agent' }));
    fireEvent.click(screen.getByRole('button', { name: ButtonsI18nKeys.Save }));

    expect(mocks.setTheme).toHaveBeenCalledWith('dark');
    expect(mocks.setAgent).toHaveBeenCalledWith('gpt-4o');
    expect(mocks.setKeyboard).not.toHaveBeenCalled();
    expect(mocks.changeLanguage).not.toHaveBeenCalled();
    expect(mocks.setIsCelebrationEnabled).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('writes the celebrations opt-in only on Save', () => {
    render(<SettingsModal onClose={vi.fn()} />);

    expect(screen.getByLabelText('draft celebrations').textContent).toBe(
      'false',
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'enable celebrations' }),
    );
    expect(screen.getByLabelText('draft celebrations').textContent).toBe(
      'true',
    );
    expect(mocks.setIsCelebrationEnabled).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: ButtonsI18nKeys.Save }));

    expect(mocks.setIsCelebrationEnabled).toHaveBeenCalledWith(true);
  });

  it('saves nothing for celebrations when an operator-default draft is left unchanged', () => {
    mocks.isCelebrationEnabled = true;
    render(<SettingsModal onClose={vi.fn()} />);

    expect(screen.getByLabelText('draft celebrations').textContent).toBe(
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: ButtonsI18nKeys.Save }));

    expect(mocks.setIsCelebrationEnabled).not.toHaveBeenCalled();
  });

  it('discards the celebrations opt-in on Cancel', () => {
    render(<SettingsModal onClose={vi.fn()} />);

    fireEvent.click(
      screen.getByRole('button', { name: 'enable celebrations' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: ButtonsI18nKeys.Cancel }),
    );

    expect(mocks.setIsCelebrationEnabled).not.toHaveBeenCalled();
  });

  it('discards the draft on Cancel', () => {
    const onClose = vi.fn();
    render(<SettingsModal onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'pick meta enter' }));
    fireEvent.click(
      screen.getByRole('button', { name: ButtonsI18nKeys.Cancel }),
    );

    expect(mocks.setKeyboard).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('discards the draft when the dialog is closed', () => {
    const onClose = vi.fn();
    render(<SettingsModal onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'pick dark' }));
    fireEvent.click(screen.getByRole('button', { name: 'close dialog' }));

    expect(mocks.setTheme).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  describe('sections', () => {
    it('lists the configured sections and starts on Preferences', () => {
      render(<SettingsModal onClose={vi.fn()} />);

      const tabs = screen.getAllByRole('tab');
      expect(tabs.map((tab) => tab.textContent)).toEqual([
        'Preferences',
        'Extensions',
      ]);
      expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    });

    it('shows the Extensions section with only a Close button', () => {
      const onClose = vi.fn();
      render(<SettingsModal onClose={onClose} />);

      fireEvent.click(screen.getByRole('tab', { name: 'Extensions' }));

      expect(screen.getByText('extensions pane')).toBeTruthy();
      expect(
        screen.queryByRole('button', { name: ButtonsI18nKeys.Save }),
      ).toBeNull();
      fireEvent.click(
        screen.getByRole('button', { name: ButtonsI18nKeys.Close }),
      );
      expect(onClose).toHaveBeenCalledOnce();
    });

    it('keeps the Preferences draft while another section is shown', () => {
      render(<SettingsModal onClose={vi.fn()} />);
      fireEvent.click(screen.getByRole('button', { name: 'pick dark' }));

      fireEvent.click(screen.getByRole('tab', { name: 'Extensions' }));
      fireEvent.click(screen.getByRole('tab', { name: 'Preferences' }));

      expect(screen.getByLabelText('draft theme').textContent).toBe('dark');
    });

    it('offers no Extensions section when the feature is off', () => {
      mocks.hasExtensions = false;
      render(<SettingsModal onClose={vi.fn()} />);

      expect(screen.queryByRole('tab', { name: 'Extensions' })).toBeNull();
    });
  });
  describe('budget assignments tab', () => {
    const holdBudgets = () => {
      mocks.hasPackages = true;
      mocks.budgets = [{ budget: 'ORG/personal' }, { budget: 'PRJ/team-a' }];
    };

    const clickSave = () =>
      fireEvent.click(
        screen.getByRole('button', { name: ButtonsI18nKeys.Save }),
      );

    const saved = async (onClose: () => void) =>
      waitFor(() => expect(onClose).toHaveBeenCalledOnce());

    it('opens on the first configured tab, Budget Assignments when it is present, with the stored Chats budget as the draft', () => {
      holdBudgets();
      mocks.chatBudget = 'ORG/personal';
      render(<SettingsModal onClose={vi.fn()} />);

      const tabs = screen.getAllByRole('tab');
      expect(tabs.map((tab) => tab.textContent)).toEqual([
        'Budget Assignments',
        'Preferences',
        'Extensions',
      ]);
      expect(tabs[0].getAttribute('aria-selected')).toBe('true');
      expect(screen.getByLabelText('draft chats').textContent).toBe(
        'ORG/personal',
      );
    });

    it('opens on Preferences when the user holds no budget', () => {
      render(<SettingsModal onClose={vi.fn()} />);

      expect(
        screen
          .getByRole('tab', { name: 'Preferences' })
          .getAttribute('aria-selected'),
      ).toBe('true');
    });

    it('reloads the budgets when it opens', () => {
      holdBudgets();
      render(<SettingsModal onClose={vi.fn()} />);

      expect(mocks.reload).toHaveBeenCalledOnce();
    });

    it('shows Cancel and Save on the Budget Assignments tab', () => {
      holdBudgets();
      render(<SettingsModal onClose={vi.fn()} />);

      expect(
        screen.getByRole('button', { name: ButtonsI18nKeys.Cancel }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', { name: ButtonsI18nKeys.Save }),
      ).toBeTruthy();
    });

    describe('saving the defaults', () => {
      beforeEach(holdBudgets);

      it('sends only the Chats budget, with no scheduled-tasks request, then closes', async () => {
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
        expect(mocks.saveBudgets).not.toHaveBeenCalled();
        clickSave();

        await saved(onClose);
        expect(mocks.saveBudgets).toHaveBeenCalledExactlyOnceWith({
          chat: 'PRJ/team-a',
        });
        expect(mocks.saveScheduledTaskBudgets).not.toHaveBeenCalled();
      });

      it('sends null when Chats goes back to Default', async () => {
        mocks.chatBudget = 'ORG/personal';
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        fireEvent.click(
          screen.getByRole('button', { name: 'pick chats default' }),
        );
        clickSave();

        await saved(onClose);
        expect(mocks.saveBudgets).toHaveBeenCalledExactlyOnceWith({
          chat: null,
        });
      });

      it('sends only the Scheduled tasks default, with no scheduled-tasks request', async () => {
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        fireEvent.click(
          screen.getByRole('button', { name: 'pick tasks team a' }),
        );
        clickSave();

        await saved(onClose);
        expect(mocks.saveBudgets).toHaveBeenCalledExactlyOnceWith({
          scheduler: 'PRJ/team-a',
        });
        expect(mocks.saveScheduledTaskBudgets).not.toHaveBeenCalled();
      });

      it('sends both defaults in one request', async () => {
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
        fireEvent.click(
          screen.getByRole('button', { name: 'pick tasks team a' }),
        );
        clickSave();

        await saved(onClose);
        expect(mocks.saveBudgets).toHaveBeenCalledExactlyOnceWith({
          chat: 'PRJ/team-a',
          scheduler: 'PRJ/team-a',
        });
      });

      it('closes without a budget request when no draft changed', async () => {
        mocks.chatBudget = 'ORG/personal';
        mocks.schedulerBudget = 'PRJ/team-a';
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        clickSave();

        await saved(onClose);
        expect(mocks.saveBudgets).not.toHaveBeenCalled();
        expect(mocks.saveScheduledTaskBudgets).not.toHaveBeenCalled();
      });

      it('shows the Default option for a stored Chats budget the user no longer holds and sends nothing for it', async () => {
        mocks.chatBudget = 'PRJ/old';
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        expect(screen.getByLabelText('draft chats').textContent).toBe(
          'default',
        );
        clickSave();

        await saved(onClose);
        expect(mocks.saveBudgets).not.toHaveBeenCalled();
      });

      it('shows a stored Scheduled tasks default the user no longer holds as is and sends nothing for it', async () => {
        mocks.schedulerBudget = 'PRJ/old';
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        expect(screen.getByLabelText('draft tasks').textContent).toBe(
          'PRJ/old',
        );
        clickSave();

        await saved(onClose);
        expect(mocks.saveBudgets).not.toHaveBeenCalled();
      });

      it('discards the drafts on Cancel', () => {
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
        fireEvent.click(
          screen.getByRole('button', { name: ButtonsI18nKeys.Cancel }),
        );

        expect(mocks.saveBudgets).not.toHaveBeenCalled();
        expect(onClose).toHaveBeenCalledOnce();
      });

      it('stays open on every draft and shows the error when the request fails, without a scheduled-tasks request or a preference', async () => {
        mocks.saveBudgets.mockRejectedValue(new Error('400'));
        mocks.list = {
          tasks: [{ id: 't1', displayName: 'Task t1', budget: null }],
          isLoading: false,
          hasError: false,
        };
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);
        fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
        fireEvent.click(screen.getByRole('button', { name: 'open task list' }));
        fireEvent.click(screen.getByRole('button', { name: 'set t1 team a' }));
        fireEvent.click(screen.getByRole('tab', { name: 'Preferences' }));
        fireEvent.click(screen.getByRole('button', { name: 'pick dark' }));
        clickSave();

        await waitFor(() =>
          expect(mocks.showError).toHaveBeenCalledWith({
            message: SettingsI18nKeys.BudgetsSaveError,
          }),
        );
        expect(onClose).not.toHaveBeenCalled();
        expect(mocks.saveScheduledTaskBudgets).not.toHaveBeenCalled();
        expect(mocks.setTheme).not.toHaveBeenCalled();
        fireEvent.click(
          screen.getByRole('tab', { name: 'Budget Assignments' }),
        );
        expect(screen.getByLabelText('draft chats').textContent).toBe(
          'PRJ/team-a',
        );
        expect(screen.getByLabelText('task t1').textContent).toBe('PRJ/team-a');
      });

      it('applies the budgets and the preferences when Save is pressed on either tab', async () => {
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
        fireEvent.click(screen.getByRole('tab', { name: 'Preferences' }));
        fireEvent.click(screen.getByRole('button', { name: 'pick dark' }));
        clickSave();

        await saved(onClose);
        expect(mocks.saveBudgets).toHaveBeenCalledWith({ chat: 'PRJ/team-a' });
        expect(mocks.setTheme).toHaveBeenCalledWith('dark');
      });

      it('does not repeat the budgets request when only a later step failed', async () => {
        mocks.list = {
          tasks: [{ id: 't1', displayName: 'Task t1', budget: null }],
          isLoading: false,
          hasError: false,
        };
        mocks.saveScheduledTaskBudgets.mockRejectedValueOnce(new Error('502'));
        mocks.saveBudgets.mockImplementation(
          async (changes: { chat?: string | null }) => {
            mocks.chatBudget = changes.chat ?? null;
          },
        );
        const onClose = vi.fn();
        const { rerender } = render(<SettingsModal onClose={onClose} />);
        fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
        fireEvent.click(screen.getByRole('button', { name: 'open task list' }));
        fireEvent.click(screen.getByRole('button', { name: 'set t1 team a' }));
        clickSave();
        await waitFor(() => expect(mocks.showError).toHaveBeenCalledOnce());

        const onCloseAfterRetry = vi.fn();
        rerender(<SettingsModal onClose={onCloseAfterRetry} />);
        clickSave();

        await saved(onCloseAfterRetry);
        expect(mocks.saveBudgets).toHaveBeenCalledOnce();
        expect(mocks.saveScheduledTaskBudgets).toHaveBeenCalledTimes(2);
      });
    });

    describe('with one budget', () => {
      beforeEach(() => {
        mocks.hasPackages = true;
        mocks.budgets = [{ budget: 'ORG/personal' }];
      });

      it('sends no budget request when nothing stored is stale', async () => {
        mocks.chatBudget = 'ORG/personal';
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        clickSave();

        await saved(onClose);
        expect(mocks.saveBudgets).not.toHaveBeenCalled();
        expect(mocks.saveScheduledTaskBudgets).not.toHaveBeenCalled();
      });

      it('clears only the stored value the user no longer holds', async () => {
        mocks.chatBudget = 'ORG/personal';
        mocks.schedulerBudget = 'PRJ/old';
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        clickSave();

        await saved(onClose);
        expect(mocks.saveBudgets).toHaveBeenCalledExactlyOnceWith({
          scheduler: null,
        });
      });

      it('clears both stale values in one request', async () => {
        mocks.chatBudget = 'PRJ/old';
        mocks.schedulerBudget = 'PRJ/older';
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        clickSave();

        await saved(onClose);
        expect(mocks.saveBudgets).toHaveBeenCalledExactlyOnceWith({
          chat: null,
          scheduler: null,
        });
      });

      it.each([
        ['scheduledTasksEnabled', 'isScheduledTasksEnabled'],
        ['scheduledTaskBudgetsEnabled', 'isTaskBudgetsEnabled'],
      ] as const)(
        'hides the Scheduled tasks row and leaves a stale default alone while %s is off',
        async (_flag, mockKey) => {
          mocks[mockKey] = false;
          mocks.schedulerBudget = 'PRJ/old';
          const onClose = vi.fn();
          render(<SettingsModal onClose={onClose} />);

          expect(screen.getByLabelText('tasks row enabled').textContent).toBe(
            'false',
          );
          clickSave();

          await saved(onClose);
          expect(mocks.saveBudgets).not.toHaveBeenCalled();
        },
      );

      it('leaves a stale Scheduled tasks default alone while the feature is off', async () => {
        mocks.isScheduledTasksEnabled = false;
        mocks.schedulerBudget = 'PRJ/old';
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        clickSave();

        await saved(onClose);
        expect(mocks.saveBudgets).not.toHaveBeenCalled();
      });
    });

    describe('while the dialog is open', () => {
      it('returns a drafted Chats budget to the stored value when it is withdrawn', () => {
        holdBudgets();
        mocks.chatBudget = 'ORG/personal';
        const { rerender } = render(<SettingsModal onClose={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));

        mocks.budgets = [{ budget: 'ORG/personal' }];
        rerender(<SettingsModal onClose={vi.fn()} />);

        expect(screen.getByLabelText('draft chats').textContent).toBe(
          'ORG/personal',
        );
      });

      it('returns a drafted Scheduled tasks default to the stored value and sends nothing when it is withdrawn', async () => {
        holdBudgets();
        mocks.schedulerBudget = 'ORG/personal';
        const onClose = vi.fn();
        const { rerender } = render(<SettingsModal onClose={vi.fn()} />);
        fireEvent.click(
          screen.getByRole('button', { name: 'pick tasks team a' }),
        );

        mocks.budgets = [{ budget: 'ORG/personal' }, { budget: 'PRJ/team-b' }];
        rerender(<SettingsModal onClose={onClose} />);

        expect(screen.getByLabelText('draft tasks').textContent).toBe(
          'ORG/personal',
        );
        clickSave();
        await saved(onClose);
        expect(mocks.saveBudgets).not.toHaveBeenCalled();
      });

      it('keeps a draft the user changed when the stored value changes underneath', () => {
        holdBudgets();
        const { rerender } = render(<SettingsModal onClose={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));

        mocks.chatBudget = 'ORG/personal';
        rerender(<SettingsModal onClose={vi.fn()} />);

        expect(screen.getByLabelText('draft chats').textContent).toBe(
          'PRJ/team-a',
        );
      });

      it('keeps the active tab when a budget first appears', () => {
        const { rerender } = render(<SettingsModal onClose={vi.fn()} />);

        holdBudgets();
        rerender(<SettingsModal onClose={vi.fn()} />);

        expect(
          screen
            .getByRole('tab', { name: 'Preferences' })
            .getAttribute('aria-selected'),
        ).toBe('true');
        expect(
          screen.getByRole('tab', { name: 'Budget Assignments' }),
        ).toBeTruthy();
      });

      it('moves to the first remaining tab when every budget is withdrawn', () => {
        holdBudgets();
        const { rerender } = render(<SettingsModal onClose={vi.fn()} />);

        mocks.hasPackages = false;
        mocks.budgets = [];
        rerender(<SettingsModal onClose={vi.fn()} />);

        expect(
          screen.queryByRole('tab', { name: 'Budget Assignments' }),
        ).toBeNull();
        expect(
          screen
            .getByRole('tab', { name: 'Preferences' })
            .getAttribute('aria-selected'),
        ).toBe('true');
      });
    });

    describe('per-task budgets', () => {
      const listItem = (
        id: string,
        budget: string | null = null,
      ): (typeof mocks.list.tasks)[number] => ({
        id,
        displayName: `Task ${id}`,
        budget,
      });
      const answer = (
        overrides: Partial<{
          updated: string[];
          repauseFailed: string[];
          failed: { id: string; code: string }[];
        }> = {},
      ) => ({ updated: [], repauseFailed: [], failed: [], ...overrides });
      const openList = () =>
        fireEvent.click(screen.getByRole('button', { name: 'open task list' }));
      const taskValue = (id: string) =>
        screen.getByLabelText(`task ${id}`).textContent;

      beforeEach(() => {
        holdBudgets();
        mocks.list = {
          tasks: [listItem('t1'), listItem('t2', 'ORG/personal')],
          isLoading: false,
          hasError: false,
        };
      });

      it('reads the list and the access only after the view is first opened, and keeps them for the session', () => {
        const { rerender } = render(<SettingsModal onClose={vi.fn()} />);
        expect(mocks.listOptions).toHaveBeenLastCalledWith({
          isEnabled: false,
        });
        expect(mocks.accessOptions).toHaveBeenLastCalledWith({
          isEnabled: false,
        });

        openList();
        expect(mocks.listOptions).toHaveBeenLastCalledWith({ isEnabled: true });
        expect(mocks.accessOptions).toHaveBeenLastCalledWith({
          isEnabled: true,
        });
        expect(screen.getByLabelText('task list open').textContent).toBe(
          'true',
        );

        fireEvent.click(
          screen.getByRole('button', { name: 'back from tasks' }),
        );
        expect(screen.getByLabelText('task list open').textContent).toBe(
          'false',
        );
        rerender(<SettingsModal onClose={vi.fn()} />);
        expect(mocks.listOptions).toHaveBeenLastCalledWith({ isEnabled: true });
        expect(mocks.accessOptions).toHaveBeenLastCalledWith({
          isEnabled: true,
        });
      });

      it('never reads the list while the Scheduled Tasks feature is off', () => {
        mocks.isScheduledTasksEnabled = false;
        render(<SettingsModal onClose={vi.fn()} />);

        openList();

        expect(mocks.listOptions).toHaveBeenLastCalledWith({
          isEnabled: false,
        });
        expect(mocks.accessOptions).toHaveBeenLastCalledWith({
          isEnabled: false,
        });
      });

      it('names the Default option after the Scheduled tasks default: the stored one, the draft, then DIAL Core default', () => {
        mocks.schedulerBudget = 'ORG/personal';
        mocks.defaultBudget = 'PRJ/team-a';
        render(<SettingsModal onClose={vi.fn()} />);
        openList();

        expect(screen.getByLabelText('task list default').textContent).toBe(
          'ORG/personal',
        );
        fireEvent.click(
          screen.getByRole('button', { name: 'pick tasks team a' }),
        );
        expect(screen.getByLabelText('task list default').textContent).toBe(
          'PRJ/team-a',
        );
        fireEvent.click(
          screen.getByRole('button', { name: 'pick tasks default' }),
        );
        expect(screen.getByLabelText('task list default').textContent).toBe(
          'PRJ/team-a',
        );
      });

      it('names no budget when neither the Scheduled tasks default nor DIAL Core default is held', () => {
        mocks.schedulerBudget = 'PRJ/old';
        mocks.defaultBudget = null;
        render(<SettingsModal onClose={vi.fn()} />);
        openList();

        expect(screen.getByLabelText('task list default').textContent).toBe(
          'none',
        );
      });

      it('starts every row from the loaded value, Default for a task that follows it', () => {
        render(<SettingsModal onClose={vi.fn()} />);
        openList();

        expect(taskValue('t1')).toBe('default');
        expect(taskValue('t2')).toBe('ORG/personal');
      });

      it('keeps the drafts when going back and reopening the view and while another tab is shown', () => {
        render(<SettingsModal onClose={vi.fn()} />);
        openList();
        fireEvent.click(screen.getByRole('button', { name: 'set t1 team a' }));

        fireEvent.click(
          screen.getByRole('button', { name: 'back from tasks' }),
        );
        openList();
        expect(taskValue('t1')).toBe('PRJ/team-a');

        fireEvent.click(screen.getByRole('tab', { name: 'Preferences' }));
        fireEvent.click(
          screen.getByRole('tab', { name: 'Budget Assignments' }),
        );
        expect(taskValue('t1')).toBe('PRJ/team-a');
        expect(mocks.listRetry).not.toHaveBeenCalled();
      });

      it('resets every task draft to Default', () => {
        render(<SettingsModal onClose={vi.fn()} />);
        openList();

        fireEvent.click(screen.getByRole('button', { name: 'reset tasks' }));

        expect(taskValue('t1')).toBe('default');
        expect(taskValue('t2')).toBe('default');
      });

      it('is loading until both the list and the access status have answered, and passes retry and the error', () => {
        mocks.list = { tasks: [], isLoading: true, hasError: false };
        const { rerender } = render(<SettingsModal onClose={vi.fn()} />);
        openList();
        expect(screen.getByLabelText('task list loading').textContent).toBe(
          'true',
        );

        mocks.list = { tasks: [], isLoading: false, hasError: false };
        mocks.access = { ...mocks.access, isLoading: true };
        rerender(<SettingsModal onClose={vi.fn()} />);
        expect(screen.getByLabelText('task list loading').textContent).toBe(
          'true',
        );

        mocks.access = { ...mocks.access, isLoading: false };
        mocks.list = { tasks: [], isLoading: false, hasError: true };
        rerender(<SettingsModal onClose={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: 'retry tasks' }));

        expect(screen.getByLabelText('task list loading').textContent).toBe(
          'false',
        );
        expect(screen.getByLabelText('task list error').textContent).toBe(
          'true',
        );
        expect(mocks.listRetry).toHaveBeenCalledOnce();
      });

      it('passes the read-only state and the access to the view', () => {
        mocks.access = {
          ...mocks.access,
          isReadOnly: true,
          isLimitedAccess: true,
        };
        render(<SettingsModal onClose={vi.fn()} />);
        openList();

        expect(screen.getByLabelText('task list read only').textContent).toBe(
          'true',
        );
        expect(screen.getByLabelText('task list limited').textContent).toBe(
          'true',
        );
      });

      it('sends exactly the changed tasks in one request, null meaning Default, and no defaults request', async () => {
        mocks.saveScheduledTaskBudgets.mockResolvedValue(
          answer({ updated: ['t1', 't2'] }),
        );
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);
        openList();
        fireEvent.click(screen.getByRole('button', { name: 'set t1 team a' }));
        fireEvent.click(screen.getByRole('button', { name: 'set t2 default' }));
        clickSave();

        await saved(onClose);
        expect(mocks.saveScheduledTaskBudgets).toHaveBeenCalledExactlyOnceWith({
          tasks: [
            { id: 't1', budget: 'PRJ/team-a' },
            { id: 't2', budget: null },
          ],
        });
        expect(mocks.saveBudgets).not.toHaveBeenCalled();
      });

      it('leaves out a task whose draft was set back to its loaded value', async () => {
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);
        openList();
        fireEvent.click(screen.getByRole('button', { name: 'set t1 team a' }));
        fireEvent.click(screen.getByRole('button', { name: 'reset tasks' }));
        clickSave();

        await saved(onClose);
        expect(mocks.saveScheduledTaskBudgets).toHaveBeenCalledExactlyOnceWith({
          tasks: [{ id: 't2', budget: null }],
        });
      });

      it('sends no per-task request while the view is read-only, and keeps the dialog open with the drafts', async () => {
        mocks.access = { ...mocks.access, isReadOnly: true };
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);
        openList();
        fireEvent.click(screen.getByRole('button', { name: 'set t1 team a' }));
        clickSave();

        await waitFor(() =>
          expect(mocks.showError).toHaveBeenCalledWith({
            message: SettingsI18nKeys.BudgetsSignInRequiredToSave,
          }),
        );
        expect(mocks.saveScheduledTaskBudgets).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
        expect(taskValue('t1')).toBe('PRJ/team-a');
      });

      it('names the missing access instead of the sign-in when the consent is missing', async () => {
        mocks.access = {
          ...mocks.access,
          isReadOnly: true,
          isLimitedAccess: true,
        };
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);
        openList();
        fireEvent.click(screen.getByRole('button', { name: 'set t1 team a' }));
        clickSave();

        await waitFor(() =>
          expect(mocks.showError).toHaveBeenCalledWith({
            message: SettingsI18nKeys.BudgetsAccessLimitedToSave,
          }),
        );
        expect(mocks.saveScheduledTaskBudgets).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
        expect(taskValue('t1')).toBe('PRJ/team-a');
      });

      it('sends no per-task request while the Scheduled Tasks feature is off', async () => {
        mocks.isScheduledTasksEnabled = false;
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);
        openList();
        fireEvent.click(screen.getByRole('button', { name: 'set t1 team a' }));
        clickSave();

        await saved(onClose);
        expect(mocks.saveScheduledTaskBudgets).not.toHaveBeenCalled();
      });

      it('shows a warning and still closes when a task could not be paused again', async () => {
        mocks.saveScheduledTaskBudgets.mockResolvedValue(
          answer({ updated: ['t1'], repauseFailed: ['t1'] }),
        );
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);
        openList();
        fireEvent.click(screen.getByRole('button', { name: 'set t1 team a' }));
        clickSave();

        await saved(onClose);
        expect(mocks.showWarning).toHaveBeenCalledWith({
          message: SettingsI18nKeys.BudgetsRepauseWarning,
        });
        expect(mocks.showError).not.toHaveBeenCalled();
        expect(taskValue('t1')).toBe('PRJ/team-a');
      });

      it('keeps the drafts, stays open and shows the save error when the request throws', async () => {
        mocks.saveScheduledTaskBudgets.mockRejectedValue(new Error('502'));
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);
        openList();
        fireEvent.click(screen.getByRole('button', { name: 'reset tasks' }));
        clickSave();

        await waitFor(() =>
          expect(mocks.showError).toHaveBeenCalledWith({
            message: SettingsI18nKeys.BudgetsSaveError,
          }),
        );
        expect(onClose).not.toHaveBeenCalled();
        expect(taskValue('t2')).toBe('default');
      });

      it('returns a task draft to its loaded value when the drafted budget is withdrawn', () => {
        const { rerender } = render(<SettingsModal onClose={vi.fn()} />);
        openList();
        fireEvent.click(screen.getByRole('button', { name: 'set t1 team a' }));

        mocks.budgets = [{ budget: 'ORG/personal' }, { budget: 'PRJ/team-b' }];
        rerender(<SettingsModal onClose={vi.fn()} />);

        expect(taskValue('t1')).toBe('default');
      });

      describe('partial failure', () => {
        beforeEach(() => {
          mocks.saveScheduledTaskBudgets.mockResolvedValue(
            answer({
              updated: ['t1'],
              failed: [{ id: 't2', code: 'upstreamError' }],
            }),
          );
        });

        const changeBoth = () => {
          openList();
          fireEvent.click(
            screen.getByRole('button', { name: 'set t1 team a' }),
          );
          fireEvent.click(
            screen.getByRole('button', { name: 'set t2 default' }),
          );
        };

        it('stays open, shows the count, applies the updated task and keeps the failed draft', async () => {
          const onClose = vi.fn();
          render(<SettingsModal onClose={onClose} />);
          changeBoth();
          clickSave();

          await waitFor(() =>
            expect(mocks.showError).toHaveBeenCalledWith({
              message: SettingsI18nKeys.BudgetsPartialSaveError,
            }),
          );
          expect(onClose).not.toHaveBeenCalled();
          expect(taskValue('t1')).toBe('PRJ/team-a');
          expect(taskValue('t2')).toBe('default');
        });

        it('applies no preference while the save is partial', async () => {
          render(<SettingsModal onClose={vi.fn()} />);
          changeBoth();
          fireEvent.click(screen.getByRole('tab', { name: 'Preferences' }));
          fireEvent.click(screen.getByRole('button', { name: 'pick dark' }));
          clickSave();

          await waitFor(() => expect(mocks.showError).toHaveBeenCalledOnce());
          expect(mocks.setTheme).not.toHaveBeenCalled();
        });

        it('resends only what is still changed when Save is pressed again', async () => {
          const { rerender } = render(<SettingsModal onClose={vi.fn()} />);
          changeBoth();
          clickSave();
          await waitFor(() => expect(mocks.showError).toHaveBeenCalledOnce());

          mocks.saveScheduledTaskBudgets.mockResolvedValue(
            answer({ updated: ['t2'] }),
          );
          const onCloseAfterRetry = vi.fn();
          rerender(<SettingsModal onClose={onCloseAfterRetry} />);
          clickSave();

          await saved(onCloseAfterRetry);
          expect(mocks.saveScheduledTaskBudgets).toHaveBeenLastCalledWith({
            tasks: [{ id: 't2', budget: null }],
          });
        });

        it('reads the access status again when a failure asks for a sign-in', async () => {
          mocks.saveScheduledTaskBudgets.mockResolvedValue(
            answer({ failed: [{ id: 't2', code: 'signInRequired' }] }),
          );
          render(<SettingsModal onClose={vi.fn()} />);
          changeBoth();
          clickSave();

          await waitFor(() =>
            expect(mocks.accessReload).toHaveBeenCalledOnce(),
          );
        });

        it('keeps the dialog open with the drafts and applies no preference when the list became read-only after a sign-in failure', async () => {
          mocks.saveScheduledTaskBudgets.mockResolvedValue(
            answer({
              failed: [
                { id: 't1', code: 'signInRequired' },
                { id: 't2', code: 'signInRequired' },
              ],
            }),
          );
          const onClose = vi.fn();
          const { rerender } = render(<SettingsModal onClose={onClose} />);
          changeBoth();
          clickSave();
          await waitFor(() =>
            expect(mocks.accessReload).toHaveBeenCalledOnce(),
          );
          await waitFor(() => expect(mocks.showError).toHaveBeenCalledOnce());

          mocks.access = { ...mocks.access, isReadOnly: true };
          rerender(<SettingsModal onClose={onClose} />);
          fireEvent.click(screen.getByRole('tab', { name: 'Preferences' }));
          fireEvent.click(screen.getByRole('button', { name: 'pick dark' }));
          clickSave();

          await waitFor(() => expect(mocks.showError).toHaveBeenCalledTimes(2));
          expect(mocks.showError).toHaveBeenLastCalledWith({
            message: SettingsI18nKeys.BudgetsSignInRequiredToSave,
          });
          expect(mocks.saveScheduledTaskBudgets).toHaveBeenCalledOnce();
          expect(mocks.setTheme).not.toHaveBeenCalled();
          expect(onClose).not.toHaveBeenCalled();
          fireEvent.click(
            screen.getByRole('tab', { name: 'Budget Assignments' }),
          );
          expect(taskValue('t1')).toBe('PRJ/team-a');
        });

        it('does not read it again for another failure', async () => {
          render(<SettingsModal onClose={vi.fn()} />);
          changeBoth();
          clickSave();

          await waitFor(() => expect(mocks.showError).toHaveBeenCalledOnce());
          expect(mocks.accessReload).not.toHaveBeenCalled();
        });
      });
    });
  });
});
