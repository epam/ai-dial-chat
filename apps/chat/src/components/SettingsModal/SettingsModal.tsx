import { ScheduledTaskBudgetFailureCode } from '@epam/ai-dial-chat-api-client';
import {
  buildTaskBudgetSavePayloads,
  findPickedPackage,
  reconcilePackageDraft,
  resolveTasksDefaultDraft,
} from '@epam/ai-dial-chat-hooks/usage-limits';
import { SendOnEnter } from '@epam/ai-dial-conversation-input';
import {
  SettingsDialog,
  SettingsFieldGroup,
} from '@epam/ai-dial-settings-panel';
import { ButtonVariant } from '@epam/ai-dial-ui-kit';
import { memo, useCallback, useEffect, useRef, useState, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  SettingsI18nKeys,
} from '../../constants/translation-keys';
import { useFeatureFlag } from '../../context/AppConfigContext';
import { useNotification } from '../../context/NotificationContext';
import { useUserBudgetsContext } from '../../context/UserBudgetsContext';
import { useScheduledTaskBudgetList } from '../../hooks/budgets/useScheduledTaskBudgetList';
import { useScheduledTasksBudgetAssignment } from '../../hooks/budgets/useScheduledTasksBudgetAssignment';
import { useTaskBudgetDrafts } from '../../hooks/budgets/useTaskBudgetDrafts';
import { useCelebrationPreference } from '../../hooks/celebration/useCelebrationPreference';
import { useDefaultAgentPreference } from '../../hooks/default-agent/useDefaultAgentPreference';
import { useKeyboardShortcutPreference } from '../../hooks/keyboard-shortcut/useKeyboardShortcutPreference';
import { useLanguage } from '../../hooks/language/useLanguage';
import { useThemeOptions } from '../../hooks/theme/useThemeOptions';
import { useSettingsTabConfig } from '../../hooks/useSettingsTabConfig';
import BudgetAssignmentsTab from '../../pages/SettingsPage/BudgetAssignmentsTab/BudgetAssignmentsTab';
import { ScheduledTasksRowAccess } from '../../types/budget-assignments';
import { SettingsSurface, SettingsTabs } from '../../types/settings-tabs';
import { sendTaskBudgetPayloads } from '../../utils/scheduled-task-budgets';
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

  const { budgets, selectedBudget, reload, saveDefaultBudget } =
    useUserBudgetsContext();
  const { showErrorNotification } = useNotification();

  const { items, tabComponents } = useSettingsTabConfig({
    surface: SettingsSurface.Dialog,
  });
  const [activeId, setActiveId] = useState<string>(
    items[0]?.id ?? SettingsTabs.Preferences,
  );
  const [isTaskListOpen, setIsTaskListOpen] = useState(false);
  const [hasOpenedTaskList, setHasOpenedTaskList] = useState(false);
  const isScheduledTasksEnabled = useFeatureFlag('scheduledTasksEnabled');
  const hasSeveralBudgets = budgets.length > 1;
  const isTasksRowEnabled = isScheduledTasksEnabled && hasSeveralBudgets;
  const scheduledTasks = useScheduledTasksBudgetAssignment({
    isEnabled: isTasksRowEnabled,
  });
  const { saveBudgets: saveScheduledTaskBudgets } = scheduledTasks;
  const taskList = useScheduledTaskBudgetList({
    isEnabled: hasOpenedTaskList && isTasksRowEnabled,
  });
  const taskDrafts = useTaskBudgetDrafts({ tasks: taskList.tasks, budgets });
  const { changes: taskChanges, applySaved: applySavedTaskDrafts } = taskDrafts;
  const [chatsDraft, setChatsDraft] = useState<string | null>(selectedBudget);
  /* `undefined` while the Scheduled tasks row is untouched, so it keeps following the stored default or Chats. */
  const [tasksDraft, setTasksDraft] = useState<string | undefined>(undefined);
  /* The tasks default the BFF stored during this session, which replaces the summary's value without waiting for a new read. */
  const [savedTasksDefault, setSavedTasksDefault] = useState<
    string | null | undefined
  >(undefined);
  const previousSelectedBudgetRef = useRef(selectedBudget);
  const isSavingRef = useRef(false);
  const [isSaving, setIsSaving] = useState(false);
  /* Set once the Chats PUT succeeded and cleared once the scheduled-tasks save did, so a retry does not repeat the PUT. */
  const isFollowerMovePendingRef = useRef(false);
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
    const previousPick = previousSelectedBudgetRef.current;
    previousSelectedBudgetRef.current = selectedBudget;

    setChatsDraft((draft) =>
      reconcilePackageDraft({
        draft,
        previousPick,
        pick: selectedBudget,
        budgets,
      }),
    );
    setTasksDraft((draft) =>
      draft !== undefined && !findPickedPackage(budgets, draft)
        ? undefined
        : draft,
    );
  }, [budgets, selectedBudget]);

  const storedTasksDefault =
    savedTasksDefault !== undefined
      ? savedTasksDefault
      : (scheduledTasks.summary?.defaultBudget ?? null);
  const heldStoredTasksDefault = findPickedPackage(budgets, storedTasksDefault)
    ? storedTasksDefault
    : null;
  const tasksValue = resolveTasksDefaultDraft({
    draft: tasksDraft,
    storedDefault: storedTasksDefault,
    budgets,
    chatsDraft,
  });
  const isChatsChanged =
    hasSeveralBudgets && chatsDraft != null && chatsDraft !== selectedBudget;
  const isTasksChanged =
    isTasksRowEnabled &&
    tasksDraft !== undefined &&
    tasksDraft !== heldStoredTasksDefault;
  const isTasksEditable =
    scheduledTasks.access === ScheduledTasksRowAccess.Editable;
  const isTaskListShown = isTaskListOpen && isTasksEditable;

  const handleOpenTaskList = useCallback(() => {
    setHasOpenedTaskList(true);
    setIsTaskListOpen(true);
  }, []);
  const handleCloseTaskList = useCallback(() => setIsTaskListOpen(false), []);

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
      if (isChatsChanged) {
        try {
          await saveDefaultBudget(chatsDraft);
          isFollowerMovePendingRef.current = true;
        } catch {
          showErrorNotification({
            message: t(SettingsI18nKeys.BudgetsSaveError),
          });
          return;
        }
      }
      if (isTasksRowEnabled) {
        const defaultChange =
          isTasksEditable && isTasksChanged ? tasksDraft : undefined;
        const payloads = buildTaskBudgetSavePayloads(
          defaultChange,
          isTasksEditable ? taskChanges : [],
        );
        if (
          payloads.length === 0 &&
          (isFollowerMovePendingRef.current || isTasksChanged)
        ) {
          payloads.push({});
        }
        if (payloads.length > 0) {
          const outcome = await sendTaskBudgetPayloads(
            saveScheduledTaskBudgets,
            payloads,
          );
          if (
            defaultChange !== undefined &&
            outcome.defaultBudget !== undefined
          ) {
            setSavedTasksDefault(outcome.defaultBudget);
          }
          applySavedTaskDrafts(outcome.updated);
          if (outcome.error !== undefined) {
            showErrorNotification({
              message: t(SettingsI18nKeys.BudgetsSaveError),
            });
            return;
          }
          if (isTasksEditable && outcome.failed.length > 0) {
            if (
              outcome.failed.some(
                (failure) =>
                  failure.code ===
                  ScheduledTaskBudgetFailureCode.SignInRequired,
              )
            ) {
              scheduledTasks.reload();
            }
            showErrorNotification({
              message: t(SettingsI18nKeys.BudgetsPartialSaveError, {
                count: outcome.failed.length,
              }),
            });
            return;
          }
          isFollowerMovePendingRef.current = false;
        }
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
    chatsDraft,
    tasksDraft,
    isChatsChanged,
    isTasksChanged,
    isTasksEditable,
    isTasksRowEnabled,
    saveDefaultBudget,
    saveScheduledTaskBudgets,
    taskChanges,
    applySavedTaskDrafts,
    scheduledTasks,
    showErrorNotification,
    t,
    onClose,
  ]);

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
          chatsValue={chatsDraft}
          onChatsChange={setChatsDraft}
          isChatsChanged={isChatsChanged}
          isScheduledTasksEnabled={isScheduledTasksEnabled}
          scheduledTasks={scheduledTasks}
          scheduledTasksValue={tasksValue}
          onScheduledTasksChange={setTasksDraft}
          onOpenTaskList={handleOpenTaskList}
          taskList={{
            isOpen: isTaskListShown,
            tasks: taskDrafts.rows,
            defaultBudgetId: tasksValue,
            isLoading: taskList.isLoading,
            hasError: taskList.hasError,
            onTaskChange: taskDrafts.setTaskDraft,
            onResetToDefault: taskDrafts.resetToDefault,
            onBack: handleCloseTaskList,
            onRetry: taskList.retry,
          }}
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
