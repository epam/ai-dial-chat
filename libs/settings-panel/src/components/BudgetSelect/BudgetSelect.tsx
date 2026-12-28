import {
  buildBudgetSelectOptions,
  getBudgetSelectValue,
  toBudgetId,
} from '@epam/ai-dial-chat-shared';
import { ElementSize, Select } from '@epam/ai-dial-ui-kit';
import { useMemo, type FC } from 'react';
import type { BudgetSelectProps } from '../../models/budget-select-props';
import styles from './BudgetSelect.module.scss';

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
  const selectOptions = useMemo(
    () =>
      buildBudgetSelectOptions({
        options,
        defaultOption,
        colors: labelColors,
        titleClassName: valueClassName,
        costObjectClassName,
      }),
    [options, defaultOption, labelColors, valueClassName, costObjectClassName],
  );

  const selection = getBudgetSelectValue(
    value,
    options,
    Boolean(defaultOption),
  );

  return (
    <Select
      ariaLabel={ariaLabel}
      size={ElementSize.Standard}
      options={selectOptions}
      value={selection.value}
      customSelectedValue={selection.customSelectedValue}
      placeholder={placeholder}
      onChange={(next) => onChange(toBudgetId(next as string))}
      className={className ?? 'w-auto min-w-0'}
      fieldClassName={styles.selector}
      listClassName={styles.list}
    />
  );
};
