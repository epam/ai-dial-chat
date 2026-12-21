import { ScheduledTaskBudgetFailureCode } from '@epam/ai-dial-chat-api-client';
import {
  findPickedPackage,
  resolveTasksDefaultBudget,
} from '@epam/ai-dial-chat-hooks/usage-limits';
import { SendOnEnter } from '@epam/ai-dial-conversation-input';
import {
  SettingsDialog,
  SettingsFieldGroup,
} from '@epam/ai-dial-settings-panel';
import { ButtonVariant } from '@epam/ai-dial-ui-kit';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FC,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  SettingsI18nKeys,
} from '../../constants/translation-keys';
import { useFeatureFlag } from '../../context/AppConfigContext';
import { useNotification } from '../../context/NotificationContext';
import { useUserBudgetsContext } from '../../context/UserBudgetsContext';
import { useUserConfig } from '../../context/UserConfigContext';
import { useScheduledTaskBudgetAccess } from '../../hooks/budgets/useScheduledTaskBudgetAccess';
import { useScheduledTaskBudgetList } from '../../hooks/budgets/useScheduledTaskBudgetList';
import { useTaskBudgetDrafts } from '../../hooks/budgets/useTaskBudgetDrafts';
import { useCelebrationPreference } from '../../hooks/celebration/useCelebrationPreference';
import { useDefaultAgentPreference } from '../../hooks/default-agent/useDefaultAgentPreference';
import { useKeyboardShortcutPreference } from '../../hooks/keyboard-shortcut/useKeyboardShortcutPreference';
import { useLanguage } from '../../hooks/language/useLanguage';
import { useThemeOptions } from '../../hooks/theme/useThemeOptions';
import { useSettingsTabConfig } from '../../hooks/useSettingsTabConfig';
import BudgetAssignmentsTab from '../../pages/SettingsPage/BudgetAssignmentsTab/BudgetAssignmentsTab';
import { SettingsSurface, SettingsTabs } from '../../types/settings-tabs';
import PreferencesFields from '../Settings/PreferencesFields/PreferencesFields';

interface Props {
  onClose: () => void;
}

/**
 * The Settings dialog opened from the sidebar's user menu. Its sections are the
 * configured Settings tabs. Preferences edits and the budget assignments are held as
 * drafts, and Save on either tab applies all of them; Cancel, the close button and
 * Escape discard them. The other sections act on their own and the dialog only
 * offers Close. It is mounted only while open, so every opening starts from the stored
 * values.
 */
const SettingsModal: FC<Props> = ({ onClose }) => {
  const { t } = useTranslation();
  const { preference: storedKeyboard, setPreference: setKeyboard } =
    useKeyboardShortcutPreference();
  const { language: storedLanguage, changeLanguage } = useLanguage();
  const { selectedTheme: storedTheme, setTheme } = useThemeOptions();
  const { storedPreference: storedAgent, setPreference: setAgent } =
    useDefaultAgentPreference();
  const {
    isEnabled: storedIsCelebrationEnabled,
    setIsEnabled: setIsCelebrationEnabled,
  } = useCelebrationPreference();

  const { budgets, defaultBudget, reload } = useUserBudgetsContext();
  const { chatBudget, schedulerBudget, saveBudgets } = useUserConfig();
  const { showErrorNotification, showWarningNotification } = useNotification();

  const { items, tabComponents } = useSettingsTabConfig({
    surface: SettingsSurface.Dialog,
  });
  const [activeId, setActiveId] = useState<string>(
    items[0]?.id ?? SettingsTabs.Preferences,
  );
  const [isTaskListOpen, setIsTaskListOpen] = useState(false);
  const [hasOpenedTaskList, setHasOpenedTaskList] = useState(false);
  const isScheduledTasksFeatureOn = useFeatureFlag('scheduledTasksEnabled');
  const isTaskBudgetsFeatureOn = useFeatureFlag('scheduledTaskBudgetsEnabled');
  const isScheduledTasksEnabled =
    isScheduledTasksFeatureOn && isTaskBudgetsFeatureOn;
  const hasSeveralBudgets = budgets.length > 1;
  const isSingleBudget = budgets.length === 1;
  const isTasksRowEnabled = isScheduledTasksEnabled && hasSeveralBudgets;
  const isTaskListEnabled = hasOpenedTaskList && isTasksRowEnabled;
  const taskAccess = useScheduledTaskBudgetAccess({
    isEnabled: isTaskListEnabled,
  });
  const taskList = useScheduledTaskBudgetList({ isEnabled: isTaskListEnabled });
  const { saveBudgets: saveScheduledTaskBudgets } = taskList;
  const taskDrafts = useTaskBudgetDrafts({ tasks: taskList.tasks, budgets });
  const { changes: taskChanges, applySaved: applySavedTaskDrafts } = taskDrafts;
  /* `undefined` while a row is untouched, so it shows the value stored in the user config. */
  const [chatsDraft, setChatsDraft] = useState<string | null | undefined>(
    undefined,
  );
  const [tasksDraft, setTasksDraft] = useState<string | null | undefined>(
    undefined,
  );
  const isSavingRef = useRef(false);
  const [isSaving, setIsSaving] = useState(false);
  const [theme, setThemeDraft] = useState(storedTheme);
  const [language, setLanguageDraft] = useState(storedLanguage);
  const [keyboard, setKeyboardDraft] = useState<SendOnEnter>(storedKeyboard);
  const [agent, setAgentDraft] = useState<string | undefined>(
    storedAgent ?? undefined,
  );
  const [isCelebrationEnabled, setIsCelebrationEnabledDraft] = useState(
    storedIsCelebrationEnabled,
  );

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    const dropWithdrawn = (draft: string | null | undefined) =>
      draft != null && !findPickedPackage(budgets, draft) ? undefined : draft;
    setChatsDraft(dropWithdrawn);
    setTasksDraft(dropWithdrawn);
  }, [budgets]);

  const storedChats = findPickedPackage(budgets, chatBudget)
    ? chatBudget
    : null;
  const chatsValue = chatsDraft === undefined ? storedChats : chatsDraft;
  const tasksValue = tasksDraft === undefined ? schedulerBudget : tasksDraft;
  const isChatsChanged = hasSeveralBudgets && chatsValue !== storedChats;
  const isTasksChanged = isTasksRowEnabled && tasksValue !== schedulerBudget;
  const isStaleChats =
    isSingleBudget &&
    chatBudget != null &&
    !findPickedPackage(budgets, chatBudget);
  const isStaleTasks =
    isSingleBudget &&
    isScheduledTasksEnabled &&
    schedulerBudget != null &&
    !findPickedPackage(budgets, schedulerBudget);
  const taskListDefaultId = resolveTasksDefaultBudget({
    schedulerBudget: tasksValue,
    defaultBudget,
    budgets,
  });
  const isTaskListLoading = taskList.isLoading || taskAccess.isLoading;
  const isTaskListEditable =
    isTaskListEnabled && !isTaskListLoading && !taskAccess.isReadOnly;

  const handleOpenTaskList = useCallback(() => {
    setHasOpenedTaskList(true);
    setIsTaskListOpen(true);
  }, []);
  const handleCloseTaskList = useCallback(() => setIsTaskListOpen(false), []);
  const {
    reload: reloadTaskAccess,
    isReadOnly: isTaskAccessReadOnly,
    isLimitedAccess: isTaskAccessLimited,
  } = taskAccess;

  useEffect(() => {
    const first = items[0];
    if (first && !items.some((item) => item.id === activeId)) {
      setActiveId(first.id);
    }
  }, [items, activeId]);

  const handleSave = useCallback(async () => {
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    setIsSaving(true);
    /*
     * The budget assignments go first because their save can fail: a failed
     * request keeps the dialog open with every draft, and no preference is applied yet.
     */
    try {
      const defaultsChange = {
        ...(isChatsChanged || isStaleChats
          ? { chat: isChatsChanged ? chatsValue : null }
          : {}),
        ...(isTasksChanged || isStaleTasks
          ? { scheduler: isTasksChanged ? tasksValue : null }
          : {}),
      };
      if (Object.keys(defaultsChange).length > 0) {
        try {
          await saveBudgets(defaultsChange);
        } catch {
          showErrorNotification({
            message: t(SettingsI18nKeys.BudgetsSaveError),
          });
          return;
        }
      }
      if (isTaskListEditable && taskChanges.length > 0) {
        let response;
        try {
          response = await saveScheduledTaskBudgets({ tasks: taskChanges });
        } catch {
          showErrorNotification({
            message: t(SettingsI18nKeys.BudgetsSaveError),
          });
          return;
        }
        applySavedTaskDrafts(response.updated);
        if (response.repauseFailed.length > 0) {
          showWarningNotification({
            message: t(SettingsI18nKeys.BudgetsRepauseWarning),
          });
        }
        if (response.failed.length > 0) {
          if (
            response.failed.some(
              (failure) =>
                failure.code === ScheduledTaskBudgetFailureCode.SignInRequired,
            )
          ) {
            reloadTaskAccess();
          }
          showErrorNotification({
            message: t(SettingsI18nKeys.BudgetsPartialSaveError, {
              count: response.failed.length,
            }),
          });
          return;
        }
      } else if (isTaskListEnabled && taskChanges.length > 0) {
        /* The task list cannot be saved now (read-only, or access still checking): keep the drafts, apply nothing else. */
        showErrorNotification({
          message: isTaskAccessReadOnly
            ? t(
                isTaskAccessLimited
                  ? SettingsI18nKeys.BudgetsAccessLimitedToSave
                  : SettingsI18nKeys.BudgetsSignInRequiredToSave,
              )
            : t(SettingsI18nKeys.BudgetsPartialSaveError, {
                count: taskChanges.length,
              }),
        });
        return;
      }
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }

    if (theme !== storedTheme) setTheme(theme);
    if (language !== storedLanguage) changeLanguage(language);
    if (keyboard !== storedKeyboard) setKeyboard(keyboard);
    if (agent != null && agent !== (storedAgent ?? undefined)) setAgent(agent);
    if (isCelebrationEnabled !== storedIsCelebrationEnabled) {
      setIsCelebrationEnabled(isCelebrationEnabled);
    }
    onClose();
  }, [
    theme,
    storedTheme,
    setTheme,
    language,
    storedLanguage,
    changeLanguage,
    keyboard,
    storedKeyboard,
    setKeyboard,
    agent,
    storedAgent,
    setAgent,
    isCelebrationEnabled,
    storedIsCelebrationEnabled,
    setIsCelebrationEnabled,
    chatsValue,
    tasksValue,
    isChatsChanged,
    isTasksChanged,
    isStaleChats,
    isStaleTasks,
    isTaskListEditable,
    isTaskListEnabled,
    isTaskAccessReadOnly,
    isTaskAccessLimited,
    saveBudgets,
    saveScheduledTaskBudgets,
    taskChanges,
    applySavedTaskDrafts,
    reloadTaskAccess,
    showWarningNotification,
    showErrorNotification,
    t,
    onClose,
  ]);

  const {
    rows: taskRows,
    setTaskDraft,
    resetToDefault: resetTaskDraftsToDefault,
  } = taskDrafts;
  const { hasError: hasTaskListError, retry: retryTaskList } = taskList;
  const taskListView = useMemo(
    () => ({
      isOpen: isTaskListOpen,
      tasks: taskRows,
      defaultBudgetId: taskListDefaultId,
      isLoading: isTaskListLoading,
      isReadOnly: taskAccess.isReadOnly,
      access: taskAccess,
      hasError: hasTaskListError,
      onTaskChange: setTaskDraft,
      onResetToDefault: resetTaskDraftsToDefault,
      onBack: handleCloseTaskList,
      onRetry: retryTaskList,
    }),
    [
      isTaskListOpen,
      taskRows,
      taskListDefaultId,
      isTaskListLoading,
      taskAccess,
      hasTaskListError,
      setTaskDraft,
      resetTaskDraftsToDefault,
      handleCloseTaskList,
      retryTaskList,
    ],
  );

  const isPreferences = activeId === SettingsTabs.Preferences;
  const isPackage = activeId === SettingsTabs.Package;
  const ActiveTab = tabComponents[activeId as SettingsTabs];
  const hasDraft = isPreferences || isPackage;
  const mainButtons = hasDraft
    ? [
        { label: t(ButtonsI18nKeys.Cancel), onClick: onClose },
        {
          label: t(ButtonsI18nKeys.Save),
          variant: ButtonVariant.Primary,
          onClick: handleSave,
          disabled: isSaving,
        },
      ]
    : [
        {
          label: t(ButtonsI18nKeys.Close),
          variant: ButtonVariant.Primary,
          onClick: onClose,
        },
      ];

  return (
    <SettingsDialog
      title={t(BasicI18nKeys.Settings)}
      items={items}
      activeId={activeId}
      onSelect={setActiveId}
      mainButtons={mainButtons}
      onClose={onClose}
    >
      {isPackage && (
        <BudgetAssignmentsTab
          chatsValue={chatsValue}
          onChatsChange={setChatsDraft}
          isScheduledTasksEnabled={isScheduledTasksEnabled}
          scheduledTasksValue={tasksValue}
          onScheduledTasksChange={setTasksDraft}
          onOpenTaskList={handleOpenTaskList}
          taskList={taskListView}
        />
      )}
      {isPreferences && (
        <SettingsFieldGroup title={t(SettingsI18nKeys.General)}>
          <PreferencesFields
            theme={theme}
            onThemeChange={setThemeDraft}
            language={language}
            onLanguageChange={setLanguageDraft}
            keyboard={keyboard}
            onKeyboardChange={setKeyboardDraft}
            isCelebrationEnabled={isCelebrationEnabled}
            onCelebrationEnabledChange={setIsCelebrationEnabledDraft}
            defaultAgent={agent}
            onDefaultAgentChange={setAgentDraft}
          />
        </SettingsFieldGroup>
      )}
      {!hasDraft && ActiveTab && <ActiveTab />}
    </SettingsDialog>
  );
};

export default memo(SettingsModal);
