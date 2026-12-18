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
      isChatsChanged,
      onChatsChange,
      onScheduledTasksChange,
    }: {
      chatsValue: string | null;
      scheduledTasksValue: string | null;
      isChatsChanged: boolean;
      onChatsChange: (budget: string) => void;
      onScheduledTasksChange: (budget: string) => void;
    }) => (
      <div>
        <span aria-label="draft chats">{chatsValue ?? 'none'}</span>
        <span aria-label="draft tasks">{scheduledTasksValue ?? 'none'}</span>
        <span aria-label="chats changed">{String(isChatsChanged)}</span>
        <button onClick={() => onChatsChange('PRJ/team-a')}>pick team a</button>
        <button onClick={() => onScheduledTasksChange('PRJ/team-a')}>
          pick tasks team a
        </button>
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
      updated: 0,
      failed: [],
    });
    mocks.tasksAssignment = {
      access: ScheduledTasksRowAccess.Editable,
      summary: undefined,
      taskCount: 0,
    };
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
            updated: 0,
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
            updated: 0,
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
