import {
  AttachmentType,
  DisplayAttachment,
  mergeClasses,
} from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  Skeleton,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
  Spinner,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import { IconPhotoOff } from '@tabler/icons-react';
import { CSSProperties, type FC, useEffect, useMemo } from 'react';
import {
  ATTACHMENT_TILE_BASE_CLASS,
  ATTACHMENT_TILE_FOCUS_RING_CLASS,
} from '../../../constants/attachment-group';
import { ATTACHMENT_INPUT_CLASS } from '../../../constants/public-class-names';
import {
  LazyImageLoadStatus,
  useLazyImageLoad,
} from '../../../hooks/useLazyImageLoad';
import type {
  AttachmentCardLabels,
  AttachmentCardStyles,
} from '../../../models/attachment-card';
import { getAttachmentCardState } from '../../../utils/attachment';
import { DownloadAction, RemoveAction } from './Actions';
import styles from './Attachment.module.scss';

interface ImageAttachmentProps {
  attachment: DisplayAttachment;
  onExpand?: (attachmentId: string) => void;
  onClick?: (attachmentId: string) => void;
  onRemove?: (attachmentId: string) => void;
  labels?: AttachmentCardLabels;
  styles?: AttachmentCardStyles;
  cssVars?: CSSProperties;
  onDownload?: (id: string) => void;
  /** Whether this attachment is the one currently open in the canvas panel. Renders the tile's selected visual state. */
  isSelected?: boolean;
  /** Reports whether the preview skeleton is drawn; when given, the tile announces nothing itself. */
  onPreviewSkeletonChange?: (id: string, isShown: boolean) => void;
}

/** Square tile for a single image attachment inside the composer tray. */
export const ImageAttachment: FC<ImageAttachmentProps> = ({
  attachment,
  onExpand,
  onClick,
  labels,
  onRemove,
  cssVars,
  onDownload,
  styles: cardStyles,
  isSelected,
  onPreviewSkeletonChange,
}) => {
  const {
    clickLabel = 'Open attachment',
    expandLabel = 'Expand pasted text',
    removeLabel = 'Remove attachment',
    downloadLabel = 'Download attachment',
    uploadingLabel = 'Uploading',
    loadingLabel = 'Loading image',
  } = labels ?? {};
  const { className } = cardStyles ?? {};
  const { id, name } = attachment;
  const imageSrc = attachment.previewUrl ?? attachment.url;
  const isPasted = attachment.type === AttachmentType.Pasted;
  const isExpandable = isPasted && onExpand !== undefined;

  const { isLoading, isError, isImage } = useMemo(
    () => getAttachmentCardState(attachment),
    [attachment],
  );

  const isClickable =
    onClick !== undefined && !isExpandable && !isLoading && !isError;
  /*
   * The tile is a button only when activating it does something; otherwise it
   * is a plain element so it adds no unnamed, no-op Tab stop.
   */
  const hasAction = isExpandable || isClickable;
  const canDownload = !!onDownload && !isLoading;
  /* See FileAttachment: the tile ring stands for a lone action's focus. */
  const isProxyFocus =
    !hasAction && Number(!!onRemove) + Number(canDownload) === 1;

  const { imageRef, imageLoadStatus } = useLazyImageLoad({
    enabled: isImage,
    src: imageSrc,
  });
  /* Each tile is its own load. A cached image settles within the show delay, so it never flashes the skeleton. */
  const isPreviewLoading =
    isImage &&
    imageLoadStatus !== LazyImageLoadStatus.Loaded &&
    imageLoadStatus !== LazyImageLoadStatus.Error;
  const {
    showSkeleton,
    showPlaceholder,
    placeholderClassName,
    showContent,
    contentClassName,
  } = useSkeletonTiming(isPreviewLoading, { crossfade: true });
  /* Reported while drawn and withdrawn on unmount, so a removed tile never keeps its list announcing. */
  useEffect(() => {
    if (!onPreviewSkeletonChange || !showSkeleton) return;
    onPreviewSkeletonChange(id, true);
    return () => onPreviewSkeletonChange(id, false);
  }, [id, onPreviewSkeletonChange, showSkeleton]);
  const isLoadingAnnounced = showSkeleton && !onPreviewSkeletonChange;
  const isPreviewShown =
    showContent && imageLoadStatus === LazyImageLoadStatus.Loaded;
  const isPreviewFailed =
    showContent && imageLoadStatus === LazyImageLoadStatus.Error;

  const handleCardClick = (): void => {
    if (isExpandable && onExpand) {
      onExpand(id);
    } else if (isClickable && onClick) {
      onClick(id);
    }
  };

  const cardClassName = mergeClasses(
    ATTACHMENT_TILE_BASE_CLASS,
    'group/attachment-tile',
    hasAction && 'cursor-pointer',
    styles.tile,
    isSelected && styles.selected,
    isLoading && styles.loading,
    isProxyFocus && styles.proxyFocus,
    ATTACHMENT_TILE_FOCUS_RING_CLASS,
    className,
    ATTACHMENT_INPUT_CLASS.tile,
    isSelected && ATTACHMENT_INPUT_CLASS.tileSelected,
  );

  return (
    <div className={cardClassName} aria-busy={isLoading} style={cssVars}>
      <div className="relative h-full w-full overflow-hidden">
        <div className="absolute inset-e-1 top-1 z-10 flex">
          {onRemove && (
            <RemoveAction
              ariaLabel={removeLabel}
              onClick={onRemove}
              id={id}
              className={styles.imageActionButton}
              isAlwaysVisible={isLoading}
            />
          )}
          {canDownload && (
            <DownloadAction
              ariaLabel={downloadLabel}
              onClick={onDownload}
              id={id}
              className={styles.imageActionButton}
            />
          )}
        </div>
        {showPlaceholder && (
          /* The tile is the image's slot, so the block fills it. While the file uploads the spinner below is the one moving indicator, so the shimmer holds still. */
          <SkeletonShimmer
            active={!isLoading}
            label={isLoadingAnnounced ? loadingLabel : undefined}
            className={mergeClasses(
              'absolute inset-0 rounded-xl',
              placeholderClassName,
            )}
          >
            <Skeleton
              variant={SkeletonVariant.Rectangular}
              tone={SkeletonTone.Sunken}
              className="size-full rounded-xl"
            />
          </SkeletonShimmer>
        )}
        {isPreviewFailed && (
          /* A broken preview is a settled state, not a skeleton: the tile shows a crossed-out photo. */
          <div className="absolute inset-0 flex items-center justify-center">
            <IconPhotoOff
              size={DIAL_ICON_SIZE.LG}
              className={styles.placeholderIcon}
              aria-hidden
              stroke={DIAL_KIT_ICON_STROKE}
            />
          </div>
        )}
        {/* Mounted for the whole load, because the browser loads only an image in the DOM; it stays transparent until the preview is shown, then fades in. */}
        <img
          ref={imageRef}
          src={imageSrc}
          alt={name}
          loading="lazy"
          decoding="async"
          className={mergeClasses(
            'h-full w-full rounded-xl object-cover',
            isPreviewShown ? contentClassName : 'opacity-0',
          )}
        />
        {/* A sibling of the corner actions rather than a role on the tile, so
            no control is nested inside another (WCAG 4.1.2). The button exists
            only when activating it does something. */}
        {hasAction && (
          <button
            type="button"
            aria-label={isExpandable ? expandLabel : clickLabel}
            /* The selected state is a toggle only for an `onClick` tile, not an expandable pasted one. */
            aria-pressed={isClickable ? isSelected : undefined}
            onClick={handleCardClick}
            className={mergeClasses(
              'absolute inset-0 cursor-pointer rounded-xl',
              styles.tileAction,
            )}
          />
        )}
        {isLoading && (
          /* Same indeterminate progressbar as FileAttachment's upload overlay. */
          <div
            role="progressbar"
            aria-label={uploadingLabel}
            className={mergeClasses(
              'absolute inset-0 flex items-center justify-center rounded-xl',
              styles.track,
            )}
          >
            {/* The progressbar already names the state; the kit Spinner would add its own English "Loading" status. */}
            <span aria-hidden className="flex">
              <Spinner size={32} />
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
