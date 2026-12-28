import type { ScheduledTaskDto } from '@epam/ai-dial-chat-api-client';
import {
  DEFAULT_OPTION_NAME_PLACEHOLDER,
  describeBudget,
  splitDefaultOptionTemplate,
} from '@epam/ai-dial-chat-hooks/usage-limits';
import { BudgetOptionIcon } from '@epam/ai-dial-chat-shared';
import type { ScheduledTaskBudgetDisplay } from '@epam/ai-dial-scheduled-tasks';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { SettingsI18nKeys } from '../../constants/translation-keys';
import { useFeatureFlag } from '../../context/AppConfigContext';
import { useUserBudgetsContext } from '../../context/UserBudgetsContext';

/**
 * Prepares the Budget row of the task detail page from the task's `properties.dial.budget`
 * (`null` follows Default, which names the Scheduled tasks default) and the budgets the user holds. It returns `undefined`, so no row renders,
 * while the scheduled-task budgets feature is off, while the task is not loaded, when the user holds no budget,
 * and when the task carries no `properties`.
 * @param task - the loaded task, or `null` before it loads
 */
export const useScheduledTaskBudgetDisplay = (
  task: Pick<ScheduledTaskDto, 'properties'> | null,
): ScheduledTaskBudgetDisplay | undefined => {
  const { t } = useTranslation() as {
    t: (key: string, params?: Record<string, unknown>) => string;
  };
  const isEnabled = useFeatureFlag('scheduledTaskBudgetsEnabled');
  const { budgets, tasksDefaultBudget } = useUserBudgetsContext();
  const budget = task?.properties?.dial.budget;
  const followsDefault = budget === null;
  const hasTask = task != null;

  return useMemo((): ScheduledTaskBudgetDisplay | undefined => {
    if (!isEnabled || !hasTask || budgets.length === 0) return undefined;
    if (budget === undefined) return undefined;
    if (followsDefault) {
      const described = describeBudget(budgets, tasksDefaultBudget);
      if (!described) {
        return {
          title: t(SettingsI18nKeys.BudgetsDefaultOptionNone),
          icon: BudgetOptionIcon.Neutral,
        };
      }
      const { prefix, suffix } = splitDefaultOptionTemplate(
        t(SettingsI18nKeys.BudgetsDefaultOption, {
          name: DEFAULT_OPTION_NAME_PLACEHOLDER,
        }),
      );
      return {
        title: described.title,
        costObject: described.costObject,
        icon: BudgetOptionIcon.Neutral,
        prefix,
        suffix,
      };
    }

    const described = describeBudget(budgets, budget);
    if (!described) return undefined;
    if (!described.iconTint) return { title: described.title };
    return {
      title: described.title,
      costObject: described.costObject,
      icon: BudgetOptionIcon.Tinted,
      iconTint: described.iconTint,
    };
  }, [
    isEnabled,
    hasTask,
    budgets,
    tasksDefaultBudget,
    budget,
    followsDefault,
    t,
  ]);
};

/**
 * Whether the task detail page will (or may) show a Budget row: the scheduled-task budgets feature is on
 * and the user holds at least one budget, or the budgets have not answered yet and have not failed, in
 * which case the row is assumed, as `useScheduledTaskBudgetField` assumes its field. Known before the
 * task loads, so the details skeleton can hold the row.
 */
export const useHasScheduledTaskBudgetRow = (): boolean => {
  const isEnabled = useFeatureFlag('scheduledTaskBudgetsEnabled');
  const { budgets, hasLoaded, loadError } = useUserBudgetsContext();
  return isEnabled && (budgets.length > 0 || (!hasLoaded && loadError == null));
};
