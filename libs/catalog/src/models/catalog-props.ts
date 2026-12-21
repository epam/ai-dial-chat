import type { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import type {
  FolderDestination,
  PublicationRule,
  PublishBlockedReason,
  PublishDependenciesLabels,
  PublishDependency,
  PublishFolderNode,
  PublishFooterLabels,
  PublishHistoryEntry,
  PublishPanelLabels,
  VersionHistorySectionProps,
} from '@epam/ai-dial-publish-panel';
import { DropdownItem, TabModel } from '@epam/ai-dial-ui-kit';
import type { ReactNode } from 'react';
import type { ListViewColumnVisibility } from '../components/ListView/columns';
import type {
  CatalogFolderRoot,
  CatalogFolderSelection,
} from '../types/catalog-folders';
import type { CatalogSortKey } from '../types/sort';
import type { CredentialsLevel } from '../types/toolset-auth';
import type { UnpublishOutcome } from '../types/unpublish-outcome';
import type { CatalogViewMode } from '../types/view-mode';
import type {
  CatalogCardRenderProps,
  CatalogFavoriteCardRenderProps,
} from './card-props';
import type { CatalogFolderLabels } from './catalog-folders';
import type { CatalogItem } from './catalog-item';
import type { CatalogStyles } from './catalog-styles';
import type {
  CatalogAboutFooterRenderProps,
  CatalogDetailsIdentityRenderProps,
} from './details-slots';
import type {
  CatalogContentFilePreview,
  CatalogContentFileTreeRenderProps,
  CatalogItemDetailsFetchResult,
} from './item-details-data';
import type { ItemDetailsTexts } from './item-details-props';
import type { BrowseSettingsSheetLabels, ToolbarProps } from './toolbar-props';

/**
 * Live search/filter/tab state passed to `CatalogProps.renderEmptyState` when
 * the Browse section's displayed result set is empty.
 */
export interface CatalogEmptyStateContext {
  /** Current search query text. */
  query: string;
  /** Currently active entity-type tab id, or `''` when no tab is active. */
  activeTab: string;
  /** Whether at least one Topics filter value is currently selected. */
  hasTopicFilters: boolean;
  /** Current folder selection; `{ path: [] }` for All entities. */
  folderSelection: CatalogFolderSelection;
}

/** Text labels used by the `Catalog` surface. */
export interface CatalogTitles {
  /** Page heading. Default: 'Catalog'. */
  pageTitle?: string;
  /** Create button label. Default: 'Create'. */
  createLabel?: string;
  /** Favorites section heading. Default: 'Your Favorites'. */
  favoritesTitle?: string;
  /** Browse section heading while All entities is selected, and the first breadcrumb segment. An empty string also falls back to the default. Default: 'All entities'. */
  browseTitle?: string;
  /** Search input placeholder. Default: 'Search models, tools, agents…'. */
  searchPlaceholder?: string;
  /**
   * Returns the "no results" heading given the active query and tab, shown when a search or topic filter leaves the tab empty.
   * The query is `''` when only topic filters are applied. Default: () => 'No items found'.
   */
  noResultsTitle?: (query: string, activeTab: string) => string;
  /** Secondary line under the "no results" heading. Default: 'Try a different search term or check your filters.'. */
  noResultsDescription?: string;
  /** Heading shown when the active tab has nothing to show and no search or topic filter is applied, or a function of the active tab returning it. Default: 'No items yet'. */
  emptyTitle?: string | ((activeTab: string) => string);
  /** Secondary line under `emptyTitle`, or a function of the active tab returning it. Omitted when not set. */
  emptyDescription?: string | ((activeTab: string) => string);
  /**
   * Returns the empty-state heading shown while the Personal folder is
   * selected, no search or topic filter is applied and the active tab has
   * nothing to show.
   * Default: () => 'No personal items yet'.
   */
  myAppsEmptyTitle?: (activeTab: string) => string;
  /** Secondary line of the Personal folder empty state. Default: "Create your first one, it'll show up right here.". */
  myAppsEmptyDescription?: string;
  /** Accessible name and tooltip of the icon-only sort button. Default: 'Sort'. */
  sortLabel?: string;
  /** Label for the "Recently Updated" sort option. Default: 'Recently Updated'. */
  sortRecentlyUpdatedLabel?: string;
  /** Label for the "Newest" sort option. Default: 'Newest'. */
  sortNewestLabel?: string;
  /** Label for the "Name A-Z" sort option. Default: 'Name A-Z'. */
  sortNameAZLabel?: string;
  /** Label for the "Featured" tag on cards. Default: 'Featured'. */
  featuredLabel?: string;
  /** Text shown in a card's footer when the item is in no folder. Default: 'No folder'. */
  noFolderLabel?: string;
  /** Accessible label for switching to grid view. Default: 'Grid view'. */
  gridViewLabel?: string;
  /** Accessible label for switching to list view. Default: 'List view'. */
  listViewLabel?: string;
  /** Accessible label naming the grid/list view toggle group. Default: 'View mode'. */
  viewToggleLabel?: string;
  /** ARIA label for the page/grid. Default: 'Catalog'. */
  ariaLabel?: string;
  /** Accessible name and tooltip of the button that returns a scrolled catalog to its top. Default: 'Scroll to top'. */
  scrollToTopLabel?: string;
  /** Text announced while the results or Favorites skeleton is shown. Default: 'Loading catalog'. */
  loadingLabel?: string;
  /**
   * Display labels for entity-type filter tabs. Only types present in `items`
   * are shown, and the row is hidden entirely when fewer than two types are
   * present. Defaults: Model → 'Models', Agent → 'Agents',
   * Toolset → 'Toolsets', Skill → 'Skills', Prompt → 'Prompts'.
   */
  tabLabels?: Partial<Record<CatalogEntityType, string>>;
  /** Label for the Topics section inside the filter dropdown. Default: 'Topics'. */
  filterTopicsLabel?: string;
  /** Accessible name and tooltip of the icon-only topic filter trigger. Default: 'Filter by topic'. */
  filterLabel?: string;
  /** Text of the buttons that clear every topic. Default: 'Clear all'. */
  filterClearAllLabel?: string;
  /** Accessible name of the applied-topic tag group. Default: 'Applied topics'. */
  appliedTopicsLabel?: string;
  /** Returns the accessible name of a tag's remove button. Default: `` (topic) => `Remove ${topic}` ``. */
  formatRemoveTopicLabel?: (topic: string) => string;
  /** Text of the folder navigation, merged field by field over `DEFAULT_CATALOG_FOLDER_LABELS`; `browseTitle` also sets `allEntities`. */
  folders?: Partial<CatalogFolderLabels>;
  /** Placeholder and accessible name of the Create menu's search field. Default: 'Search'. */
  createSearchPlaceholder?: string;
  /** Accessible name of the Create menu search field's clear button. Default: 'Clear search'. */
  createSearchClearLabel?: string;
  /** Text shown when the Create menu search leaves no options. Default: 'No results found'. */
  createNoResultsLabel?: string;
  /** Accessible name of the back button in the mobile Create menu sheet. Default: 'Back'. */
  createMenuBackLabel?: string;
  /** Accessible name of the close button in the mobile Create menu sheet. Default: 'Close'. */
  createMenuCloseLabel?: string;
  /** Text of the mobile browse-settings button and sheet, which replaces the view, sort and filter controls below the desktop breakpoint. */
  browseSettings?: Partial<BrowseSettingsSheetLabels>;
}

/** Controlled search field rendered at the top of the Create menu. */
export interface CatalogCreateSearch {
  /** Current search query. */
  value: string;
  /** Called with the new query on every edit, and with `''` when the menu closes. */
  onChange: (value: string) => void;
}

/** Create menu offered for one entity type, e.g. by the personal empty state of that type's tab. */
export interface CatalogTabCreateMenu {
  /** Menu options; a single option without `children` makes the button run its `onClick` directly. */
  options: DropdownItem[];
  /** When provided, the menu shows a search field; the host filters `options` by its value. */
  search?: CatalogCreateSearch;
}

/** Props for Catalog. */
export interface CatalogProps {
  /**
   * Items to display in the Browse section's grid/list. Also drives the
   * default entity-type tabs and Topics filter options when `tabs`/
   * `topicOptions` are omitted.
   */
  items: CatalogItem[];
  /**
   * Externally-controlled entity-type tab list. When omitted, `Catalog`
   * derives tabs internally from `items` via `buildCatalogTabs`. Fewer than
   * two tabs renders no tab row.
   *
   * Lets a host compute tabs from a wider item set than `items` — e.g. so a
   * host that narrows `items` for grid display (by a category-tree
   * selection) doesn't lose a tab for a type with zero matches in that
   * narrowed set.
   */
  tabs?: TabModel[];
  /**
   * Externally-controlled set of available Topics filter options. When
   * omitted, `Catalog` derives them internally from `items` via
   * `getTopicOptions`.
   *
   * Lets a host compute the option set from a wider item set than `items`,
   * for the same reason as `tabs`.
   */
  topicOptions?: Set<string>;
  /** Items to display in the Favorites section. Items with `isHidden` are not rendered. */
  favorites: CatalogItem[];
  /** Grouped text labels for headings and actions. */
  titles?: CatalogTitles;
  /**
   * Renders in place of the Browse section's heading (`titles.browseTitle`)
   * when supplied, e.g. so a host can render a clickable breadcrumb instead
   * of a plain text label. The item count normally shown next to the heading
   * is not rendered alongside it — include it in the supplied node if needed.
   */
  browseHeaderRenderer?: ReactNode;
  /**
   * Renders the Browse toolbar (heading, search, view toggle, sort and
   * filters) in place of the built-in one, so a host can give it its own
   * design. It is called on every render with the props the built-in
   * `Toolbar` would receive; `Catalog` keeps owning the state behind them
   * (query, view mode, sort, topic and "My" filters), so the host only reads
   * values and calls the `on*Change` callbacks.
   *
   * The result is placed inside the same wrapper as the built-in toolbar,
   * above the entity-type tabs. The host takes over what `Toolbar` normally
   * provides: attach `searchInputRef` to its search `<input>` (the
   * "Scroll to top" control focuses it), call `onViewModeIntent` when the
   * view toggle is about to be used, choose its own layout below the phone
   * breakpoint, and add `CATALOG_CLASS.toolbar` if it wants to keep that
   * public selector. When omitted, the built-in toolbar renders and nothing
   * changes.
   */
  renderToolbar?: (props: ToolbarProps) => ReactNode;
  /**
   * Draws each card of the Browse grid in place of the built-in `Card`, so a
   * host can give cards its own design. It is called for every visible cell
   * with the item, the search query, whether it is selected, the read-only
   * flag, the active tab and an `onClick` that opens the item as the built-in
   * card does. The grid keeps owning the cell, its size and the
   * virtualization: draw within `cardHeight`, and keep this function stable
   * (memoized), because the rows are memoized on it. It does not affect the
   * list view or the Favorites strip. When omitted, the built-in cards render
   * and nothing changes.
   */
  renderCard?: (props: CatalogCardRenderProps) => ReactNode;
  /**
   * Height in px of each card in the Browse grid; the grid positions and
   * virtualizes its rows from it. Set it together with `renderCard` to the real
   * height of the host's cards. Default: 248, the built-in card's height.
   */
  cardHeight?: number;
  /**
   * Draws each card of the Favorites strip in place of the built-in
   * `FavoriteCard`, so a host can give favorites its own design. It receives
   * the item, whether it is selected, starred or leaving, whether the star is
   * offered, and `onToggleFavorite` / `onClick` actions. The strip keeps
   * owning each card's cell, keys and animations, including the fade-out
   * after an unstar; keep this function stable (memoized). It does not affect
   * the Browse grid (see `renderCard`). When omitted, the built-in favorite
   * cards render and nothing changes.
   */
  renderFavoriteCard?: (props: CatalogFavoriteCardRenderProps) => ReactNode;
  /** Whether catalog data is loading; a timed skeleton replaces the browse results, the result and tab counts are hidden, and the tab-row height is held while the page chrome stays rendered. Pass it for the first load only. Default: false. */
  isLoading?: boolean;
  /** Whether the favorites are loading; a timed skeleton strip stands in for the Favorites section. Default: false. */
  isFavoritesLoading?: boolean;
  /** Whether the results and Favorites skeletons wait for the kit's show delay. Pass `false` only when an already-open dialog's `Suspense` fallback actually drew `CatalogSelectorSkeleton` before this catalog mounted, so the fallback and the catalog's own skeleton read as one; a catalog whose chunk was cached keeps the delay. Default: true. */
  isSkeletonDelayed?: boolean;
  /** Whether the first load holds the tab row's height while the tabs are still unknown. Pass `false` when the host shows a single entity type, so no tab row is ever built and none is held. Default: true. */
  isTabRowHeld?: boolean;
  /** Error to display if data loading failed (reserved for future error state). */
  error?: Error | null;
  /** Called when any item's star is toggled. */
  onToggleFavorite?: (id: string, isStarred: boolean) => void;
  /**
   * Additional caller-supplied rule for whether the favorite star is shown for
   * an item, in the browse grid, the list view, the favorites strip, and the
   * details panel. Returning `false` hides the star everywhere and makes the
   * item non-favoritable. Defaults to **visible** when omitted, so a predicate
   * can only ever narrow visibility, never widen it.
   */
  isFavoriteVisible?: (item: CatalogItem) => boolean;
  /**
   * Per-column overrides for whether an optional `ListView` column (`folder`,
   * `tags`, `favorite`) renders for the active tab, given its entity type.
   * Independent of `isFavoriteVisible` (which only gates the star on
   * individual rows, in the browse grid and cards too, not the column).
   * Replaces that column's built-in default rule — e.g. `folder` normally
   * hides for `CatalogEntityType.Model`; columns omitted from this map keep
   * their default. `favorite` is additionally combined (AND) with
   * `isReadonly`. No effect on the Browse grid/cards, only the list view's
   * table.
   */
  columnVisibility?: ListViewColumnVisibility;
  /** Called when the "Use in chat" button is clicked in the details panel. */
  onUseInChat?: (item: CatalogItem) => void;
  /** Controls whether the primary action button is shown for an item. */
  isPrimaryActionVisible?: (item: CatalogItem) => boolean;
  /**
   * Resolves the item's stable direct link (for example, a URL that opens a new
   * chat with the agent selected). When it returns a link, the details header shows a
   * "Copy link" button that copies it to the clipboard; omitted or
   * returning `undefined`, the action is hidden.
   */
  getDirectLink?: (item: CatalogItem) => string | undefined;
  /** Called when the "Share" button is clicked in the details panel. */
  onShare?: (item: CatalogItem) => void;
  /** Controls whether the "Publish" action is shown for an item. */
  isPublishVisible?: (item: CatalogItem) => boolean;
  /**
   * Resolves whether whichever of "Publish"/"Unpublish" applies renders as its
   * own button in the details header rather than an entry in its "Manage"
   * menu. Defaults to `false` — the menu entry.
   */
  isPublishPrimary?: (item: CatalogItem) => boolean;
  /** Resolves previously published versions for an item, most recent first. */
  getPublishHistory?: (item: CatalogItem) => Promise<PublishHistoryEntry[]>;
  /**
   * Resolves the resources an item refers to that are not in the public bucket, listed read-only in the
   * publish panel. Called each time the publish sub-view opens; a rejection shows nothing. Omit it to leave the section out.
   */
  getPublishDependencies?: (item: CatalogItem) => Promise<PublishDependency[]>;
  /**
   * Resolves the private-dependencies labels for the item being published, merged over
   * `publishLabels.dependenciesLabels`, so the warning can name what the item is. Omit it to use `publishLabels` as is.
   */
  resolvePublishDependenciesLabels?: (
    item: CatalogItem,
  ) => PublishDependenciesLabels;
  /**
   * Resolves the admin-approval callout text for the item being published, merged over `publishLabels`,
   * so the message can name what the item is. Omit it to use `publishLabels` as is.
   */
  resolvePublishApprovalLabels?: (
    item: CatalogItem,
  ) => Pick<PublishPanelLabels, 'adminApprovalTitle' | 'adminApprovalMessage'>;
  /**
   * Versions history shown as the last section of the publish panel of the open item, already resolved by the host; see `DetailsPanel`'s `publishVersionHistory`.
   * The host builds it for the item reported by `onPublishOpenChange`.
   */
  publishVersionHistory?: VersionHistorySectionProps;
  /** Called with `true` and the open item when its publish sub-view opens, and with `false` when it closes; see `DetailsPanel`'s `onPublishOpenChange`. */
  onPublishOpenChange?: (isOpen: boolean, item: CatalogItem) => void;
  /** Root-level destination folder nodes offered by the publish flow. */
  publishFolderItems?: PublishFolderNode[];
  /**
   * Externally-controlled set of expanded publish-folder path keys
   * (`path.join('/')`). Pass this together with `onPublishExpandedPathsChange`
   * when the host lazily fetches a folder's children on expand.
   */
  publishExpandedPaths?: Set<string>;
  /** Called when the set of expanded publish folders changes; required to control `publishExpandedPaths`. */
  onPublishExpandedPathsChange?: (paths: Set<string>) => void;
  /** Publish-folder path keys currently being fetched by the host. */
  publishLoadingPaths?: Set<string>;
  /** Reason a folder is unavailable as a publish destination, or `undefined` when it is usable (`rootKey` is `''`); the panel's tree shows it on the disabled row. Without it no folder is disabled. */
  getPublishDisabledReason?: (
    destination: FolderDestination,
  ) => string | undefined;
  /** Whether a new folder may be created inside a publish destination (`rootKey` is `''`); forwarded to the panel's tree as `canCreateFolderIn`. Without it creation follows `getPublishDisabledReason` only. */
  canCreatePublishFolderIn?: (destination: FolderDestination) => boolean;
  /** Resolves whether the current user can publish to a given folder path. */
  hasPublishWriteAccess?: (folderPath: string[]) => boolean;
  /**
   * Initial value for the publish flow's display-author field, and the value
   * it returns to on reset. Resolved by the host from the signed-in user's
   * display name; the catalog library holds no notion of a session.
   */
  publishDefaultAuthor?: string;
  /**
   * Called with the destination folder path, trimmed display author, and the
   * credentials opt-in when the user confirms publish/update, and the access
   * rules as an appended fifth argument: `undefined` unless the host supplies
   * `onFetchExistingRules` (see there). A callback declaring only the first
   * three or four parameters stays assignable.
   */
  onPublish?: (
    item: CatalogItem,
    folderPath: string[],
    author: string,
    publishCredentials: boolean,
    rules?: PublicationRule[],
  ) => Promise<void>;
  /** Called after a successful publish, with whether it was a direct write (`onPublishDirectly`) rather than a filed request; use this to surface a success notification. */
  onPublishSuccess?: (
    item: CatalogItem,
    folderPath: string[],
    isDirectWrite: boolean,
  ) => void;
  /** Called with the rejection reason when a publish request fails; use this to surface an error notification. */
  onPublishError?: (
    item: CatalogItem,
    folderPath: string[],
    error: unknown,
  ) => void;
  /** Called when the user confirms a new folder name in the publish flow. */
  onCreatePublishFolder?: (parentPath: string[], name: string) => void;
  /** Text overrides forwarded to the publish flow. */
  publishLabels?: PublishPanelLabels & PublishFooterLabels;
  /**
   * Hides the display-author field in the publish panel. Set it when the host
   * collects the author elsewhere; the publish callback then receives
   * `publishDefaultAuthor` (or an empty string). Default: `false`.
   */
  hidePublishAuthor?: boolean;
  /** Options offered in the access-rules editor's source picker. Defaults to `[]` when absent. */
  ruleSourceOptions?: string[];
  /**
   * Resolves the access rules already configured for a destination folder.
   * Supplying it is what turns access rules on: the publish panel then shows
   * the "Allow access if all match" section, pre-filled from the selected
   * folder, and `onPublish` receives the rules. Omit it and no section is
   * shown, no lookup runs, and `onPublish` receives `undefined` as rules.
   */
  onFetchExistingRules?: (folderPath: string[]) => Promise<PublicationRule[]>;
  /**
   * Resolves whether another resource already holds the published path of
   * `item` in a destination folder, called when the selected folder changes
   * and when the item's version changes. A taken target shows a warning and
   * keeps Publish disabled; a rejection does not block. Omit to skip the check.
   */
  onCheckTargetExists?: (
    item: CatalogItem,
    folderPath: string[],
  ) => Promise<boolean>;
  /**
   * Tells whether the rejection of `onPublish` means the published path is
   * taken, so the panel shows the same warning instead of the generic submit
   * error. Must be synchronous.
   */
  isTargetTakenError?: (error: unknown) => boolean;
  /**
   * Whether the item is written straight into the folder instead of filing a
   * publication request. Called with the item, the destination folder and the
   * private dependencies the panel loaded, and only once that list has settled
   * (immediately when `getPublishDependencies` is omitted): the panel shows the
   * request layout while it loads and switches at most once, to direct, after it
   * settles. A failed read leaves the list empty, so direct is offered and the
   * server's namespace check is the backstop. Together with `onPublishDirectly` it selects the
   * direct path; omit either and a request is always filed. For a direct
   * folder the panel hides the access rules, author and credentials controls.
   */
  canPublishDirectlyTo?: (
    item: CatalogItem,
    folderPath: string[],
    dependencies: PublishDependency[],
  ) => boolean;
  /**
   * Writes the item into the folder directly; called instead of `onPublish`
   * while `canPublishDirectlyTo` holds, with the same `onPublishSuccess`,
   * `onPublishError` and `isTargetTakenError` handling. Omit it to keep the
   * request path.
   */
  onPublishDirectly?: (
    item: CatalogItem,
    folderPath: string[],
  ) => Promise<void>;
  /**
   * A finished sentence shown as an information callout for a folder where
   * `canPublishDirectlyTo` is `false` but the host knows why a request is sent
   * instead (for example a dependency type the user may not write). Called
   * with the loaded dependencies; return `undefined` for no note. Omit it for
   * no note.
   */
  getPublishDirectUnavailableNote?: (
    item: CatalogItem,
    folderPath: string[],
    dependencies: PublishDependency[],
  ) => string | undefined;
  /**
   * A title and a message shown as a warning in the publish panel when the item
   * cannot be published yet (for example it depends on a resource that has to
   * be published first). Publish stays disabled while it is returned. Called
   * with the loaded dependencies once the list has settled; return `undefined`
   * to allow publishing. Omit it for no check.
   */
  getPublishBlockedReason?: (
    item: CatalogItem,
    dependencies: PublishDependency[],
  ) => PublishBlockedReason | undefined;
  /** Called when the "Edit" button is clicked in the details panel. Shown only when the item's `isEditable` is `true`. */
  onEdit?: (item: CatalogItem) => void;
  /**
   * Called when the "Download" action is clicked in the details panel, with no
   * confirmation step. When "Download" renders in the Manage menu (see
   * `isDownloadPrimary`), the panel does not await the result or show a
   * pending state, so the host owns any progress and failure feedback. When
   * "Download" is the primary action, the panel awaits this call and shows a
   * pending/disabled state for its duration.
   */
  onDownload?: (item: CatalogItem) => Promise<void> | void;
  /**
   * Narrows which items offer the "Download" action. Defaults to `true`
   * (visible for every item) whenever `onDownload` is supplied.
   */
  isDownloadVisible?: (item: CatalogItem) => boolean;
  /**
   * Resolves whether an item's Download action renders as the primary action
   * instead of a Manage-menu entry. Defaults to
   * `item.type === CatalogEntityType.Skill`.
   */
  isDownloadPrimary?: (item: CatalogItem) => boolean;
  /**
   * Resolves the text of a file picked in the details panel's Content tab,
   * given its opaque `id`. The panel shows a loading state while it is
   * pending and renders the resolved text as the body. Superseded by
   * `onLoadContentFilePreview` for a given pick when both are supplied.
   */
  onLoadContentFile?: (fileId: string) => Promise<string | undefined>;
  /**
   * Resolves a picked file's typed preview, given its opaque `id`. Takes
   * precedence over `onLoadContentFile` when both are supplied.
   */
  onLoadContentFilePreview?: (
    fileId: string,
  ) => Promise<CatalogContentFilePreview | undefined>;
  /**
   * Renders a picked file through a host-owned preview surface. Takes
   * precedence over both loading callbacks, while the catalog continues to
   * own selection and passes the opaque file id and resolved basename only.
   */
  renderContentFilePreview?: (fileId: string, fileName: string) => ReactNode;
  /**
   * Renders the details panel's Content-tab file selector tree in place of
   * the built-in one. Forwarded to `DetailsPanel.renderContentFileTree`.
   */
  renderContentFileTree?: (
    props: CatalogContentFileTreeRenderProps,
  ) => ReactNode;
  /**
   * Draws the details panel's identity block (icon, caption, name, version,
   * featured chip, status badge and folder path) in place of the built-in one,
   * so a host can give it its own design, e.g. a provider and a topic above
   * the name. The action row below stays the panel's own. The slot receives
   * the item plus the panel's `statusBadge` and folder-path `footer` nodes to
   * place. Omitted, the built-in block renders. Forwarded to
   * `DetailsPanel.renderDetailsIdentity`.
   */
  renderDetailsIdentity?: (
    props: CatalogDetailsIdentityRenderProps,
  ) => ReactNode;
  /**
   * Draws the footer of the details panel's About tab, under the description,
   * in place of the built-in topic tags, e.g. capability tags. Return `null`
   * to show nothing; the tab is empty when the item has no description and the
   * slot returns nothing. Omitted, the topic tags render. Forwarded to
   * `DetailsPanel.renderAboutFooter`.
   */
  renderAboutFooter?: (props: CatalogAboutFooterRenderProps) => ReactNode;
  /**
   * Called immediately when the "Delete" button in the details panel is
   * clicked, with no confirmation step. Shown only when the item's `isMyApp`
   * is `true` and its `type` is `Application` or `Toolset`. May return a
   * promise; the button shows a disabled state while pending.
   */
  onDelete?: (item: CatalogItem) => Promise<void> | void;
  /**
   * Called when removal is confirmed via the details panel's confirmation
   * popup, for an item shared with the current user (`sharedWithMe: true`).
   * May return a promise; the popup shows a loading state and prevents
   * duplicate submission while pending.
   */
  onUnshare?: (item: CatalogItem) => Promise<void> | void;
  /**
   * Narrows where the "Remove from My List" action is offered, on top of the
   * built-in `sharedWithMe`/`isMyApp` rule. Use it to declare that unsharing
   * is unsupported for a kind of item. Defaults to `true` (visible) when
   * absent.
   */
  isUnshareVisible?: (item: CatalogItem) => boolean;
  /**
   * Called when revocation is confirmed via the details panel's confirmation
   * step, for an item the current user owns (`isMyApp: true`), removing every
   * recipient's shared access at once. May return a promise; the confirmation
   * shows a loading state and prevents duplicate submission while pending.
   */
  onRevokeShare?: (item: CatalogItem) => Promise<void> | void;
  /**
   * Resolves how many users currently hold shared access to an owned item.
   * Called when the owner opens the details panel's Manage menu, so "Revoke
   * access" is gated and labelled on a count that is never stale. `0` hides
   * the action; `undefined` (or a rejection) leaves it reachable without a
   * count. Omit to offer the action for every owned item.
   */
  onFetchRecipientsCount?: (item: CatalogItem) => Promise<number | undefined>;
  /**
   * Narrows where the "Revoke access" action is offered, on top of the
   * built-in `isMyApp` rule and the recipient count. Use it to declare that
   * revoking is unsupported for a kind of item. Defaults to `true` (visible)
   * when absent.
   */
  isRevokeShareVisible?: (item: CatalogItem) => boolean;
  /**
   * Called when unpublish is confirmed via the details panel's confirmation
   * step, with the published folder's path segments. May return a promise;
   * the confirmation shows a loading state and prevents duplicate submission
   * while pending. Resolving with nothing or `UnpublishOutcome.Requested`
   * means the published copy survives until an administrator approves, so the
   * panel stays open and the item stays visible. `UnpublishOutcome.Removed`
   * means the copy is gone, so the panel closes.
   */
  onUnpublish?: (
    item: CatalogItem,
    folderPath: string[],
  ) => Promise<UnpublishOutcome | void> | UnpublishOutcome | void;
  /**
   * Narrows where the "Unpublish" action is offered, on top of the presence
   * of `onUnpublish` and at least one resolved `getPublishHistory` entry.
   * Defaults to `true` (visible) when absent.
   */
  isUnpublishVisible?: (item: CatalogItem) => boolean;
  /**
   * Whether an unpublish of `item` from `folderPath` (path segments) is
   * approved right away, so the confirmation uses the direct copy. Defaults to
   * `false` when absent. Only chooses the copy; the host decides the outcome.
   */
  isUnpublishDirect?: (item: CatalogItem, folderPath: string[]) => boolean;
  /**
   * Renders the Share popover content anchored to the Share button in the
   * details panel. When provided, clicking Share opens this popover instead
   * of calling `onShare`.
   */
  shareOverlay?: (item: CatalogItem, onClose: () => void) => ReactNode;
  /**
   * Additional caller-supplied rule for whether the "Share" action is shown
   * for the item, combined (AND) with the built-in ownership/type rule.
   * Absent means the built-in rule alone decides.
   */
  isShareVisible?: (item: CatalogItem) => boolean;
  /**
   * Resolves whether "Share" renders as its own button in the details header
   * rather than an entry in its "Manage" menu. Defaults to `true` — the
   * button. Returning `false` moves it into the menu, beside "Delete".
   */
  isSharePrimary?: (item: CatalogItem) => boolean;
  /**
   * Called when the credentials login form is submitted in the details
   * panel, for the given credentials `level` (`USER` or `GLOBAL`). May
   * return a promise; awaited before refreshing via `onFetchDetails`.
   */
  onLogin?: (
    item: CatalogItem,
    params: { level: CredentialsLevel; apiKey?: string },
  ) => Promise<void> | void;
  /** Renders host-owned credential controls below the details header. Omitted in read-only mode. */
  renderCredentials?: (item: CatalogItem) => ReactNode;
  /**
   * Called when logout is confirmed in the details panel's credentials
   * section, for the given credentials `level`. May return a promise;
   * awaited before refreshing via `onFetchDetails`.
   */
  onLogout?: (
    item: CatalogItem,
    params: { level: CredentialsLevel },
  ) => Promise<void> | void;
  /**
   * Called when "Repair" is confirmed in the details panel, for an OAuth item
   * whose `credentials.isRepairable` is `true`; the entry is hidden when this
   * is absent. May return a promise; awaited before refreshing via
   * `onFetchDetails`.
   */
  onRepair?: (item: CatalogItem) => Promise<void> | void;
  /**
   * Called when the details panel opens for an item. Use this to fetch
   * structured tab data (Overview/Pricing/API/Tools) from an API and pass it
   * back. The resolved data takes precedence over the item's static `details`
   * field for the currently open item. Returns `undefined` to let the panel
   * fall back to `item.details`.
   */
  onFetchDetails?: (
    item: CatalogItem,
  ) => Promise<CatalogItemDetailsFetchResult | undefined>;
  /**
   * Dropdown options for the Create button. When provided, the button opens a
   * menu instead of calling `onCreateClick` directly.
   */
  createOptions?: DropdownItem[];
  /** Icon before the Create button label. A plain button defaults to a `+` icon, a dropdown button to none; `null` removes the plain button's icon. The floating mobile button always shows its own `+`. */
  createIcon?: ReactNode;
  /** Called when the Create button is clicked (used when `createOptions` is absent). */
  onCreateClick?: () => void;
  /** When provided, the Create menu shows a search field; the host filters `createOptions` by its value. */
  createSearch?: CatalogCreateSearch;
  /**
   * Create menu per entity-type tab, used by the personal empty state so its
   * Create button only creates the active tab's type. A tab with no entry has
   * no personal entities and keeps the default empty state; an entry with no
   * options shows the personal empty state without a button. When omitted, the empty state reuses
   * `createOptions` / `onCreateClick` / `createSearch`.
   */
  createMenuByTab?: Partial<Record<CatalogEntityType, CatalogTabCreateMenu>>;
  /** Hides the "Create" button entirely, e.g. when rendering as a read-only picker. Default: false. */
  hideCreateButton?: boolean;
  /**
   * Renders the whole catalog as a read-only browsing surface. Browse cards
   * lose their favorite star, footer divider, and "Featured" tag; the list
   * view loses its "Favorite" column; the "Create" button and the favorites
   * strip are not rendered; and the details panel withholds its favorite star
   * and every mutating action (Share, Publish/Unpublish, Edit, Delete,
   * "Remove from My List", "Revoke access", and the credentials Log in / Log
   * out / manage button). The non-mutating actions — the primary "Use in
   * chat" and Download — still render. Default: false.
   */
  isReadonly?: boolean;
  /** Hides the page heading (title row), e.g. when the host renders its own title outside the catalog. Default: false. */
  hidePageTitle?: boolean;
  /** Initial Browse view mode (`Grid` renders the card grid, `Cards` the list view). Default: `CatalogViewMode.Grid`. */
  initialViewMode?: CatalogViewMode;
  /**
   * Switches to the full-width layout: the heading and the whole content
   * column (Favorites, toolbar, tabs, card grid and list view) take the width
   * of the container up to a centered 1600 px, instead of the Browse content
   * sitting in a centered 1180 px column. The card grid then shows as many
   * columns of at least 372 px as fit, instead of fixed breakpoints. The 32 px
   * side padding is kept either way. Default: false.
   */
  isFullWidth?: boolean;
  /** Drops the favorites pager: the desktop grid shows every favorite at once, and the mobile row is only swiped. Default: false. */
  isFavoritesPaginationHidden?: boolean;
  /** ID of an item to visually mark as selected (border, tint, and checkmark) in the Browse grid. */
  selectedItemId?: string;
  /**
   * ID of an item whose details panel should open automatically, e.g. when
   * deep-linking from a share invitation. Opens once per distinct id;
   * ignored if no matching item is found in `items`.
   */
  initialDetailsItemId?: string;
  /**
   * When provided, clicking a card in the Browse grid calls this instead of
   * opening the details panel — e.g. to mark it selected in a picker.
   */
  onCardClick?: (item: CatalogItem) => void;
  /** Optional color and typography overrides. */
  styles?: CatalogStyles;
  /** Text overrides forwarded to the item details panel. */
  detailsTexts?: ItemDetailsTexts;
  /**
   * Footer note forwarded to the item details panel's Limits tab, e.g. a
   * link to a full usage-limits page. Omitted (the default) hides the footer.
   */
  detailsLimitsFooterNote?: ReactNode;
  /**
   * Externally-controlled active sort key. When omitted, `Catalog` manages
   * its own sort state internally, defaulting to `CatalogSortKey.RecentlyUpdated`.
   */
  sortKey?: CatalogSortKey;
  /** Called when the user changes the sort option; required to control `sortKey`. */
  onSortChange?: (key: CatalogSortKey) => void;
  /**
   * Externally-controlled set of active topic filter values. When
   * omitted, `Catalog` manages its own filter state internally, defaulting to
   * an empty set (no topics filtered).
   */
  filterTopics?: Set<string>;
  /** Called when the user applies a new topic filter selection; required to control `filterTopics`. */
  onFilterTopicsChange?: (topics: Set<string>) => void;
  /** Folder roots listed under All entities, in display order. Default: `DEFAULT_CATALOG_FOLDER_ROOTS`. */
  folderRoots?: CatalogFolderRoot[];
  /**
   * Externally-controlled folder selection. When omitted, `Catalog` manages
   * its own state internally, defaulting to All entities (`{ path: [] }`).
   */
  folderSelection?: CatalogFolderSelection;
  /** Called when the user picks a folder; required to control `folderSelection`. */
  onFolderSelectionChange?: (selection: CatalogFolderSelection) => void;
  /**
   * Externally-controlled active entity-type tab id. When omitted, `Catalog`
   * manages its own tab state internally, defaulting to the first tab
   * returned by `buildCatalogTabs`.
   */
  activeTab?: string;
  /** Called when the user switches tabs; required to control `activeTab`. */
  onActiveTabChange?: (tabId: string) => void;
  /**
   * Renders a custom empty state in place of the Browse section's default
   * icon/title (`PanelEmptyState`) when the displayed result set is empty.
   * Called with the live `CatalogEmptyStateContext` only after loading has
   * finished and the result set is empty; not called at all when there are
   * items to show. Returning `null` or `undefined` — or omitting the prop —
   * keeps the existing default empty state, including `titles.noResultsTitle`.
   */
  renderEmptyState?: (context: CatalogEmptyStateContext) => ReactNode;
}
