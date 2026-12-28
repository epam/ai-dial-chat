import {
  buildCssVars,
  DeploymentItem,
  mergeClasses,
  SELECT_LIST_MAX_HEIGHT_PX,
} from '@epam/ai-dial-chat-shared';
import {
  Button,
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  Dropdown,
  DropdownOverlayRole,
  GhostIconButton,
  LiveRegion,
  SkeletonShimmer,
} from '@epam/ai-dial-ui-kit';
import { IconChevronDown } from '@tabler/icons-react';
import { type CSSProperties, type FC, ReactNode, useState } from 'react';
import { CONVERSATION_INPUT_CLASS } from '../../constants/public-class-names';
import { useModelSelector } from '../../hooks/useModelSelector';
import type { ModelMenuStyles, ModelSelectorLabels } from '../../models/Input';
import { BottomSheetShell } from '../BottomSheetShell/BottomSheetShell';
import { ModelSelectorBottomSheet } from '../ModelSelectorBottomSheet/ModelSelectorBottomSheet';
import styles from './Input.module.scss';

interface Props {
  deployments?: DeploymentItem[];
  selectedDeploymentId?: string | null;
  onDeploymentChange?: (id: string) => void;
  /** Called with a deployment id and a picked model id when the user chooses one from a multi-model row's "Use with" submenu, in the built-in dropdown. */
  onOrchestratorModelChange?: (deploymentId: string, modelId: string) => void;
  modelSelectorLabels?: ModelSelectorLabels;
  /** Host styling hooks for the menu panel, search row and deployment rows. */
  menuStyles?: ModelMenuStyles;
  nameClassName?: string;
  versionClassName?: string;
  isStreaming: boolean;
  isMobile: boolean;
  /**
   * When `true`, the control renders dimmed and does not open — the current
   * model stays visible. Only this prop (and `isStreaming`) blocks the
   * selector: a disabled composer input never does, so the user can always
   * switch model.
   */
  isDisabled?: boolean;
  style: CSSProperties;
  modelPickerOverlay?: (onClose: () => void) => ReactNode;
  /** Whether the model picker popover is open (controlled from Input). */
  isPickerOpen?: boolean;
  /** Toggles the model picker popover open/closed. */
  onPickerToggle?: () => void;
  /** Called by Dropdown when open state changes (e.g. outside click). */
  onPickerOpenChange?: (open: boolean) => void;
}

/** Model-selector control: desktop dropdown or mobile bottom sheet, depending on viewport. */
export const ModelSelectorControl: FC<Props> = ({
  deployments,
  selectedDeploymentId,
  onDeploymentChange,
  onOrchestratorModelChange,
  modelSelectorLabels,
  menuStyles,
  nameClassName = 'dial-tiny-text',
  versionClassName = 'dial-tiny-text',
  isStreaming,
  isMobile,
  isDisabled = false,
  style,
  modelPickerOverlay,
  isPickerOpen,
  onPickerToggle,
  onPickerOpenChange,
}) => {
  const [localOpen, setLocalOpen] = useState(false);
  const isModelSheetOpen = isPickerOpen ?? localOpen;
  const setIsModelSheetOpen = (open: boolean) => {
    setLocalOpen(open);
    onPickerOpenChange?.(open);
    handleModelSelectorOpenChange(open);
  };

  const {
    searchQuery,
    onSearchQueryChange,
    selectorIcon,
    selectorAriaLabel,
    unavailableTooltip,
    selectedLabel,
    selectedLabelPlaceholder,
    selectedVersion,
    isChipLoading,
    isChipShimmerActive,
    loadingAnnouncement,
    menuItems,
    menuHeader,
    menuStyle,
    onOpenChange: handleModelSelectorOpenChange,
  } = useModelSelector({
    deployments,
    selectedDeploymentId,
    onDeploymentChange,
    modelSelectorLabels,
    styles: menuStyles,
    onOrchestratorModelChange,
    hasModelPickerOverlay: !!modelPickerOverlay,
    isMobile,
    onRequestClose: () => setIsModelSheetOpen(false),
  });

  if (!deployments) {
    return null;
  }

  /*
   * Streaming blocks the selector exactly like `isDisabled`, in every
   * presentation: the class only stops pointer input, so each path also
   * guards its keyboard activation and exposes `aria-disabled`.
   */
  const isBlocked = isStreaming || isDisabled;
  const disabledIconClassName = isBlocked
    ? 'pointer-events-none opacity-50 cursor-not-allowed'
    : undefined;

  const caretIcon = (
    <IconChevronDown
      size={
        modelPickerOverlay &&
        !isMobile &&
        !!modelSelectorLabels?.pickedModelLabel
          ? DIAL_ICON_SIZE.MD
          : DIAL_ICON_SIZE.SM
      }
      className={mergeClasses(
        styles.modelSelectorCaret,
        CONVERSATION_INPUT_CLASS.modelSelectorCaret,
      )}
      aria-hidden
      stroke={DIAL_KIT_ICON_STROKE}
    />
  );

  /*
   * The icon comes from `DeploymentIcon`, which takes no class of its own, so
   * the host styling hook needs a wrap. It is layout-neutral: the icon is a
   * fixed-size, non-shrinking box in all three presentations.
   */
  const iconNode = (
    <span
      className={mergeClasses(
        'flex shrink-0 items-center',
        CONVERSATION_INPUT_CLASS.modelSelectorIcon,
      )}
    >
      {selectorIcon}
    </span>
  );

  /*
   * Mounted with the trigger, so the loading text lands in a region that
   * already exists. While the picker is open its panel announces its own
   * loading, so this one stays quiet rather than repeating it.
   */
  const triggerLiveRegion = (
    <LiveRegion visuallyHidden>
      {isModelSheetOpen ? '' : loadingAnnouncement}
    </LiveRegion>
  );

  /* One shimmer wave over the chip while its placeholders are drawn; the chip is inert for that moment, and the picker's own panel is portalled out of it. */
  const withChipShimmer = (chip: ReactNode): ReactNode =>
    isChipLoading ? (
      <SkeletonShimmer
        active={isChipShimmerActive}
        className="inline-flex max-w-full rounded-full"
      >
        {chip}
      </SkeletonShimmer>
    ) : (
      chip
    );

  if (isMobile) {
    return (
      <>
        {triggerLiveRegion}
        {withChipShimmer(
          <GhostIconButton
            tooltipProps={{ tooltip: unavailableTooltip ?? selectedLabel }}
            icon={
              <div className="flex items-center gap-1">
                {iconNode}
                {caretIcon}
              </div>
            }
            aria-label={selectorAriaLabel}
            aria-disabled={isBlocked || undefined}
            onClick={() => {
              if (!isBlocked) setIsModelSheetOpen(true);
            }}
            className={mergeClasses(
              'w-[50px]',
              styles.modelSelectorButton,
              disabledIconClassName,
              CONVERSATION_INPUT_CLASS.modelSelectorButton,
            )}
          />,
        )}
        {modelPickerOverlay ? (
          <BottomSheetShell
            isOpen={isModelSheetOpen}
            title={modelSelectorLabels?.ariaLabel ?? 'Select model'}
            closeLabel={modelSelectorLabels?.closeLabel ?? 'Close'}
            onClose={() => setIsModelSheetOpen(false)}
            style={style}
            className={mergeClasses(
              menuStyles?.className,
              CONVERSATION_INPUT_CLASS.modelMenu,
            )}
          >
            {modelPickerOverlay(() => setIsModelSheetOpen(false))}
          </BottomSheetShell>
        ) : (
          <ModelSelectorBottomSheet
            searchQuery={searchQuery}
            onSearchQueryChange={onSearchQueryChange}
            isOpen={isModelSheetOpen}
            title={modelSelectorLabels?.ariaLabel ?? 'Select model'}
            closeLabel={modelSelectorLabels?.closeLabel ?? 'Close'}
            searchPlaceholder={
              modelSelectorLabels?.searchPlaceholder ?? 'Search'
            }
            onClose={() => setIsModelSheetOpen(false)}
            deployments={deployments}
            selectedDeploymentId={selectedDeploymentId}
            onSelect={(id) => onDeploymentChange?.(id)}
            onOrchestratorModelChange={onOrchestratorModelChange}
            loadingLabel={modelSelectorLabels?.loading}
            errorLabel={modelSelectorLabels?.error}
            emptyLabel={modelSelectorLabels?.empty}
            style={style}
            menuStyles={menuStyles}
            useWithLabel={modelSelectorLabels?.useWithLabel}
            backLabel={modelSelectorLabels?.backLabel}
          />
        )}
      </>
    );
  }

  if (modelPickerOverlay) {
    const pickedModelLabel = modelSelectorLabels?.pickedModelLabel;
    const defaultChipTooltip = selectedVersion
      ? `${selectedLabel} · ${selectedVersion}`
      : selectedLabel;
    const chipTooltip = pickedModelLabel
      ? (modelSelectorLabels?.agentModelTooltip ?? defaultChipTooltip)
      : defaultChipTooltip;

    return (
      <>
        {triggerLiveRegion}
        {withChipShimmer(
          <Dropdown
            placement="top-end"
            matchReferenceWidth={false}
            open={isModelSheetOpen}
            onOpenChange={setIsModelSheetOpen}
            trigger={[]}
            outsideClosable
            /*
             * The host panel holds a search field, its own menu of rows and a
             * footer button, so the overlay is a dialog rather than a menu.
             */
            overlayRole={DropdownOverlayRole.Dialog}
            overlayAriaLabel={modelSelectorLabels?.ariaLabel ?? 'Select model'}
            renderOverlay={() =>
              modelPickerOverlay(() => setIsModelSheetOpen(false))
            }
            listClassName={mergeClasses(
              'w-[368px]!',
              styles.modelOverlayPanel,
              menuStyles?.className,
              CONVERSATION_INPUT_CLASS.modelMenu,
            )}
            listStyle={buildCssVars({
              '--ci-model-overlay-bg': menuStyles?.colors?.overlayBackground,
            })}
          >
            {/* No `variant`: the `--ci-model-selector-*` properties keep the
              colours. The geometry classes replace the kit's 40px height and
              padding, and `!border-0` drops its transparent border so the chip
              stays the size it was. */}
            <Button
              aria-label={selectorAriaLabel}
              aria-disabled={isBlocked || undefined}
              tooltipProps={{ tooltip: unavailableTooltip ?? chipTooltip }}
              className={mergeClasses(
                'h-auto min-w-0 gap-1.5 rounded-full! border-0! px-0 py-1.5 ps-1.5 pe-2',
                styles.modelSelectorButton,
                disabledIconClassName,
                isBlocked && styles.modelSelectorButtonDisabled,
                CONVERSATION_INPUT_CLASS.modelSelectorButton,
              )}
              onClick={() => {
                if (!isBlocked) {
                  if (onPickerToggle) onPickerToggle();
                  else setIsModelSheetOpen(!isModelSheetOpen);
                }
              }}
              iconBefore={iconNode}
              iconAfter={caretIcon}
              textClassName="min-w-0"
              label={
                <span className="flex max-w-[180px] min-w-0 flex-col">
                  <span className="flex max-w-[180px] min-w-0 items-baseline gap-1">
                    <span
                      className={mergeClasses(
                        'max-w-[180px] shrink-0 truncate',
                        nameClassName,
                        styles.modelSelectorName,
                      )}
                    >
                      {selectedLabelPlaceholder ?? selectedLabel}
                    </span>
                    {!selectedLabelPlaceholder && selectedVersion && (
                      <span
                        className={mergeClasses(
                          'min-w-0 truncate',
                          versionClassName,
                          styles.modelSelectorVersion,
                        )}
                      >
                        {selectedVersion}
                      </span>
                    )}
                  </span>
                  {!selectedLabelPlaceholder && pickedModelLabel && (
                    <span
                      className={mergeClasses(
                        'min-w-0 truncate',
                        versionClassName,
                        styles.modelSelectorVersion,
                      )}
                    >
                      {pickedModelLabel}
                    </span>
                  )}
                </span>
              }
            />
          </Dropdown>,
        )}
      </>
    );
  }

  return (
    <div
      className={mergeClasses(disabledIconClassName)}
      aria-disabled={isBlocked || undefined}
    >
      {/* Mounted with the control, outside the menu, so the loading text lands in
          a region that already exists; the skeleton inside the menu is silent. */}
      <LiveRegion visuallyHidden>{loadingAnnouncement}</LiveRegion>
      {withChipShimmer(
        <Dropdown
          items={menuItems}
          menuHeader={menuHeader}
          placement="bottom-end"
          matchReferenceWidth={false}
          /*
           * The design's maximum list length. `Dropdown` caps the whole panel
           * rather than the options alone, so the sticky search row eats into
           * it — unlike the kit's own `Select`, which scrolls the options
           * inside a header that stays put.
           */
          maxDropdownHeight={SELECT_LIST_MAX_HEIGHT_PX}
          listClassName={mergeClasses(
            'w-[240px]!',
            menuStyles?.className,
            CONVERSATION_INPUT_CLASS.modelMenu,
          )}
          listStyle={menuStyle}
          disabled={isBlocked}
          open={isModelSheetOpen}
          onOpenChange={isBlocked ? undefined : setIsModelSheetOpen}
        >
          <Button
            aria-label={selectorAriaLabel}
            aria-disabled={isBlocked || undefined}
            tooltipProps={{ tooltip: unavailableTooltip ?? selectedLabel }}
            iconBefore={iconNode}
            iconAfter={caretIcon}
            className={mergeClasses(
              'h-auto gap-1 rounded-full! border-0! p-1.5',
              styles.modelSelectorButton,
              isBlocked && styles.modelSelectorButtonDisabled,
              CONVERSATION_INPUT_CLASS.modelSelectorButton,
            )}
          />
        </Dropdown>,
      )}
    </div>
  );
};
