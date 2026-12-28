import { AttachmentCard } from '@epam/ai-dial-attachment-input';
import {
  buildCssVars,
  type DisplayAttachment,
  getAttachmentTypeFromMime,
  mergeClasses,
  PanelEmptyState,
  RequestStatus,
} from '@epam/ai-dial-chat-shared';
import {
  GhostButton,
  LinkButton,
  LiveRegion,
  Skeleton,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import {
  type FC,
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  ProjectOutputItem,
  ProjectOutputsProps,
} from '../../models/project-outputs-props';
import styles from './ProjectOutputs.module.scss';

const DEFAULT_PREVIEW_LIMIT = 6;

const toDisplayAttachment = (item: ProjectOutputItem): DisplayAttachment => ({
  id: item.id ?? item.name,
  name: item.name,
  contentType: item.contentType,
  type: getAttachmentTypeFromMime(item.contentType),
  status: RequestStatus.Idle,
});

const ProjectOutputsComponent: FC<ProjectOutputsProps> = ({
  items,
  onOpenOutput,
  onDownloadOutput,
  selectedOutputName,
  isLoading = false,
  isEmptyStateShown = false,
  hasError = false,
  onRetry,
  previewLimit = DEFAULT_PREVIEW_LIMIT,
  labels,
  styles: outputStyles,
}) => {
  const headingId = useId();
  const listId = useId();
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const retryButtonRef = useRef<HTMLButtonElement | null>(null);
  /* Set when Retry is activated, so focus can follow the button it removes. */
  const isRetryingRef = useRef(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const { colors, typography, listClassName } = outputStyles ?? {};
  const titleClassName = typography?.titleClassName ?? 'dial-body-semi-text';
  const helperClassName = typography?.helperClassName ?? 'dial-tiny-text';
  const title = labels?.title ?? 'Outputs';
  const errorLabel = labels?.errorLabel ?? 'Could not load outputs';
  const loadingLabel = labels?.loadingLabel ?? 'Loading outputs';
  const emptyTitle = labels?.emptyTitle ?? 'No outputs yet';
  const emptyDescription =
    labels?.emptyDescription ??
    "Outputs from this project's chats will appear here.";
  const {
    showPlaceholder,
    showSkeleton,
    showContent,
    placeholderClassName,
    contentClassName,
  } = useSkeletonTiming(isLoading, { crossfade: true });
  const cssVars = useMemo(
    () =>
      buildCssVars({
        '--po-heading-text': colors?.headingText,
        '--po-secondary-text': colors?.secondaryText,
      }),
    [colors?.headingText, colors?.secondaryText],
  );
  const handleToggleExpanded = useCallback(
    () => setIsExpanded((value) => !value),
    [],
  );
  const handleRetry = useCallback(() => {
    isRetryingRef.current = true;
    headingRef.current?.focus();
    onRetry?.();
  }, [onRetry]);

  /* The heading holds focus while Retry is absent; a failure returns it to the replacement button. */
  useEffect(() => {
    if (!showContent || !isRetryingRef.current) return;
    isRetryingRef.current = false;
    if (document.activeElement !== headingRef.current) return;
    if (hasError) retryButtonRef.current?.focus();
    else headingRef.current?.focus();
  }, [hasError, showContent]);

  const isEmpty =
    isEmptyStateShown && showContent && !hasError && items.length === 0;
  const isVisible = hasError || items.length > 0 || showPlaceholder || isEmpty;
  const hasMore = items.length > previewLimit;
  const visibleItems =
    isExpanded || !hasMore ? items : items.slice(0, previewLimit);
  const openOutputLabel =
    labels?.openOutputLabel ?? ((name: string) => `Preview ${name}`);
  const downloadOutputLabel =
    labels?.downloadOutputLabel ?? ((name: string) => `Download ${name}`);
  const seeAllLabel =
    labels?.seeAllLabel?.(items.length) ?? `See all (${items.length})`;
  const showLessLabel = labels?.showLessLabel ?? 'Show less';

  const renderBody = () => {
    if (hasError) {
      return (
        <>
          <p
            aria-hidden
            className={mergeClasses('m-0', styles.secondary, helperClassName)}
          >
            {errorLabel}
          </p>
          {onRetry && (
            <GhostButton
              ref={retryButtonRef}
              className="self-start"
              label={labels?.retryLabel ?? 'Retry'}
              onClick={handleRetry}
            />
          )}
        </>
      );
    }

    if (isEmpty) {
      return (
        <div aria-hidden>
          <PanelEmptyState label={emptyTitle} description={emptyDescription} />
        </div>
      );
    }

    return (
      <ul
        id={listId}
        className={mergeClasses(
          'm-0 flex min-w-0 list-none gap-2 p-0',
          isExpanded ? 'flex-wrap' : 'flex-nowrap overflow-x-auto',
          listClassName,
        )}
      >
        {visibleItems.map((item) => (
          <li key={item.id ?? item.name} className="shrink-0">
            <AttachmentCard
              attachment={toDisplayAttachment(item)}
              onClick={onOpenOutput}
              onDownload={onDownloadOutput}
              isSelected={(item.id ?? item.name) === selectedOutputName}
              labels={{
                clickLabel: openOutputLabel(item.name, item.id),
                downloadLabel: downloadOutputLabel(item.name, item.id),
              }}
            />
          </li>
        ))}
      </ul>
    );
  };

  const renderStatus = () => {
    if (!showContent) return '';
    if (hasError) return errorLabel;
    if (isEmpty) return `${emptyTitle} ${emptyDescription}`;
    return '';
  };

  return (
    <div className="contents" style={cssVars}>
      {isVisible && (
        <section
          aria-labelledby={headingId}
          className="flex min-w-0 flex-col gap-2 pt-3"
        >
          <div className="flex min-w-0 items-center justify-between gap-2">
            <h2
              ref={headingRef}
              id={headingId}
              tabIndex={-1}
              className={mergeClasses('m-0', styles.title, titleClassName)}
            >
              {title}
            </h2>
            {showContent && !hasError && hasMore && (
              <LinkButton
                label={isExpanded ? showLessLabel : seeAllLabel}
                aria-expanded={isExpanded}
                aria-controls={listId}
                onClick={handleToggleExpanded}
              />
            )}
          </div>
          <div className="relative min-w-0">
            {showPlaceholder && (
              <SkeletonShimmer
                className={mergeClasses(
                  'flex flex-nowrap gap-2 overflow-hidden',
                  placeholderClassName,
                )}
                label={showSkeleton ? loadingLabel : undefined}
              >
                <Skeleton
                  variant={SkeletonVariant.Rectangular}
                  width={100}
                  height={100}
                  tone={SkeletonTone.Sunken}
                  className="shrink-0 rounded-xl"
                />
                <Skeleton
                  variant={SkeletonVariant.Rectangular}
                  width={100}
                  height={100}
                  tone={SkeletonTone.Base}
                  className="shrink-0 rounded-xl"
                />
                <Skeleton
                  variant={SkeletonVariant.Rectangular}
                  width={100}
                  height={100}
                  tone={SkeletonTone.Sunken}
                  className="shrink-0 rounded-xl"
                />
              </SkeletonShimmer>
            )}
            {showContent && (
              <div
                className={mergeClasses(
                  'flex min-w-0 flex-col gap-2',
                  contentClassName,
                )}
              >
                {renderBody()}
              </div>
            )}
          </div>
        </section>
      )}
      <LiveRegion visuallyHidden>{renderStatus()}</LiveRegion>
    </div>
  );
};

/** A project's outputs as a row of file cards that open the file, with an in-place See all. */
export const ProjectOutputs = memo(ProjectOutputsComponent);
