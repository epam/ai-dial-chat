import {
  BudgetOptionIcon,
  BudgetOptionLabel,
  mergeClasses,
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
  type SelectOption,
} from '@epam/ai-dial-ui-kit';
import { useId, useMemo, type FC } from 'react';
import { DEFAULT_BUDGET_LOADING_LABEL } from '../../constants/loading-labels';
import {
  BUDGET_DEFAULT_OPTION_VALUE,
  DEFAULT_BUDGET_LABEL,
  DEFAULT_BUDGET_OPTION_NONE,
  DEFAULT_BUDGET_OPTION_PREFIX,
  DEFAULT_BUDGET_OPTION_SUFFIX,
} from '../../constants/scheduled-task-budget';
import type {
  ScheduledTaskBudgetOption,
  ScheduledTaskCreateFormBudget,
} from '../../models/scheduled-task-budget-props';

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

const toPlainLabel = ({ title, costObject }: ScheduledTaskBudgetOption) =>
  `${title} ${costObject}`;

/** The form's Budget field: a selector whose first option is Default, a read-only value for one budget, or a placeholder bar while the host loads. */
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

  const options = useMemo((): SelectOption[] => {
    const prefix = labels?.defaultOptionPrefix ?? DEFAULT_BUDGET_OPTION_PREFIX;
    const suffix = labels?.defaultOptionSuffix ?? DEFAULT_BUDGET_OPTION_SUFFIX;
    const none = labels?.defaultOptionNone ?? DEFAULT_BUDGET_OPTION_NONE;
    const { defaultBudget } = budget;
    const defaultOption: SelectOption = defaultBudget
      ? {
          value: BUDGET_DEFAULT_OPTION_VALUE,
          label: `${prefix}${toPlainLabel(defaultBudget)}${suffix}`,
          labelNode: (
            <BudgetOptionLabel
              title={defaultBudget.title}
              costObject={defaultBudget.costObject}
              icon={BudgetOptionIcon.Neutral}
              prefix={prefix}
              suffix={suffix}
              colors={colors}
              titleClassName={classNames?.titleClassName}
              costObjectClassName={classNames?.costObjectClassName}
            />
          ),
        }
      : {
          value: BUDGET_DEFAULT_OPTION_VALUE,
          label: none,
          labelNode: (
            <BudgetOptionLabel
              title={none}
              icon={BudgetOptionIcon.Neutral}
              colors={colors}
              titleClassName={classNames?.titleClassName}
            />
          ),
        };
    return [
      defaultOption,
      ...budget.options.map((option): SelectOption => ({
        value: option.id,
        label: toPlainLabel(option),
        labelNode: (
          <BudgetOptionLabel
            title={option.title}
            costObject={option.costObject}
            icon={BudgetOptionIcon.Tinted}
            iconTint={option.iconTint}
            colors={colors}
            titleClassName={classNames?.titleClassName}
            costObjectClassName={classNames?.costObjectClassName}
          />
        ),
      })),
    ];
  }, [budget, labels, colors, classNames]);

  if (budget.isReadOnly) {
    const { readOnlyDisplay } = budget;
    return (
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
          {readOnlyDisplay && (
            <BudgetOptionLabel
              title={readOnlyDisplay.title}
              costObject={readOnlyDisplay.costObject}
              icon={BudgetOptionIcon.Tinted}
              iconTint={readOnlyDisplay.iconTint}
              colors={colors}
              titleClassName={classNames?.titleClassName}
              costObjectClassName={classNames?.costObjectClassName}
            />
          )}
        </div>
      </div>
    );
  }

  const selectedValue = value ?? BUDGET_DEFAULT_OPTION_VALUE;
  const isUnheld = !options.some((option) => option.value === selectedValue);

  return (
    <div className="flex min-w-0 flex-col gap-1">
      {showPlaceholder && (
        <>
          <Label id={labelId} label={fieldLabel} required />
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
          <Select
            id={id}
            labelProps={{ label: fieldLabel, required: true }}
            options={options}
            value={selectedValue}
            customSelectedValue={isUnheld ? selectedValue : undefined}
            onChange={(next) =>
              onChange(
                next === BUDGET_DEFAULT_OPTION_VALUE ? null : (next as string),
              )
            }
            disabled={disabled}
            invalid={Boolean(error)}
            error={error}
          />
        </div>
      )}
    </div>
  );
};
