import { SendOnEnter } from '@epam/ai-dial-conversation-input';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  SettingsI18nKeys,
} from '../../../constants/translation-keys';
import { ScheduledTasksRowAccess } from '../../../types/budget-assignments';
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
  selectedBudget: null as string | null,
  reload: vi.fn(),
  saveDefaultBudget: vi.fn(),
  showError: vi.fn(),
  isScheduledTasksEnabled: true,
  saveScheduledTaskBudgets: vi.fn(),
  tasksAssignment: {
    access: 'editable',
    summary: undefined as { defaultBudget: string | null } | undefined,
    taskCount: 0,
  },
  tasksAssignmentOptions: vi.fn(),
  tasksReload: vi.fn(),
  listOptions: vi.fn(),
  listRetry: vi.fn(),
  list: {
    tasks: [] as {
      id: string;
      displayName: string;
      budget: string | null;
      budgetFollowsDefault: boolean;
    }[],
    isLoading: false,
    hasError: false,
  },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

/* The dialog shell and field group have their own specs in the lib; these
 * stand-ins keep the roles the modal's behaviour is asserted through. */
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
    selectedBudget: mocks.selectedBudget,
    reload: mocks.reload,
    saveDefaultBudget: mocks.saveDefaultBudget,
  }),
}));

vi.mock('../../../context/NotificationContext', () => ({
  useNotification: () => ({ showErrorNotification: mocks.showError }),
}));

/* The tab has its own spec; this stub shows the draft it is given and drives the pick. */
vi.mock('../../../context/AppConfigContext', () => ({
  useFeatureFlag: () => mocks.isScheduledTasksEnabled,
}));

vi.mock('../../../hooks/budgets/useScheduledTasksBudgetAssignment', () => ({
  useScheduledTasksBudgetAssignment: (options: unknown) => {
    mocks.tasksAssignmentOptions(options);
    return {
      ...mocks.tasksAssignment,
      saveBudgets: (body: unknown) => mocks.saveScheduledTaskBudgets(body),
      reload: mocks.tasksReload,
    };
  },
}));

vi.mock('../../../hooks/budgets/useScheduledTaskBudgetList', () => ({
  useScheduledTaskBudgetList: (options: unknown) => {
    mocks.listOptions(options);
    return { ...mocks.list, retry: mocks.listRetry };
  },
}));

/* The tab has its own spec; this stub shows the drafts it is given and drives the picks. */
vi.mock(
  '../../../pages/SettingsPage/BudgetAssignmentsTab/BudgetAssignmentsTab',
  () => ({
    default: ({
      chatsValue,
      scheduledTasksValue,
      isChatsChanged,
      onChatsChange,
      onScheduledTasksChange,
      onOpenTaskList,
      taskList,
    }: {
      chatsValue: string | null;
      scheduledTasksValue: string | null;
      isChatsChanged: boolean;
      onChatsChange: (budget: string) => void;
      onScheduledTasksChange: (budget: string) => void;
      onOpenTaskList: () => void;
      taskList: {
        isOpen: boolean;
        tasks: { id: string; name: string; value: string | null }[];
        defaultBudgetId: string | null;
        isLoading: boolean;
        hasError: boolean;
        onTaskChange: (taskId: string, budgetId: string | null) => void;
        onResetToDefault: () => void;
        onBack: () => void;
        onRetry: () => void;
      };
    }) => (
      <div>
        <span aria-label="draft chats">{chatsValue ?? 'none'}</span>
        <span aria-label="draft tasks">{scheduledTasksValue ?? 'none'}</span>
        <span aria-label="chats changed">{String(isChatsChanged)}</span>
        <button onClick={() => onChatsChange('PRJ/team-a')}>pick team a</button>
        <button onClick={() => onScheduledTasksChange('PRJ/team-a')}>
          pick tasks team a
        </button>
        <button onClick={onOpenTaskList}>open task list</button>
        <span aria-label="task list open">{String(taskList.isOpen)}</span>
        <span aria-label="task list default">
          {taskList.defaultBudgetId ?? 'none'}
        </span>
        <span aria-label="task list loading">{String(taskList.isLoading)}</span>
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
    mocks.selectedBudget = null;
    mocks.saveDefaultBudget.mockResolvedValue(undefined);
    mocks.isScheduledTasksEnabled = true;
    mocks.saveScheduledTaskBudgets.mockResolvedValue({
      defaultBudget: null,
      syncPending: false,
      updated: [],
      failed: [],
    });
    mocks.tasksAssignment = {
      access: ScheduledTasksRowAccess.Editable,
      summary: undefined,
      taskCount: 0,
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
    const holdPackages = (selected: string | null = 'ORG/personal') => {
      mocks.hasPackages = true;
      mocks.budgets = [{ budget: 'ORG/personal' }, { budget: 'PRJ/team-a' }];
      mocks.selectedBudget = selected;
    };

    const clickSave = () =>
      fireEvent.click(
        screen.getByRole('button', { name: ButtonsI18nKeys.Save }),
      );

    it('opens on the first configured tab, Package when it is present', () => {
      holdPackages();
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

    it('opens on Preferences when the user holds no package', () => {
      render(<SettingsModal onClose={vi.fn()} />);

      expect(
        screen
          .getByRole('tab', { name: 'Preferences' })
          .getAttribute('aria-selected'),
      ).toBe('true');
    });

    it('reloads the packages when it opens', () => {
      holdPackages();
      render(<SettingsModal onClose={vi.fn()} />);

      expect(mocks.reload).toHaveBeenCalledOnce();
    });

    it('shows Cancel and Save on the Package tab', () => {
      holdPackages();
      render(<SettingsModal onClose={vi.fn()} />);

      expect(
        screen.getByRole('button', { name: ButtonsI18nKeys.Cancel }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', { name: ButtonsI18nKeys.Save }),
      ).toBeTruthy();
    });

    it('saves the picked package, then closes', async () => {
      holdPackages();
      const onClose = vi.fn();
      render(<SettingsModal onClose={onClose} />);

      fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
      expect(mocks.saveDefaultBudget).not.toHaveBeenCalled();
      clickSave();

      await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
      expect(mocks.saveDefaultBudget).toHaveBeenCalledWith('PRJ/team-a');
    });

    it('stays open and shows the translated error when the save fails', async () => {
      holdPackages();
      mocks.saveDefaultBudget.mockRejectedValue(new Error('400'));
      const onClose = vi.fn();
      render(<SettingsModal onClose={onClose} />);

      fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
      clickSave();

      await waitFor(() =>
        expect(mocks.showError).toHaveBeenCalledWith({
          message: SettingsI18nKeys.BudgetsSaveError,
        }),
      );
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByLabelText('draft chats').textContent).toBe(
        'PRJ/team-a',
      );
    });

    it('closes without a request when the draft equals the current pick', () => {
      holdPackages();
      const onClose = vi.fn();
      render(<SettingsModal onClose={onClose} />);

      clickSave();

      expect(onClose).toHaveBeenCalledOnce();
      expect(mocks.saveDefaultBudget).not.toHaveBeenCalled();
    });

    it('closes without a request when nothing is picked yet and nothing is chosen', () => {
      holdPackages(null);
      const onClose = vi.fn();
      render(<SettingsModal onClose={onClose} />);

      expect(screen.getByLabelText('draft chats').textContent).toBe('none');
      clickSave();

      expect(onClose).toHaveBeenCalledOnce();
      expect(mocks.saveDefaultBudget).not.toHaveBeenCalled();
    });

    it('discards the package draft on Cancel', () => {
      holdPackages();
      const onClose = vi.fn();
      render(<SettingsModal onClose={onClose} />);

      fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
      fireEvent.click(
        screen.getByRole('button', { name: ButtonsI18nKeys.Cancel }),
      );

      expect(mocks.saveDefaultBudget).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalledOnce();
    });

    it('saves both drafts when Save is pressed on the Package tab', async () => {
      holdPackages();
      const onClose = vi.fn();
      render(<SettingsModal onClose={onClose} />);

      fireEvent.click(screen.getByRole('tab', { name: 'Preferences' }));
      fireEvent.click(screen.getByRole('button', { name: 'pick dark' }));
      fireEvent.click(screen.getByRole('tab', { name: 'Budget Assignments' }));
      fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
      clickSave();

      await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
      expect(mocks.saveDefaultBudget).toHaveBeenCalledWith('PRJ/team-a');
      expect(mocks.setTheme).toHaveBeenCalledWith('dark');
    });

    it('saves both drafts when Save is pressed on the Preferences tab', async () => {
      holdPackages();
      const onClose = vi.fn();
      render(<SettingsModal onClose={onClose} />);

      fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
      fireEvent.click(screen.getByRole('tab', { name: 'Preferences' }));
      fireEvent.click(screen.getByRole('button', { name: 'pick dark' }));
      clickSave();

      await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
      expect(mocks.saveDefaultBudget).toHaveBeenCalledWith('PRJ/team-a');
      expect(mocks.setTheme).toHaveBeenCalledWith('dark');
    });

    it('applies no preference and stays open when the package save fails', async () => {
      holdPackages();
      mocks.saveDefaultBudget.mockRejectedValue(new Error('400'));
      const onClose = vi.fn();
      render(<SettingsModal onClose={onClose} />);

      fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
      fireEvent.click(screen.getByRole('tab', { name: 'Preferences' }));
      fireEvent.click(screen.getByRole('button', { name: 'pick dark' }));
      clickSave();

      await waitFor(() =>
        expect(mocks.showError).toHaveBeenCalledWith({
          message: SettingsI18nKeys.BudgetsSaveError,
        }),
      );
      expect(mocks.setTheme).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });

    it('resets the draft to the current pick when the drafted package is withdrawn', () => {
      holdPackages();
      const { rerender } = render(<SettingsModal onClose={vi.fn()} />);
      fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));

      mocks.budgets = [{ budget: 'ORG/personal' }];
      rerender(<SettingsModal onClose={vi.fn()} />);

      expect(screen.getByLabelText('draft chats').textContent).toBe(
        'ORG/personal',
      );
    });

    it('follows a changed pick while the draft is untouched', () => {
      holdPackages();
      const { rerender } = render(<SettingsModal onClose={vi.fn()} />);

      mocks.selectedBudget = 'PRJ/team-a';
      rerender(<SettingsModal onClose={vi.fn()} />);

      expect(screen.getByLabelText('draft chats').textContent).toBe(
        'PRJ/team-a',
      );
    });

    it('keeps a draft the user changed when the pick changes underneath', () => {
      holdPackages();
      mocks.budgets = [
        { budget: 'ORG/personal' },
        { budget: 'PRJ/team-a' },
        { budget: 'PRJ/team-b' },
      ];
      const { rerender } = render(<SettingsModal onClose={vi.fn()} />);
      fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));

      mocks.selectedBudget = 'PRJ/team-b';
      rerender(<SettingsModal onClose={vi.fn()} />);

      expect(screen.getByLabelText('draft chats').textContent).toBe(
        'PRJ/team-a',
      );
    });

    it('keeps the active tab when a package first appears', () => {
      const { rerender } = render(<SettingsModal onClose={vi.fn()} />);

      holdPackages();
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

    it('moves to the first remaining tab when every package is withdrawn', () => {
      holdPackages();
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

    describe('saving the assignments', () => {
      const lastTasksOptions = () =>
        mocks.tasksAssignmentOptions.mock.lastCall?.[0];

      it('sends only the tasks default when only the Scheduled tasks row changed', async () => {
        holdPackages();
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        fireEvent.click(
          screen.getByRole('button', { name: 'pick tasks team a' }),
        );
        clickSave();

        await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
        expect(mocks.saveDefaultBudget).not.toHaveBeenCalled();
        expect(mocks.saveScheduledTaskBudgets).toHaveBeenCalledExactlyOnceWith({
          defaultBudget: 'PRJ/team-a',
        });
      });

      it('moves Default tasks with an empty body after a Chats change, Chats first', async () => {
        holdPackages();
        const calls: string[] = [];
        mocks.saveDefaultBudget.mockImplementation(async () => {
          calls.push('chats');
        });
        mocks.saveScheduledTaskBudgets.mockImplementation(async () => {
          calls.push('tasks');
          return {
            defaultBudget: null,
            syncPending: false,
            updated: [],
            failed: [],
          };
        });
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
        clickSave();

        await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
        expect(calls).toEqual(['chats', 'tasks']);
        expect(mocks.saveScheduledTaskBudgets).toHaveBeenCalledWith({});
      });

      it('sends the Chats PUT once and the follower move again when the move failed', async () => {
        holdPackages();
        mocks.saveScheduledTaskBudgets
          .mockRejectedValueOnce(new Error('502'))
          .mockResolvedValue({
            defaultBudget: null,
            syncPending: false,
            updated: [],
            failed: [],
          });
        const onClose = vi.fn();
        const { rerender } = render(<SettingsModal onClose={onClose} />);

        fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
        clickSave();
        await waitFor(() =>
          expect(mocks.showError).toHaveBeenCalledWith({
            message: SettingsI18nKeys.BudgetsSaveError,
          }),
        );
        expect(onClose).not.toHaveBeenCalled();

        mocks.selectedBudget = 'PRJ/team-a';
        const onCloseAfterRetry = vi.fn();
        rerender(<SettingsModal onClose={onCloseAfterRetry} />);
        clickSave();

        await waitFor(() => expect(onCloseAfterRetry).toHaveBeenCalledOnce());
        expect(mocks.saveDefaultBudget).toHaveBeenCalledOnce();
        expect(mocks.saveScheduledTaskBudgets).toHaveBeenCalledTimes(2);
        expect(mocks.saveScheduledTaskBudgets).toHaveBeenLastCalledWith({});
      });

      it('sends an empty body, not the draft, while the Scheduled tasks row is read-only', async () => {
        holdPackages();
        mocks.tasksAssignment = {
          ...mocks.tasksAssignment,
          access: ScheduledTasksRowAccess.ReadOnlyLogin,
          taskCount: 3,
        };
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
        clickSave();

        await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
        expect(mocks.saveDefaultBudget).toHaveBeenCalledWith('PRJ/team-a');
        expect(mocks.saveScheduledTaskBudgets).toHaveBeenCalledExactlyOnceWith(
          {},
        );
      });

      it('sends an empty body while the row is still loading', async () => {
        holdPackages();
        mocks.tasksAssignment = {
          ...mocks.tasksAssignment,
          access: ScheduledTasksRowAccess.Loading,
        };
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
        clickSave();

        await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
        expect(mocks.saveScheduledTaskBudgets).toHaveBeenCalledExactlyOnceWith(
          {},
        );
      });

      it('sends no scheduled-tasks request when the Chats save fails', async () => {
        holdPackages();
        mocks.saveDefaultBudget.mockRejectedValue(new Error('400'));
        render(<SettingsModal onClose={vi.fn()} />);

        fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
        clickSave();

        await waitFor(() => expect(mocks.showError).toHaveBeenCalledOnce());
        expect(mocks.saveScheduledTaskBudgets).not.toHaveBeenCalled();
      });

      it('applies no preference and stays open when the scheduled-tasks save fails', async () => {
        holdPackages();
        mocks.saveScheduledTaskBudgets.mockRejectedValue(new Error('502'));
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        fireEvent.click(
          screen.getByRole('button', { name: 'pick tasks team a' }),
        );
        fireEvent.click(screen.getByRole('tab', { name: 'Preferences' }));
        fireEvent.click(screen.getByRole('button', { name: 'pick dark' }));
        clickSave();

        await waitFor(() =>
          expect(mocks.showError).toHaveBeenCalledWith({
            message: SettingsI18nKeys.BudgetsSaveError,
          }),
        );
        expect(mocks.setTheme).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
      });

      it('sends no scheduled-tasks request while the Scheduled Tasks feature is off', async () => {
        holdPackages();
        mocks.isScheduledTasksEnabled = false;
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
        clickSave();

        await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
        expect(mocks.saveDefaultBudget).toHaveBeenCalledWith('PRJ/team-a');
        expect(mocks.saveScheduledTaskBudgets).not.toHaveBeenCalled();
        expect(lastTasksOptions()).toEqual({ isEnabled: false });
      });

      it('requests nothing for the Scheduled tasks row with a single budget', () => {
        holdPackages();
        mocks.budgets = [{ budget: 'ORG/personal' }];
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        clickSave();

        expect(onClose).toHaveBeenCalledOnce();
        expect(mocks.saveDefaultBudget).not.toHaveBeenCalled();
        expect(mocks.saveScheduledTaskBudgets).not.toHaveBeenCalled();
        expect(lastTasksOptions()).toEqual({ isEnabled: false });
      });

      it('enables the Scheduled tasks hook with two budgets and the feature on', () => {
        holdPackages();
        render(<SettingsModal onClose={vi.fn()} />);

        expect(lastTasksOptions()).toEqual({ isEnabled: true });
      });

      it('disables Save while a save is in flight', async () => {
        holdPackages();
        let finish: () => void = () => undefined;
        mocks.saveDefaultBudget.mockReturnValue(
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
        );
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);

        fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
        clickSave();

        await waitFor(() =>
          expect(
            (
              screen.getByRole('button', {
                name: ButtonsI18nKeys.Save,
              }) as HTMLButtonElement
            ).disabled,
          ).toBe(true),
        );
        finish();
        await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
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
        budgetFollowsDefault: budget === null,
      });
      const answer = (
        overrides: Partial<{
          defaultBudget: string | null;
          updated: string[];
          failed: { id: string; code: string }[];
        }> = {},
      ) => ({
        defaultBudget: null,
        syncPending: false,
        updated: [],
        failed: [],
        ...overrides,
      });
      const openList = () =>
        fireEvent.click(screen.getByRole('button', { name: 'open task list' }));
      const taskValue = (id: string) =>
        screen.getByLabelText(`task ${id}`).textContent;

      beforeEach(() => {
        holdPackages();
        mocks.list = {
          tasks: [listItem('t1'), listItem('t2', 'ORG/personal')],
          isLoading: false,
          hasError: false,
        };
      });

      it('reads the list only after the view is first opened and keeps it for the session', () => {
        const { rerender } = render(<SettingsModal onClose={vi.fn()} />);
        expect(mocks.listOptions).toHaveBeenLastCalledWith({
          isEnabled: false,
        });
        expect(screen.getByLabelText('task list open').textContent).toBe(
          'false',
        );

        openList();
        expect(mocks.listOptions).toHaveBeenLastCalledWith({ isEnabled: true });
        expect(screen.getByLabelText('task list open').textContent).toBe(
          'true',
        );

        fireEvent.click(
          screen.getByRole('button', { name: 'back from tasks' }),
        );
        expect(screen.getByLabelText('task list open').textContent).toBe(
          'false',
        );
        expect(mocks.listOptions).toHaveBeenLastCalledWith({ isEnabled: true });
        rerender(<SettingsModal onClose={vi.fn()} />);
        expect(mocks.listOptions).toHaveBeenLastCalledWith({ isEnabled: true });
      });

      it('never reads the list while the Scheduled Tasks feature is off', () => {
        mocks.isScheduledTasksEnabled = false;
        render(<SettingsModal onClose={vi.fn()} />);

        openList();

        expect(mocks.listOptions).toHaveBeenLastCalledWith({
          isEnabled: false,
        });
      });

      it('names the Default option after the current tasks default draft', () => {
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
      });

      it('starts every row from the loaded value, Default for a task that follows it', () => {
        render(<SettingsModal onClose={vi.fn()} />);
        openList();

        expect(taskValue('t1')).toBe('default');
        expect(taskValue('t2')).toBe('ORG/personal');
      });

      it('keeps the drafts when going back and reopening the view, with no new read', () => {
        render(<SettingsModal onClose={vi.fn()} />);
        openList();
        fireEvent.click(screen.getByRole('button', { name: 'set t1 team a' }));

        fireEvent.click(
          screen.getByRole('button', { name: 'back from tasks' }),
        );
        openList();

        expect(taskValue('t1')).toBe('PRJ/team-a');
        expect(mocks.listRetry).not.toHaveBeenCalled();
      });

      it('keeps the drafts while another tab is shown', () => {
        render(<SettingsModal onClose={vi.fn()} />);
        openList();
        fireEvent.click(screen.getByRole('button', { name: 'set t1 team a' }));

        fireEvent.click(screen.getByRole('tab', { name: 'Preferences' }));
        fireEvent.click(
          screen.getByRole('tab', { name: 'Budget Assignments' }),
        );

        expect(taskValue('t1')).toBe('PRJ/team-a');
      });

      it('resets every task draft to Default', () => {
        render(<SettingsModal onClose={vi.fn()} />);
        openList();

        fireEvent.click(screen.getByRole('button', { name: 'reset tasks' }));

        expect(taskValue('t1')).toBe('default');
        expect(taskValue('t2')).toBe('default');
      });

      it('passes retry to the list and shows its loading and error state', () => {
        mocks.list = { tasks: [], isLoading: true, hasError: false };
        const { rerender } = render(<SettingsModal onClose={vi.fn()} />);
        openList();
        expect(screen.getByLabelText('task list loading').textContent).toBe(
          'true',
        );

        mocks.list = { tasks: [], isLoading: false, hasError: true };
        rerender(<SettingsModal onClose={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: 'retry tasks' }));

        expect(screen.getByLabelText('task list error').textContent).toBe(
          'true',
        );
        expect(mocks.listRetry).toHaveBeenCalledOnce();
      });

      it('sends exactly the changed tasks, null meaning Default', async () => {
        mocks.saveScheduledTaskBudgets.mockResolvedValue(
          answer({ updated: ['t1', 't2'] }),
        );
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);
        openList();
        fireEvent.click(screen.getByRole('button', { name: 'set t1 team a' }));
        fireEvent.click(screen.getByRole('button', { name: 'set t2 default' }));
        clickSave();

        await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
        expect(mocks.saveScheduledTaskBudgets).toHaveBeenCalledExactlyOnceWith({
          tasks: [
            { id: 't1', budget: 'PRJ/team-a' },
            { id: 't2', budget: null },
          ],
        });
        expect(mocks.saveDefaultBudget).not.toHaveBeenCalled();
      });

      it('sends the default and the tasks together, in one request', async () => {
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);
        openList();
        fireEvent.click(screen.getByRole('button', { name: 'set t1 team a' }));
        fireEvent.click(
          screen.getByRole('button', { name: 'pick tasks team a' }),
        );
        clickSave();

        await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
        expect(mocks.saveScheduledTaskBudgets).toHaveBeenCalledExactlyOnceWith({
          defaultBudget: 'PRJ/team-a',
          tasks: [{ id: 't1', budget: 'PRJ/team-a' }],
        });
      });

      it('leaves out a task whose draft was set back to its loaded value', async () => {
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);
        openList();
        fireEvent.click(screen.getByRole('button', { name: 'set t1 team a' }));
        fireEvent.click(screen.getByRole('button', { name: 'reset tasks' }));
        clickSave();

        await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
        expect(mocks.saveScheduledTaskBudgets).toHaveBeenCalledExactlyOnceWith({
          tasks: [{ id: 't2', budget: null }],
        });
      });

      it('splits 501 changed tasks into requests of 500 and 1, the first carrying the default', async () => {
        mocks.list = {
          tasks: Array.from({ length: 501 }, (_, index) =>
            listItem(`task-${index}`, 'ORG/personal'),
          ),
          isLoading: false,
          hasError: false,
        };
        const onClose = vi.fn();
        render(<SettingsModal onClose={onClose} />);
        openList();
        fireEvent.click(screen.getByRole('button', { name: 'reset tasks' }));
        fireEvent.click(
          screen.getByRole('button', { name: 'pick tasks team a' }),
        );
        clickSave();

        await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
        const bodies = mocks.saveScheduledTaskBudgets.mock.calls.map(
          ([body]) => body as { defaultBudget?: string; tasks: unknown[] },
        );
        expect(bodies.map((body) => body.tasks.length)).toEqual([500, 1]);
        expect(bodies[0].defaultBudget).toBe('PRJ/team-a');
        expect('defaultBudget' in bodies[1]).toBe(false);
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

          await waitFor(() => expect(onCloseAfterRetry).toHaveBeenCalledOnce());
          expect(mocks.saveScheduledTaskBudgets).toHaveBeenLastCalledWith({
            tasks: [{ id: 't2', budget: null }],
          });
        });

        it('keeps the stored default and does not resend it after a partial save', async () => {
          mocks.saveScheduledTaskBudgets.mockResolvedValue(
            answer({
              defaultBudget: 'PRJ/team-a',
              updated: ['t1'],
              failed: [{ id: 't2', code: 'upstreamError' }],
            }),
          );
          const { rerender } = render(<SettingsModal onClose={vi.fn()} />);
          changeBoth();
          fireEvent.click(
            screen.getByRole('button', { name: 'pick tasks team a' }),
          );
          clickSave();
          await waitFor(() => expect(mocks.showError).toHaveBeenCalledOnce());

          const onCloseAfterRetry = vi.fn();
          mocks.saveScheduledTaskBudgets.mockResolvedValue(
            answer({ defaultBudget: 'PRJ/team-a', updated: ['t2'] }),
          );
          rerender(<SettingsModal onClose={onCloseAfterRetry} />);
          clickSave();

          await waitFor(() => expect(onCloseAfterRetry).toHaveBeenCalledOnce());
          expect(mocks.saveScheduledTaskBudgets).toHaveBeenLastCalledWith({
            tasks: [{ id: 't2', budget: null }],
          });
        });

        it('reads the status and the summary again when a failure asks for a sign-in', async () => {
          mocks.saveScheduledTaskBudgets.mockResolvedValue(
            answer({
              updated: [],
              failed: [{ id: 't2', code: 'signInRequired' }],
            }),
          );
          render(<SettingsModal onClose={vi.fn()} />);
          changeBoth();
          clickSave();

          await waitFor(() => expect(mocks.tasksReload).toHaveBeenCalledOnce());
        });

        it('does not read them again for another failure', async () => {
          render(<SettingsModal onClose={vi.fn()} />);
          changeBoth();
          clickSave();

          await waitFor(() => expect(mocks.showError).toHaveBeenCalledOnce());
          expect(mocks.tasksReload).not.toHaveBeenCalled();
        });

        it('treats a failed list from an editable follower move as partial too', async () => {
          mocks.saveScheduledTaskBudgets.mockResolvedValue(
            answer({ failed: [{ id: 't1', code: 'upstreamError' }] }),
          );
          const onClose = vi.fn();
          render(<SettingsModal onClose={onClose} />);

          fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
          clickSave();

          await waitFor(() => expect(mocks.showError).toHaveBeenCalledOnce());
          expect(onClose).not.toHaveBeenCalled();
        });

        it('treats the expected failures of a read-only follower move as success', async () => {
          mocks.saveScheduledTaskBudgets.mockResolvedValue(
            answer({ failed: [{ id: 't1', code: 'signInRequired' }] }),
          );
          mocks.tasksAssignment = {
            ...mocks.tasksAssignment,
            access: ScheduledTasksRowAccess.ReadOnlyLogin,
            taskCount: 2,
          };
          const onClose = vi.fn();
          render(<SettingsModal onClose={onClose} />);

          fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));
          clickSave();

          await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
          expect(mocks.showError).not.toHaveBeenCalled();
        });
      });

      it('applies what earlier requests did and shows the save error when a later one throws', async () => {
        mocks.list = {
          tasks: Array.from({ length: 501 }, (_, index) =>
            listItem(`task-${index}`, 'ORG/personal'),
          ),
          isLoading: false,
          hasError: false,
        };
        mocks.saveScheduledTaskBudgets
          .mockResolvedValueOnce(
            answer({
              updated: Array.from(
                { length: 500 },
                (_, index) => `task-${index}`,
              ),
            }),
          )
          .mockRejectedValueOnce(new Error('502'));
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
        expect(taskValue('task-0')).toBe('default');
      });

      it('returns a task draft to its loaded value when the drafted budget is withdrawn', () => {
        const { rerender } = render(<SettingsModal onClose={vi.fn()} />);
        openList();
        fireEvent.click(screen.getByRole('button', { name: 'set t1 team a' }));

        mocks.budgets = [{ budget: 'ORG/personal' }, { budget: 'PRJ/team-b' }];
        rerender(<SettingsModal onClose={vi.fn()} />);

        expect(taskValue('t1')).toBe('default');
      });

      it('closes the view while the row is not editable', () => {
        const { rerender } = render(<SettingsModal onClose={vi.fn()} />);
        openList();

        mocks.tasksAssignment = {
          ...mocks.tasksAssignment,
          access: ScheduledTasksRowAccess.ReadOnlyLogin,
        };
        rerender(<SettingsModal onClose={vi.fn()} />);

        expect(screen.getByLabelText('task list open').textContent).toBe(
          'false',
        );
      });
    });

    describe('Scheduled tasks draft', () => {
      it('follows Chats until the row is touched', () => {
        holdPackages();
        render(<SettingsModal onClose={vi.fn()} />);

        expect(screen.getByLabelText('draft tasks').textContent).toBe(
          'ORG/personal',
        );
        fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));

        expect(screen.getByLabelText('draft tasks').textContent).toBe(
          'PRJ/team-a',
        );
      });

      it('shows the stored default while it is held, whatever the Chats draft is', () => {
        holdPackages();
        mocks.tasksAssignment = {
          ...mocks.tasksAssignment,
          summary: { defaultBudget: 'ORG/personal' },
        };
        render(<SettingsModal onClose={vi.fn()} />);

        fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));

        expect(screen.getByLabelText('draft tasks').textContent).toBe(
          'ORG/personal',
        );
      });

      it('follows Chats when the stored default is no longer held', () => {
        holdPackages();
        mocks.tasksAssignment = {
          ...mocks.tasksAssignment,
          summary: { defaultBudget: 'PRJ/old' },
        };
        render(<SettingsModal onClose={vi.fn()} />);

        fireEvent.click(screen.getByRole('button', { name: 'pick team a' }));

        expect(screen.getByLabelText('draft tasks').textContent).toBe(
          'PRJ/team-a',
        );
      });

      it('returns to its stored value and sends nothing when the drafted budget is withdrawn', async () => {
        holdPackages();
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
        await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
        expect(mocks.saveScheduledTaskBudgets).not.toHaveBeenCalled();
      });
    });
  });
});
