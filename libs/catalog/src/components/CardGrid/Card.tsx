import {
  buildCssVars,
  FeaturedChip,
  MarkdownRenderer,
  MarkdownRendererClassNames,
  mergeClasses,
} from '@epam/ai-dial-chat-shared';
import { CardShell, ElementSize, FolderPath } from '@epam/ai-dial-ui-kit';
import {
  FC,
  KeyboardEvent,
  MouseEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { CATALOG_CLASS } from '../../constants/public-class-names';
import type { CardProps } from '../../models/card-props';
import { DeploymentSize } from '../../types/deployment-icon-size';
import { getCatalogItemDisplayType } from '../../utils/catalog-tabs';
import { AppIdentity } from '../AppIdentity/AppIdentity';
import { CredentialsBadge } from '../CredentialsBadge/CredentialsBadge';
import { StarToggleButton } from '../StarToggleButton/StarToggleButton';
import { TopicsLine } from '../TopicTag/TopicTag';
import styles from './CardGrid.module.scss';

const DESCRIPTION_MARKDOWN_COMPONENTS = { img: () => null };

const isLinkEvent = (
  event: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>,
): boolean =>
  event.target instanceof Element && event.target.closest('a') !== null;

/*
 * React bubbles events from a portal through its React ancestors, so a click
 * or key press inside anything the card portals out of its own DOM would
 * otherwise reach the card's own handlers and open the details.
 */
const isOutsideCardEvent = (
  event: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>,
): boolean =>
  !(event.target instanceof Node) ||
  !event.currentTarget.contains(event.target);

/** Browse grid card: AppIdentity header (name with the version below, no type label) + description + topic chips + breadcrumbs + star. */
export const Card: FC<CardProps> = ({
  item,
  query = '',
  onClick,
  initialIsStarred = false,
  onToggle,
  isFavoriteVisible,
  featuredLabel = 'Featured',
  addToFavoritesAriaLabel = 'Add to favorites',
  removeFromFavoritesAriaLabel = 'Remove from favorites',
  isSelected = false,
  className,
  styles: cardStyles,
  credentialsBadgeLoggedOutLabel,
  noFolderLabel = 'No folder',
  isReadonly = false,
  markdownLabels,
  activeTab,
}) => {
  const [isStarred, setIsStarred] = useState(initialIsStarred);
  const displayType = getCatalogItemDisplayType(item, activeTab);

  /*
   * Resyncs local optimistic state when the caller's `favoriteIds` reverts
   * after a failed toggle request — without this, the star stays stuck on
   * whatever the user last clicked ([#7924](https://github.com/epam/ai-dial-chat/issues/7924)).
   */
  useEffect(() => {
    setIsStarred(initialIsStarred);
  }, [item.id, initialIsStarred]);

  const descriptionClassName =
    cardStyles?.typography?.descriptionClassName ?? 'dial-small-paragraph-text';

  /*
   * Memoized so `MarkdownRenderer`'s `memo` holds: a fresh object on every
   * render re-ran the whole markdown pipeline for every visible card each
   * time the grid re-rendered (a favorite toggled, the selection changed).
   */
  const descriptionClassNames = useMemo(
    (): MarkdownRendererClassNames => ({
      p: descriptionClassName,
      ul: descriptionClassName,
      ol: descriptionClassName,
      h1: descriptionClassName,
      h2: descriptionClassName,
      h3: descriptionClassName,
      h4: descriptionClassName,
      h5: descriptionClassName,
      h6: descriptionClassName,
    }),
    [descriptionClassName],
  );

  const featuredChipClassName = cardStyles?.typography?.featuredChipClassName;
  const folderLabelClassName =
    cardStyles?.typography?.folderLabelClassName ?? 'dial-tiny-text';
  const folderLeafClassName =
    cardStyles?.typography?.folderLeafClassName ?? 'dial-tiny-semi-text';

  const cssVars = buildCssVars({
    '--cg-description-text': cardStyles?.colors?.textSecondary,
    '--cg-selected-border': cardStyles?.colors?.selectedBorder,
    '--cg-selected-bg': cardStyles?.colors?.selectedBackground,
    '--cg-footer-border': cardStyles?.colors?.footerBorder,
    '--cg-focus-outline': cardStyles?.colors?.focusOutline,
  });

  const isFeaturedVisible = !isReadonly && item.isFeatured === true;
  const isStarVisible = !isReadonly && isFavoriteVisible?.(item) !== false;
  /*
   * Read-only cards drop the whole footer row once the folder path — the only
   * thing left in it without the star — has nothing to render.
   */
  const isFooterVisible = !isReadonly || item.folder.length > 0;

  const handleClick = onClick
    ? (e: MouseEvent<HTMLElement>) => {
        if (!isLinkEvent(e) && !isOutsideCardEvent(e)) onClick(item);
      }
    : undefined;

  const handleStarToggle = useCallback(
    (e: MouseEvent<HTMLElement>) => {
      e.stopPropagation();
      const next = !isStarred;
      setIsStarred(next);
      onToggle?.(item.id, next);
    },
    [isStarred, onToggle, item.id],
  );

  return (
    /*
     * `CardShell` renders an `<article>`, which may not take `role="button"`
     * (axe `aria-allowed-role`), and the star and description links inside
     * would be nested in it (`nested-interactive`). The pointer clicks the
     * card itself; keyboard and screen-reader users get the visually hidden
     * native button below, whose click bubbles to the same handler.
     */
    <CardShell
      onClick={handleClick}
      aria-label={item.name}
      style={cssVars}
      className={mergeClasses(
        // Padding is `CardShell`'s own `p-5`.
        'box-border cursor-pointer gap-3',
        styles.card,
        isFeaturedVisible ? styles.featuredCard : undefined,
        isSelected ? styles.selectedCard : undefined,
        className,
        CATALOG_CLASS.card,
      )}
    >
      {onClick && (
        <button
          type="button"
          className={mergeClasses('sr-only', styles.cardButton)}
        >
          {item.name}
        </button>
      )}

      {isFeaturedVisible && (
        <div className="absolute inset-e-[22px] top-0 -translate-y-1/2">
          <FeaturedChip
            label={featuredLabel}
            type={displayType}
            className={featuredChipClassName}
            style={cardStyles?.colors?.featuredChipStyle}
          />
        </div>
      )}

      <AppIdentity
        icon={item.iconUrl}
        name={item.name}
        version={item.version}
        size={DeploymentSize.SM}
        query={query}
        iconClassName={styles.cardIcon}
        iconOverlay={
          <CredentialsBadge
            credentials={item.credentials}
            loggedOutLabel={credentialsBadgeLoggedOutLabel}
          />
        }
      />

      <div
        className={mergeClasses(
          /*
           * `min-h` is two line-heights, not a fixed px value: `line-clamp-2`
           * limits the text to 2 lines but `overflow: hidden` clips at the box
           * height, so any box taller than 2 lines paints the clamped-away
           * lines. `2lh` tracks whichever typography class is applied. Two
           * lines (not three) keep a two-line title plus description, topics
           * and footer inside the fixed `CARD_HEIGHT`.
           *
           * `overflow-clip` replaces the clamp's `overflow: hidden`: a hidden
           * box is still a scroll container, so Tab focus on a link in a
           * clamped-away line scrolled it and the visible lines overlapped
           * until reload (#10434). A clipped box can't be scrolled at all.
           */
          'line-clamp-2 min-h-[2lh] overflow-clip',
          'wrap-break-word',
          styles.description,
        )}
      >
        {item.description && (
          <MarkdownRenderer
            content={item.description}
            classNames={descriptionClassNames}
            components={DESCRIPTION_MARKDOWN_COMPONENTS}
            /*
             * Raw HTML can only come from a `<` in the source, and without one
             * rehype-raw finds nothing to parse yet still re-runs the whole tree
             * through parse5 — about a third of the card's markdown cost.
             */
            isRawHtmlEnabled={item.description.includes('<')}
            {...markdownLabels}
          />
        )}
      </div>

      {/* `mt-auto` pins the topics row and footer to the card bottom — the job
       * `flex-1` on the description used to do before it broke the clamp. */}
      <div className="mt-auto flex items-center gap-2">
        <TopicsLine topics={item.topics} />
      </div>

      {isFooterVisible && (
        <div
          className={mergeClasses(
            'pt-3',
            !isReadonly && mergeClasses('border-t', styles.footer),
          )}
        >
          {/* `min-h-6` is the small star button's height. A card without the
           * star (`isFavoriteVisible` returning false) would otherwise get a
           * shorter row, and its footer divider would sit lower than on the
           * cards beside it. */}
          <div className="flex min-h-6 items-center gap-2">
            <div className="min-w-0 flex-1">
              {item.folder.length > 0 ? (
                <FolderPath
                  segments={item.folder}
                  labelClassName={folderLabelClassName}
                  leafClassName={folderLeafClassName}
                />
              ) : (
                <span
                  className={mergeClasses(
                    folderLabelClassName,
                    styles.description,
                  )}
                >
                  {noFolderLabel}
                </span>
              )}
            </div>
            {isStarVisible && (
              <StarToggleButton
                isStarred={isStarred}
                size={ElementSize.Small}
                onClick={handleStarToggle}
                ariaLabel={
                  isStarred
                    ? removeFromFavoritesAriaLabel
                    : addToFavoritesAriaLabel
                }
                className={mergeClasses(!isStarred && styles.emptyStarHidden)}
              />
            )}
          </div>
        </div>
      )}
    </CardShell>
  );
};
