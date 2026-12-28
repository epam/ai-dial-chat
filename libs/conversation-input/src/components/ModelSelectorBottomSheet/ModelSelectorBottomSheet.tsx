import {
  buildCssVars,
  type DeploymentItem,
  mergeClasses,
} from '@epam/ai-dial-chat-shared';
import {
  Button,
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  ElementSize,
  EntityIdentity,
  EntityType,
  GhostIconButton,
  Highlight,
  LiveRegion,
  MenuItem,
  MenuItemMark,
  Search,
  SkeletonListRows,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
} from '@tabler/icons-react';
import {
  type CSSProperties,
  type FC,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { List, type RowComponentProps } from 'react-window';
import { CONVERSATION_INPUT_CLASS } from '../../constants/public-class-names';
import { MODEL_SELECTOR_SKELETON_ROW_COUNT } from '../../constants/skeleton';
import type { ModelMenuStyles } from '../../models/Input';
import { buildDeploymentIcon, filterDeployments } from '../../utils/deployment';
import type { BottomSheetShellColors } from '../BottomSheetShell/BottomSheetShell';
import { BottomSheetShell } from '../BottomSheetShell/BottomSheetShell';
import styles from './ModelSelectorBottomSheet.module.scss';

/** Color overrides for the `ModelSelectorBottomSheet` component, applied as CSS custom properties. */
interface ModelSelectorBottomSheetColors {
  /** Divider color between the search field and the deployment list. Defaults to `--stroke-secondary`. */
  divider?: string;
  /** Item label and state-label text color. Defaults to `--text-primary`/`--text-secondary`. */
  itemText?: string;
  /** Item hover background. Defaults to `--bg-layer-raised`. */
  itemHoverBg?: string;
  /** Item active/pressed background. Defaults to `--bg-control-neutral-active`. */
  itemActiveBg?: string;
  /** Item leading-icon color. Defaults to `--text-secondary`. */
  itemIcon?: string;
  /** Selected-row checkmark icon color. Defaults to `--text-accent`. */
  checkIcon?: string;
  /** Color overrides forwarded to the underlying `BottomSheetShell` (backdrop, panel background, title, divider). */
  shell?: BottomSheetShellColors;
}

/** Fixed pixel height of a single deployment row, used by the virtualized list. */
const ROW_HEIGHT = 44;
/** Maximum number of rows shown before the list becomes scrollable. */
const MAX_VISIBLE_ROWS = 8;

/** Data passed to each virtualized row via react-window's `rowProps`. */
interface ModelRowData {
  /** The deployments currently rendered (already filtered). */
  items: DeploymentItem[];
  /** ID of the currently selected deployment, shown with a checkmark. */
  selectedDeploymentId?: string | null;
  /** Typography class applied to the item label. */
  labelClassName: string;
  /** Current search query — used to highlight matches in item labels. */
  query: string;
  /** Host class on every row. */
  itemClassName?: string;
  /** Host class on the selected row, additive to `itemClassName`. */
  selectedItemClassName?: string;
  /** Whether the host set a selected-row background, carried by `--ci-sheet-selected-bg`. */
  hasSelectedBackground: boolean;
  /** Whether the host set a selected-row label color, carried by `--ci-sheet-selected-text`. */
  hasSelectedText: boolean;
  /** Invoked when a row is tapped. */
  onSelect: (id: string) => void;
  /** Accessible name of the "Use with" chevron on a multi-model row. */
  useWithLabel: string;
  /** Deployment whose stacked model submenu is open. */
  openOrchestratorSubmenuId: string | null;
  /** Captures the chevron so returning from the stacked view restores focus. */
  onSubmenuTriggerRef: (itemId: string, node: HTMLButtonElement | null) => void;
  /** Invoked when a multi-model row's chevron is tapped, to open its stacked model list. */
  onOpenOrchestratorSubmenu: (item: DeploymentItem) => void;
}

/** Renders a single deployment row inside the virtualized list. */
const ModelRow = ({
  index,
  style,
  ariaAttributes,
  items,
  selectedDeploymentId,
  labelClassName,
  query,
  itemClassName,
  selectedItemClassName,
  hasSelectedBackground,
  hasSelectedText,
  onSelect,
  useWithLabel,
  openOrchestratorSubmenuId,
  onSubmenuTriggerRef,
  onOpenOrchestratorSubmenu,
}: RowComponentProps<ModelRowData>) => {
  const item = items[index];
  const modelIcon = buildDeploymentIcon(
    item.iconUrl,
    item.type,
    item.displayName ?? item.id,
    DIAL_ICON_SIZE.SM,
  );
  const isSelected = item.id === selectedDeploymentId;
  const hasOrchestratorSubmenu =
    (item.orchestratorModelOptions?.length ?? 0) > 1;

  return (
    <div style={style} {...ariaAttributes} className="flex h-full items-center">
      <Button
        type="button"
        /*
         * The check icon alone is invisible to assistive tech, so the row that
         * holds the applied deployment reports itself as the current one.
         */
        aria-current={isSelected ? 'true' : undefined}
        className={mergeClasses(
          styles.item,
          'h-full min-w-0 flex-1 gap-3 px-4',
          isSelected && hasSelectedBackground && styles.itemSelectedBackground,
          isSelected && hasSelectedText && styles.itemSelectedText,
          itemClassName,
          isSelected && selectedItemClassName,
          CONVERSATION_INPUT_CLASS.modelMenuItem,
          isSelected && CONVERSATION_INPUT_CLASS.modelMenuItemSelected,
        )}
        iconBefore={<span className={styles.itemIcon}>{modelIcon}</span>}
        label={
          <span className="flex flex-1 items-center justify-between gap-2">
            <Highlight
              text={item.displayName ?? item.id}
              query={query}
              maxLines={1}
              className={mergeClasses(
                labelClassName,
                'min-w-0 flex-1 text-start',
              )}
            />
            {isSelected && (
              <IconCheck
                size={DIAL_ICON_SIZE.SM}
                className={styles.checkIcon}
                aria-hidden
                stroke={DIAL_KIT_ICON_STROKE}
              />
            )}
          </span>
        }
        onClick={() => onSelect(item.id)}
      />
      {hasOrchestratorSubmenu && (
        <div className="flex shrink-0 items-center gap-1 pe-4">
          <span
            aria-hidden
            className={mergeClasses('h-4 w-px', styles.submenuDivider)}
          />
          <GhostIconButton
            ref={(node) => onSubmenuTriggerRef(item.id, node)}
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
            aria-haspopup="menu"
            aria-expanded={openOrchestratorSubmenuId === item.id}
            onClick={() => onOpenOrchestratorSubmenu(item)}
          />
        </div>
      )}
    </div>
  );
};

/** Props for the mobile bottom-sheet model selector. */
export interface ModelSelectorBottomSheetProps {
  /** Controlled query shared with an alternate selector presentation. */
  searchQuery?: string;
  /** Reports query edits when controlled. */
  onSearchQueryChange?: (query: string) => void;
  /** Controls sheet visibility. */
  isOpen: boolean;
  /** Title displayed in the sheet header and used as the dialog accessible name. */
  title: string;
  /** Accessible label for the close (×) button. */
  closeLabel: string;
  /** Placeholder text for the search input. Defaults to `'Search'`. */
  searchPlaceholder?: string;
  /** Called when the sheet should close (backdrop tap, close button, or Escape). */
  onClose: () => void;
  /** Full list of deployments to display. When `undefined` or empty, a state label is shown. `iconUrl` must already be resolved by the host app. */
  deployments?: DeploymentItem[];
  /** ID of the currently selected deployment. Shown with a checkmark. */
  selectedDeploymentId?: string | null;
  /** Called when the user taps a deployment; the sheet closes automatically after. */
  onSelect: (id: string) => void;
  /** Called when the user picks a model from a multi-model row's stacked "Use with" view. */
  onOrchestratorModelChange?: (deploymentId: string, modelId: string) => void;
  /** Text announced through the sheet's always-mounted status region while deployments load; while set, skeleton rows replace the list. */
  loadingLabel?: string;
  /** Label shown as a disabled item when the deployments fetch failed. */
  errorLabel?: string;
  /** Label shown as a disabled item when the deployments list is empty. */
  emptyLabel?: string;
  /** Inline CSS custom properties forwarded to the sheet root for theming. */
  style?: CSSProperties;
  /** CSS class applied to the sheet title. Defaults to `'dial-body-semi-text'`. */
  titleClassName?: string;
  /** Accessible name of a multi-model row's chevron, and the stacked view's title. Defaults to `'Use with'`. */
  useWithLabel?: string;
  /** Accessible name of the stacked view's back control. Defaults to `'Back'`. */
  backLabel?: string;
  /** CSS class applied to each item label and the state label. Defaults to `'dial-small-text'`. */
  labelClassName?: string;
  /** Color overrides applied as CSS custom properties. */
  colors?: ModelSelectorBottomSheetColors;
  /** Host styling hooks shared with the desktop menu: panel, search row and rows. */
  menuStyles?: ModelMenuStyles;
}

/** Mobile bottom-sheet model selector with search and a virtualized deployment list. */
export const ModelSelectorBottomSheet: FC<ModelSelectorBottomSheetProps> = ({
  isOpen,
  title,
  closeLabel,
  searchPlaceholder = 'Search',
  onClose,
  deployments,
  selectedDeploymentId,
  onSelect,
  onOrchestratorModelChange,
  loadingLabel,
  errorLabel,
  emptyLabel,
  style,
  titleClassName = 'dial-body-semi-text',
  labelClassName = 'dial-small-text',
  useWithLabel = 'Use with',
  backLabel = 'Back',
  colors,
  menuStyles,
  searchQuery,
  onSearchQueryChange,
}) => {
  const [localQuery, setLocalQuery] = useState('');
  const query = searchQuery ?? localQuery;
  const setQuery = onSearchQueryChange ?? setLocalQuery;
  /* Which multi-model row's "Use with" options are shown as a stacked view, replacing the row list; `null` shows the row list. */
  const [phoneSubmenuItem, setPhoneSubmenuItem] =
    useState<DeploymentItem | null>(null);
  const backButtonRef = useRef<HTMLButtonElement>(null);
  const submenuTriggerRefs = useRef(new Map<string, HTMLButtonElement>());
  const restoreTriggerFocusItemIdRef = useRef<string | null>(null);

  const onSubmenuTriggerRef = useCallback(
    (itemId: string, node: HTMLButtonElement | null) => {
      if (node) {
        submenuTriggerRefs.current.set(itemId, node);
      } else {
        submenuTriggerRefs.current.delete(itemId);
      }
    },
    [],
  );

  useEffect(() => {
    const frameId = requestAnimationFrame(() => {
      if (phoneSubmenuItem) {
        backButtonRef.current?.focus();
      } else if (restoreTriggerFocusItemIdRef.current) {
        const itemId = restoreTriggerFocusItemIdRef.current;
        restoreTriggerFocusItemIdRef.current = null;
        submenuTriggerRefs.current.get(itemId)?.focus();
      }
    });

    return () => cancelAnimationFrame(frameId);
  }, [phoneSubmenuItem]);

  /* Controlled query belongs to the selector, including while changing presentation. */
  useEffect(() => {
    if (!isOpen) {
      setLocalQuery('');
      setPhoneSubmenuItem(null);
    }
  }, [isOpen]);

  const hasDeployments = deployments && deployments.length > 0;
  const isLoading = loadingLabel !== undefined;
  const {
    showPlaceholder,
    showSkeleton,
    placeholderClassName,
    contentClassName,
  } = useSkeletonTiming(isLoading);

  /*
   * The state label waits for the skeleton to leave: a list still loading, or
   * held for its minimum time, is unknown, not empty.
   */
  const stateLabel =
    !hasDeployments && !showPlaceholder
      ? (errorLabel ?? emptyLabel)
      : undefined;

  const filtered = hasDeployments ? filterDeployments(deployments, query) : [];

  const handleSelect = (id: string) => {
    onSelect(id);
    onClose();
  };

  /* A model pick selects the deployment and closes both selector surfaces. */
  const handlePickOrchestratorModel = (itemId: string, modelId: string) => {
    onOrchestratorModelChange?.(itemId, modelId);
    setPhoneSubmenuItem(null);
    onClose();
  };

  const renderOrchestratorModelOptions = (item: DeploymentItem): ReactNode => (
    <>
      {(item.orchestratorModelOptions ?? []).map((option) => (
        <MenuItem
          key={option.const}
          role="menuitemradio"
          aria-checked={option.const === item.selectedOrchestratorModelId}
          mark={MenuItemMark.Tint}
          selected={option.const === item.selectedOrchestratorModelId}
          label={
            <EntityIdentity
              item={{ type: EntityType.Model, name: option.title }}
              showType={false}
              showVersion={false}
            />
          }
          onClick={() => handlePickOrchestratorModel(item.id, option.const)}
        />
      ))}
    </>
  );

  /* Sticky header of the stacked "Use with" view: a back control and the submenu title, replacing the search header while `phoneSubmenuItem` is set. */
  const renderSubmenuHeader = (): ReactNode => (
    <div className="sticky top-0 z-10 flex items-center gap-2 pt-2 pb-3">
      <GhostIconButton
        ref={backButtonRef}
        icon={
          <IconChevronLeft
            size={DIAL_ICON_SIZE.SM}
            stroke={DIAL_KIT_ICON_STROKE}
            className="rtl:scale-x-[-1]"
            aria-hidden
          />
        }
        aria-label={backLabel}
        onClick={() => {
          restoreTriggerFocusItemIdRef.current = phoneSubmenuItem?.id ?? null;
          setPhoneSubmenuItem(null);
        }}
      />
      <p className={mergeClasses(titleClassName, 'px-1')}>{useWithLabel}</p>
    </div>
  );

  /* The shared `ModelMenuStyles` colors win over this sheet's own `colors`. */
  const menuColors = menuStyles?.colors;
  const cssVars = buildCssVars({
    '--ci-sheet-divider': colors?.divider,
    '--ci-sheet-text': menuColors?.itemText ?? colors?.itemText,
    '--ci-sheet-item-hover':
      menuColors?.itemHoverBackground ?? colors?.itemHoverBg,
    '--ci-sheet-item-active': colors?.itemActiveBg,
    '--ci-sheet-icon': menuColors?.itemText ?? colors?.itemIcon,
    '--ci-check-icon': menuColors?.checkIcon ?? colors?.checkIcon,
    '--ci-sheet-selected-bg': menuColors?.selectedItemBackground,
    '--ci-sheet-selected-text': menuColors?.selectedItemText,
    '--ci-submenu-divider': menuColors?.submenuDivider,
    '--ci-submenu-chevron': menuColors?.submenuChevron,
  });

  let listContent: ReactNode;
  if (showPlaceholder) {
    listContent = (
      <SkeletonListRows
        rowCount={MODEL_SELECTOR_SKELETON_ROW_COUNT}
        className={mergeClasses('px-4 py-3', placeholderClassName)}
      />
    );
  } else if (stateLabel) {
    listContent = (
      <div
        role="list"
        className={mergeClasses(styles.stateLabel, labelClassName, 'px-4 py-4')}
      >
        {stateLabel}
      </div>
    );
  } else {
    listContent = (
      <List<ModelRowData>
        role="list"
        className="overflow-y-auto"
        style={{
          height: Math.min(filtered.length, MAX_VISIBLE_ROWS) * ROW_HEIGHT,
        }}
        rowComponent={ModelRow}
        rowCount={filtered.length}
        rowHeight={ROW_HEIGHT}
        rowProps={{
          items: filtered,
          selectedDeploymentId,
          labelClassName,
          query,
          itemClassName: menuStyles?.itemClassName,
          selectedItemClassName: menuStyles?.selectedItemClassName,
          hasSelectedBackground: !!menuColors?.selectedItemBackground,
          hasSelectedText: !!menuColors?.selectedItemText,
          onSelect: handleSelect,
          useWithLabel,
          openOrchestratorSubmenuId: phoneSubmenuItem?.id ?? null,
          onSubmenuTriggerRef,
          onOpenOrchestratorSubmenu: setPhoneSubmenuItem,
        }}
      />
    );
  }

  return (
    <BottomSheetShell
      isOpen={isOpen}
      title={title}
      closeLabel={closeLabel}
      onClose={onClose}
      style={style}
      titleClassName={titleClassName}
      className={mergeClasses(
        'max-h-[80dvh]',
        menuStyles?.className,
        CONVERSATION_INPUT_CLASS.modelMenu,
      )}
      colors={colors?.shell}
    >
      <div className="contents" style={cssVars}>
        {/* Mounted with the sheet rather than with the skeleton, so the loading
            text lands in a region that already exists and is announced. */}
        <LiveRegion visuallyHidden>
          {showSkeleton ? loadingLabel : null}
        </LiveRegion>
        <div
          hidden={phoneSubmenuItem !== null}
          inert={phoneSubmenuItem !== null}
        >
          <>
            {/* Search */}
            {hasDeployments && !showPlaceholder && (
              <>
                <div
                  style={buildCssVars({
                    '--ci-sheet-search-bg':
                      menuStyles?.colors?.searchHeaderBackground,
                  })}
                  className={mergeClasses(
                    'shrink-0 px-4 py-[10px]',
                    styles.search,
                    menuStyles?.searchHeaderClassName,
                    CONVERSATION_INPUT_CLASS.modelMenuSearch,
                  )}
                >
                  <Search
                    value={query}
                    placeholder={searchPlaceholder}
                    size={ElementSize.Standard}
                    onChange={(value) => setQuery(value ?? '')}
                  />
                </div>
                <div
                  className={mergeClasses(styles.divider, 'h-px shrink-0')}
                />
              </>
            )}

            {/* List */}
            {showPlaceholder ? (
              listContent
            ) : (
              <div className={contentClassName}>{listContent}</div>
            )}
          </>
        </div>
        {phoneSubmenuItem && (
          <>
            {renderSubmenuHeader()}
            <div
              className="overflow-y-auto px-1 pb-1"
              role="menu"
              aria-label={useWithLabel}
            >
              {renderOrchestratorModelOptions(phoneSubmenuItem)}
            </div>
          </>
        )}
      </div>
    </BottomSheetShell>
  );
};
