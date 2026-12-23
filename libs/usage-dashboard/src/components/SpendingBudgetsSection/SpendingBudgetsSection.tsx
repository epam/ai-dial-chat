import { buildCssVars, mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  Notification,
  NotificationType,
  NotificationVariant,
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_BAR_WIDTHS,
  Skeleton,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import { FC, useId } from 'react';
import {
  DEFAULT_BUDGETS_LOADING_LABEL,
  SKELETON_CARD_COUNT,
} from '../../constants/loading-labels';
import { USAGE_DASHBOARD_CLASS } from '../../constants/public-class-names';
import {
  SpendingBudgetData,
  SpendingBudgetsSectionProps,
} from '../../models/spending-budgets-props';
import { UsageLimitCardGroup } from '../UsageLimitCardGroup/UsageLimitCardGroup';
import {
  UsageLimitCardSkeleton,
  UsageSkeletonLine,
} from '../UsageLimitCardSkeleton/UsageLimitCardSkeleton';
import styles from './SpendingBudgetsSection.module.scss';

interface BudgetGroupProps {
  budget: SpendingBudgetData;
  titleClassName: string;
  coverageClassName: string;
  cardLabels: SpendingBudgetsSectionProps['cardLabels'];
  cardStyles: NonNullable<SpendingBudgetsSectionProps['styles']>['cards'];
}

const BudgetGroup: FC<BudgetGroupProps> = ({
  budget,
  titleClassName,
  coverageClassName,
  cardLabels,
  cardStyles,
}) => {
  const titleId = useId();

  return (
    <div
      role="group"
      aria-labelledby={titleId}
      className={mergeClasses(
        'flex flex-col gap-3',
        USAGE_DASHBOARD_CLASS.budget,
      )}
    >
      <div className="flex flex-col gap-0.5">
        <h3
          id={titleId}
          className={mergeClasses('m-0', titleClassName, styles.title)}
        >
          {budget.title}
        </h3>
        {budget.coverageLabel != null && (
          <p
            className={mergeClasses('m-0', coverageClassName, styles.coverage)}
          >
            {budget.coverageLabel}
          </p>
        )}
      </div>
      <UsageLimitCardGroup
        cards={budget.cards}
        labels={cardLabels}
        styles={cardStyles}
      />
    </div>
  );
};

/** Lists spending budgets, each with its title, model coverage and period cards, under one heading. */
export const SpendingBudgetsSection: FC<SpendingBudgetsSectionProps> = ({
  budgets,
  labels,
  cardLabels,
  styles: stylesProp,
  isLoading = false,
}) => {
  const headingId = useId();
  /*
   * Without an empty-state label the section disappears for an empty list, so
   * whether it exists is unknown until the budgets load.
   */
  const isSectionCertain = labels.emptyStateLabel != null;
  const {
    showPlaceholder,
    showSkeleton,
    placeholderClassName,
    showContent,
    contentClassName,
  } = useSkeletonTiming(isLoading, {
    /* With the section gone once loaded there is nothing to fade over, so the skeleton goes at once. */
    crossfade: budgets.length > 0 || isSectionCertain,
  });
  const { colors, typography, cards: cardStyles } = stylesProp ?? {};
  const {
    headingClassName = 'dial-h3-text',
    descriptionClassName = 'dial-small-text',
    titleClassName = 'dial-body-semi-text',
    coverageClassName = 'dial-small-text',
  } = typography ?? {};

  /*
   * Until then the heading, description and notice would announce budgets the
   * user may not have, so they keep their space but are neither drawn nor
   * exposed to assistive technology, and fade in with the budgets; nothing
   * below them moves when they appear.
   */
  const isIntroHeld = !isSectionCertain && !showContent;

  if (showContent && budgets.length === 0 && !isSectionCertain) {
    return null;
  }

  const cssVars = buildCssVars({
    '--uld-budgets-heading': colors?.headingColor,
    '--uld-budgets-description': colors?.descriptionColor,
    '--uld-budgets-title': colors?.titleColor,
    '--uld-budgets-coverage': colors?.coverageColor,
  });

  return (
    <section
      aria-labelledby={isIntroHeld ? undefined : headingId}
      className={mergeClasses(
        'flex flex-col gap-4',
        USAGE_DASHBOARD_CLASS.budgets,
      )}
      style={cssVars}
    >
      <div
        aria-hidden={isIntroHeld || undefined}
        className={mergeClasses(
          'flex flex-col gap-4',
          isIntroHeld ? 'invisible' : !isSectionCertain && contentClassName,
        )}
      >
        <div className="flex flex-col gap-0.5">
          <h2
            id={headingId}
            className={mergeClasses('m-0', headingClassName, styles.heading)}
          >
            {labels.headingLabel}
          </h2>
          {labels.descriptionLabel != null && (
            <p
              className={mergeClasses(
                'm-0',
                descriptionClassName,
                styles.description,
              )}
            >
              {labels.descriptionLabel}
            </p>
          )}
        </div>
        {labels.noticeLabel != null && (
          <Notification
            variant={NotificationVariant.Info}
            type={NotificationType.SectionMessage}
            message={labels.noticeLabel}
            role="note"
          />
        )}
      </div>
      {/* One slot for the skeleton and the budgets, so the leaving skeleton
          fades out over them; it is `relative` and has no padding of its own. */}
      <div className="relative">
        {showPlaceholder && (
          /*
           * One placeholder budget, laid out like `BudgetGroup`. The equal
           * negative margin and padding leave room for the cards' shadow inside
           * the clipping shimmer without changing the layout.
           */
          <SkeletonShimmer
            label={
              showSkeleton
                ? (labels.loadingLabel ?? DEFAULT_BUDGETS_LOADING_LABEL)
                : undefined
            }
            className={mergeClasses(
              '-m-3 flex flex-col gap-3 p-3',
              placeholderClassName,
            )}
          >
            {/* The title is the longer, darker bar and the coverage line under
                it the shorter, lighter one. */}
            <div className="flex flex-col gap-0.5">
              <UsageSkeletonLine className={titleClassName}>
                <Skeleton
                  variant={SkeletonVariant.Text}
                  width={SKELETON_BAR_WIDTHS[1]}
                  height={SKELETON_BAR_HEIGHT}
                  tone={SkeletonTone.Sunken}
                  className={SKELETON_BAR_CLASS_NAME}
                />
              </UsageSkeletonLine>
              <UsageSkeletonLine className={coverageClassName}>
                <Skeleton
                  variant={SkeletonVariant.Text}
                  width={SKELETON_BAR_WIDTHS[0]}
                  height={SKELETON_BAR_HEIGHT}
                  tone={SkeletonTone.Base}
                  className={SKELETON_BAR_CLASS_NAME}
                />
              </UsageSkeletonLine>
            </div>
            <UsageLimitCardSkeleton
              count={SKELETON_CARD_COUNT}
              styles={cardStyles}
            />
          </SkeletonShimmer>
        )}
        {showContent && (
          <div
            className={mergeClasses('flex flex-col gap-4', contentClassName)}
          >
            {budgets.length === 0 ? (
              <p
                className={mergeClasses(
                  'm-0',
                  descriptionClassName,
                  styles.description,
                )}
              >
                {labels.emptyStateLabel}
              </p>
            ) : (
              budgets.map((budget) => (
                <BudgetGroup
                  key={budget.id}
                  budget={budget}
                  titleClassName={titleClassName}
                  coverageClassName={coverageClassName}
                  cardLabels={cardLabels}
                  cardStyles={cardStyles}
                />
              ))
            )}
          </div>
        )}
      </div>
    </section>
  );
};
