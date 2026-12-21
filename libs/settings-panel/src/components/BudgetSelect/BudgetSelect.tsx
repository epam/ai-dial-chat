import { BudgetOptionIcon, BudgetOptionLabel } from '@epam/ai-dial-chat-shared';
import { ElementSize, Select, type SelectOption } from '@epam/ai-dial-ui-kit';
import { useMemo, type FC } from 'react';
import type { BudgetSelectProps } from '../../models/budget-select-props';
import styles from './BudgetSelect.module.scss';

const DEFAULT_OPTION_VALUE = '__default__';

/** A borderless selector of the user's budgets (its border shows on hover), with an optional leading Default option. */
export const BudgetSelect: FC<BudgetSelectProps> = ({
  ariaLabel,
  options,
  value,
  onChange,
  defaultOption,
  placeholder,
  labelColors,
  valueClassName,
  costObjectClassName,
  className,
}) => {
  const selectOptions = useMemo((): SelectOption[] => {
    const budgetOptions = options.map((option): SelectOption => ({
      value: option.id,
      label: `${option.title} ${option.costObject}`,
      labelNode: (
        <BudgetOptionLabel
          title={option.title}
          costObject={option.costObject}
          icon={BudgetOptionIcon.Tinted}
          iconTint={option.iconTint}
          colors={labelColors}
          titleClassName={valueClassName}
          costObjectClassName={costObjectClassName}
        />
      ),
    }));
    if (!defaultOption) return budgetOptions;
    const { budget, prefix, suffix, noneLabel } = defaultOption;
    const defaultEntry: SelectOption = budget
      ? {
          value: DEFAULT_OPTION_VALUE,
          label: `${prefix}${budget.title} ${budget.costObject}${suffix}`,
          labelNode: (
            <BudgetOptionLabel
              title={budget.title}
              costObject={budget.costObject}
              icon={BudgetOptionIcon.Neutral}
              prefix={prefix}
              suffix={suffix}
              colors={labelColors}
              titleClassName={valueClassName}
              costObjectClassName={costObjectClassName}
            />
          ),
        }
      : {
          value: DEFAULT_OPTION_VALUE,
          label: noneLabel,
          labelNode: (
            <BudgetOptionLabel
              title={noneLabel}
              icon={BudgetOptionIcon.Neutral}
              colors={labelColors}
              titleClassName={valueClassName}
            />
          ),
        };
    return [defaultEntry, ...budgetOptions];
  }, [
    options,
    defaultOption,
    labelColors,
    valueClassName,
    costObjectClassName,
  ]);

  const selected = value ?? (defaultOption ? DEFAULT_OPTION_VALUE : undefined);
  const isUnheld =
    value != null && !options.some((option) => option.id === value);

  return (
    <Select
      ariaLabel={ariaLabel}
      size={ElementSize.Standard}
      options={selectOptions}
      value={selected}
      customSelectedValue={isUnheld ? value : undefined}
      placeholder={placeholder}
      onChange={(next) =>
        onChange(next === DEFAULT_OPTION_VALUE ? null : (next as string))
      }
      className={className ?? 'w-auto min-w-0'}
      fieldClassName={styles.selector}
    />
  );
};
