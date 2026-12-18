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
import { useUserBudgetsContext } from '../../context/UserBudgetsContext';

/**
 * Prepares the Budget row of the task detail page from the task's `budget` and `budgetFollowsDefault`
 * and the budgets the user holds. It returns `undefined`, so no row renders, while the task is not
 * loaded, when the user holds no budget, and when the task carries no budget fields.
 * @param task - the loaded task, or `null` before it loads
 */
export const useScheduledTaskBudgetDisplay = (
  task: Pick<ScheduledTaskDto, 'budget' | 'budgetFollowsDefault'> | null,
): ScheduledTaskBudgetDisplay | undefined => {
  const { t } = useTranslation() as {
    t: (key: string, params?: Record<string, unknown>) => string;
  };
  const { budgets } = useUserBudgetsContext();
  const budget = task?.budget;
  const followsDefault = task?.budgetFollowsDefault;
  const hasTask = task != null;

  return useMemo((): ScheduledTaskBudgetDisplay | undefined => {
    if (!hasTask || budgets.length === 0) return undefined;
    if (budget === undefined && followsDefault === undefined) return undefined;
    const described = describeBudget(budgets, budget);

    if (followsDefault === true) {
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

    if (!described) return undefined;
    if (!described.iconTint) return { title: described.title };
    return {
      title: described.title,
      costObject: described.costObject,
      icon: BudgetOptionIcon.Tinted,
      iconTint: described.iconTint,
    };
  }, [hasTask, budgets, budget, followsDefault, t]);
};
