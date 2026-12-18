import {
  DEFAULT_OPTION_NAME_PLACEHOLDER,
  mapBudgetsToOptions,
  splitDefaultOptionTemplate,
} from '@epam/ai-dial-chat-hooks/usage-limits';
import type { ScheduledTaskCreateFormBudget } from '@epam/ai-dial-scheduled-tasks';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ScheduledTasksI18nKeys,
  SettingsI18nKeys,
} from '../../constants/translation-keys';
import { useFeatureFlag } from '../../context/AppConfigContext';
import { useUserBudgetsContext } from '../../context/UserBudgetsContext';

/** The Default option exists once there is a choice between budgets. */
const MIN_BUDGETS_FOR_CHOICE = 2;

/**
 * Builds the Budget field group of the task form from the budgets the user holds and the
 * Scheduled tasks default, with no request of its own. It returns `undefined` while the
 * scheduled-task budgets feature is off and for a user who holds no budget, a read-only group for one budget and a selector for several; the
 * group is memoised because the form is.
 */
export const useScheduledTaskBudgetField = ():
  ScheduledTaskCreateFormBudget | undefined => {
  const { t } = useTranslation() as {
    t: (key: string, params?: Record<string, unknown>) => string;
  };
  const { budgets, tasksDefaultBudget, isAssignmentsPending } =
    useUserBudgetsContext();
  const isEnabled = useFeatureFlag('scheduledTaskBudgetsEnabled');
  const hasChoice = budgets.length >= MIN_BUDGETS_FOR_CHOICE;

  const options = useMemo(() => mapBudgetsToOptions(budgets), [budgets]);

  const labels = useMemo(() => {
    const { prefix, suffix } = splitDefaultOptionTemplate(
      t(SettingsI18nKeys.BudgetsDefaultOption, {
        name: DEFAULT_OPTION_NAME_PLACEHOLDER,
      }),
    );
    return {
      label: t(ScheduledTasksI18nKeys.FormBudgetLabel),
      loadingLabel: t(ScheduledTasksI18nKeys.FormBudgetLoading),
      defaultOptionPrefix: prefix,
      defaultOptionSuffix: suffix,
      defaultOptionNone: t(SettingsI18nKeys.BudgetsDefaultOptionNone),
    };
  }, [t]);

  return useMemo((): ScheduledTaskCreateFormBudget | undefined => {
    if (!isEnabled || options.length === 0) return undefined;
    if (!hasChoice) {
      return { options, isReadOnly: true, readOnlyDisplay: options[0], labels };
    }
    const defaultBudget = options.find(
      (option) => option.id === tasksDefaultBudget,
    );
    return {
      options,
      defaultBudget,
      isLoading: isAssignmentsPending,
      labels,
    };
  }, [
    isEnabled,
    options,
    hasChoice,
    labels,
    tasksDefaultBudget,
    isAssignmentsPending,
  ]);
};
