import {
  buildCssVars,
  MarkdownCodeBlock,
  MarkdownWithPlaceholders,
  mergeClasses,
} from '@epam/ai-dial-chat-shared';
import {
  Dropdown,
  DropdownOverlayRole,
  ElementSize,
  InlineSelectTrigger,
  LiveRegion,
  LiveRegionElement,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import { FC, type ReactNode, useId } from 'react';
import { DETAILS_PADDING_INLINE_CLASS } from '../../../constants/catalog-layout';
import type {
  CatalogContentFilePreview,
  CatalogContentFileTreeRenderProps,
  CatalogContentTreeNode,
} from '../../../models/item-details-data';
import type {
  CatalogMarkdownLabels,
  ItemDetailsStyles,
} from '../../../models/item-details-props';
import { CatalogContentPreviewType } from '../../../types/catalog-content-type';
import {
  countFileNodes,
  findContentNodeName,
} from '../../../utils/catalog-content-tree';
import styles from './Content.module.scss';
import { ContentFileTree } from './ContentFileTree/ContentFileTree';
import { ContentPreviewSkeleton } from './ContentPreviewSkeleton';

const noop = () => undefined;

/** Props for ContentTab. */
export interface ContentTabProps {
  /** The item's full text body, rendered read-only as markdown. */
  content: string;
  /** Short summary shown above the body. Omitted when empty. */
  description?: string;
  /** Folder/file tree the tab can switch between. A selector renders whenever this holds two or more file nodes, at any depth. */
  files?: CatalogContentTreeNode[];
  /** Id of the file currently displayed. */
  selectedFileId?: string;
  /** Called with a file's `id` when a different one is picked. */
  onSelectFile?: (fileId: string) => void;
  /** Whether the picked file's content is still loading. */
  isFileLoading?: boolean;
  /** Ids of folders currently expanded in the selector. Defaults to an empty set. */
  expandedFolderIds?: ReadonlySet<string>;
  /** Called with a folder's id when its disclosure control is toggled. */
  onToggleFolder?: (folderId: string) => void;
  /** Whether the file selector overlay is open. Defaults to `false`. */
  isFileSelectorOpen?: boolean;
  /** Called when the file selector's open state should change. */
  onFileSelectorOpenChange?: (open: boolean) => void;
  /** Accessible label for the file selector. Defaults to `'Select file'`. */
  fileSelectorAriaLabel?: string;
  /** Returns the file-count text shown beside the selector. Defaults to ``(count) => `${count} files` ``. */
  fileCountLabel?: (count: number) => string;
  /** Status text announced while a picked file loads. Defaults to `'Loading file'`. */
  fileLoadingLabel?: string;
  /** Body text shown when a picked file's preview type is `unsupported`. Defaults to `'Preview is not supported for this file'`. */
  fileUnsupportedLabel?: string;
  /**
   * The currently picked file's resolved preview. Absent (or `null`) renders
   * `content` as Markdown — the base file's state. Ignored while
   * `isFileLoading` is `true`, so a stale preview never appears under a
   * newly-selected file's name while its own load is still pending.
   */
  filePreview?: CatalogContentFilePreview | null;
  /** Host-rendered picked-file preview. Takes precedence over `filePreview`. */
  filePreviewContent?: ReactNode;
  /** Renders the selector's tree in place of the built-in one. Omitted, the built-in tree renders. */
  renderFileTree?: (props: CatalogContentFileTreeRenderProps) => ReactNode;
  /** Color and typography overrides for the body text, headings, and placeholder highlights. */
  detailsStyles?: ItemDetailsStyles;
  /** Code-block, table and formula labels forwarded to the markdown body and the plain-text code preview. Defaults to the renderer's English labels. */
  markdownLabels?: CatalogMarkdownLabels;
}

/**
 * Renders a catalog item's summary and its long-form body as read-only
 * markdown, with `{{placeholder}}` tokens highlighted. An item carrying more
 * than one file, at any depth, gets a hierarchical selector between the
 * description and body. The whole tab scrolls, with the selector pinned at
 * its top edge once the description has scrolled away.
 */
export const ContentTab: FC<ContentTabProps> = ({
  content,
  description,
  files,
  selectedFileId,
  onSelectFile,
  isFileLoading = false,
  expandedFolderIds = new Set<string>(),
  onToggleFolder = noop,
  isFileSelectorOpen = false,
  onFileSelectorOpenChange = noop,
  fileSelectorAriaLabel = 'Select file',
  fileCountLabel = (count) => `${count} files`,
  fileLoadingLabel = 'Loading file',
  fileUnsupportedLabel = 'Preview is not supported for this file',
  filePreview,
  filePreviewContent,
  renderFileTree,
  detailsStyles,
  markdownLabels,
}) => {
  const bodyClassName =
    detailsStyles?.typography?.contentClassName ?? 'dial-small-text';
  const headingClassName =
    detailsStyles?.typography?.contentHeadingClassName ??
    'dial-small-semi-text';
  const fileCountClassName =
    detailsStyles?.typography?.contentFileCountClassName ?? 'dial-tiny-text';

  const fileSelectorTriggerId = useId();

  const hasDescription = description != null && description !== '';

  const fileNodes = files ?? [];
  /* A single file is the body itself — a selector with one option is noise. */
  const hasFileChoice = countFileNodes(fileNodes) > 1;
  const selectedFileName = findContentNodeName(fileNodes, selectedFileId) ?? '';

  const handleSelectFile = (fileId: string) => {
    onSelectFile?.(fileId);
    onFileSelectorOpenChange(false);
  };

  const fileTreeProps: CatalogContentFileTreeRenderProps = {
    nodes: fileNodes,
    selectedFileId,
    expandedFolderIds,
    onToggleFolder,
    onSelectFile: handleSelectFile,
    onClose: () => onFileSelectorOpenChange(false),
    ariaLabel: fileSelectorAriaLabel,
    rowNameClassName: bodyClassName,
  };

  /*
   * The skeleton replaces the preview for the whole load, so a stale preview
   * or the base content never shows under the newly-selected file's name.
   */
  const {
    showPlaceholder,
    showSkeleton,
    placeholderClassName,
    showContent,
    contentClassName,
  } = useSkeletonTiming(isFileLoading, { crossfade: true });

  const previewToRender: CatalogContentFilePreview = filePreview ?? {
    type: CatalogContentPreviewType.Markdown,
    text: content,
  };

  const renderPreview = () => {
    if (filePreviewContent != null) return filePreviewContent;

    switch (previewToRender.type) {
      case CatalogContentPreviewType.Markdown:
        return (
          <MarkdownWithPlaceholders
            content={previewToRender.text}
            headingClassName={headingClassName}
            {...markdownLabels}
          />
        );
      case CatalogContentPreviewType.Text:
        return (
          <MarkdownCodeBlock
            language={previewToRender.language ?? ''}
            value={previewToRender.text}
            copyLabel={markdownLabels?.codeBlockCopyLabel}
            copiedLabel={markdownLabels?.codeBlockCopiedLabel}
            hideDownload
          />
        );
      case CatalogContentPreviewType.Image:
        return (
          <img
            src={previewToRender.url}
            alt={selectedFileName}
            className="max-w-full"
          />
        );
      case CatalogContentPreviewType.Unsupported:
        return <p className="m-0">{fileUnsupportedLabel}</p>;
    }
  };

  return (
    <div
      className="flex h-full min-h-0 min-w-0 flex-col gap-4 overflow-y-auto pb-6"
      style={buildCssVars({
        '--cat-details-bg': detailsStyles?.colors?.background,
      })}
    >
      {hasDescription && (
        <>
          <p
            className={mergeClasses(
              'm-0 shrink-0 wrap-break-word',
              DETAILS_PADDING_INLINE_CLASS,
              bodyClassName,
            )}
          >
            {description}
          </p>
          <div className={mergeClasses('shrink-0', styles.divider)} />
        </>
      )}

      {hasFileChoice && (
        <div
          className={mergeClasses(
            'sticky top-0 z-10 flex min-h-10 shrink-0 items-center gap-3',
            DETAILS_PADDING_INLINE_CLASS,
            styles.fileSelector,
          )}
        >
          <Dropdown
            open={isFileSelectorOpen}
            onOpenChange={onFileSelectorOpenChange}
            trigger={[]}
            matchReferenceWidth={false}
            listClassName="w-[280px] shadow-md"
            placement="bottom-start"
            /* The file tree is a `role="tree"` of its own, not menu items. */
            overlayRole={DropdownOverlayRole.None}
            renderOverlay={() =>
              renderFileTree ? (
                renderFileTree(fileTreeProps)
              ) : (
                <ContentFileTree
                  {...fileTreeProps}
                  colors={{
                    rowHoverBackground:
                      detailsStyles?.colors?.contentFileTreeRowHoverBackground,
                    rowSelectedBackground:
                      detailsStyles?.colors
                        ?.contentFileTreeRowSelectedBackground,
                  }}
                />
              )
            }
          >
            <InlineSelectTrigger
              id={fileSelectorTriggerId}
              label={selectedFileName}
              size={ElementSize.Small}
              isOpen={isFileSelectorOpen}
              onClick={() => onFileSelectorOpenChange(!isFileSelectorOpen)}
            />
          </Dropdown>
          <span
            className={mergeClasses(
              'shrink-0',
              fileCountClassName,
              styles.fileCount,
            )}
          >
            {fileCountLabel(countFileNodes(fileNodes))}
          </span>
        </div>
      )}

      {/*
       * With a selector, the body shows one of several files — name it after
       * the trigger, which already carries the selected file name, so the
       * preview is identifiable without duplicating that text.
       */}
      {/*
       * The preview slot holds the skeleton and the preview. It is `relative`
       * and unpadded, so the leaving skeleton is laid exactly over the preview
       * it crossfades into; each carries its own padding. As a one-column grid
       * its single row fills the slot's minimum height, and the stretched
       * preview wrapper gives a full-height host viewer a definite height.
       */}
      <div
        role={hasFileChoice ? 'region' : undefined}
        aria-labelledby={hasFileChoice ? fileSelectorTriggerId : undefined}
        className={mergeClasses(
          'relative grid min-w-0 shrink-0 grid-cols-1 text-start',
          /*
           * Viewport-based viewers still get a full tab-height surface, but
           * it scrolls with the description instead of shrinking below it.
           */
          filePreviewContent != null && 'min-h-full',
        )}
      >
        {/* Always mounted so the region exists before the file starts loading; the text waits until the skeleton is drawn. */}
        <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
          {showSkeleton ? fileLoadingLabel : ''}
        </LiveRegion>
        {showPlaceholder && (
          <ContentPreviewSkeleton
            className={mergeClasses(
              DETAILS_PADDING_INLINE_CLASS,
              placeholderClassName,
            )}
          />
        )}
        {showContent && (
          <div
            className={mergeClasses(
              'min-w-0',
              DETAILS_PADDING_INLINE_CLASS,
              filePreviewContent == null && 'wrap-break-word',
              filePreviewContent == null && styles.body,
              filePreviewContent == null && bodyClassName,
              contentClassName,
            )}
          >
            {renderPreview()}
          </div>
        )}
      </div>
    </div>
  );
};
