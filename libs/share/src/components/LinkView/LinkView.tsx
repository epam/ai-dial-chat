import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  GhostIconButton,
  Input,
  LiveRegion,
  LiveRegionElement,
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_BAR_WIDTHS,
  Skeleton,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
  type UseSkeletonTimingResult,
} from '@epam/ai-dial-ui-kit';
import { IconCheck, IconCopy } from '@tabler/icons-react';
import { FC } from 'react';
import styles from '../SharePopover/SharePopover.module.scss';

/** Props for {@link LinkView}. */
interface LinkViewProps {
  /** The share URL shown in the read-only input; `undefined` until the link exists. */
  url: string | undefined;
  /** `aria-label` for the URL input. */
  linkAriaLabel: string;
  /** Whether the URL was just copied to the clipboard. */
  isCopied: boolean;
  /** Copy button default label, used for its `aria-label`/tooltip. */
  copyButtonLabel: string;
  /** Copy button label after copying, used for its `aria-label`/tooltip. */
  copiedButtonLabel: string;
  /** Called when the Copy button is clicked. */
  onCopy: () => void;
  /** The popover's skeleton timing for the link request: the URL is a skeleton bar until `showContent`. */
  timing: UseSkeletonTimingResult;
}

/** Pill-shaped read-only URL field with an icon-only copy-to-clipboard button. */
export const LinkView: FC<LinkViewProps> = ({
  url,
  linkAriaLabel,
  isCopied,
  copyButtonLabel,
  copiedButtonLabel,
  onCopy,
  timing: {
    showPlaceholder,
    placeholderClassName,
    showContent,
    contentClassName,
  },
}) => (
  <>
    <div
      className={mergeClasses(
        'flex items-center gap-3 rounded-full px-4 py-2',
        styles.linkRow,
      )}
    >
      {/* Only the URL is loaded data: the pill and Copy stay real. The slot is padding-free, so the leaving skeleton lies exactly over the field. */}
      <div className="relative min-w-0 flex-1">
        {showPlaceholder && (
          /* `h-10` is the height of the kit Input field the bar stands in for, so the pill does not change height when the link arrives. */
          <SkeletonShimmer
            className={mergeClasses(
              'flex h-10 items-center',
              placeholderClassName,
            )}
          >
            <Skeleton
              variant={SkeletonVariant.Text}
              tone={SkeletonTone.Sunken}
              width={SKELETON_BAR_WIDTHS[2]}
              height={SKELETON_BAR_HEIGHT}
              className={SKELETON_BAR_CLASS_NAME}
            />
          </SkeletonShimmer>
        )}
        {showContent && url != null && (
          <div className={contentClassName}>
            <Input
              readOnly
              value={url}
              aria-label={linkAriaLabel}
              containerClassName="min-w-0"
              wrapperClassName="border-0 bg-transparent px-0 outline-hidden"
            />
          </div>
        )}
      </div>
      <GhostIconButton
        icon={
          isCopied ? (
            <IconCheck
              size={DIAL_ICON_SIZE.LG}
              aria-hidden
              stroke={DIAL_KIT_ICON_STROKE}
            />
          ) : (
            <IconCopy
              size={DIAL_ICON_SIZE.LG}
              aria-hidden
              stroke={DIAL_KIT_ICON_STROKE}
            />
          )
        }
        aria-label={isCopied ? copiedButtonLabel : copyButtonLabel}
        tooltipProps={{
          tooltip: isCopied ? copiedButtonLabel : copyButtonLabel,
        }}
        /* Nothing to copy until the link the user sees exists. */
        disabled={!showContent || url == null}
        onClick={onCopy}
      />
    </div>
    {/* Screen-reader-only announcement: button label change is visual-only. */}
    <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
      {isCopied ? copiedButtonLabel : ''}
    </LiveRegion>
  </>
);
