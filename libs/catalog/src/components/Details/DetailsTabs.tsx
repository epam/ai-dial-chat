import { mergeClasses, PanelEmptyState } from '@epam/ai-dial-chat-shared';
import {
  LiveRegion,
  LiveRegionElement,
  Tabs,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import { type FC, useMemo } from 'react';
import { DETAILS_PADDING_INLINE_CLASS } from '../../constants/catalog-layout';
import type { ToolsLabels } from '../../models/item-details-data';
import type { DetailsPanelProps } from '../../models/item-details-props';
import { CatalogDetailsTab } from '../../types/detail-tab';
import { hasConnectableApi } from '../../utils/details-tabs';
import { getCatalogMarkdownLabels } from '../../utils/item-details-texts';
import { ApiDetails } from './ApiDetails';
import styles from './DetailsPanel.module.scss';
import { DetailsTabSkeleton } from './DetailsTabSkeleton';
import type { useDetailsContentFile } from './hooks/useDetailsContentFile';
import { AboutTab } from './TabsContent/About';
import { ContentTab } from './TabsContent/Content';
import { ContentPreviewSkeleton } from './TabsContent/ContentPreviewSkeleton';
import { LimitsTab } from './TabsContent/Limits/Limits';
import { Overview } from './TabsContent/Overview';
import { Pricing } from './TabsContent/Pricing';
import { Tools } from './TabsContent/Tools/Tools';

/** Props for {@link DetailsTabs}. */
export interface DetailsTabsProps extends Pick<
  DetailsPanelProps,
  | 'item'
  | 'isDetailsLoading'
  | 'renderContentFileTree'
  | 'renderAboutFooter'
  | 'texts'
  | 'limitsFooterNote'
> {
  /** Tabs this item shows, in order. */
  tabs: { id: CatalogDetailsTab; label: string }[];
  /** Id of the selected tab. */
  activeTab: string;
  /** Called with the id of the tab the user selects. */
  onTabChange: (tabId: string) => void;
  /** Content-tab file picker state, from `useDetailsContentFile`. */
  contentFile: ReturnType<typeof useDetailsContentFile>;
  /** Style overrides of the details panel. */
  detailsStyles: DetailsPanelProps['styles'];
}

/** Tab row and active tab body of the catalog details panel. */
export const DetailsTabs: FC<DetailsTabsProps> = ({
  item,
  tabs,
  activeTab,
  onTabChange,
  isDetailsLoading = false,
  contentFile,
  renderContentFileTree,
  renderAboutFooter,
  texts,
  detailsStyles,
  limitsFooterNote,
}) => {
  const {
    overviewSectionClassName = 'dial-caption-text',
    overviewLabelClassName = 'dial-small-semi-text',
    overviewValueClassName = 'dial-small-text',
    overviewValueTrueClassName = 'dial-small-text',
  } = detailsStyles?.typography ?? {};
  const {
    promptContent,
    selectedFileId,
    isContentFileLoading,
    expandedFolderIds,
    isFileSelectorOpen,
    setIsFileSelectorOpen,
    handleToggleFolder,
    handleSelectContentFile,
    resolveContentFilePreview,
    renderedContentFilePreview,
  } = contentFile;

  const markdownLabels = useMemo(
    () => getCatalogMarkdownLabels(texts),
    [texts],
  );

  // Only the strings the host set: an `undefined` would override the tab's English default.
  const toolsLabels = useMemo(() => {
    const labels: Partial<ToolsLabels> = {};
    if (texts?.toolsSearchPlaceholder != null)
      labels.searchPlaceholder = texts.toolsSearchPlaceholder;
    if (texts?.toolsSearchClearLabel != null)
      labels.searchClearLabel = texts.toolsSearchClearLabel;
    if (texts?.toolsCountLabel != null)
      labels.toolCount = texts.toolsCountLabel;
    if (texts?.toolsNoResultsLabel != null)
      labels.noResults = texts.toolsNoResultsLabel;
    return labels;
  }, [texts]);

  /* Separate timing keeps an already-loaded Content tab independent of other fetched tabs. */
  const structuredLoading = useSkeletonTiming(
    isDetailsLoading &&
      activeTab !== CatalogDetailsTab.About &&
      activeTab !== CatalogDetailsTab.Content,
    { crossfade: true },
  );
  const contentLoading = useSkeletonTiming(
    isDetailsLoading &&
      activeTab === CatalogDetailsTab.Content &&
      promptContent == null,
    { crossfade: true },
  );
  const isContentTab = activeTab === CatalogDetailsTab.Content;
  const bodyLoading = isContentTab ? contentLoading : structuredLoading;
  /* About comes from the list item and never waits for fetched details, not even for another tab's skeleton to finish. */
  const isAboutTab = activeTab === CatalogDetailsTab.About;
  const isBodyPlaceholderShown = !isAboutTab && bodyLoading.showPlaceholder;
  const isBodyContentShown = isAboutTab || bodyLoading.showContent;

  const emptyTabLabel = texts?.emptyTabLabel ?? 'No data';
  /*
   * The footer slot is asked only while About is showing, so a host's
   * footer work is not repeated for tabs that never draw it. A slot that
   * returns nothing leaves a tab without a description empty; without a slot
   * the topic tags decide.
   */
  const aboutFooter =
    activeTab === CatalogDetailsTab.About
      ? renderAboutFooter?.({ item })
      : undefined;
  const isAboutFooterEmpty =
    renderAboutFooter != null
      ? aboutFooter == null || aboutFooter === false
      : (item.topics?.length ?? 0) === 0;
  const isAboutEmpty = !item.description?.trim() && isAboutFooterEmpty;
  const isOverviewEmpty = !item.details?.overview?.sections?.length;
  const emptyTabState = (
    <div className="flex size-full items-center justify-center py-6">
      <PanelEmptyState label={emptyTabLabel} />
    </div>
  );

  const overviewYesLabel = texts?.overviewYesLabel ?? 'Yes';
  const overviewNoLabel = texts?.overviewNoLabel ?? 'No';

  return (
    <>
      <div
        className={mergeClasses(
          'flex items-center',
          DETAILS_PADDING_INLINE_CLASS,
        )}
      >
        {/* The tab row scrolls on its own so a narrow panel never scrolls sideways as a whole. */}
        <Tabs
          tabs={tabs}
          activeTabId={activeTab}
          onTabChange={onTabChange}
          className={mergeClasses(
            'min-w-0 flex-1 overflow-x-auto',
            styles.tabsScroll,
          )}
          tabClassName="shrink-0"
        />
        {/* Mounted before the placeholder; announce only while a fetched body skeleton is visible. */}
        <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
          {!isAboutTab && bodyLoading.showSkeleton
            ? (texts?.detailsLoadingAriaLabel ?? 'Loading details')
            : ''}
        </LiveRegion>
      </div>

      {/* The body slot holds the skeleton and the tab body. It is `relative`
          and unpadded, so the leaving skeleton is laid exactly over the body
          it crossfades into; each carries its own padding. */}
      <div
        className={mergeClasses(
          'relative min-h-0 min-w-0 flex-1',
          isContentTab ? 'overflow-hidden' : 'overflow-y-auto',
        )}
      >
        {isBodyPlaceholderShown &&
          (isContentTab ? (
            <ContentPreviewSkeleton
              className={mergeClasses(
                DETAILS_PADDING_INLINE_CLASS,
                'pb-6',
                bodyLoading.placeholderClassName,
              )}
            />
          ) : (
            <DetailsTabSkeleton className={bodyLoading.placeholderClassName} />
          ))}
        {isBodyContentShown && (
          /* Full slot height, so an empty tab centres its message and Content scrolls inside the slot. */
          <div
            className={mergeClasses(
              'h-full',
              /* Overview and Content pad their own sections so their dividers span the full width. */
              activeTab !== CatalogDetailsTab.Overview &&
                !isContentTab &&
                DETAILS_PADDING_INLINE_CLASS,
              !isAboutTab && bodyLoading.contentClassName,
            )}
          >
            {isAboutTab && isAboutEmpty ? emptyTabState : null}
            {isAboutTab && !isAboutEmpty && (
              <AboutTab
                content={item.description}
                topics={item.topics}
                footer={renderAboutFooter != null ? aboutFooter : undefined}
                detailsStyles={detailsStyles}
                markdownLabels={markdownLabels}
              />
            )}
            {isContentTab && (
              <ContentTab
                content={promptContent?.content ?? ''}
                filePreview={resolveContentFilePreview()}
                filePreviewContent={renderedContentFilePreview}
                renderFileTree={renderContentFileTree}
                description={promptContent?.description ?? item.description}
                files={promptContent?.files}
                selectedFileId={selectedFileId}
                onSelectFile={(fileId) => void handleSelectContentFile(fileId)}
                isFileLoading={isContentFileLoading}
                expandedFolderIds={expandedFolderIds}
                onToggleFolder={handleToggleFolder}
                isFileSelectorOpen={isFileSelectorOpen}
                onFileSelectorOpenChange={setIsFileSelectorOpen}
                fileSelectorAriaLabel={texts?.contentFileSelectorAriaLabel}
                fileCountLabel={texts?.contentFileCountLabel}
                fileLoadingLabel={texts?.contentFileLoadingLabel}
                fileUnsupportedLabel={texts?.contentFileUnsupportedLabel}
                detailsStyles={detailsStyles}
                markdownLabels={markdownLabels}
              />
            )}
            {activeTab === CatalogDetailsTab.Overview && isOverviewEmpty
              ? emptyTabState
              : null}
            {activeTab === CatalogDetailsTab.Overview && !isOverviewEmpty && (
              <Overview
                sections={item.details?.overview?.sections}
                sectionClassName={overviewSectionClassName}
                labelClassName={overviewLabelClassName}
                valueClassName={overviewValueClassName}
                valueTrueClassName={overviewValueTrueClassName}
                yesLabel={overviewYesLabel}
                noLabel={overviewNoLabel}
              />
            )}
            {activeTab === CatalogDetailsTab.Pricing && (
              <Pricing
                pricing={item.details?.pricing}
                pricesSectionLabel={texts?.pricingPricesSectionLabel}
                characterPricesSectionLabel={
                  texts?.pricingCharacterPricesSectionLabel
                }
                limitsSectionLabel={texts?.pricingLimitsSectionLabel}
              />
            )}
            {activeTab === CatalogDetailsTab.Limits && (
              <LimitsTab
                limits={item.details?.limits}
                footerNote={limitsFooterNote}
              />
            )}
            {activeTab === CatalogDetailsTab.Api &&
              hasConnectableApi(item.details?.api) && (
                <ApiDetails
                  api={item.details?.api}
                  resourceSectionLabel={texts?.apiResourceSectionLabel}
                  snippetSectionLabel={texts?.apiSnippetSectionLabel}
                  modelIdLabel={texts?.apiModelIdLabel}
                  endpointLabel={texts?.apiEndpointLabel}
                  endpointSectionLabel={texts?.apiEndpointSectionLabel}
                  requestExampleLabel={texts?.apiRequestExampleLabel}
                  responseSchemaLabel={texts?.apiResponseSchemaLabel}
                  copyAriaLabel={texts?.copyCodeAriaLabel}
                  copiedStatusLabel={texts?.copiedCodeStatusLabel}
                />
              )}
            {activeTab === CatalogDetailsTab.Tools && (
              <Tools tools={item.details?.tools} labels={toolsLabels} />
            )}
          </div>
        )}
      </div>
    </>
  );
};
