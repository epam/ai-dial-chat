import { buildCssVars, mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  Badge,
  ElementSize,
  EllipsisTooltip,
  ErrorText,
  FolderName,
  LinkButton,
  LiveRegion,
  LiveRegionPoliteness,
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_SHORT_BAR_WIDTH,
  Skeleton,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import { useId, type FC, type ReactNode } from 'react';
import {
  VersionHistoryStatus,
  type VersionHistoryLabels,
  type VersionHistoryRow,
  type VersionHistorySectionProps,
} from '../../models/version-history';
import styles from './VersionHistorySection.module.scss';

const DEFAULT_LABELS = {
  heading: 'Versions history',
  inReviewLabel: 'In review',
  publishedLabel: 'Published',
  unknownLabel: 'Status unavailable',
  loadingLabel: 'Loading publication statuses…',
  emptyLabel: 'No saved versions yet.',
  errorLabel: 'Could not load publication statuses.',
  retryLabel: 'Retry',
} satisfies Required<VersionHistoryLabels>;

const getStatusLabel = (
  row: VersionHistoryRow,
  labels: Required<VersionHistoryLabels>,
): string | undefined => {
  switch (row.status) {
    case VersionHistoryStatus.InReview:
      return labels.inReviewLabel;
    case VersionHistoryStatus.Unknown:
      return labels.unknownLabel;
    case VersionHistoryStatus.Published:
      return labels.publishedLabel;
    default:
      return undefined;
  }
};

interface LoadingListShellProps {
  isLoading: boolean;
  isActive: boolean;
  children: ReactNode;
}

/* The one shimmer of the section, mounted only while the statuses load; a settled list is bare. */
const LoadingListShell: FC<LoadingListShellProps> = ({
  isLoading,
  isActive,
  children,
}) =>
  isLoading ? (
    <SkeletonShimmer active={isActive}>{children}</SkeletonShimmer>
  ) : (
    <>{children}</>
  );

/** Read-only list of the saved versions of a resource with their publication status, shown at the bottom of the Save and Publish panels. */
export const VersionHistorySection: FC<VersionHistorySectionProps> = ({
  rows,
  isLoading = false,
  hasError = false,
  onRetry,
  labels = {},
  headingClassName = 'dial-body-semi-text',
  versionClassName = 'dial-small-semi-text',
  dateClassName = 'dial-small-text',
  metaClassName = 'dial-tiny-text',
  styles: stylesProp = {},
}) => {
  const headingId = useId();
  /*
   * One timing for the whole section: every status slot shows a placeholder
   * bar, one shimmer wave crosses the whole list while it loads, and the
   * section announces the load once. The rows themselves are not loading, only
   * their statuses, so their text stays drawn under the shimmer.
   */
  const {
    showSkeleton,
    showPlaceholder,
    placeholderClassName,
    showContent,
    contentClassName,
  } = useSkeletonTiming(isLoading && !hasError);
  const isErrorShown = hasError && showContent;
  const text = { ...DEFAULT_LABELS, ...labels };
  const { colors } = stylesProp;
  const cssVars = {
    ...buildCssVars({
      '--pp-vh-heading-text': colors?.headingText,
      '--pp-vh-version-text': colors?.versionText,
      '--pp-vh-date-text': colors?.dateText,
      '--pp-vh-meta-text': colors?.metaText,
      '--pp-vh-row-border': colors?.rowBorder,
    }),
    ...stylesProp.cssVars,
  };

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-2"
      style={cssVars}
    >
      <h2
        id={headingId}
        className={mergeClasses(headingClassName, styles.heading)}
      >
        {text.heading}
      </h2>

      <LiveRegion visuallyHidden politeness={LiveRegionPoliteness.Polite}>
        {showSkeleton ? text.loadingLabel : ''}
      </LiveRegion>
      <LiveRegion politeness={LiveRegionPoliteness.Assertive}>
        {isErrorShown && (
          <div
            className={mergeClasses(
              'flex flex-wrap items-center gap-2',
              contentClassName,
            )}
          >
            <ErrorText text={text.errorLabel} />
            {onRetry && (
              <LinkButton
                label={text.retryLabel}
                size={ElementSize.Small}
                onClick={onRetry}
              />
            )}
          </div>
        )}
      </LiveRegion>

      {rows.length === 0 ? (
        <p className={mergeClasses(metaClassName, styles.meta)}>
          {text.emptyLabel}
        </p>
      ) : (
        <LoadingListShell isLoading={showPlaceholder} isActive={showSkeleton}>
          <ul>
            {rows.map((row) => {
              const statusLabel = getStatusLabel(row, text);
              return (
                <li
                  key={row.id}
                  className={mergeClasses(
                    'flex flex-col gap-1 py-2',
                    styles.row,
                  )}
                >
                  <div className="flex min-h-6 min-w-0 items-center gap-2">
                    <EllipsisTooltip
                      text={row.version}
                      className={mergeClasses(
                        'flex-initial!',
                        versionClassName,
                        styles.version,
                      )}
                    />
                    {/* The status slot holds the placeholder and the badge; padding-free, so the leaving placeholder lies over the badge. */}
                    <div className="relative flex shrink-0 items-center">
                      {showPlaceholder && (
                        <Skeleton
                          variant={SkeletonVariant.Text}
                          tone={SkeletonTone.Sunken}
                          width={SKELETON_SHORT_BAR_WIDTH}
                          height={SKELETON_BAR_HEIGHT}
                          className={mergeClasses(
                            SKELETON_BAR_CLASS_NAME,
                            placeholderClassName,
                          )}
                          aria-hidden
                        />
                      )}
                      {showContent && statusLabel && (
                        <div className={contentClassName}>
                          <Badge label={statusLabel} />
                        </div>
                      )}
                    </div>
                    {row.modifiedAt && (
                      <span
                        className={mergeClasses(
                          'ms-auto shrink-0',
                          dateClassName,
                          styles.date,
                        )}
                      >
                        {row.modifiedAt}
                      </span>
                    )}
                  </div>
                  {(row.folder || row.author) && (
                    <div className="flex min-w-0 items-center justify-between gap-2">
                      {row.folder && (
                        <FolderName
                          name={row.folder}
                          nameClassName={mergeClasses(
                            metaClassName,
                            styles.meta,
                          )}
                        />
                      )}
                      {row.author && (
                        <span
                          className={mergeClasses(
                            'ms-auto shrink-0',
                            metaClassName,
                            styles.meta,
                          )}
                        >
                          {row.author}
                        </span>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </LoadingListShell>
      )}
    </section>
  );
};
