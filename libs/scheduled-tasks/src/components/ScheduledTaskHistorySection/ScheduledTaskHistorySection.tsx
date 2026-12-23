import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  GhostButton,
  LiveRegion,
  LiveRegionElement,
  LiveRegionPoliteness,
} from '@epam/ai-dial-ui-kit';
import { type CSSProperties, type FC } from 'react';
import type { ScheduledTaskHistorySectionProps } from '../../models/scheduled-task-history-section-props';
import { ScheduledTaskHistorySectionVariant } from '../../types/scheduled-task-history-section-variant';
import { ScheduledTaskRunHistoryList } from '../ScheduledTaskRunHistoryList/ScheduledTaskRunHistoryList';
import styles from './ScheduledTaskHistorySection.module.scss';

/*
 * Reads the `--stdv-*` vars the parent ScheduledTaskDetailView sets on its
 * root, so the card background and text color stay overridable through the
 * view's `styles.colors` without this section taking matching color props
 * (the status-icon/dot colors it does take are forwarded to the run list).
 */
/** History run list with its "Show more" footer, rendered as the desktop self-scrolling card or as standard mobile/tablet page flow. */
export const ScheduledTaskHistorySection: FC<
  ScheduledTaskHistorySectionProps
> = ({
  variant,
  labels,
  nextRunLabel,
  items,
  isLoading = false,
  isLoadingMore = false,
  skeletonCount = 6,
  error,
  onRetry,
  loadMoreError,
  onRetryLoadMore,
  hasMore = false,
  onLoadMore,
  onRunClick,
  runTimestampClassName = 'dial-small-text',
  runTimestampUnreadClassName = 'dial-small-semi-text',
  errorDetailsClassName = 'dial-tiny-text',
  sectionTitleClassName = 'dial-body-semi-text',
  colors,
  styles: historyStyles,
}) => {
  const isCard = variant === ScheduledTaskHistorySectionVariant.Card;

  /*
   * The card variant pins the footer to the bottom of its own scroll
   * container with the card background; the flow variant renders it inline
   * after the loaded rows, in normal page flow.
   */
  const footerClassName = isCard
    ? mergeClasses(
        'sticky bottom-0 z-10 rounded-b-xl px-6 pb-5 pt-2',
        styles.historyCard,
      )
    : 'pt-2';
  const loadMoreErrorText =
    labels.historyLoadMoreErrorLabel ?? labels.historyErrorLabel;
  const renderFooter = () => {
    if (loadMoreError) {
      return (
        <li className={footerClassName}>
          <p>{loadMoreErrorText}</p>
          {onRetryLoadMore && (
            <GhostButton
              label={labels.historyRetryLabel}
              onClick={onRetryLoadMore}
              disabled={isLoadingMore}
            />
          )}
        </li>
      );
    }
    return onLoadMore && hasMore && labels.historyShowMoreLabel ? (
      <li className={footerClassName}>
        <GhostButton
          label={labels.historyShowMoreLabel}
          onClick={onLoadMore}
          disabled={isLoadingMore}
        />
      </li>
    ) : undefined;
  };
  const footer = renderFooter();

  const nextRun = nextRunLabel ? (
    <p className={mergeClasses(runTimestampClassName, styles.subtitleText)}>
      {nextRunLabel}
    </p>
  ) : undefined;

  /* The failed page is reported in the list footer, which mounts with the error; this region is mounted first so the failure is announced. */
  const loadMoreErrorAnnouncement = (
    <LiveRegion
      politeness={LiveRegionPoliteness.Assertive}
      visuallyHidden
      as={LiveRegionElement.Span}
    >
      {loadMoreError ? loadMoreErrorText : ''}
    </LiveRegion>
  );

  const loadingMoreAnnouncement = labels.historyLoadingMoreLabel ? (
    <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
      {isLoadingMore ? labels.historyLoadingMoreLabel : ''}
    </LiveRegion>
  ) : undefined;

  const runList = (
    <ScheduledTaskRunHistoryList
      items={items}
      isLoading={isLoading}
      isLoadingMore={isLoadingMore}
      skeletonCount={skeletonCount}
      error={error}
      onRetry={onRetry}
      onRunClick={onRunClick}
      labels={{
        historyTitle: labels.historyTitle,
        emptyLabel: labels.historyEmptyLabel,
        loadingLabel: labels.historyLoadingLabel,
        emptyDescription: labels.historyEmptyDescription,
        errorLabel: labels.historyErrorLabel,
        retryLabel: labels.historyRetryLabel,
        runStatusLabels: labels.runStatusLabels,
        unreadIndicatorLabel: labels.unreadIndicatorLabel,
        openConversationLabel: labels.openConversationLabel,
      }}
      footer={footer}
      styles={{
        typography: {
          runTimestampClassName,
          runTimestampUnreadClassName,
          errorDetailsClassName,
        },
        colors: historyStyles?.colors ?? colors,
        rowMinHeight: historyStyles?.rowMinHeight,
        rowHoverBackground: historyStyles?.rowHoverBackground,
        rowFocusBackground: historyStyles?.rowFocusBackground,
        rowFocusOutline: historyStyles?.rowFocusOutline,
        rowExpandedBackground: historyStyles?.rowExpandedBackground,
      }}
    />
  );

  if (isCard) {
    return (
      <div
        className={mergeClasses(
          'flex max-h-(--st-history-max-height,70vh) w-full max-w-full flex-col overflow-y-auto rounded-xl shadow-md',
          styles.historyCard,
          styles.cardLayout,
        )}
        style={
          {
            '--st-history-max-height': historyStyles?.maxHeight,
          } as CSSProperties
        }
      >
        <div
          className={mergeClasses(
            'sticky top-0 z-10 flex flex-col gap-4 rounded-t-xl px-6 pt-5 pb-2',
            styles.historyCard,
          )}
        >
          <h2 className={sectionTitleClassName}>{labels.historyTitle}</h2>
          {nextRun}
          {loadingMoreAnnouncement}
          {loadMoreErrorAnnouncement}
        </div>
        {/*
         * Rows bleed 12px (their pill padding) into the card's 24px padding,
         * so each status icon lines up with the "History" heading and the
         * time starts 44px from the card edge (24 + 16px icon + 4px gap).
         */}
        <div
          className="flex flex-1 flex-col gap-4 px-6 pb-2"
          style={{ '--strhl-row-bleed': '12px' } as CSSProperties}
        >
          {runList}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {nextRun}
      {loadingMoreAnnouncement}
      {loadMoreErrorAnnouncement}
      {runList}
    </div>
  );
};
