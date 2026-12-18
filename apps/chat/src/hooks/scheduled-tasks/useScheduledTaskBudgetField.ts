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
import { useUserBudgetsContext } from '../../context/UserBudgetsContext';
import { useScheduledTaskBudgetSummary } from '../budgets/useScheduledTaskBudgetSummary';

/** The summary is only needed to name the Default option, which exists once there is a choice between budgets. */
const MIN_BUDGETS_FOR_CHOICE = 2;

/**
 * Builds the Budget field group of the task form from the budgets the user holds and the
 * light scheduled-tasks summary (no DIAL Scheduler call). It returns `undefined` for a user
 * who holds no budget, a read-only group for one budget and a selector for several; the
 * group is memoised because the form is.
 */
export const useScheduledTaskBudgetField = ():
  ScheduledTaskCreateFormBudget | undefined => {
  const { t } = useTranslation() as {
    t: (key: string, params?: Record<string, unknown>) => string;
  };
  const { budgets } = useUserBudgetsContext();
  const hasChoice = budgets.length >= MIN_BUDGETS_FOR_CHOICE;
  const { summary, isLoading } = useScheduledTaskBudgetSummary({
    isEnabled: hasChoice,
  });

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

  const effectiveDefaultBudget = summary?.effectiveDefaultBudget ?? null;

  return useMemo((): ScheduledTaskCreateFormBudget | undefined => {
    if (options.length === 0) return undefined;
    if (!hasChoice) {
      return { options, isReadOnly: true, readOnlyDisplay: options[0], labels };
    }
    const defaultBudget = options.find(
      (option) => option.id === effectiveDefaultBudget,
    );
    return { options, defaultBudget, isLoading, labels };
  }, [options, hasChoice, labels, effectiveDefaultBudget, isLoading]);
};
