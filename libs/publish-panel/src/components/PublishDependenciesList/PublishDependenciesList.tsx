import {
  buildCssVars,
  DeploymentIcon,
  mergeClasses,
} from '@epam/ai-dial-chat-shared';
import {
  DialItemType,
  FileIcon,
  LiveRegion,
  LiveRegionElement,
  Notification,
  NotificationType,
  NotificationVariant,
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_SHORT_BAR_WIDTH,
  Skeleton,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import { FC, useId } from 'react';
import { PUBLISH_PANEL_CLASS } from '../../constants/public-class-names';
import { DEFAULT_DEPENDENCIES_TITLE } from '../../constants/publish-dependencies';
import {
  PublishDependenciesAppearance,
  PublishDependenciesDensity,
  type PublishDependenciesLabels,
  type PublishDependenciesListProps,
} from '../../models/publish-dependencies-list';
import {
  PublishDependencyType,
  type PublishDependency,
} from '../../models/publish-dependency';
import styles from './PublishDependenciesList.module.scss';

const DEFAULT_TYPE_LABELS: Record<PublishDependencyType, string> = {
  [PublishDependencyType.Application]: 'Application',
  [PublishDependencyType.Toolset]: 'Toolset',
  [PublishDependencyType.Prompt]: 'Prompt',
  [PublishDependencyType.Skill]: 'Skill',
  [PublishDependencyType.File]: 'File',
};

/** Edge of the square holding each row's icon in the `Warning` appearance and in the `Compact` density, in px. */
const ICON_BOX_SIZE = 32;
/** Edge of the file-type glyph inside that square, in px. */
const FILE_GLYPH_SIZE = 24;
/** Edge of the square holding each row's icon in the `Published` appearance, in px. */
const PUBLISHED_ICON_BOX_SIZE = 40;
/** Edge of the file-type glyph inside that square, in px. */
const PUBLISHED_FILE_GLYPH_SIZE = 32;

/**
 * The icon of a dependency: the file-type or folder glyph for a file, and for
 * any other kind the entity's own icon, or the initials of its name when it has
 * none. Decorative, because the name always stands beside it.
 */
const renderDependencyIcon = (
  dependency: PublishDependency,
  isPublished: boolean,
  isCompact: boolean,
) => {
  const isLarge = isPublished && !isCompact;
  const boxSize = isLarge ? PUBLISHED_ICON_BOX_SIZE : ICON_BOX_SIZE;
  return (
    <span aria-hidden="true" className="shrink-0">
      {dependency.type === PublishDependencyType.File ? (
        <span
          className="flex items-center justify-center"
          style={{ width: boxSize, height: boxSize }}
        >
          <FileIcon
            decorative
            size={isLarge ? PUBLISHED_FILE_GLYPH_SIZE : FILE_GLYPH_SIZE}
            name={dependency.name}
            type={dependency.isFolder ? DialItemType.Folder : DialItemType.File}
          />
        </span>
      ) : (
        <DeploymentIcon
          size={boxSize}
          src={dependency.iconUrl}
          initialsName={dependency.name}
          styles={{ badgeClassName: isPublished ? 'rounded-xl' : 'rounded-lg' }}
        />
      )}
    </span>
  );
};

/**
 * The default typography class of a dependency name: one step down in the `Compact` density.
 * @param isPublished - whether the `Published` appearance is in use
 * @param isCompact - whether the `Compact` density is in use
 */
const getDefaultNameClassName = (
  isPublished: boolean,
  isCompact: boolean,
): string => {
  if (isCompact) {
    return isPublished ? 'dial-small-semi-text' : 'dial-tiny-semi-text';
  }
  return isPublished ? 'dial-body-semi-text' : 'dial-small-semi-text';
};

/**
 * The vertical padding of one row and of its skeleton, tighter in the `Compact` density.
 * @param isPublished - whether the `Published` appearance is in use
 * @param isCompact - whether the `Compact` density is in use
 */
const getRowPaddingClassName = (
  isPublished: boolean,
  isCompact: boolean,
): string => {
  if (isCompact) return isPublished ? 'py-1.5' : 'py-1';
  return isPublished ? 'py-3' : 'py-2';
};

/** Number of placeholder rows drawn while the dependencies load. */
const SKELETON_ROW_COUNT = 2;

const DEFAULT_LOADING_LABEL = 'Loading dependencies…';

const DEFAULT_DESCRIPTION =
  'This item depends on personal private resources (listed below). After publishing, other users may not be able to use it fully, or may run into problems.';

const defaultAnnouncement = (count: number): string =>
  `${count} ${count === 1 ? 'dependency is' : 'dependencies are'} not public yet`;

/**
 * Read-only list of the resources the item being published refers to that are
 * not in the public bucket. Renders nothing visible while `dependencies` is
 * empty; the hidden live region stays mounted so the list appearing later is
 * announced.
 */
export const PublishDependenciesList: FC<PublishDependenciesListProps> = ({
  dependencies,
  isLoading = false,
  labels = {},
  headingClassName,
  nameClassName,
  metaClassName,
  captionClassName = 'dial-tiny-text',
  typeClassName = 'dial-tiny-lead-semi-text',
  styles: stylesProp = {},
  density = PublishDependenciesDensity.Default,
  isListScrollable = false,
}) => {
  const headingId = useId();
  const {
    title = DEFAULT_DEPENDENCIES_TITLE,
    description = DEFAULT_DESCRIPTION,
    appearance = PublishDependenciesAppearance.Warning,
    typeLabels = {},
    getAnnouncement = defaultAnnouncement,
    loadingLabel = DEFAULT_LOADING_LABEL,
  }: PublishDependenciesLabels = labels;
  const isPublished = appearance === PublishDependenciesAppearance.Published;
  const isCompact = density === PublishDependenciesDensity.Compact;
  const resolvedHeadingClassName =
    headingClassName ??
    (isCompact ? 'dial-small-semi-text' : 'dial-body-semi-text');
  const resolvedMetaClassName =
    metaClassName ?? (isCompact ? 'dial-tiny-text' : 'dial-small-text');
  const resolvedNameClassName =
    nameClassName ?? getDefaultNameClassName(isPublished, isCompact);
  const iconBoxSize =
    isPublished && !isCompact ? PUBLISHED_ICON_BOX_SIZE : ICON_BOX_SIZE;
  const { colors } = stylesProp;
  const cssVars = {
    ...buildCssVars({
      '--pp-dependencies-heading-text': colors?.headingText,
      '--pp-dependencies-name-text': colors?.nameText,
      '--pp-dependencies-meta-text': colors?.metaText,
      '--pp-dependencies-caption-text': colors?.captionText,
      '--pp-dependencies-type-text': colors?.typeText,
      '--pp-dependencies-divider': colors?.divider,
    }),
    ...stylesProp.cssVars,
  };
  const count = dependencies.length;
  const { showPlaceholder, showSkeleton, placeholderClassName, showContent } =
    useSkeletonTiming(isLoading);
  const isListShown = showContent && count > 0;

  const renderWarningRow = (dependency: PublishDependency) => {
    const typeLabel =
      typeLabels[dependency.type] ?? DEFAULT_TYPE_LABELS[dependency.type];
    return (
      <li
        key={dependency.id}
        className={mergeClasses(
          getRowPaddingClassName(false, isCompact),
          'flex items-center gap-3',
          PUBLISH_PANEL_CLASS.dependenciesItem,
        )}
      >
        {renderDependencyIcon(dependency, false, isCompact)}
        <div className="flex min-w-0 flex-col">
          <span
            className={mergeClasses(
              'truncate',
              resolvedNameClassName,
              styles.name,
            )}
          >
            {dependency.name}
            {dependency.version != null && (
              <span
                className={mergeClasses(
                  'ms-2',
                  resolvedMetaClassName,
                  styles.meta,
                )}
              >
                {dependency.version}
              </span>
            )}
          </span>
          <span
            className={mergeClasses(
              'truncate',
              resolvedMetaClassName,
              styles.meta,
            )}
          >
            {dependency.location
              ? `${typeLabel} · ${dependency.location}`
              : typeLabel}
          </span>
        </div>
      </li>
    );
  };

  const renderPublishedRow = (dependency: PublishDependency) => {
    const typeLabel =
      typeLabels[dependency.type] ?? DEFAULT_TYPE_LABELS[dependency.type];
    return (
      <li
        key={dependency.id}
        className={mergeClasses(
          getRowPaddingClassName(true, isCompact),
          'flex items-center gap-3',
          styles.row,
          PUBLISH_PANEL_CLASS.dependenciesItem,
        )}
      >
        {renderDependencyIcon(dependency, true, isCompact)}
        <div className="flex min-w-0 flex-col">
          <span
            className={mergeClasses('truncate', typeClassName, styles.type)}
          >
            {typeLabel}
            {dependency.location && (
              <span
                className={mergeClasses(
                  'ms-1 normal-case',
                  resolvedMetaClassName,
                  styles.meta,
                )}
              >
                {`· ${dependency.location}`}
              </span>
            )}
          </span>
          <span
            className={mergeClasses(
              'truncate',
              resolvedNameClassName,
              styles.name,
            )}
          >
            {dependency.name}
            {dependency.version != null && (
              <span
                className={mergeClasses(
                  'ms-2',
                  resolvedMetaClassName,
                  styles.meta,
                )}
              >
                {dependency.version}
              </span>
            )}
          </span>
        </div>
      </li>
    );
  };

  const renderPlaceholder = () => {
    const boxSize = iconBoxSize;
    return (
      <SkeletonShimmer
        className={mergeClasses(
          'flex flex-col',
          isPublished ? 'gap-2' : 'gap-3',
          placeholderClassName,
        )}
      >
        <Skeleton
          variant={SkeletonVariant.Text}
          width="100%"
          height={SKELETON_BAR_HEIGHT}
          tone={SkeletonTone.Base}
          className={SKELETON_BAR_CLASS_NAME}
        />
        {Array.from({ length: SKELETON_ROW_COUNT }, (_, index) => (
          <div
            key={index}
            className={mergeClasses(
              'flex items-center gap-3',
              getRowPaddingClassName(isPublished, isCompact),
            )}
          >
            <Skeleton
              variant={SkeletonVariant.Circular}
              width={boxSize}
              height={boxSize}
              tone={SkeletonTone.Sunken}
              className="shrink-0"
            />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <Skeleton
                variant={SkeletonVariant.Text}
                width="70%"
                height={SKELETON_BAR_HEIGHT}
                tone={SkeletonTone.Sunken}
                className={SKELETON_BAR_CLASS_NAME}
              />
              <Skeleton
                variant={SkeletonVariant.Text}
                width={SKELETON_SHORT_BAR_WIDTH}
                height={SKELETON_BAR_HEIGHT}
                tone={SkeletonTone.Base}
                className={SKELETON_BAR_CLASS_NAME}
              />
            </div>
          </div>
        ))}
      </SkeletonShimmer>
    );
  };

  /* The count is announced only once loading has ended, in the region that was already mounted. */
  let announcement = '';
  if (showSkeleton) announcement = loadingLabel;
  else if (isListShown) announcement = getAnnouncement(count);

  return (
    <>
      <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
        {announcement}
      </LiveRegion>
      {showPlaceholder && (
        <section
          aria-label={title}
          className={mergeClasses(
            'flex flex-col',
            isPublished ? 'gap-2' : 'gap-3',
            PUBLISH_PANEL_CLASS.dependencies,
          )}
          style={cssVars}
        >
          <h2
            className={mergeClasses(resolvedHeadingClassName, styles.heading)}
          >
            {title}
          </h2>
          {renderPlaceholder()}
        </section>
      )}
      {isListShown && (
        <section
          aria-labelledby={headingId}
          className={mergeClasses(
            'flex flex-col',
            isPublished ? 'gap-2' : 'gap-3',
            isListScrollable && 'min-h-0',
            PUBLISH_PANEL_CLASS.dependencies,
          )}
          style={cssVars}
        >
          <h2
            id={headingId}
            className={mergeClasses(resolvedHeadingClassName, styles.heading)}
          >
            {title}
          </h2>
          {isPublished ? (
            <p className={mergeClasses(captionClassName, styles.caption)}>
              {description}
            </p>
          ) : (
            <Notification
              type={NotificationType.SectionMessage}
              variant={NotificationVariant.Warning}
              message={description}
              role="note"
            />
          )}
          <ul
            className={mergeClasses(
              isListScrollable && 'min-h-0 overflow-x-hidden overflow-y-auto',
              PUBLISH_PANEL_CLASS.dependenciesList,
            )}
          >
            {dependencies.map(
              isPublished ? renderPublishedRow : renderWarningRow,
            )}
          </ul>
        </section>
      )}
    </>
  );
};
