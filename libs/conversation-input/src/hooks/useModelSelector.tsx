import {
  buildCssVars,
  type DeploymentItem,
  mergeClasses,
} from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  Dropdown,
  DropdownItem,
  DropdownItemType,
  DropdownTrigger,
  ElementSize,
  EntityIdentity,
  EntityType,
  GhostIconButton,
  Highlight,
  MenuItem,
  MenuItemMark,
  Search,
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_REVEAL_DURATION_MS,
  SKELETON_SHORT_BAR_WIDTH,
  Skeleton,
  SkeletonListRows,
  SkeletonTone,
  SkeletonVariant,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import { IconChevronRight } from '@tabler/icons-react';
import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { CONVERSATION_INPUT_CLASS } from '../constants/public-class-names';
import { MODEL_SELECTOR_SKELETON_ROW_COUNT } from '../constants/skeleton';
import type { ModelMenuStyles, ModelSelectorLabels } from '../models/Input';
import {
  buildDeploymentIcon,
  filterDeployments,
  getDeploymentLabel,
} from '../utils/deployment';
import styles from './useModelSelector.module.scss';

/** Options passed to `useModelSelector`. */
export interface UseModelSelectorOptions {
  /** Available deployment items. When `undefined`, the selector is hidden. `iconUrl` must already be resolved by the host app. */
  deployments?: DeploymentItem[];
  /** Currently selected deployment ID. */
  selectedDeploymentId?: string | null;
  /** Called when the user picks a different deployment. */
  onDeploymentChange?: (id: string) => void;
  /** Status labels for the selector dropdown. */
  modelSelectorLabels?: ModelSelectorLabels;
  /** Host styling hooks for the search header and deployment rows. Each class is merged after the default, never in place of it. */
  styles?: ModelMenuStyles;
  /** Called with a deployment id and a picked model id when the user chooses one from its "Use with" submenu. */
  onOrchestratorModelChange?: (deploymentId: string, modelId: string) => void;
  /** Whether the selector is rendered as the host's model-picker overlay chip. */
  hasModelPickerOverlay?: boolean;
  /** Whether the trigger uses the mobile icon-only presentation. */
  isMobile?: boolean;
  /** Closes the parent dropdown; called after a "Use with" submenu pick, since that submenu is a separately-rooted `Dropdown`, not one of the parent's own items. */
  onRequestClose?: () => void;
}

/** Values returned by `useModelSelector`. */
export interface UseModelSelectorResult {
  /** Shared query retained while a selector changes presentation. */
  searchQuery: string;
  /** Updates the shared phone/desktop search query. */
  onSearchQueryChange: (query: string) => void;
  /** Icon node for the trigger button. */
  selectorIcon: ReactNode;
  /** Accessible label for the trigger button. */
  selectorAriaLabel: string;
  /** Trigger tooltip shown when the selected deployment is no longer available, or `undefined` otherwise. Defaults to `'This deployment is no longer available'` when `modelSelectorLabels.unavailableTooltip` is unset. */
  unavailableTooltip: string | undefined;
  /** Display name of the currently selected deployment, or `undefined` when none is selected or loading. */
  selectedLabel: string | undefined;
  /** Short bar standing in for the selected name while the deployments load, timed with the trigger icon's skeleton; `undefined` otherwise. */
  selectedLabelPlaceholder: ReactNode;
  /** Display version of the currently selected deployment, or `undefined` when none is selected, loading, or the deployment has no version. */
  selectedVersion: string | undefined;
  /** Whether the chip draws its placeholders (invisible during the timing delay), so the control wraps it in the shimmer. */
  isChipLoading: boolean;
  /** Whether the chip's shimmer wave runs, that is the skeleton is visible. */
  isChipShimmerActive: boolean;
  /** Loading text for a status region that is always mounted beside the dropdown: set while the skeleton is drawn, empty otherwise, so a fast load is never announced. */
  loadingAnnouncement: string;
  /** Menu items for the deployment dropdown. */
  menuItems: DropdownItem[];
  /** Sticky search header rendered above the menu items. */
  menuHeader: ReactNode;
  /** Custom properties carrying the host's row colours; pass to `Dropdown.listStyle`. */
  menuStyle: CSSProperties;
  /** Should be passed to `DialDropdownIcon.onOpenChange` to reset the search on close. */
  onOpenChange: (isOpen: boolean) => void;
}

/** Encapsulates model selector state, filtering, and menu construction. */
export const useModelSelector = ({
  deployments,
  selectedDeploymentId,
  onDeploymentChange,
  modelSelectorLabels,
  styles: menuStyles,
  onOrchestratorModelChange,
  hasModelPickerOverlay = false,
  isMobile = false,
  onRequestClose,
}: UseModelSelectorOptions): UseModelSelectorResult => {
  const [searchQuery, setSearchQuery] = useState('');
  const [openOrchestratorDeploymentId, setOpenOrchestratorDeploymentId] =
    useState<string | null>(null);
  const [orchestratorSubmenuPlacement, setOrchestratorSubmenuPlacement] =
    useState<'left-start' | 'right-start'>('right-start');
  const orchestratorSubmenuTriggerRefs = useRef(
    new Map<string, HTMLButtonElement>(),
  );
  const useWithLabel = modelSelectorLabels?.useWithLabel ?? 'Use with';

  const handleOrchestratorModelPick = useCallback(
    (deploymentId: string, modelId: string) => {
      onOrchestratorModelChange?.(deploymentId, modelId);
      setOpenOrchestratorDeploymentId(null);
      onRequestClose?.();
    },
    [onOrchestratorModelChange, onRequestClose],
  );

  const selectedItem = useMemo(
    () => deployments?.find((i) => i.id === selectedDeploymentId),
    [deployments, selectedDeploymentId],
  );
  const isLoading = modelSelectorLabels?.loading !== undefined;
  const {
    showPlaceholder,
    showSkeleton,
    placeholderClassName,
    contentClassName,
  } = useSkeletonTiming(isLoading);

  /*
   * The kit keeps `contentClassName` set until the next load, but the menu
   * remounts its items on every open and on every search filter, so the fade
   * would replay each time. It is dropped once it has played, after the kit's
   * `SKELETON_REVEAL_DURATION_MS` (see `.claude/rules/loading-skeleton.md`).
   */
  const [hasRevealPlayed, setHasRevealPlayed] = useState(false);
  useEffect(() => {
    if (!contentClassName) {
      setHasRevealPlayed(false);
      return undefined;
    }
    const timer = setTimeout(
      () => setHasRevealPlayed(true),
      SKELETON_REVEAL_DURATION_MS,
    );
    return () => clearTimeout(timer);
  }, [contentClassName]);
  const itemRevealClassName = hasRevealPlayed ? '' : contentClassName;

  /*
   * Loading, then the skeleton's minimum display time, defers every resolved
   * state: an unloaded list is unknown, not unavailable or empty.
   */
  const isSelectedDeploymentUnavailable =
    !showPlaceholder && !selectedItem && !!selectedDeploymentId;

  /*
   * Both chip placeholders are bare kit `Skeleton`s; the control wraps the whole
   * chip in one `SkeletonShimmer` while `isChipLoading`, which carries the wave;
   * `active={false}` keeps them static when the hook is used without it.
   *
   * A picked model adds a second text line to the trigger, so the agent icon
   * grows to the combined height of both lines. The icon sits inside the
   * trigger button, whose own tooltip owns hover and focus, so the unavailable
   * notice travels to the button instead (`unavailableTooltip`).
   */
  const hasPickedDesktopChip =
    hasModelPickerOverlay &&
    !isMobile &&
    !!modelSelectorLabels?.pickedModelLabel;
  const selectorIconSize = hasPickedDesktopChip ? 36 : DIAL_ICON_SIZE.LG;
  const selectorIcon: ReactNode = useMemo(
    () =>
      showPlaceholder ? (
        <Skeleton
          variant={SkeletonVariant.Circular}
          width={selectorIconSize}
          height={selectorIconSize}
          tone={SkeletonTone.Sunken}
          className={placeholderClassName}
          active={false}
          aria-hidden
        />
      ) : (
        buildDeploymentIcon(
          selectedItem?.iconUrl,
          selectedItem?.type,
          selectedItem?.displayName ?? selectedItem?.id ?? '',
          selectorIconSize,
        )
      ),
    [showPlaceholder, placeholderClassName, selectedItem, selectorIconSize],
  );

  /*
   * Holds the chip's name slot while the deployments load, so the chip keeps a
   * name-sized width instead of growing from an empty label when the name
   * arrives. The kit bar height equals the line height of the default
   * `dial-small-text` name class.
   */
  const selectedLabelPlaceholder: ReactNode = useMemo(
    () =>
      showPlaceholder ? (
        <Skeleton
          variant={SkeletonVariant.Text}
          width={SKELETON_SHORT_BAR_WIDTH}
          height={SKELETON_BAR_HEIGHT}
          tone={SkeletonTone.Sunken}
          className={mergeClasses(
            SKELETON_BAR_CLASS_NAME,
            'max-w-full',
            placeholderClassName,
          )}
          active={false}
          aria-hidden
        />
      ) : undefined,
    [showPlaceholder, placeholderClassName],
  );

  const selectedLabel = selectedItem?.displayName ?? selectedItem?.id;
  const selectedVersion = selectedItem?.displayVersion;
  const unavailableTooltip = isSelectedDeploymentUnavailable
    ? (modelSelectorLabels?.unavailableTooltip ??
      'This deployment is no longer available')
    : undefined;
  const baseSelectorAriaLabel =
    modelSelectorLabels?.ariaLabel ?? 'Select model';
  const selectionAriaLabel = selectedLabel
    ? `${baseSelectorAriaLabel}: ${selectedLabel}`
    : baseSelectorAriaLabel;
  const selectorAriaLabel = modelSelectorLabels?.pickedModelLabel
    ? `${selectionAriaLabel}, ${modelSelectorLabels.pickedModelLabel}`
    : selectionAriaLabel;

  const menuItems: DropdownItem[] = useMemo(() => {
    if (showPlaceholder) {
      /*
       * One plain-text item holds the whole shimmer block: a regular item is a
       * fixed-height, truncating button, and a shimmer per item would run one
       * wave per row. The loading text is announced by the status region
       * `loadingAnnouncement` feeds, not from inside the menu.
       */
      return [
        {
          key: '__loading',
          type: DropdownItemType.PlainText,
          className: 'p-0!',
          label: (
            <SkeletonListRows
              rowCount={MODEL_SELECTOR_SKELETON_ROW_COUNT}
              className={mergeClasses('px-4 py-3', placeholderClassName)}
            />
          ),
        },
      ];
    }

    if (!deployments || deployments.length === 0) {
      const stateLabel =
        modelSelectorLabels?.error ?? modelSelectorLabels?.empty;
      if (stateLabel) {
        return [{ key: '__state', label: stateLabel, disabled: true }];
      }
      return [];
    }
    const colors = menuStyles?.colors;
    return filterDeployments(deployments, searchQuery).map((item) => {
      const isSelected = item.id === selectedDeploymentId;
      const hasOrchestratorSubmenu =
        (item.orchestratorModelOptions?.length ?? 0) > 1;
      return {
        key: item.id,
        label: (
          <Highlight
            text={getDeploymentLabel(item)}
            query={searchQuery}
            maxLines={1}
          />
        ),
        icon: buildDeploymentIcon(
          item.iconUrl,
          item.type,
          item.displayName ?? item.id,
        ),
        /*
         * The picked deployment is the menu's single choice, so the kit draws
         * the trailing check and announces the row as a radio item.
         */
        mark: MenuItemMark.Check,
        checked: isSelected,
        className: mergeClasses(
          colors?.itemText && styles.itemText,
          colors?.itemHoverBackground && styles.itemHover,
          isSelected &&
            colors?.selectedItemBackground &&
            styles.selectedItemBackground,
          isSelected && colors?.selectedItemText && styles.selectedItemText,
          isSelected && colors?.checkIcon && styles.checkIcon,
          menuStyles?.itemClassName,
          isSelected && menuStyles?.selectedItemClassName,
          CONVERSATION_INPUT_CLASS.modelMenuItem,
          isSelected && CONVERSATION_INPUT_CLASS.modelMenuItemSelected,
          itemRevealClassName,
        ),
        onClick: () => onDeploymentChange?.(item.id),
        /*
         * A separately-rooted `Dropdown`, not `DropdownItem.renderSubMenu`:
         * that mechanism binds the whole row (not just the chevron) as the
         * submenu's open/close trigger, which would swallow the row's own
         * click (design.md D3). `rightControl` renders as a DOM sibling of
         * the row's own button, so the two stay independent.
         */
        ...(hasOrchestratorSubmenu && {
          rightControl: (
            <div className="flex items-center gap-1">
              <span
                aria-hidden
                className={mergeClasses('h-4 w-px', styles.submenuDivider)}
              />
              <Dropdown
                trigger={[DropdownTrigger.Hover, DropdownTrigger.Click]}
                open={openOrchestratorDeploymentId === item.id}
                placement={orchestratorSubmenuPlacement}
                onOpenChange={(open) => {
                  if (open) {
                    const trigger = orchestratorSubmenuTriggerRefs.current.get(
                      item.id,
                    );
                    const direction = window.getComputedStyle(
                      trigger ?? document.documentElement,
                    ).direction;
                    setOrchestratorSubmenuPlacement(
                      direction === 'rtl' ? 'left-start' : 'right-start',
                    );
                  }
                  setOpenOrchestratorDeploymentId(open ? item.id : null);
                }}
                overlayAriaLabel={useWithLabel}
                renderOverlay={() => (
                  <>
                    {(item.orchestratorModelOptions ?? []).map((option) => (
                      <MenuItem
                        key={option.const}
                        role="menuitemradio"
                        aria-checked={
                          option.const === item.selectedOrchestratorModelId
                        }
                        mark={MenuItemMark.Check}
                        selected={
                          option.const === item.selectedOrchestratorModelId
                        }
                        label={
                          <EntityIdentity
                            item={{
                              type: EntityType.Model,
                              name: option.title,
                            }}
                            showType={false}
                            showVersion={false}
                          />
                        }
                        onClick={() =>
                          handleOrchestratorModelPick(item.id, option.const)
                        }
                      />
                    ))}
                  </>
                )}
              >
                <GhostIconButton
                  ref={(node) => {
                    if (node) {
                      orchestratorSubmenuTriggerRefs.current.set(item.id, node);
                    } else {
                      orchestratorSubmenuTriggerRefs.current.delete(item.id);
                    }
                  }}
                  icon={
                    <IconChevronRight
                      size={DIAL_ICON_SIZE.SM}
                      stroke={DIAL_KIT_ICON_STROKE}
                      aria-hidden
                      className={mergeClasses(
                        'rtl:scale-x-[-1]',
                        styles.submenuChevron,
                      )}
                    />
                  }
                  aria-label={useWithLabel}
                />
              </Dropdown>
            </div>
          ),
        }),
      };
    });
  }, [
    deployments,
    showPlaceholder,
    placeholderClassName,
    itemRevealClassName,
    searchQuery,
    selectedDeploymentId,
    modelSelectorLabels,
    onDeploymentChange,
    menuStyles?.itemClassName,
    menuStyles?.selectedItemClassName,
    menuStyles?.colors,
    openOrchestratorDeploymentId,
    orchestratorSubmenuPlacement,
    useWithLabel,
    handleOrchestratorModelPick,
  ]);

  /*
   * The dropdown panel renders in a portal, so the row colours travel as
   * custom properties on the panel itself rather than on the composer.
   */
  const menuStyle = useMemo(
    () =>
      buildCssVars({
        '--ms-item-text': menuStyles?.colors?.itemText,
        '--ms-item-hover-bg': menuStyles?.colors?.itemHoverBackground,
        '--ms-selected-item-bg': menuStyles?.colors?.selectedItemBackground,
        '--ms-selected-item-text': menuStyles?.colors?.selectedItemText,
        '--ms-check-icon': menuStyles?.colors?.checkIcon,
        '--ms-submenu-divider': menuStyles?.colors?.submenuDivider,
        '--ms-submenu-chevron': menuStyles?.colors?.submenuChevron,
      }),
    [menuStyles?.colors],
  );

  const menuHeader: ReactNode = useMemo(
    () =>
      !showPlaceholder && deployments && deployments.length > 0 ? (
        <div
          style={buildCssVars({
            '--ms-search-header-bg': menuStyles?.colors?.searchHeaderBackground,
          })}
          className={mergeClasses(
            'sticky top-0 z-10 pe-2 pt-2 pb-1',
            styles.searchHeader,
            menuStyles?.searchHeaderClassName,
            CONVERSATION_INPUT_CLASS.modelMenuSearch,
          )}
        >
          <Search
            value={searchQuery}
            placeholder={modelSelectorLabels?.searchPlaceholder ?? 'Search'}
            size={ElementSize.Small}
            wrapperClassName="border-0"
            onChange={(value) => setSearchQuery(value ?? '')}
          />
        </div>
      ) : undefined,
    [
      deployments,
      showPlaceholder,
      searchQuery,
      modelSelectorLabels,
      menuStyles?.searchHeaderClassName,
      menuStyles?.colors?.searchHeaderBackground,
    ],
  );

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) setSearchQuery('');
  };

  return {
    searchQuery,
    onSearchQueryChange: setSearchQuery,
    selectorIcon,
    selectorAriaLabel,
    unavailableTooltip,
    selectedLabel,
    selectedLabelPlaceholder,
    selectedVersion,
    isChipLoading: showPlaceholder,
    isChipShimmerActive: showSkeleton,
    loadingAnnouncement: showSkeleton
      ? (modelSelectorLabels?.loading ?? '')
      : '',
    menuItems,
    menuHeader,
    menuStyle,
    onOpenChange: handleOpenChange,
  };
};
