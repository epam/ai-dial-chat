import { buildCssVars, mergeClasses } from '@epam/ai-dial-chat-shared';
import { SideDrawer } from '@epam/ai-dial-ui-kit';
import { FC, ReactNode, RefObject, useEffect, useMemo, useState } from 'react';
import type { FolderDestination } from '../../models/folder-destination';
import {
  PublicationRule,
  PublishBlockedReason,
  PublishFolderNode,
  PublishResourceSummary,
} from '../../models/publish';
import type { PublishDependency } from '../../models/publish-dependency';
import type { PublishPanelStyles } from '../../models/publish-panel-styles';
import type { VersionHistorySectionProps } from '../../models/version-history';
import { PublishPanelView } from '../../types/publish-panel';
import { derivePublishState } from '../../utils/publish-state';
import { usePublishFolderView } from '../../utils/use-publish-folder-view';
import { PublishFooter, PublishFooterLabels } from './PublishFooter';
import { PublishPanel, PublishPanelLabels } from './PublishPanel';
import styles from './StandalonePublishPanel.module.scss';

/** Text overrides for all user-visible strings in {@link StandalonePublishPanel} not already covered by `PublishPanelLabels`/`PublishFooterLabels`. */
export interface StandalonePublishPanelLabels {
  /** Header title. Default: `'Publish'`. */
  title?: string;
  /** Header title in the folder view. Default: `'Change folder'`. */
  changeFolderTitle?: string;
  /** Accessible label for the header's Back button in the folder view. Default: `'Back'`. */
  backAriaLabel?: string;
  /** Accessible label for the panel's `role="dialog"`. Default: `'Publish'`. */
  ariaLabel?: string;
  /** Accessible label for the header's Close button. Default: `'Close'`. */
  closeAriaLabel?: string;
}

/** Props for {@link StandalonePublishPanel}. */
export interface StandalonePublishPanelProps {
  /** Whether the panel is open (controls the slide-in animation and backdrop). */
  isOpen: boolean;
  /**
   * Display metadata for the summary row and for version-derived behavior.
   * Title-only rendering applies when `renderSummary` is absent.
   */
  resource?: PublishResourceSummary;
  /**
   * Renders a custom summary row in place of the default title-only row.
   * Pass `resource` alongside this so version-derived behavior keeps working.
   * See `PublishPanel`'s `renderSummary` prop.
   */
  renderSummary?: () => ReactNode;
  /** Resources the item refers to that are not in the public bucket; see `PublishPanel`'s `dependencies` prop. Text and colours ride `labels` and `styles`. */
  dependencies?: PublishDependency[];
  /** Whether `dependencies` is still loading; see `PublishPanel`'s `isDependenciesLoading` prop. Default: `false`. */
  isDependenciesLoading?: boolean;
  /** Versions history shown as the last section of the panel; see `PublishPanel`'s `versionHistory` prop. */
  versionHistory?: VersionHistorySectionProps;
  /** Destination folders available for selection. */
  folderItems: PublishFolderNode[];
  /** Currently selected destination folder path. `undefined` means nothing selected; `[]` means the bucket root. */
  selectedFolderPath?: string[];
  /** Called when the user confirms a destination folder or the root with Select in the folder view. */
  onSelectedFolderPathChange: (path: string[] | undefined) => void;
  /** Called when the user confirms a new folder name. */
  onCreateFolder: (parentPath: string[], name: string) => Promise<void>;
  /** Reason a folder is unavailable as a destination, or `undefined` when usable; see `PublishPanel`'s `getDisabledReason`. */
  getDisabledReason?: (destination: FolderDestination) => string | undefined;
  /** Whether a new folder may be created inside `destination`; forwarded to the folder tree, see `FolderDestinationTreeProps.canCreateFolderIn` in `@epam/ai-dial-react-file-manager`. */
  canCreateFolderIn?: (destination: FolderDestination) => boolean;
  /** Externally-controlled set of expanded folder path keys. */
  expandedPaths?: Set<string>;
  /** Called when the set of expanded folders changes. */
  onExpandedPathsChange?: (paths: Set<string>) => void;
  /** Folder path keys currently being fetched by the host. */
  loadingPaths?: Set<string>;
  /** Whether `selectedFolderPath` already has this publication. */
  hasExistingPublicationInFolder: boolean;
  /** Whether the current user can publish to `selectedFolderPath`. */
  hasWriteAccess: boolean;
  /** Whether a publish request is currently in flight. */
  isSubmitting: boolean;
  /** Whether the most recent submit attempt failed. */
  hasSubmitError?: boolean;
  /** Whether the host found another resource at the published path in `selectedFolderPath`; see `PublishPanel`. Default `false`. */
  isTargetTaken?: boolean;
  /** Whether the host's check of the published path is still running; see `PublishPanel`. Default `false`. */
  isTargetChecking?: boolean;
  /** Why the item cannot be published yet, as a title and a message; shown as a warning and keeps submit disabled. See `PublishPanel`'s `blockedReason`. Default: none. */
  blockedReason?: PublishBlockedReason;
  /**
   * Whether resubmitting when `hasExistingPublicationInFolder` is true is
   * allowed or blocked — see `PublishDerivationInput.allowReplace`.
   * Default `true`.
   */
  allowReplace?: boolean;
  /**
   * Display author recorded on the publication. Forwarded to
   * {@link PublishPanel} unmodified; an empty value never blocks submission.
   */
  author?: string;
  /** Called with the next author value on every edit. Omit to hide the author field. */
  onAuthorChange?: (author: string) => void;
  /** Current access rules, combined with AND. */
  rules?: PublicationRule[];
  /** Called with the full next rules array on add, remove, or clear. Omit to hide the access-rules section. */
  onRulesChange?: (rules: PublicationRule[]) => void;
  /** Options offered in the access-rules editor's source picker. */
  ruleSourceOptions?: string[];
  /** Whether existing rules are currently being fetched for the selected folder. Default: `false`. */
  isRulesLoading?: boolean;
  /** Whether the most recent existing-rules fetch failed. Default: `false`. */
  hasRulesLoadError?: boolean;
  /** Called when the panel should be dismissed — Close button, Cancel button, backdrop click, or Escape. */
  onClose: () => void;
  /** Focus target restored when an open panel closes or unmounts. */
  returnFocusRef?: RefObject<HTMLElement | null>;
  /** Called when the user confirms the publish action. */
  onSubmit: () => void;
  /** Text overrides for the panel body. */
  panelLabels?: PublishPanelLabels;
  /** Style overrides for the panel body. */
  panelStyles?: PublishPanelStyles;
  /** Typography class forwarded to the panel body's `summaryTitleClassName`. Default: `'dial-body-semi-text'`. */
  panelSummaryTitleClassName?: string;
  /** Typography class forwarded to the panel body's `headingClassName`. Default: `'dial-body-semi-text'`. */
  panelHeadingClassName?: string;
  /** Typography class forwarded to the panel body's `calloutFolderNameClassName`. Default: `'dial-small-paragraph-semi-text'`. */
  panelCalloutFolderNameClassName?: string;
  /** Text overrides for the pinned footer. */
  footerLabels?: PublishFooterLabels;
  /** Text overrides for the header/shell. */
  labels?: StandalonePublishPanelLabels;
  /** Typography class for the header title. Default: `'dial-body-semi-text'`. */
  titleClassName?: string;
  /** Color overrides. */
  colors?: StandalonePublishPanelColors;
}

/** Color overrides for {@link StandalonePublishPanel}, applied as CSS custom properties with app theme fallbacks. */
export interface StandalonePublishPanelColors {
  /** Backdrop background color. Fallback: `--bg-backdrop`. */
  backdropBackground?: string;
  /** Panel background color. Fallback: `--bg-layer-raised`. */
  panelBackground?: string;
  /** Panel's leading-edge border color (desktop only). Fallback: `--stroke-secondary`. */
  panelBorder?: string;
  /** Divider border color below the header. Fallback: `--stroke-tertiary`. */
  dividerBorder?: string;
  /** Scrollbar thumb color of the scrollable content area. Fallback: `--stroke-secondary`. */
  scrollbarThumb?: string;
  /** Header title text color. Fallback: `--text-primary`. */
  titleText?: string;
}

/** Standalone end-edge slide-in panel for the Publish flow: full-screen backdrop, entity summary, destination row with a drill-in folder view, and pinned footer. */
export const StandalonePublishPanel: FC<StandalonePublishPanelProps> = ({
  isOpen,
  resource,
  renderSummary,
  dependencies,
  isDependenciesLoading,
  versionHistory,
  folderItems,
  selectedFolderPath,
  onSelectedFolderPathChange,
  onCreateFolder,
  getDisabledReason,
  canCreateFolderIn,
  expandedPaths,
  onExpandedPathsChange,
  loadingPaths,
  hasExistingPublicationInFolder,
  hasWriteAccess,
  isSubmitting,
  hasSubmitError = false,
  isTargetTaken = false,
  isTargetChecking = false,
  allowReplace = true,
  blockedReason,
  author,
  onAuthorChange,
  rules,
  onRulesChange,
  ruleSourceOptions,
  isRulesLoading = false,
  hasRulesLoadError = false,
  onClose,
  returnFocusRef,
  onSubmit,
  panelLabels,
  panelStyles,
  panelSummaryTitleClassName,
  panelHeadingClassName,
  panelCalloutFolderNameClassName,
  footerLabels,
  labels = {},
  titleClassName = 'dial-body-semi-text',
  colors,
}) => {
  const cssVars = buildCssVars({
    '--spp-backdrop-bg': colors?.backdropBackground,
    '--spp-panel-bg': colors?.panelBackground,
    '--spp-panel-border': colors?.panelBorder,
    '--spp-divider-border': colors?.dividerBorder,
    '--spp-scrollbar-thumb': colors?.scrollbarThumb,
    '--spp-title-text': colors?.titleText,
  });

  /*
   * A callback ref, not useRef: the kit portals the panel, so its content
   * mounts a render after this component and the effect below must re-run.
   */
  const [contentElement, setContentElement] = useState<HTMLDivElement | null>(
    null,
  );
  const {
    title = 'Publish',
    changeFolderTitle = 'Change folder',
    backAriaLabel = 'Back',
    ariaLabel = 'Publish',
    closeAriaLabel = 'Close',
  } = labels;

  const folderView = usePublishFolderView({
    isOpen,
    selectedFolderPath,
    onSelectedFolderPathChange,
  });
  const isFolderView = folderView.view === PublishPanelView.ChangeFolder;

  const derived = useMemo(
    () =>
      derivePublishState({
        hasSelectedFolder: selectedFolderPath != null,
        hasExistingPublicationInFolder,
        hasWriteAccess,
        isSubmitting,
        hasSubmitError,
        isTargetTaken,
        isTargetChecking,
        isRulesLoading,
        allowReplace,
        isBlocked: blockedReason != null,
      }),
    [
      selectedFolderPath,
      hasExistingPublicationInFolder,
      hasWriteAccess,
      isSubmitting,
      hasSubmitError,
      isTargetTaken,
      isTargetChecking,
      isRulesLoading,
      allowReplace,
      blockedReason,
    ],
  );

  /*
   * The kit drawer traps focus and handles Escape. It would return focus to
   * whatever was focused before it opened — often a menu item that is gone by
   * then — so the host's target takes over on close or unmount. Moving focus
   * synchronously here keeps the drawer from overriding it, since it leaves
   * focus alone once it has left the panel.
   */
  useEffect(() => {
    /* The kit renders the panel; it is reached from the body content inside it. */
    const panel = contentElement?.closest<HTMLElement>('[role="dialog"]');
    if (!isOpen || !panel) return;

    const focusPanel = () => panel.focus({ preventScroll: true });
    focusPanel();

    /*
     * The control that opens this panel is typically a floating-ui menu item,
     * and such a menu hands focus back to its own trigger from a microtask
     * queued while it unmounts — during the same commit that mounts this
     * panel, so it lands after the synchronous focus above. Guarding the first
     * frame pulls any such hand-back straight back into the panel. The guard
     * is torn down on the next frame so that popovers the panel itself renders
     * through a portal (folder row menus, the rule source picker) keep focus.
     */
    const handleFocusIn = (event: FocusEvent) => {
      if (!panel.contains(event.target as Node)) {
        focusPanel();
      }
    };
    document.addEventListener('focusin', handleFocusIn);
    const guardFrameId = requestAnimationFrame(() => {
      document.removeEventListener('focusin', handleFocusIn);
    });

    const returnFocusTarget = returnFocusRef?.current;

    return () => {
      cancelAnimationFrame(guardFrameId);
      document.removeEventListener('focusin', handleFocusIn);
      if (returnFocusTarget?.isConnected) {
        returnFocusTarget.focus({ preventScroll: true });
      }
    };
  }, [isOpen, contentElement, returnFocusRef]);

  /*
   * The title goes in as a node so the dialog keeps its own name from
   * `labels.ariaLabel`; a string header would name it after the title.
   */
  return (
    <SideDrawer
      open={isOpen}
      onClose={onClose}
      header={
        <span
          className={mergeClasses(
            'block truncate text-center',
            titleClassName,
            styles.title,
          )}
        >
          {isFolderView ? changeFolderTitle : title}
        </span>
      }
      ariaLabel={ariaLabel}
      onBack={isFolderView ? folderView.backToMain : undefined}
      backAriaLabel={backAriaLabel}
      backDisabled={isSubmitting}
      closeAriaLabel={closeAriaLabel}
      closeDisabled={isSubmitting}
      style={cssVars}
      overlayStyle={cssVars}
      className={mergeClasses(
        styles.panel,
        'tablet:w-[540px]! tablet:max-w-[calc(100%-32px)]!',
      )}
      overlayClassName={styles.backdrop}
      headerClassName={mergeClasses('px-[22px]', styles.divider)}
      bodyClassName="flex flex-col overflow-hidden"
    >
      <div
        ref={setContentElement}
        className={mergeClasses(
          'min-h-0 flex-1 overflow-y-auto',
          styles.content,
        )}
      >
        <div className="p-[22px]">
          <PublishPanel
            resource={resource}
            renderSummary={renderSummary}
            dependencies={dependencies}
            isDependenciesLoading={isDependenciesLoading}
            versionHistory={versionHistory}
            view={folderView.view}
            onChangeFolderClick={folderView.openFolderView}
            folderItems={folderItems}
            selectedFolderPath={selectedFolderPath}
            pendingFolderPath={folderView.pendingFolderPath}
            onPendingFolderPathChange={folderView.setPendingFolderPath}
            onCreateFolder={onCreateFolder}
            getDisabledReason={getDisabledReason}
            canCreateFolderIn={canCreateFolderIn}
            expandedPaths={expandedPaths}
            onExpandedPathsChange={onExpandedPathsChange}
            loadingPaths={loadingPaths}
            hasExistingPublicationInFolder={hasExistingPublicationInFolder}
            hasWriteAccess={hasWriteAccess}
            isSubmitting={isSubmitting}
            hasSubmitError={hasSubmitError}
            isTargetTaken={isTargetTaken}
            isTargetChecking={isTargetChecking}
            allowReplace={allowReplace}
            blockedReason={blockedReason}
            author={author}
            onAuthorChange={onAuthorChange}
            rules={rules}
            onRulesChange={onRulesChange}
            ruleSourceOptions={ruleSourceOptions}
            isRulesLoading={isRulesLoading}
            hasRulesLoadError={hasRulesLoadError}
            labels={panelLabels}
            styles={panelStyles}
            summaryTitleClassName={panelSummaryTitleClassName}
            headingClassName={panelHeadingClassName}
            calloutFolderNameClassName={panelCalloutFolderNameClassName}
          />
        </div>
      </div>

      <PublishFooter
        version={resource?.version}
        hasExistingPublicationInFolder={hasExistingPublicationInFolder}
        allowReplace={allowReplace}
        isSubmitDisabled={derived.isSubmitDisabled}
        isSubmitLoading={derived.isSubmitLoading}
        onCancel={isFolderView ? folderView.backToMain : onClose}
        onSubmit={onSubmit}
        view={folderView.view}
        onSelectFolder={folderView.selectFolder}
        isSelectFolderDisabled={folderView.pendingFolderPath == null}
        labels={footerLabels}
      />
    </SideDrawer>
  );
};
