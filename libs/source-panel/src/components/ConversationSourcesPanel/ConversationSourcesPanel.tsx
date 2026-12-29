import { BASE_LG_ICON_PROPS } from '@epam/ai-dial-chat-shared';
import {
  PanelNoResults,
  SidebarOrientation,
  SidebarPanel,
} from '@epam/ai-dial-sidebar';
import {
  GhostIconButton,
  NoDataContent,
  Search,
  mergeClasses,
  LiveRegion,
  LiveRegionElement,
} from '@epam/ai-dial-ui-kit';
import { IconDownload } from '@tabler/icons-react';
import {
  memo,
  useLayoutEffect,
  useMemo,
  useState,
  type FC,
  type ReactNode,
} from 'react';
import { SOURCE_PANEL_CLASS } from '../../constants/public-class-names';
import type { ConversationSourcesPanelProps } from '../../models/conversation-sources-panel-props';
import FilesSection from '../FilesSection/FilesSection';
import SourcesSection from '../SourcesSection/SourcesSection';

const includesIgnoreCase = (text: string, query: string): boolean =>
  text.toLowerCase().includes(query.toLowerCase());

/** Resizable sidebar panel listing a conversation's uploaded/generated attachments and cited sources, with search and filtering. */
const ConversationSourcesPanel: FC<ConversationSourcesPanelProps> = ({
  isOpen,
  onClose,
  uploaded,
  generated,
  sources,
  onAttachmentClick,
  onSourceClick,
  onDownloadAll,
  isMobile,
  isBoundedOverlay = false,
  defaultWidth,
  minWidth,
  maxWidth,
  onResizeStop,
  labels,
  styles,
  title,
  additionalSections,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  const handleSearchChange = (value?: string) => {
    setSearchQuery(value ?? '');
  };

  useLayoutEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
    }
  }, [isOpen]);

  const filteredUploaded = useMemo(
    () =>
      searchQuery
        ? uploaded.filter((att) => includesIgnoreCase(att.name, searchQuery))
        : uploaded,
    [uploaded, searchQuery],
  );

  const filteredGenerated = useMemo(
    () =>
      searchQuery
        ? generated.filter((att) => includesIgnoreCase(att.name, searchQuery))
        : generated,
    [generated, searchQuery],
  );

  const filteredSources = useMemo(
    () =>
      searchQuery
        ? sources.filter(
            (s) =>
              includesIgnoreCase(s.title, searchQuery) ||
              includesIgnoreCase(s.url, searchQuery) ||
              (s.quote != null && includesIgnoreCase(s.quote, searchQuery)),
          )
        : sources,
    [sources, searchQuery],
  );

  const hasFilesOrSources =
    uploaded.length > 0 || generated.length > 0 || sources.length > 0;
  /*
   * `additionalSections` (e.g. a host's scheduled-task History/Details
   * accordions) counts as non-empty content even when there are no files or
   * sources — this component has no knowledge of what it renders, only that
   * its presence means the panel isn't empty.
   */
  const isGloballyEmpty = !hasFilesOrSources && !additionalSections;
  const isNoResults =
    searchQuery !== '' &&
    filteredUploaded.length === 0 &&
    filteredGenerated.length === 0 &&
    filteredSources.length === 0;

  let bodyContent: ReactNode;
  if (isGloballyEmpty) {
    bodyContent = (
      <div className="flex h-full items-center justify-center">
        <NoDataContent
          title={labels.noDataLabel}
          description={labels.noDataDescription}
        />
      </div>
    );
  } else {
    bodyContent = (
      <>
        {additionalSections}
        {isNoResults ? (
          <PanelNoResults
            label={labels.noResultsLabel}
            description={labels.noResultsDescription}
          />
        ) : (
          <>
            <FilesSection
              attachments={filteredUploaded}
              title={labels.uploadedSectionTitle}
              searchQuery={searchQuery}
              titleClassName={styles?.typography?.sectionTitleClassName}
              className={styles?.sectionClassName}
              listClassName={styles?.filesListClassName}
              onAttachmentClick={onAttachmentClick}
              attachmentClickLabel={labels.attachmentClickLabel}
              attachmentImageLoadingLabel={labels.attachmentImageLoadingLabel}
              blockedImageLabel={labels.blockedImageLabel}
            />
            <FilesSection
              attachments={filteredGenerated}
              title={labels.generatedSectionTitle}
              searchQuery={searchQuery}
              titleClassName={styles?.typography?.sectionTitleClassName}
              className={styles?.sectionClassName}
              listClassName={styles?.filesListClassName}
              onAttachmentClick={onAttachmentClick}
              attachmentClickLabel={labels.attachmentClickLabel}
              attachmentImageLoadingLabel={labels.attachmentImageLoadingLabel}
              blockedImageLabel={labels.blockedImageLabel}
            />
            <SourcesSection
              sources={filteredSources}
              title={labels.sourcesSectionTitle}
              searchQuery={searchQuery}
              typography={styles?.typography}
              colors={styles?.colors}
              className={styles?.sectionClassName}
              copyLabel={labels.copySourceLabel}
              copiedLabel={labels.sourceCopiedLabel}
              codeBlockCopyLabel={labels.codeBlockCopyLabel}
              codeBlockCopiedLabel={labels.codeBlockCopiedLabel}
              codeBlockDownloadLabel={labels.codeBlockDownloadLabel}
              tableScrollRegionAriaLabel={labels.tableScrollRegionAriaLabel}
              mathScrollRegionAriaLabel={labels.mathScrollRegionAriaLabel}
              onSourceClick={onSourceClick}
            />
          </>
        )}
      </>
    );
  }

  return (
    <SidebarPanel
      isOpen={isOpen}
      isBoundedOverlay={isBoundedOverlay}
      orientation={SidebarOrientation.Right}
      styles={{
        className: mergeClasses(
          isMobile && !isBoundedOverlay && isOpen && 'w-full',
          SOURCE_PANEL_CLASS.panel,
        ),
        bodyClassName: 'flex flex-col overflow-hidden p-0',
      }}
      labels={labels}
      title={title}
      onClose={onClose}
      resizable={!isMobile || isBoundedOverlay}
      defaultWidth={defaultWidth}
      minWidth={minWidth}
      maxWidth={maxWidth}
      onResizeStop={onResizeStop}
      rightActions={
        hasFilesOrSources &&
        onDownloadAll && (
          <GhostIconButton
            icon={<IconDownload {...BASE_LG_ICON_PROPS} />}
            aria-label={labels.downloadAllLabel}
            tooltipProps={{ tooltip: labels.downloadAllLabel }}
            onClick={onDownloadAll}
          />
        )
      }
    >
      {hasFilesOrSources && (
        <div role="search" className="px-3 py-2">
          <Search
            value={searchQuery}
            onChange={handleSearchChange}
            placeholder={labels.searchPlaceholder}
            clearLabel={labels.searchClearLabel}
            aria-label={labels.searchPlaceholder}
          />
        </div>
      )}
      <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
        {isNoResults ? labels.noResultsLabel : ''}
      </LiveRegion>
      <div className="flex-1 overflow-y-auto p-4 pt-0">{bodyContent}</div>
    </SidebarPanel>
  );
};

export default memo(ConversationSourcesPanel);
