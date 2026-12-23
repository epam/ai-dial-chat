import {
  buildCssVars,
  mergeClasses,
  useCodeCopy,
  useIsVerticallyClamped,
} from '@epam/ai-dial-chat-shared';
import {
  LiveRegion,
  LiveRegionPoliteness,
  Skeleton,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import {
  type FC,
  type KeyboardEvent,
  memo,
  useEffect,
  useRef,
  useState,
} from 'react';
import { SHARE_CLASS } from '../../constants/public-class-names';
import type { SharePopoverProps } from '../../models/share-popover-props';
import { ShareLinkAccess, SharePopoverView } from '../../types/share';
import {
  focusFirstInteractiveElement,
  getInteractiveElements,
} from '../../utils/focus';
import { AccessControl } from '../AccessControl/AccessControl';
import { LinkView } from '../LinkView/LinkView';
import { QrActions } from '../QrActions/QrActions';
import { QrCode } from '../QrCode/QrCode';
import styles from './SharePopover.module.scss';
import {
  LINK_BUTTON_ID,
  QR_BUTTON_ID,
  SharePopoverHeader,
} from './SharePopoverHeader';

/**
 * Quick share popover: general link access, copy-to-clipboard, and an
 * in-place QR view-swap — no route change, one surface.
 *
 * All runtime data is received via props; this component makes no API calls.
 */
const SharePopover: FC<SharePopoverProps> = ({
  url,
  isLoading,
  error,
  access,
  canEditAccess,
  onAccessChange,
  onClose,
  labels,
  dependenciesSlot,
  className,
  styles: stylesProp,
}) => {
  const colors = stylesProp?.colors;
  const typography = stylesProp?.typography;

  const cssVars = buildCssVars({
    '--shp-access-trigger-bg': colors?.accessTriggerBackground,
    '--shp-access-trigger-border': colors?.accessTriggerBorder,
    '--shp-access-trigger-border-hover': colors?.accessTriggerBorderHover,
    '--shp-access-trigger-border-focus': colors?.accessTriggerBorderFocus,
    '--shp-access-trigger-text': colors?.accessTriggerText,
    '--shp-title-text': colors?.titleText,
    '--shp-link-icon-bg': colors?.linkIconBackground,
    '--shp-link-icon-text': colors?.linkIconText,
    '--shp-anyone-title': colors?.anyoneTitle,
    '--shp-anyone-subtitle': colors?.anyoneSubtitle,
    '--shp-access-chevron': colors?.accessChevron,
    '--shp-link-row-bg': colors?.linkRowBackground,
    '--shp-link-text': colors?.linkText,
    '--shp-error-text': colors?.errorText,
    '--shp-note-text': colors?.noteText,
    '--shp-divider': colors?.divider,
    '--shp-bg': colors?.background,
  });
  /*
   * The access menu renders in a floating portal outside this popover, so a
   * custom property set on the popover root never cascades to its rows; the
   * menu's own vars travel on the menu panel instead.
   */
  const accessMenuStyle = buildCssVars({
    '--shp-menu-item-label': colors?.menuItemLabel,
  });
  const {
    title = 'Share',
    qrButtonLabel = 'QR',
    linkLabel = 'Link',
    anyoneWithLinkTitle = 'Anyone with the link',
    anyoneWithLinkSubtitle = 'in your organization',
    accessAriaLabel = 'Link access level',
    accessViewLabel = 'Can view',
    accessEditLabel = 'Can edit',
    visibilityNote = 'This deployment and its updates will be visible to users with the link.',
    visibilityNoteEdit = 'Anyone with the link will be able to view and edit this deployment.',
    copyButtonLabel = 'Copy',
    copiedButtonLabel = 'Copied',
    linkAriaLabel = 'Share link',
    expiryNote,
    qrCodeAriaLabel = 'QR code for the share link',
    qrCopyButtonLabel = 'Copy',
    qrCopiedButtonLabel = 'Copied',
    qrDownloadButtonLabel = 'Download',
    qrDownloadFileName = 'share-qr-code.png',
    loadingLabel = 'Creating share link…',
    errorTitle = 'Couldn’t create the share link. Please try again.',
    nestedItemsNote,
    dependenciesRegionLabel = 'What the link includes',
  } = labels ?? {};

  const [view, setView] = useState(SharePopoverView.Link);
  const { ref: dependenciesRef, isClamped: isDependenciesScrollable } =
    useIsVerticallyClamped<HTMLDivElement>(dependenciesSlot);
  const { isCopied, copy } = useCodeCopy(url ?? '');
  const qrSvgRef = useRef<SVGSVGElement>(null);

  /*
   * Only the link (its URL, its QR code and its expiry) is loaded data; the
   * access control, the notes and the actions stay real while it loads.
   */
  const timing = useSkeletonTiming(isLoading, { crossfade: true });
  const {
    showSkeleton,
    showPlaceholder,
    placeholderClassName,
    showContent,
    contentClassName,
  } = timing;
  const hasError = showContent && error != null;
  const isLinkReady = showContent && url != null;

  /*
   * A new access level creates a new link. Until it arrives the trigger and
   * the note follow the user's choice, not the link being replaced.
   */
  const [requestedAccess, setRequestedAccess] = useState<
    ShareLinkAccess[] | null
  >(null);
  useEffect(() => {
    if (!isLoading) setRequestedAccess(null);
  }, [isLoading]);
  const shownAccess =
    isLoading && requestedAccess != null ? requestedAccess : access;
  const handleAccessChange = (next: ShareLinkAccess[]) => {
    setRequestedAccess(next);
    onAccessChange(next);
  };

  /*
   * Focus returns to the trigger on close without help: the kit's focus
   * manager moves it to the first tabbable element of the dropdown anchor.
   */
  const [isAccessOpen, setIsAccessOpen] = useState(false);
  const handleAccessOpenChange = (next: boolean) => setIsAccessOpen(next);

  const containerRef = useRef<HTMLDivElement>(null);

  /*
   * Moves focus to the popover's first control as soon as it opens, so the
   * keyboard user lands on a visibly focused element rather than on the
   * outline-less popover root. The deferred pass re-runs only if the host's
   * own focus management pulled focus back out in the same tick.
   */
  useEffect(() => {
    focusFirstInteractiveElement(containerRef.current);
    const timeoutId = setTimeout(() => {
      if (!containerRef.current?.contains(document.activeElement)) {
        focusFirstInteractiveElement(containerRef.current);
      }
    }, 0);
    return () => clearTimeout(timeoutId);
  }, []);

  const isFirstRenderRef = useRef(true);
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    const idToFocus =
      view === SharePopoverView.Qr ? LINK_BUTTON_ID : QR_BUTTON_ID;
    document.getElementById(idToFocus)?.focus();
  }, [view]);

  /*
   * Traps Tab within the popover: inside the open access menu, cycles between
   * its own options (which live in a floating-ui portal, so they're outside
   * `containerRef`'s DOM subtree — the key event still reaches this handler
   * through the React tree); otherwise cycles within the popover's own
   * controls.
   */
  const trapTab = (e: KeyboardEvent<HTMLDivElement>) => {
    const menu = (e.target as HTMLElement).closest('[role="menu"]');
    const scope = menu
      ? Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitemradio"]'))
      : getInteractiveElements(containerRef.current);
    if (scope.length === 0) return;

    e.preventDefault();
    const currentIndex = scope.indexOf(document.activeElement as HTMLElement);
    const delta = e.shiftKey ? -1 : 1;
    const nextIndex =
      currentIndex === -1
        ? 0
        : (currentIndex + delta + scope.length) % scope.length;
    scope[nextIndex]?.focus();
  };

  /*
   * Owns Escape handling entirely so the first Escape in QR view returns
   * to the link view instead of closing the popover outright.
   */
  const handleKeyDownCapture = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Tab') {
      trapTab(e);
      return;
    }
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    if (isAccessOpen) {
      e.preventDefault();
      handleAccessOpenChange(false);
      return;
    }
    if (view === SharePopoverView.Qr) {
      e.preventDefault();
      setView(SharePopoverView.Link);
    } else {
      onClose();
    }
  };

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      style={cssVars}
      className={mergeClasses(
        'flex w-96 flex-col gap-3 rounded-xl px-6 pt-4 pb-6 shadow-lg outline-hidden',
        styles.popover,
        className,
        SHARE_CLASS.popover,
      )}
      onKeyDownCapture={handleKeyDownCapture}
    >
      <SharePopoverHeader
        title={title}
        view={view}
        qrButtonLabel={qrButtonLabel}
        linkLabel={linkLabel}
        onViewChange={setView}
      />

      <div className={mergeClasses('-mt-1.5 h-px w-full', styles.divider)} />

      {/* Mounted with the popover rather than with the skeleton, so the loading text lands in a region that already exists and is announced; set only once the skeleton is drawn, so a fast link announces nothing. */}
      <LiveRegion visuallyHidden>
        {showSkeleton ? loadingLabel : null}
      </LiveRegion>

      <AccessControl
        anyoneWithLinkTitle={anyoneWithLinkTitle}
        anyoneWithLinkSubtitle={anyoneWithLinkSubtitle}
        access={shownAccess}
        canEditAccess={canEditAccess}
        accessViewLabel={accessViewLabel}
        accessEditLabel={accessEditLabel}
        accessAriaLabel={accessAriaLabel}
        isOpen={isAccessOpen}
        onOpenChange={handleAccessOpenChange}
        onAccessChange={handleAccessChange}
        menuStyle={accessMenuStyle}
        titleClassName={typography?.anyoneTitleClassName}
        subtitleClassName={typography?.anyoneSubtitleClassName}
        accessTriggerLabelClassName={typography?.accessTriggerLabelClassName}
      />
      <p
        className={mergeClasses(
          typography?.noteClassName ?? 'dial-tiny-text',
          styles.note,
        )}
      >
        {canEditAccess && shownAccess.includes(ShareLinkAccess.Edit)
          ? visibilityNoteEdit
          : visibilityNote}
      </p>

      {nestedItemsNote != null && (
        <p
          className={mergeClasses(
            typography?.nestedItemsNoteClassName ?? 'dial-tiny-semi-text',
            styles.note,
          )}
        >
          {nestedItemsNote}
        </p>
      )}

      {!hasError &&
        (view === SharePopoverView.Qr ? (
          <>
            {/* The QR code is the link drawn as an image; the slot is padding-free so the leaving skeleton lies exactly over it. */}
            <div className="relative self-center">
              {showPlaceholder && (
                <SkeletonShimmer
                  className={mergeClasses('rounded-lg', placeholderClassName)}
                >
                  {/* `size-40` and `rounded-lg` are the frame of `QrCode`, which the block stands in for. */}
                  <Skeleton
                    variant={SkeletonVariant.Rectangular}
                    tone={SkeletonTone.Sunken}
                    className="size-40 rounded-lg"
                  />
                </SkeletonShimmer>
              )}
              {showContent && url != null && (
                <div className={contentClassName}>
                  <QrCode
                    value={url}
                    labels={{ ariaLabel: qrCodeAriaLabel }}
                    svgRef={qrSvgRef}
                  />
                </div>
              )}
            </div>
            <QrActions
              url={url ?? ''}
              getSvg={() => qrSvgRef.current}
              copyLabel={qrCopyButtonLabel}
              copiedLabel={qrCopiedButtonLabel}
              downloadLabel={qrDownloadButtonLabel}
              downloadFileName={qrDownloadFileName}
              disabled={!isLinkReady}
            />
          </>
        ) : (
          <LinkView
            url={url}
            linkAriaLabel={linkAriaLabel}
            isCopied={isCopied}
            copyButtonLabel={copyButtonLabel}
            copiedButtonLabel={copiedButtonLabel}
            onCopy={copy}
            timing={timing}
          />
        ))}

      {/* Mounted with the popover, before the link request fails, so the failure is announced; out of the column gap while empty. */}
      <LiveRegion politeness={LiveRegionPoliteness.Assertive}>
        {hasError && (
          <p
            className={mergeClasses(
              typography?.errorClassName ?? 'dial-tiny-text',
              'py-6 text-center',
              styles.errorText,
              contentClassName,
            )}
          >
            {errorTitle}
          </p>
        )}
      </LiveRegion>

      {/* The expiry comes with the link, so it waits for it. */}
      {showContent && error == null && expiryNote != null && (
        <p
          className={mergeClasses(
            typography?.noteClassName ?? 'dial-tiny-text',
            styles.note,
            contentClassName,
          )}
        >
          {expiryNote}
        </p>
      )}

      {dependenciesSlot != null && (
        /*
         * The one scroller of the slot: the host's headings, lists and notices scroll together, and `*:shrink-0` keeps every child at its content height so none can be squeezed to nothing.
         * Out of the column gap while it holds only visually hidden live regions, so an item with nothing to list gains no empty space.
         * `overflow-x-clip` keeps the sideways clip without a second scroller.
         * It is a labelled, focusable region only while its content overflows, because the popover's Tab trap cycles through `[tabindex]` elements and an empty or fitting region must not be a tab stop.
         */
        <div
          ref={dependenciesRef}
          role={isDependenciesScrollable ? 'region' : undefined}
          aria-label={
            isDependenciesScrollable ? dependenciesRegionLabel : undefined
          }
          tabIndex={isDependenciesScrollable ? 0 : undefined}
          className="-mt-3 flex max-h-[40vh] min-h-0 max-w-full min-w-0 flex-col gap-3 overflow-x-clip overflow-y-auto *:shrink-0 has-[>:not(.sr-only)]:mt-0"
        >
          {dependenciesSlot}
        </div>
      )}
    </div>
  );
};

export default memo(SharePopover);
