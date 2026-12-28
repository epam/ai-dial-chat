import { buildCssVars, mergeClasses } from '@epam/ai-dial-chat-shared';
import type { FC } from 'react';
import { BUDGET_ASSIGNMENTS_CLASS } from '../../constants/public-class-names';
import type {
  BudgetCardListLabels,
  BudgetCardListProps,
  BudgetCardListTypography,
} from '../../models/budget-card-list-props';
import { BudgetCard } from './BudgetCard';
import styles from './BudgetCardList.module.scss';

const DEFAULT_LABELS: Required<BudgetCardListLabels> = {
  title: 'Budgets',
  listLabel: 'Budgets',
  perModelInfo: 'Limits per model',
  noSpend: 'No spend yet',
};

const DEFAULT_TYPOGRAPHY: Required<BudgetCardListTypography> = {
  headingClassName: 'dial-h3-text',
  titleClassName: 'dial-body-semi-text',
  subtitleClassName: 'dial-tiny-text',
  detailClassName: 'dial-small-text',
  amountClassName: 'dial-display3-text',
  captionClassName: 'dial-small-text',
};

/** Headed list of read-only budget cards: the DIAL Core spending budgets the user holds, with their month spend. */
export const BudgetCardList: FC<BudgetCardListProps> = ({
  items,
  labels: labelsProp,
  styles: stylesProp,
  className,
}) => {
  const labels = { ...DEFAULT_LABELS, ...labelsProp };
  const typography = { ...DEFAULT_TYPOGRAPHY, ...stylesProp?.typography };
  const colors = stylesProp?.colors;

  const cssVars = buildCssVars({
    '--sp-budget-bg': colors?.cardBackground,
    '--sp-budget-icon-bg': colors?.iconBackground,
    '--sp-budget-icon-fg': colors?.iconForeground,
    '--sp-budget-title': colors?.titleColor,
    '--sp-budget-detail': colors?.detailColor,
    '--sp-budget-amount': colors?.amountColor,
    '--sp-budget-track': colors?.progressTrack,
    '--sp-budget-progress-default': colors?.progressDefault,
    '--sp-budget-progress-warning': colors?.progressWarning,
    '--sp-budget-progress-error': colors?.progressError,
    '--sp-budget-percent-warning': colors?.percentWarning,
    '--sp-budget-percent-error': colors?.percentError,
  });

  return (
    <section
      className={mergeClasses('flex flex-col gap-4', className)}
      style={cssVars}
    >
      <h3
        className={mergeClasses(
          'm-0',
          typography.headingClassName,
          styles.heading,
        )}
      >
        {labels.title}
      </h3>
      <ul
        aria-label={labels.listLabel}
        className={mergeClasses(
          'm-0 flex list-none flex-col gap-4 p-0',
          BUDGET_ASSIGNMENTS_CLASS.list,
        )}
      >
        {items.map((item) => (
          <li key={item.id} className="min-w-0">
            <BudgetCard item={item} labels={labels} typography={typography} />
          </li>
        ))}
      </ul>
    </section>
  );
};
