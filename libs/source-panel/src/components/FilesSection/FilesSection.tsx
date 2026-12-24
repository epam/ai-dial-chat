import {
  AttachmentCard,
  usePreviewSkeletonAnnouncement,
} from '@epam/ai-dial-attachment-input';
import type { DisplayAttachment } from '@epam/ai-dial-chat-shared';
import { mergeClasses } from '@epam/ai-dial-chat-shared';
import { LiveRegion, LiveRegionElement } from '@epam/ai-dial-ui-kit';
import { memo, type FC } from 'react';

/** Props for the FilesSection component. */
interface FilesSectionProps {
  /** List of attachments to display. Renders nothing when empty. */
  attachments: DisplayAttachment[];
  /** Heading text rendered above the attachment grid. */
  title: string;
  /** Current search query — used to highlight matches in attachment names. */
  searchQuery?: string;
  /** CSS class applied to the section heading. Defaults to `'dial-body-semi-text'`. */
  titleClassName?: string;
  /** Extra class name(s) merged onto the section root. */
  className?: string;
  /** Extra class name(s) merged after the default layout classes of the attachment list, so a host can change the column layout. */
  listClassName?: string;
  /** Called when the user clicks an attachment card. */
  onAttachmentClick?: (attachment: DisplayAttachment) => void;
  /** Accessible label for the attachment click action, forwarded to `AttachmentCard`. */
  attachmentClickLabel?: string;
  /** Announced once for the section while any image tile's preview skeleton is drawn. Defaults to `'Loading image'`. */
  attachmentImageLoadingLabel?: string;
  /** Text for a refused image tile. */
  blockedImageLabel?: string;
}

/** Attachment grid section (uploaded or generated files) rendered inside `ConversationSourcesPanel`. Renders nothing when `attachments` is empty. */
const FilesSection: FC<FilesSectionProps> = ({
  attachments,
  title,
  searchQuery,
  titleClassName = 'dial-body-semi-text',
  className,
  listClassName,
  onAttachmentClick,
  attachmentClickLabel,
  attachmentImageLoadingLabel = 'Loading image',
  blockedImageLabel,
}) => {
  const { hasDrawnPreviewSkeleton, handlePreviewSkeletonChange } =
    usePreviewSkeletonAnnouncement();
  if (attachments.length === 0) {
    return null;
  }

  return (
    <section className={mergeClasses('mb-6', className)}>
      <h2 className={mergeClasses(titleClassName, 'mb-3')}>{title}</h2>
      {/* The section announces its images' loading once, not one announcement per tile. */}
      <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
        {hasDrawnPreviewSkeleton ? attachmentImageLoadingLabel : ''}
      </LiveRegion>
      <div
        role="list"
        className={mergeClasses(
          'grid grid-cols-[repeat(auto-fill,minmax(100px,1fr))] gap-3',
          listClassName,
        )}
      >
        {attachments.map((att, index) => (
          <div key={`${att.id}-${index}`} role="listitem">
            <AttachmentCard
              attachment={att}
              searchQuery={searchQuery}
              onClick={
                onAttachmentClick ? () => onAttachmentClick(att) : undefined
              }
              labels={{ clickLabel: attachmentClickLabel, blockedImageLabel }}
              onPreviewSkeletonChange={handlePreviewSkeletonChange}
            />
          </div>
        ))}
      </div>
    </section>
  );
};

export default memo(FilesSection);
