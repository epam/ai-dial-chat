import { buildCssVars, SortMenuButton } from '@epam/ai-dial-chat-shared';
import {
  ButtonAppearance,
  ButtonVariant,
  ElementSize,
  mergeClasses,
  NeutralButton,
  NoDataContent,
  Popup,
  PopupSize,
  PrimaryButton,
  Search,
  Spinner,
} from '@epam/ai-dial-ui-kit';
import {
  type FC,
  type ReactNode,
  useCallback,
  useMemo,
  useRef,
  useState,
} from 'react';
import { DEFAULT_CATALOG_FOLDER_ROOTS } from '../../constants/catalog-folders';
import { useCatalogScrollToTop } from '../../hooks/useCatalogScrollToTop/useCatalogScrollToTop';
import type { CatalogFolderLabels } from '../../models/catalog-folders';
import type { CatalogItem } from '../../models/catalog-item';
import type { ListViewHandle, ListViewProps } from '../../models/list-props';
import type {
  CatalogFolderRoot,
  CatalogFolderSelection,
} from '../../types/catalog-folders';
import { CatalogLoadStatus } from '../../types/load-status';
import { CatalogSortKey } from '../../types/sort';
import {
  filterCatalogItemsByQuery,
  getTopicOptions,
} from '../../utils/catalog-filter';
import {
  buildCatalogFolderTree,
  resolveCatalogFolderLabels,
} from '../../utils/catalog-folders';
import { AppliedTopicTags } from '../AppliedTopicTags/AppliedTopicTags';
import { Filter } from '../Filter/Filter';
import { FoldersButton } from '../FoldersButton/FoldersButton';
import { ListView } from '../ListView/ListView';
import { ScrollToTopButton } from '../ScrollToTopButton/ScrollToTopButton';
import { CatalogFolderHeader } from '../Toolbar/Rows/CatalogFolderHeader';
import styles from './CatalogPickerModal.module.scss';

/** User-visible strings of `CatalogPickerModal`; pass translated ones in a localised host. */
export interface CatalogPickerModalLabels {
  /** Dialog title, e.g. "Add toolset". */
  title: string;
  /** Heading above the list, e.g. "Toolsets catalog". */
  catalog: string;
  /** Search placeholder and accessible name. Defaults to `'Search'`. */
  search?: string;
  /** Accessible name of the loading spinner. Defaults to `'Loading'`. */
  loading?: string;
  /** Title shown when the items failed to load. Defaults to `'Failed to load'`. */
  failedToLoad?: string;
  /** Title shown when the catalog has no items at all. Defaults to `'Nothing here yet'`. */
  empty?: string;
  /** Title shown when the search or filter leaves no items. Defaults to `'No results found'`. */
  noResults?: string;
  /** Retry button label. Defaults to `'Retry'`. */
  retry?: string;
  /** Accessible name and tooltip of the icon-only sort button. Defaults to `'Sort'`. */
  sort?: string;
  /** "Recently updated" sort option. Defaults to `'Recently Updated'`. */
  sortUpdated?: string;
  /** "Newest" sort option. Defaults to `'Newest'`. */
  sortNewest?: string;
  /** "Name A-Z" sort option. Defaults to `'Name A-Z'`. */
  sortNameAZ?: string;
  /** Cancel button label. Defaults to `'Cancel'`. */
  cancel?: string;
  /** Confirm button label. Defaults to `'Add'`. */
  add?: string;
  /** Accessible name of the dialog's close button. Defaults to `'Close dialog'`. */
  closeDialog?: string;
  /** Accessible name of the search's clear button. Defaults to `'Clear search'`. */
  clearSearch?: string;
  /** Topic filter heading. Defaults to `'Topics'`. */
  topics?: string;
  /** Accessible name and tooltip of the icon-only topic filter. Defaults to `'Filter by topic'`. */
  filter?: string;
  /** Text of the buttons that clear every topic. Defaults to `'Clear all'`. */
  clearAll?: string;
  /** Accessible name of the applied-topic tag group. Defaults to `'Applied topics'`. */
  appliedTopics?: string;
  /** Returns the accessible name of a tag's remove button. Defaults to `` (topic) => `Remove ${topic}` ``. */
  formatRemoveTopic?: (topic: string) => string;
  /** Text of the folder navigation, merged over `DEFAULT_CATALOG_FOLDER_LABELS`; the trail starts with `catalog`. */
  folders?: Partial<CatalogFolderLabels>;
  /** Accessible name and tooltip of the default list's "Scroll to top" button. Defaults to `'Scroll to top'`. */
  scrollToTop?: string;
}

/**
 * The default list's `ListView` props: everything but the rows and the query,
 * which the picker supplies. `ariaLabel` defaults to `labels.catalog`.
 */
export type CatalogPickerListProps = Omit<ListViewProps, 'items' | 'query'>;

/** Color overrides for `CatalogPickerModal`. */
export interface CatalogPickerModalColors {
  /** Color of the rule above the footer drawn with `footerStart`. Defaults to `--stroke-tertiary`. */
  footerBorder?: string;
}

/** Props for `CatalogPickerModal` shared by the default and the custom list. */
interface CatalogPickerModalBaseProps {
  /** The items the user can pick from, already mapped to catalog items. */
  items: CatalogItem[];
  /** User-visible strings. */
  labels: CatalogPickerModalLabels;
  /** Where the items' data stands. */
  status: CatalogLoadStatus;
  /** Why the items failed to load, shown under the failure title. */
  error?: string | null;
  /** Called by the Retry button shown on a failure; without it there is no Retry. */
  onRetry?: () => void;
  /** Keeps the confirm button disabled on top of the items not being ready. Defaults to `false`. */
  isConfirmDisabled?: boolean;
  /** The choice's own options (a model's effort, say), at the footer's start. */
  footerStart?: ReactNode;
  /** Color overrides, applied as CSS custom properties. */
  colors?: CatalogPickerModalColors;
  /** Typography class of the heading above the list. Defaults to `'dial-body-semi-text'`. */
  headingClassName?: string;
  /** Typography class of the item count next to the heading. Defaults to `'dial-tiny-text'`. */
  countClassName?: string;
  /** Folder roots listed by the Folders control, in display order. Defaults to `DEFAULT_CATALOG_FOLDER_ROOTS`. */
  folderRoots?: CatalogFolderRoot[];
  /** Called when the user confirms. */
  onConfirm: () => void;
  /** Called when the user cancels or closes the dialog. */
  onClose: () => void;
}

/**
 * Props for `CatalogPickerModal`: either `listProps`, for the default list (a
 * `ListView` of the searched, filtered and sorted items), or `renderList`, for
 * a list of the host's own.
 */
export type CatalogPickerModalProps = CatalogPickerModalBaseProps &
  (
    | {
        /** The default list's `ListView` props, e.g. `type`, `selectedItemId` and `onItemClick`. */
        listProps: CatalogPickerListProps;
        renderList?: never;
      }
    | {
        listProps?: never;
        /** Renders the list for the searched, filtered and sorted items, with the search query to highlight. */
        renderList: (items: CatalogItem[], query: string) => ReactNode;
      }
  );

/*
 * The kit means its Popup to fill the screen below its `md` breakpoint
 * (768px), but its overlay keeps a 24px padding there and the dialog its
 * rounded corners and content height. The project's `mobile` variant ends at
 * 1279px, which would put a picker framed at 800–1279px full-screen, so these
 * follow the kit's breakpoint instead. `!overflow-hidden` beats the overlay's
 * inline `overflow: auto`, which drew a stray scrollbar beside a dialog that
 * already fits.
 */
const FULLSCREEN_BELOW_MD = {
  overlayClassName: 'p-4 max-[767px]:p-0 !overflow-hidden',
  className: 'rounded-xl max-[767px]:h-full max-[767px]:rounded-none',
  headerClassName: 'px-6 py-4 max-[767px]:px-4 max-[767px]:py-3',
  footerClassName: 'px-6 py-4 max-[767px]:px-4 max-[767px]:py-3',
};

/**
 * Shell of a catalog picker dialog (Add toolset, Change model): the header with
 * the folder trail, sort, search and the topic filter, and the loading, failure
 * and empty states.
 * The list is a `ListView` given `listProps`, or the host's own from
 * `renderList`. Mount it only while open, so search, filter and sort start
 * fresh each time it opens.
 */
export const CatalogPickerModal: FC<CatalogPickerModalProps> = ({
  items,
  labels,
  status,
  error,
  onRetry,
  isConfirmDisabled = false,
  footerStart,
  colors,
  headingClassName = 'dial-body-semi-text',
  countClassName = 'dial-tiny-text',
  folderRoots = DEFAULT_CATALOG_FOLDER_ROOTS,
  onConfirm,
  onClose,
  listProps,
  renderList,
}) => {
  const [search, setSearch] = useState('');
  const [topics, setTopics] = useState<Set<string>>(() => new Set());
  const [folder, setFolder] = useState<CatalogFolderSelection>(() => ({
    path: [],
  }));
  const filterTriggerRef = useRef<HTMLButtonElement>(null);
  const [sortKey, setSortKey] = useState<string>(
    CatalogSortKey.RecentlyUpdated,
  );

  /*
   * The default list's box: the grid scrolls its own rows inside it, so the
   * box only gives the scroll-to-top rule its height.
   */
  const [listBox, setListBox] = useState<HTMLDivElement | null>(null);
  const listViewRef = useRef<ListViewHandle | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const {
    isVisible: isScrollToTopVisible,
    handleRowsScroll,
    scrollToTop,
  } = useCatalogScrollToTop({
    scrollBody: listBox,
    searchInputRef,
    listViewRef,
    isListView: true,
  });
  /* Read through a ref so the box's callback ref keeps one identity. */
  const handleRowsScrollRef = useRef(handleRowsScroll);
  handleRowsScrollRef.current = handleRowsScroll;
  const handleListBoxRef = useCallback((node: HTMLDivElement | null) => {
    /*
     * A list shown again starts at its first row without reporting a scroll,
     * so the offset kept from before it unmounted is dropped.
     */
    if (node == null) handleRowsScrollRef.current(0);
    setListBox(node);
  }, []);

  const hostListRef = listProps?.ref;
  const setListViewRef = useCallback(
    (handle: ListViewHandle | null) => {
      listViewRef.current = handle;
      if (typeof hostListRef === 'function') hostListRef(handle);
      else if (hostListRef != null) hostListRef.current = handle;
    },
    [hostListRef],
  );
  const hostOnRowsScroll = listProps?.onRowsScroll;
  const handleListRowsScroll = useCallback(
    (top: number) => {
      handleRowsScroll(top);
      hostOnRowsScroll?.(top);
    },
    [handleRowsScroll, hostOnRowsScroll],
  );

  const isReady = status === CatalogLoadStatus.Ready;
  const canConfirm = isReady && !isConfirmDisabled;
  const cancelLabel = labels.cancel ?? 'Cancel';
  const addLabel = labels.add ?? 'Add';

  const topicOptions = useMemo(() => getTopicOptions(items), [items]);
  const folderTree = useMemo(
    () => buildCatalogFolderTree(items, folderRoots),
    [items, folderRoots],
  );
  const folderLabels = useMemo(
    () => resolveCatalogFolderLabels(labels.folders),
    [labels.folders],
  );
  const headerLabels = useMemo(
    () => ({ ...folderLabels, allEntities: labels.catalog }),
    [folderLabels, labels.catalog],
  );
  const headerStyles = useMemo(
    () => ({
      typography: {
        titleClassName: headingClassName,
        countClassName,
      },
    }),
    [headingClassName, countClassName],
  );
  const rows = useMemo(
    () =>
      filterCatalogItemsByQuery(items, {
        search,
        topics,
        folder,
        folderRoots,
        sortKey,
      }),
    [items, search, topics, folder, folderRoots, sortKey],
  );

  const sortOptions = useMemo(
    () => [
      {
        value: CatalogSortKey.RecentlyUpdated,
        label: labels.sortUpdated ?? 'Recently Updated',
      },
      { value: CatalogSortKey.Newest, label: labels.sortNewest ?? 'Newest' },
      { value: CatalogSortKey.NameAZ, label: labels.sortNameAZ ?? 'Name A-Z' },
    ],
    [labels.sortUpdated, labels.sortNewest, labels.sortNameAZ],
  );

  const handleSearchChange = useCallback(
    (next?: string) => setSearch(next ?? ''),
    [],
  );
  const handleConfirm = useCallback(() => {
    if (canConfirm) onConfirm();
  }, [canConfirm, onConfirm]);

  const mainButtons = useMemo(
    () => [
      {
        label: cancelLabel,
        variant: ButtonVariant.Primary,
        appearance: ButtonAppearance.Ghost,
        onClick: onClose,
      },
      { label: addLabel, disabled: !canConfirm, onClick: handleConfirm },
    ],
    [cancelLabel, addLabel, onClose, canConfirm, handleConfirm],
  );

  /*
   * The kit's footer takes buttons only; with options beside them it takes a
   * node, which it renders bare. So this draws what the kit's footer draws —
   * its rule, gap and padding — with the options at the start and the same two
   * buttons at the end.
   */
  const footer =
    footerStart == null ? undefined : (
      <div
        className={mergeClasses(
          'flex flex-wrap items-center justify-between gap-2 border-t',
          styles.footer,
          FULLSCREEN_BELOW_MD.footerClassName,
        )}
        style={buildCssVars({
          '--cat-picker-footer-border': colors?.footerBorder,
        })}
      >
        <div className="flex flex-wrap items-center gap-4">{footerStart}</div>
        <div className="ms-auto flex items-center gap-2">
          <PrimaryButton
            label={cancelLabel}
            appearance={ButtonAppearance.Ghost}
            onClick={onClose}
          />
          <NeutralButton
            label={addLabel}
            disabled={!canConfirm}
            onClick={handleConfirm}
          />
        </div>
      </div>
    );

  const renderBody = (): ReactNode => {
    if (status === CatalogLoadStatus.Loading) {
      return (
        <div className="flex items-center justify-center py-16">
          <Spinner
            size={32}
            fullWidth={false}
            ariaLabel={labels.loading ?? 'Loading'}
          />
        </div>
      );
    }
    if (status === CatalogLoadStatus.Error) {
      return (
        <div className="flex flex-col items-center justify-center gap-3 py-8">
          <NoDataContent
            title={labels.failedToLoad ?? 'Failed to load'}
            description={error ?? undefined}
          />
          {onRetry && (
            <NeutralButton label={labels.retry ?? 'Retry'} onClick={onRetry} />
          )}
        </div>
      );
    }
    if (rows.length === 0) {
      const isFiltered =
        search.trim() !== '' || topics.size > 0 || folder.root != null;
      return (
        <div className="py-8">
          <NoDataContent
            title={
              isFiltered
                ? (labels.noResults ?? 'No results found')
                : (labels.empty ?? 'Nothing here yet')
            }
          />
        </div>
      );
    }
    if (renderList) return renderList(rows, search);
    /*
     * The grid scrolls its own rows, so this box only gives it the height left
     * below the search and filters.
     */
    return (
      <div ref={handleListBoxRef} className="relative min-h-0 flex-1">
        <ListView
          ariaLabel={labels.catalog}
          {...listProps}
          ref={setListViewRef}
          onRowsScroll={handleListRowsScroll}
          items={rows}
          query={search}
        />
        {isScrollToTopVisible && (
          <div className="absolute inset-e-4 bottom-4 z-10">
            <ScrollToTopButton
              label={labels.scrollToTop ?? 'Scroll to top'}
              onClick={scrollToTop}
            />
          </div>
        )}
      </div>
    );
  };

  const searchLabel = labels.search ?? 'Search';

  return (
    <Popup
      open
      header={labels.title}
      headerDivider
      footerDivider
      size={PopupSize.Lg}
      {...FULLSCREEN_BELOW_MD}
      closeAriaLabel={labels.closeDialog ?? 'Close dialog'}
      // Full-screen below the kit's `md` the body takes what is left; from there up its height is fixed.
      bodyClassName="flex min-h-0 flex-col overflow-hidden px-6 py-2 h-[70vh] max-[767px]:h-auto max-[767px]:px-4"
      mainButtons={mainButtons}
      footer={footer}
      onClose={onClose}
    >
      <div className="flex shrink-0 flex-col gap-3 pb-5">
        <div className="flex min-w-0 items-center gap-2">
          <CatalogFolderHeader
            tree={folderTree}
            selection={folder}
            onChange={setFolder}
            totalCount={isReady ? rows.length : undefined}
            labels={headerLabels}
            styles={headerStyles}
          />
          <FoldersButton
            tree={folderTree}
            selection={folder}
            onChange={setFolder}
            labels={folderLabels}
          />
          <div className="ms-auto shrink-0">
            <SortMenuButton
              options={sortOptions}
              value={sortKey}
              onChange={setSortKey}
              label={labels.sort ?? 'Sort'}
            />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div role="search" className="flex-1">
            <Search
              value={search}
              onChange={handleSearchChange}
              size={ElementSize.Large}
              // Matches the 48px filter button, as the catalog's own toolbar does.
              wrapperClassName="dial-kit-input-large"
              placeholder={searchLabel}
              aria-label={searchLabel}
              clearLabel={labels.clearSearch ?? 'Clear search'}
              inputRef={searchInputRef}
            />
          </div>
          <Filter
            checked={topics}
            onChange={setTopics}
            values={topicOptions}
            topicsLabel={labels.topics}
            triggerLabel={labels.filter}
            clearAllLabel={labels.clearAll}
            triggerRef={filterTriggerRef}
          />
        </div>
        <AppliedTopicTags
          topics={topics}
          onChange={setTopics}
          appliedTopicsLabel={labels.appliedTopics}
          clearAllLabel={labels.clearAll}
          formatRemoveTopicLabel={labels.formatRemoveTopic}
          fallbackFocusRef={filterTriggerRef}
        />
      </div>
      {renderBody()}
    </Popup>
  );
};
