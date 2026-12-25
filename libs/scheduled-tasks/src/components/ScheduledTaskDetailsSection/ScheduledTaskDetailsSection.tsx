import { BudgetOptionLabel, mergeClasses } from '@epam/ai-dial-chat-shared';
import { useSkeletonTiming } from '@epam/ai-dial-ui-kit';
import { type FC } from 'react';
import { DEFAULT_MODEL_LOADING_LABEL } from '../../constants/loading-labels';
import { DEFAULT_BUDGET_LABEL } from '../../constants/scheduled-task-budget';
import type { ScheduledTaskDetailsSectionProps } from '../../models/scheduled-task-details-section-props';
import { ScheduledTaskFieldValueSkeleton } from '../ScheduledTaskDetailSkeleton/ScheduledTaskFieldValueSkeleton';
import styles from './ScheduledTaskDetailsSection.module.scss';

/*
 * Reads the `--stdv-subtitle-text` var the parent ScheduledTaskDetailView sets
 * on its root, so the field-label color stays overridable through the view's
 * `styles.colors.subtitleText` without the section taking a color prop.
 */
/** Read-only Details field list (description, model/agent, recurrence, activity window); the rendering context owns the section title. */
export const ScheduledTaskDetailsSection: FC<
  ScheduledTaskDetailsSectionProps
> = ({
  labels,
  description,
  modelLabel,
  renderModelName,
  isModelLoading = false,
  loadingLabel = DEFAULT_MODEL_LOADING_LABEL,
  repeatsLabel,
  activeWindowLabel,
  completedLabel,
  budget,
  budgetColors,
  fieldLabelClassName = 'dial-tiny-text',
  fieldValueClassName = 'dial-small-text',
}) => {
  /* Without a name to show there is nothing to fade over, so the placeholder goes at once. */
  const {
    showPlaceholder: showModelPlaceholder,
    showSkeleton: showModelSkeleton,
    placeholderClassName: modelPlaceholderClassName,
    showContent: showModelContent,
    contentClassName: modelContentClassName,
  } = useSkeletonTiming(isModelLoading, { crossfade: Boolean(modelLabel) });
  /*
   * Trimmed so pre-wrap keeps only the author's inner line breaks: blank
   * lines around the raw textarea value would otherwise render as empty rows
   * under the label, and a whitespace-only value would render an empty field.
   */
  const trimmedDescription = description?.trim();

  return (
    <>
      {/*
       * Every field group carries min-w-0: a flex child's automatic minimum
       * width is its content's min-content width, so without it a long
       * unbreakable description value stretches the column past the viewport
       * instead of letting the value wrap inside it.
       */}
      {trimmedDescription && (
        <div className="flex min-w-0 flex-col gap-1">
          <span
            className={mergeClasses(fieldLabelClassName, styles.subtitleText)}
          >
            {labels.descriptionLabel}
          </span>
          {/* The description is free-form textarea text: pre-wrap keeps the
           * author's line breaks, and overflow-wrap:anywhere breaks long
           * unbroken tokens (URLs and the like) only when a token cannot fit
           * a line by itself — ordinary words still wrap whole, unlike
           * break-all, which chops every word at the column edge. It renders
           * at the same 14px/20px field step as every other value in the
           * section, with its own ink (the theme's primary text — #161b2d
           * when no token is defined — overridable via the view's
           * `styles.colors.descriptionText`). */}
          <p
            className={mergeClasses(
              fieldValueClassName,
              'wrap-anywhere whitespace-pre-wrap',
              styles.description,
            )}
          >
            {trimmedDescription}
          </p>
        </div>
      )}

      {completedLabel && (
        <div className="flex min-w-0 flex-col gap-1">
          <span
            className={mergeClasses(fieldLabelClassName, styles.subtitleText)}
          >
            {labels.completedFieldLabel}
          </span>
          <p className={fieldValueClassName}>{completedLabel}</p>
        </div>
      )}

      {(showModelPlaceholder || modelLabel) && (
        <div className="flex min-w-0 flex-col gap-1">
          <span
            className={mergeClasses(fieldLabelClassName, styles.subtitleText)}
          >
            {labels.modelLabel}
          </span>
          {/* The value slot holds the placeholder and the name, so the leaving placeholder fades out over it. */}
          <div className="relative min-w-0">
            {showModelPlaceholder && (
              <ScheduledTaskFieldValueSkeleton
                label={showModelSkeleton ? loadingLabel : undefined}
                className={modelPlaceholderClassName}
              />
            )}
            {showModelContent && modelLabel && (
              <p
                className={mergeClasses(
                  fieldValueClassName,
                  modelContentClassName,
                )}
              >
                {renderModelName ? renderModelName(modelLabel) : modelLabel}
              </p>
            )}
          </div>
        </div>
      )}

      {repeatsLabel && (
        <div className="flex min-w-0 flex-col gap-1">
          <span
            className={mergeClasses(fieldLabelClassName, styles.subtitleText)}
          >
            {labels.repeatsLabel}
          </span>
          <p className={fieldValueClassName}>{repeatsLabel}</p>
        </div>
      )}

      {budget && (
        <div className="flex min-w-0 flex-col gap-1">
          <span
            className={mergeClasses(fieldLabelClassName, styles.subtitleText)}
          >
            {labels.budgetLabel ?? DEFAULT_BUDGET_LABEL}
          </span>
          <p className={fieldValueClassName}>
            <BudgetOptionLabel
              title={budget.title}
              costObject={budget.costObject}
              icon={budget.icon}
              iconTint={budget.iconTint}
              prefix={budget.prefix}
              suffix={budget.suffix}
              colors={budgetColors}
            />
          </p>
        </div>
      )}

      {activeWindowLabel && (
        <div className="flex min-w-0 flex-col gap-1">
          <span
            className={mergeClasses(fieldLabelClassName, styles.subtitleText)}
          >
            {labels.activeWindowLabel}
          </span>
          <p className={fieldValueClassName}>{activeWindowLabel}</p>
        </div>
      )}
    </>
  );
};
