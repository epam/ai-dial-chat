import {
  buildCssVars,
  mergeClasses,
  useIsMobile,
} from '@epam/ai-dial-chat-shared';
import {
  ButtonVariant,
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  EllipsisTooltip,
  GhostButton,
  GhostIconButton,
  NeutralButton,
  Switch,
  Tabs,
  LiveRegion,
  LiveRegionElement,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import type { TabItem } from '@epam/ai-dial-ui-kit';
import {
  IconArrowNarrowLeft,
  IconPencilMinus,
  IconPlayerPlay,
  IconTrashX,
} from '@tabler/icons-react';
import {
  type CSSProperties,
  type FC,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { DEFAULT_DETAIL_LOADING_LABEL } from '../../constants/loading-labels';
import type { ScheduledTaskDetailViewProps } from '../../models/scheduled-task-detail-view-props';
import { ScheduledTaskDetailTab } from '../../types/scheduled-task-detail-tab';
import { ScheduledTaskHistorySectionVariant } from '../../types/scheduled-task-history-section-variant';
import { ScheduledTaskConfigurationSection } from '../ScheduledTaskConfigurationSection/ScheduledTaskConfigurationSection';
import { ScheduledTaskFieldsSkeleton } from '../ScheduledTaskDetailSkeleton/ScheduledTaskFieldsSkeleton';
import { ScheduledTaskTitleSkeleton } from '../ScheduledTaskDetailSkeleton/ScheduledTaskTitleSkeleton';
import { ScheduledTaskDetailsSection } from '../ScheduledTaskDetailsSection/ScheduledTaskDetailsSection';
import { ScheduledTaskHistorySection } from '../ScheduledTaskHistorySection/ScheduledTaskHistorySection';
import styles from './ScheduledTaskDetailView.module.scss';

/*
 * Both title copies (the desktop header title and the mobile/tablet
 * standalone row) share the same width contract: min-w-0 lets the flex child
 * shrink below its nowrap min-content width so truncation engages, and the
 * 600px max caps the readable line length — phones never reach the cap, so
 * the title truncates at the row edge as before; tablets stop the single
 * line from sprawling past 600px.
 */
const TITLE_WIDTH_CLASS_NAME = 'min-w-0 max-w-[600px]';
/*
 * While the title is unknown its slot takes the whole 600px cap (shrinking
 * with the row on narrow screens), so the placeholder bar, a kit share of the
 * slot, keeps one width; the loaded title sizes the slot to its text again.
 */
const TITLE_SKELETON_WIDTH_CLASS_NAME = 'w-[600px]';

/* Placeholder shape of the Details fields (description, model, repeats, window; budget when the host shows it) and the Instructions paragraph. */
const DETAILS_SKELETON_FIELD_COUNT = 4;
const INSTRUCTIONS_SKELETON_LINE_COUNT = 4;

/**
 * Presentational Scheduled Task detail page: a back-navigable header, a
 * Details/Configuration body, and a paginated History panel ("Show more"
 * button, not scroll-triggered). Below the desktop breakpoint the three body
 * sections render as tabs (Details active by default) with the History panel
 * in standard top-to-bottom page flow; at desktop they render as the
 * three-column layout. Field values, runs, and markdown rendering are all
 * supplied by the host app; this component performs no routing, i18n, or
 * network calls. Its internal state is the selected mobile tab, whether the
 * reveal fade is done, and the kit's skeleton timing.
 */
export const ScheduledTaskDetailView: FC<ScheduledTaskDetailViewProps> = ({
  labels,
  onBack,
  onEdit,
  onStartNow,
  isStarting = false,
  isStartNowDisabled = false,
  isStartNowBusy = false,
  onDelete,
  isDeleting = false,
  isDeleted = false,
  isCompleted = false,
  isActive,
  isActiveUpdating = false,
  isActiveDisabled = false,
  activeDisabledReason,
  onActiveChange,
  displayName,
  isLoading = false,
  error,
  onRetry,
  description,
  modelLabel,
  renderModelName,
  isModelLoading = false,
  repeatsLabel,
  activeWindowLabel,
  completedLabel,
  budget,
  showBudgetRow = false,
  budgetColors,
  nextRunLabel,
  instructionsMarkdown,
  skillDisplayNames,
  renderSkillName,
  isSkillsLoading = false,
  renderInstructions,
  runs,
  runsIsLoading = false,
  runsIsLoadingMore = false,
  runsSkeletonCount = 6,
  runsError,
  onRunsRetry,
  runsLoadMoreError,
  onRunsRetryLoadMore,
  runsHasMore = false,
  onRunsLoadMore,
  onRunClick,
  styles: viewStyles,
  className,
  backIcon,
  layout,
  historyStyles,
}) => {
  const { colors, typography } = viewStyles ?? {};
  const titleClassName = typography?.titleClassName ?? 'dial-h2-text';
  const sectionTitleClassName =
    typography?.sectionTitleClassName ?? 'dial-body-semi-text';
  const fieldLabelClassName =
    typography?.fieldLabelClassName ?? 'dial-tiny-text';
  const fieldValueClassName =
    typography?.fieldValueClassName ?? 'dial-small-text';
  const runTimestampClassName =
    typography?.runTimestampClassName ?? 'dial-small-text';

  const cssVars = buildCssVars({
    '--stdv-bg': colors?.background,
    '--stdv-header-border': colors?.headerBorder,
    '--stdv-details-border': colors?.detailsColumnBorder,
    '--stdv-subtitle-text': colors?.subtitleText,
    '--stdv-description-text': colors?.descriptionText,
    '--stdv-history-bg': colors?.historyCardBackground,
  });

  const isMobile = useIsMobile();
  const loadingLabel = labels.loadingAriaLabel ?? DEFAULT_DETAIL_LOADING_LABEL;
  /*
   * The task's own fields (title, Details, Configuration) wait on one timing;
   * History has its own, because runs load independently of the task.
   */
  const {
    showPlaceholder,
    showSkeleton,
    placeholderClassName,
    showContent,
    contentClassName,
  } = useSkeletonTiming(isLoading, { crossfade: true });
  /* The page-level error, like the content, waits until a drawn skeleton is gone. */
  const isErrorShown = showContent && Boolean(error);
  /*
   * A retry clears `error` and starts loading at once, but nothing is drawn
   * until the show delay passes. The shown error is held over that delay, so a
   * retry that fails fast keeps the same error block and its focused Retry
   * button instead of flashing the page frame; it is released once the
   * skeleton is drawn or the task arrives.
   */
  const [isErrorHeld, setIsErrorHeld] = useState(false);
  if (isErrorShown && !isErrorHeld) {
    setIsErrorHeld(true);
  }
  if (isErrorHeld && !isErrorShown && (showSkeleton || !isLoading)) {
    setIsErrorHeld(false);
  }
  const isErrorBlockShown = isErrorShown || isErrorHeld;
  /* A drawn skeleton unmounts the Retry button; focus returns to it if the retry fails too. */
  const errorBlockRef = useRef<HTMLDivElement>(null);
  const isRetryFocusPendingRef = useRef(false);
  const handleRetry = () => {
    isRetryFocusPendingRef.current =
      errorBlockRef.current?.contains(document.activeElement) ?? false;
    onRetry?.();
  };
  useEffect(() => {
    if (!isRetryFocusPendingRef.current) return;
    if (isErrorShown) {
      isRetryFocusPendingRef.current = false;
      errorBlockRef.current?.querySelector<HTMLElement>('button')?.focus();
    } else if (showContent) {
      /* The retry loaded the task: there is no Retry to return to. */
      isRetryFocusPendingRef.current = false;
    }
  }, [isErrorShown, showContent]);
  const getTaskStatusMessage = (): string => {
    if (showSkeleton) return loadingLabel;
    return isErrorShown ? labels.errorLabel : '';
  };
  const taskStatusMessage = getTaskStatusMessage();
  /* While the task loads, header actions render disabled rather than absent. */
  const isHeaderDisabled = isDeleting || isLoading;
  const isActiveSwitchShown =
    !isDeleted && !isCompleted && (isActive !== undefined || isLoading);
  /*
   * Keyed as a plain string so the kit's `onTabChange(tabId: string)` maps
   * straight onto the state setter; the only ids ever stored are the
   * `ScheduledTaskDetailTab` values. Held here — not under the mobile-only
   * branch — so the selection survives a viewport resize across the
   * breakpoint instead of resetting.
   */
  const [activeTabId, setActiveTabId] = useState<string>(
    ScheduledTaskDetailTab.Details,
  );
  /*
   * A section's reveal fade plays once, on the panel shown when the task
   * arrives. Mobile tab panels remount on every switch while the reveal class
   * stays set, so a switch turns the fade off until the next load.
   */
  const [isRevealFadeDone, setIsRevealFadeDone] = useState(false);
  if (isLoading && isRevealFadeDone) {
    setIsRevealFadeDone(false);
  }
  const handleTabChange = (tabId: string) => {
    setActiveTabId(tabId);
    setIsRevealFadeDone(true);
  };
  const startNowBusyReasonId = useId();
  /*
   * The "Starting…" label already explains the pending POST, so the busy
   * reason applies only to an already-running task.
   */
  const startNowBusyReason =
    isStartNowBusy && !isStarting ? labels.startNowBusyLabel : undefined;

  const detailTabs: TabItem[] = [
    { id: ScheduledTaskDetailTab.Details, label: labels.detailsTitle },
    {
      id: ScheduledTaskDetailTab.Configuration,
      label: labels.configurationTitle,
    },
    { id: ScheduledTaskDetailTab.History, label: labels.historyTitle },
  ];
  const activeTabLabel =
    detailTabs.find((tab) => tab.id === activeTabId)?.label ??
    labels.detailsTitle;

  /*
   * The section elements are built once and composed by whichever layout the
   * current viewport mounts, so section content cannot drift between the
   * mobile/tab and desktop/column presentations. Only the History section
   * differs by context (card vs flow chrome), so it's a builder.
   */
  const detailsSection = (
    <ScheduledTaskDetailsSection
      labels={{
        descriptionLabel: labels.descriptionLabel,
        modelLabel: labels.modelLabel,
        repeatsLabel: labels.repeatsLabel,
        activeWindowLabel: labels.activeWindowLabel,
        completedFieldLabel: labels.completedFieldLabel,
        budgetLabel: labels.budgetLabel,
      }}
      description={description}
      modelLabel={modelLabel}
      renderModelName={renderModelName}
      isModelLoading={isModelLoading}
      loadingLabel={labels.modelLoadingLabel}
      repeatsLabel={repeatsLabel}
      activeWindowLabel={activeWindowLabel}
      completedLabel={completedLabel}
      budget={budget}
      budgetColors={budgetColors}
      fieldLabelClassName={fieldLabelClassName}
      fieldValueClassName={fieldValueClassName}
    />
  );

  const configurationSection = (
    <ScheduledTaskConfigurationSection
      instructionsLabel={labels.instructionsLabel}
      skillLabel={labels.skillLabel}
      skillDisplayNames={skillDisplayNames}
      renderSkillName={renderSkillName}
      isSkillsLoading={isSkillsLoading}
      loadingLabel={labels.skillsLoadingLabel}
      instructionsMarkdown={instructionsMarkdown}
      renderInstructions={renderInstructions}
      markdownLabels={{
        codeBlockCopyLabel: labels.codeBlockCopyLabel,
        codeBlockCopiedLabel: labels.codeBlockCopiedLabel,
        codeBlockDownloadLabel: labels.codeBlockDownloadLabel,
        tableScrollRegionAriaLabel: labels.tableScrollRegionAriaLabel,
        mathScrollRegionAriaLabel: labels.mathScrollRegionAriaLabel,
      }}
      fieldLabelClassName={fieldLabelClassName}
    />
  );

  const buildHistorySection = (
    variant: ScheduledTaskHistorySectionVariant,
  ): ReactNode => (
    <ScheduledTaskHistorySection
      variant={variant}
      labels={{
        historyTitle: labels.historyTitle,
        historyEmptyLabel: labels.historyEmptyLabel,
        historyEmptyDescription: labels.historyEmptyDescription,
        historyErrorLabel: labels.historyErrorLabel,
        historyLoadMoreErrorLabel: labels.historyLoadMoreErrorLabel,
        historyRetryLabel: labels.historyRetryLabel,
        historyLoadingMoreLabel: labels.historyLoadingMoreLabel,
        historyLoadingLabel: labels.historyLoadingLabel,
        historyShowMoreLabel: labels.historyShowMoreLabel,
        runStatusLabels: labels.runStatusLabels,
        unreadIndicatorLabel: labels.unreadIndicatorLabel,
        openConversationLabel: labels.openConversationLabel,
      }}
      nextRunLabel={nextRunLabel}
      items={runs}
      isLoading={runsIsLoading}
      isLoadingMore={runsIsLoadingMore}
      skeletonCount={runsSkeletonCount}
      error={runsError}
      onRetry={onRunsRetry}
      loadMoreError={runsLoadMoreError}
      onRetryLoadMore={onRunsRetryLoadMore}
      hasMore={runsHasMore}
      onLoadMore={onRunsLoadMore}
      onRunClick={onRunClick}
      runTimestampClassName={runTimestampClassName}
      sectionTitleClassName={sectionTitleClassName}
      colors={colors}
      styles={historyStyles}
    />
  );

  /*
   * Details and Configuration show placeholder fields while the task loads,
   * in the same slot their content takes, so nothing moves when it arrives.
   * Only these task slots fade in: History loads on its own and may already
   * be on screen when the task arrives.
   */
  const sectionContentClassName = isRevealFadeDone
    ? undefined
    : contentClassName;
  /* Each slot holds its skeleton and its content, so the leaving skeleton fades out over the content; it is `relative` and unpadded. */
  const renderTaskSlot = (
    content: ReactNode,
    skeleton: ReactNode,
  ): ReactNode => (
    <div className="relative min-w-0">
      {showPlaceholder && skeleton}
      {showContent && (
        <div
          className={mergeClasses(
            'flex min-w-0 flex-col gap-5',
            sectionContentClassName,
          )}
        >
          {content}
        </div>
      )}
    </div>
  );
  /* The title slot: the width contract, and the full cap while the title is unknown. */
  const renderTitleSlot = (slotClassName?: string): ReactNode => (
    <div
      className={mergeClasses(
        'relative',
        TITLE_WIDTH_CLASS_NAME,
        slotClassName,
        !showContent && TITLE_SKELETON_WIDTH_CLASS_NAME,
      )}
    >
      {showPlaceholder && (
        <ScheduledTaskTitleSkeleton
          titleClassName={titleClassName}
          className={placeholderClassName}
        />
      )}
      {showContent && (
        <h1 className={contentClassName}>
          <EllipsisTooltip text={displayName} className={titleClassName} />
        </h1>
      )}
    </div>
  );
  const detailsSlot = renderTaskSlot(
    detailsSection,
    <ScheduledTaskFieldsSkeleton
      fieldCount={DETAILS_SKELETON_FIELD_COUNT + (showBudgetRow ? 1 : 0)}
      className={placeholderClassName}
    />,
  );
  const configurationSlot = renderTaskSlot(
    configurationSection,
    <ScheduledTaskFieldsSkeleton
      linesPerField={INSTRUCTIONS_SKELETON_LINE_COUNT}
      className={placeholderClassName}
    />,
  );

  /*
   * Exactly one panel renders at a time. The tab row replaces the section
   * titles below the desktop breakpoint, so the panels carry no headings of
   * their own — the tab is the section's accessible name.
   */
  const renderActiveTabPanel = (): ReactNode => {
    if (activeTabId === ScheduledTaskDetailTab.Configuration) {
      return configurationSlot;
    }
    if (activeTabId === ScheduledTaskDetailTab.History) {
      return buildHistorySection(ScheduledTaskHistorySectionVariant.Flow);
    }
    return detailsSlot;
  };

  return (
    <div
      style={cssVars}
      className={mergeClasses(
        'flex h-full min-h-0 w-full flex-col overflow-hidden',
        styles.container,
        className,
      )}
    >
      <div
        className={mergeClasses(
          'flex min-h-16 shrink-0 items-start justify-between gap-2 px-4 py-2 desktop:h-16 desktop:flex-nowrap desktop:items-center desktop:px-8 desktop:py-0',
          styles.header,
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <GhostIconButton
            icon={
              backIcon === undefined ? (
                <IconArrowNarrowLeft
                  size={DIAL_ICON_SIZE.LG}
                  className="rtl:scale-x-[-1]"
                  aria-hidden
                  stroke={DIAL_KIT_ICON_STROKE}
                />
              ) : (
                backIcon
              )
            }
            aria-label={labels.backAriaLabel}
            onClick={onBack}
          />
          {/*
           * Hidden below the desktop breakpoint, where the standalone title
           * row after the header renders its own copy — exactly one copy of
           * the title is visible at any width. The title slot carries only
           * the shared width contract (TITLE_WIDTH_CLASS_NAME); the text itself
           * goes through the kit's EllipsisTooltip — the same mechanism as
           * the card title — so a long title ellipsizes and reveals the
           * full name in a tooltip only when actually clipped, instead of
           * running to the action buttons.
           */}
          {renderTitleSlot(styles.desktopTitle)}
          {isDeleted && (
            <span
              className={mergeClasses(
                'shrink-0',
                styles.desktopBadge,
                fieldValueClassName,
                styles.subtitleText,
              )}
            >
              {labels.deletedStateLabel}
            </span>
          )}
        </div>

        <div
          className={mergeClasses(
            'flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2 desktop:flex-none desktop:flex-nowrap',
            styles.headerActions,
          )}
        >
          {isActiveSwitchShown && (
            <>
              <Switch
                id="scheduled-task-active-switch"
                labelProps={{ label: labels.activeStatusLabel }}
                isOn={isActive ?? false}
                disabled={
                  isActiveUpdating || isActiveDisabled || isHeaderDisabled
                }
                onChange={(value) => onActiveChange?.(value)}
              />
              {isActiveDisabled && activeDisabledReason && (
                <span
                  className={mergeClasses(
                    fieldValueClassName,
                    styles.subtitleText,
                  )}
                >
                  {activeDisabledReason}
                </span>
              )}
            </>
          )}

          {!isDeleted && onDelete && (
            <GhostButton
              variant={ButtonVariant.Danger}
              label={labels.deleteButtonLabel}
              iconBefore={
                <IconTrashX
                  size={DIAL_ICON_SIZE.SM}
                  aria-hidden
                  stroke={DIAL_KIT_ICON_STROKE}
                />
              }
              onClick={onDelete}
              disabled={isHeaderDisabled}
              textClassName={styles.actionLabel}
              className={mergeClasses('min-h-11 shrink-0', styles.actionButton)}
            />
          )}

          {!isDeleted && onEdit && (
            <NeutralButton
              label={labels.editButtonLabel}
              iconBefore={
                <IconPencilMinus
                  size={DIAL_ICON_SIZE.SM}
                  aria-hidden
                  stroke={DIAL_KIT_ICON_STROKE}
                />
              }
              onClick={onEdit}
              disabled={isHeaderDisabled}
              textClassName={styles.actionLabel}
              className={mergeClasses(
                'min-h-11 shrink-0',
                styles.actionButton,
                styles.roundActionButton,
              )}
            />
          )}
          {!isDeleted && onStartNow && labels.startNowButtonLabel && (
            <div aria-busy={isStarting}>
              {startNowBusyReason && (
                <span id={startNowBusyReasonId} className="sr-only">
                  {startNowBusyReason}
                </span>
              )}
              <NeutralButton
                label={
                  isStarting
                    ? (labels.startingLabel ?? labels.startNowButtonLabel)
                    : labels.startNowButtonLabel
                }
                iconBefore={
                  <IconPlayerPlay
                    size={DIAL_ICON_SIZE.SM}
                    aria-hidden
                    stroke={DIAL_KIT_ICON_STROKE}
                  />
                }
                onClick={onStartNow}
                disabled={
                  isHeaderDisabled ||
                  isStarting ||
                  isStartNowDisabled ||
                  isStartNowBusy
                }
                aria-describedby={
                  startNowBusyReason ? startNowBusyReasonId : undefined
                }
                tooltipProps={
                  startNowBusyReason
                    ? { tooltip: startNowBusyReason }
                    : undefined
                }
                textClassName={styles.actionLabel}
                className={mergeClasses(
                  'min-h-11 shrink-0',
                  styles.actionButton,
                  styles.roundActionButton,
                )}
              />
            </div>
          )}
        </div>
      </div>

      {/*
       * Standalone title row, visible only below the desktop breakpoint
       * (mobile and tablet), where the in-header title is hidden — exactly
       * one copy of the title is visible at any width.
       */}
      <div
        className={mergeClasses(
          'min-w-0 items-center gap-2 px-4 py-3',
          styles.mobileTitleRow,
        )}
      >
        {/* The shared width contract caps the line here too — see
         * TITLE_WIDTH_CLASS_NAME; the Deleted badge stays adjacent since
         * the loaded title slot sizes to its content up to the cap. */}
        {renderTitleSlot()}
        {isDeleted && (
          <span
            className={mergeClasses(
              'shrink-0',
              fieldValueClassName,
              styles.subtitleText,
            )}
          >
            {labels.deletedStateLabel}
          </span>
        )}
      </div>

      {labels.activeStatusAnnouncement != null && (
        <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
          {labels.activeStatusAnnouncement}
        </LiveRegion>
      )}
      {labels.startStatusAnnouncement != null && (
        <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
          {labels.startStatusAnnouncement}
        </LiveRegion>
      )}

      {/* Mounted in every state, so the drawn skeleton and then a failed load are each announced. */}
      <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
        {taskStatusMessage}
      </LiveRegion>

      {isErrorBlockShown && (
        <div
          ref={errorBlockRef}
          className="flex flex-1 flex-col items-center justify-center gap-3"
        >
          {/* The status region above reads the error, so the visible copy is hidden from assistive technology. */}
          <p
            aria-hidden
            className={mergeClasses(fieldValueClassName, styles.subtitleText)}
          >
            {labels.errorLabel}
          </p>
          <GhostButton label={labels.retryLabel} onClick={handleRetry} />
        </div>
      )}

      {!isErrorBlockShown &&
        (isMobile ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            {/* Pinned to the top of the scroller so the section switch stays
             * reachable while a long Configuration or History panel scrolls. */}
            <div
              className={mergeClasses('sticky top-0 z-10', styles.stickyTabs)}
            >
              <Tabs
                ariaLabel={labels.tabsAriaLabel ?? 'Scheduled task sections'}
                className="px-4"
                tabs={detailTabs}
                activeTabId={activeTabId}
                onTabChange={handleTabChange}
              />
            </div>
            {/*
             * One panel renders at a time. Its accessible name comes from the
             * active tab's label — the kit's tab elements expose no
             * referenceable ids for `aria-labelledby`.
             */}
            <div
              role="tabpanel"
              aria-label={activeTabLabel}
              className="flex flex-1 flex-col gap-5 px-4 py-6"
            >
              {renderActiveTabPanel()}
            </div>
          </div>
        ) : (
          <div
            style={
              {
                flexDirection: 'row',
                '--st-details-width': layout?.detailsWidth,
                '--st-history-width': layout?.historyWidth,
                '--st-history-max-height': layout?.historyMaxHeight,
                '--st-configuration-min-width': layout?.configurationMinWidth,
              } as CSSProperties
            }
            className="flex min-h-0 flex-1 overflow-y-auto desktop:overflow-hidden"
          >
            <div
              role="group"
              aria-label={labels.detailsTitle}
              style={{
                flex: `0 1 ${layout?.detailsWidth ?? '360px'}`,
                maxWidth: '100%',
              }}
              className={mergeClasses(
                /*
                 * min-w-0 lets the column shrink below its content's
                 * min-content width, matching the Configuration column, so
                 * a long unbreakable field value wraps instead of pushing
                 * the three-column row past the viewport.
                 */
                'flex min-h-0 w-full min-w-0 flex-col gap-5 overflow-y-auto border-e px-8 py-6',
                styles.detailsColumn,
              )}
            >
              <h2 className={sectionTitleClassName}>{labels.detailsTitle}</h2>
              {detailsSlot}
            </div>

            <div
              style={{
                flex: `1 1 ${layout?.configurationMinWidth ?? '320px'}`,
                minWidth: 0,
              }}
              className="flex min-h-0 w-full min-w-0 flex-col gap-5 overflow-y-auto px-8 py-6"
            >
              <h2 className={sectionTitleClassName}>
                {labels.configurationTitle}
              </h2>
              {configurationSlot}
            </div>

            <div
              style={{
                flex: `0 1 calc(${layout?.historyWidth ?? '360px'} + 48px)`,
                minWidth: 0,
              }}
              className="flex min-h-0 w-full items-start justify-center overflow-y-auto p-6"
            >
              {buildHistorySection(ScheduledTaskHistorySectionVariant.Card)}
            </div>
          </div>
        ))}
    </div>
  );
};
