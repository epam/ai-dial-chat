import {
  BudgetValueLabel,
  buildBudgetSelectOptions,
  getBudgetSelectValue,
  mergeClasses,
  toBudgetId,
  type BudgetDefaultOption,
} from '@epam/ai-dial-chat-shared';
import {
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_WIDTHS,
  SKELETON_BAR_HEIGHT,
  Label,
  Select,
  Skeleton,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import { useId, useMemo, type FC } from 'react';
import { DEFAULT_BUDGET_LOADING_LABEL } from '../../constants/loading-labels';
import {
  DEFAULT_BUDGET_LABEL,
  DEFAULT_BUDGET_OPTION_NONE,
  DEFAULT_BUDGET_OPTION_PREFIX,
  DEFAULT_BUDGET_OPTION_SUFFIX,
} from '../../constants/scheduled-task-budget';
import type { ScheduledTaskCreateFormBudget } from '../../models/scheduled-task-budget-props';

/** Props for `ScheduledTaskBudgetField`. */
interface ScheduledTaskBudgetFieldProps {
  /** Id of the selector. */
  id: string;
  /** The host's budget data and wording. */
  budget: ScheduledTaskCreateFormBudget;
  /** The form's budget value: a budget id, or `null`/`undefined` for Default. */
  value: string | null | undefined;
  /** Called with the budget id the user picked, or `null` for the Default option. */
  onChange: (value: string | null) => void;
  /** Error shown under the selector. */
  error?: string;
  /** Disables the selector, e.g. while the form is submitting. */
  disabled?: boolean;
}

/** The form's Budget field: a selector whose first option is Default or a read-only value for one budget, each behind a placeholder bar while the host loads. */
export const ScheduledTaskBudgetField: FC<ScheduledTaskBudgetFieldProps> = ({
  id,
  budget,
  value,
  onChange,
  error,
  disabled,
}) => {
  const labelId = useId();
  const { labels, colors, classNames } = budget;
  const fieldLabel = labels?.label ?? DEFAULT_BUDGET_LABEL;
  const {
    showPlaceholder,
    showSkeleton,
    placeholderClassName,
    showContent,
    contentClassName,
  } = useSkeletonTiming(Boolean(budget.isLoading));

  const defaultOption = useMemo(
    (): BudgetDefaultOption => ({
      prefix: labels?.defaultOptionPrefix ?? DEFAULT_BUDGET_OPTION_PREFIX,
      suffix: labels?.defaultOptionSuffix ?? DEFAULT_BUDGET_OPTION_SUFFIX,
      noneLabel: labels?.defaultOptionNone ?? DEFAULT_BUDGET_OPTION_NONE,
      budget: budget.defaultBudget,
    }),
    [labels, budget.defaultBudget],
  );
  const labelStyle = useMemo(
    () => ({
      colors,
      titleClassName: classNames?.titleClassName,
      costObjectClassName: classNames?.costObjectClassName,
    }),
    [colors, classNames],
  );
  const options = useMemo(
    () =>
      buildBudgetSelectOptions({
        options: budget.options,
        defaultOption,
        ...labelStyle,
      }),
    [budget.options, defaultOption, labelStyle],
  );

  const selection = getBudgetSelectValue(value, budget.options, true);

  return (
    <div className="flex min-w-0 flex-col gap-1">
      {showPlaceholder && (
        <>
          <Label
            id={labelId}
            label={fieldLabel}
            required={!budget.isReadOnly}
          />
          {/* The field's own height (the kit's standard 40px) is held by the bar's slot until the host answers. */}
          <SkeletonShimmer
            label={
              showSkeleton
                ? (labels?.loadingLabel ?? DEFAULT_BUDGET_LOADING_LABEL)
                : undefined
            }
            className={mergeClasses(
              'flex min-h-10 items-center',
              placeholderClassName,
            )}
          >
            <Skeleton
              variant={SkeletonVariant.Text}
              width={SKELETON_BAR_WIDTHS[1]}
              height={SKELETON_BAR_HEIGHT}
              tone={SkeletonTone.Sunken}
              className={SKELETON_BAR_CLASS_NAME}
            />
          </SkeletonShimmer>
        </>
      )}
      {showContent && (
        <div className={contentClassName}>
          {budget.isReadOnly ? (
            <div className="flex min-w-0 flex-col gap-1">
              <Label id={labelId} label={fieldLabel} />
              <div
                role="group"
                aria-labelledby={labelId}
                className={mergeClasses(
                  'py-2',
                  classNames?.readOnlyValueClassName ?? 'dial-small-text',
                )}
              >
                <BudgetValueLabel
                  value={value ?? null}
                  options={budget.options}
                  defaultOption={defaultOption}
                  {...labelStyle}
                />
              </div>
            </div>
          ) : (
            <Select
              id={id}
              labelProps={{ label: fieldLabel, required: true }}
              options={options}
              value={selection.value}
              customSelectedValue={selection.customSelectedValue}
              onChange={(next) => onChange(toBudgetId(next as string))}
              disabled={disabled}
              invalid={Boolean(error)}
              error={error}
            />
          )}
        </div>
      )}
    </div>
  );
};
