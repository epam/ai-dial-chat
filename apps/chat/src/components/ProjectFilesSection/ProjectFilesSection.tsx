import type {
  ProjectContextFileItem,
  ProjectOutputItem,
} from '@epam/ai-dial-projects';
import {
  DialFileNodeType,
  DialFoldersTree,
  type DialFile,
} from '@epam/ai-dial-react-file-manager';
import {
  GhostButton,
  LiveRegion,
  Search,
  type DropdownItem,
} from '@epam/ai-dial-ui-kit';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FC,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  DialFileManagerI18nKeys,
  ProjectsI18nKeys,
} from '../../constants/translation-keys';
import {
  buildProjectFilesTree,
  PROJECT_CONTEXT_FOLDER,
  PROJECT_FILES_ROOT,
  PROJECT_OUTPUTS_FOLDER,
} from '../../utils/project-file-tree';

interface ProjectFilesSectionProps {
  projectName: string;
  contextFiles: readonly ProjectContextFileItem[];
  outputs: readonly ProjectOutputItem[];
  isLoadingOutputs: boolean;
  hasOutputsError: boolean;
  selectedContextFileId?: string;
  selectedOutputId?: string;
  onOpenContextFile: (id: string) => void;
  onOpenOutput: (id: string) => void;
  onDownloadContextFile: (id: string) => void;
  onDownloadOutput: (id: string) => void;
  onRetryOutputs: () => void;
}

const INITIAL_EXPANDED_PATHS = new Set([
  PROJECT_FILES_ROOT,
  PROJECT_CONTEXT_FOLDER,
  PROJECT_OUTPUTS_FOLDER,
]);
const LOADING_OUTPUT_PATHS = new Set([PROJECT_OUTPUTS_FOLDER]);

/** Searchable Details tree for project context files and chat outputs. */
const ProjectFilesSection: FC<ProjectFilesSectionProps> = ({
  projectName,
  contextFiles,
  outputs,
  isLoadingOutputs,
  hasOutputsError,
  selectedContextFileId,
  selectedOutputId,
  onOpenContextFile,
  onOpenOutput,
  onDownloadContextFile,
  onDownloadOutput,
  onRetryOutputs,
}) => {
  const { t } = useTranslation();
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const retryButtonRef = useRef<HTMLButtonElement | null>(null);
  const isRetryingRef = useRef(false);
  const [query, setQuery] = useState('');
  const [expandedPaths, setExpandedPaths] = useState(INITIAL_EXPANDED_PATHS);
  const [searchExpandedPaths, setSearchExpandedPaths] = useState<Set<string>>();
  const search = query.trim();
  const title = t(ProjectsI18nKeys.ViewProjectFiles);
  const contextLabel = t(ProjectsI18nKeys.ViewContext);
  const outputsLabel = t(ProjectsI18nKeys.OutputsTitle);
  const loadingLabel = t(DialFileManagerI18nKeys.FilesLoading);
  const errorLabel = t(ProjectsI18nKeys.OutputsError);
  const { items, folderPaths, matchCount } = useMemo(
    () =>
      buildProjectFilesTree({
        projectName,
        contextLabel,
        outputsLabel,
        contextFiles,
        outputs,
        query: search,
        isLoadingOutputs,
      }),
    [
      projectName,
      contextLabel,
      outputsLabel,
      contextFiles,
      outputs,
      search,
      isLoadingOutputs,
    ],
  );
  const isSearching = search !== '';
  const handleRetryOutputs = useCallback(() => {
    isRetryingRef.current = true;
    headingRef.current?.focus();
    onRetryOutputs();
  }, [onRetryOutputs]);

  useEffect(() => {
    if (isLoadingOutputs || !isRetryingRef.current) return;
    isRetryingRef.current = false;
    if (document.activeElement !== headingRef.current) return;
    if (hasOutputsError) retryButtonRef.current?.focus();
    else headingRef.current?.focus();
  }, [isLoadingOutputs, hasOutputsError]);

  let selectedPath: string | undefined;
  if (selectedOutputId != null) {
    selectedPath = `${PROJECT_OUTPUTS_FOLDER}${selectedOutputId}`;
  } else if (selectedContextFileId != null) {
    selectedPath = `${PROJECT_CONTEXT_FOLDER}${selectedContextFileId}`;
  }

  const handleSearchChange = (next?: string) => {
    setQuery(next ?? '');
    setSearchExpandedPaths(undefined);
  };

  const handleItemClick = (item: DialFile) => {
    if (item.nodeType !== DialFileNodeType.ITEM || item.id == null) return;
    const open = item.path.startsWith(PROJECT_OUTPUTS_FOLDER)
      ? onOpenOutput
      : onOpenContextFile;
    open(item.id);
  };

  const getContextMenuItems = (item: DialFile): DropdownItem[] => {
    const id = item.id;
    if (item.nodeType !== DialFileNodeType.ITEM || id == null) return [];
    const download = item.path.startsWith(PROJECT_OUTPUTS_FOLDER)
      ? onDownloadOutput
      : onDownloadContextFile;
    return [
      {
        key: 'download',
        label: t(ButtonsI18nKeys.Download),
        onClick: () => download(id),
      },
    ];
  };

  let announcement: string | undefined;
  if (!isLoadingOutputs && hasOutputsError) {
    announcement = errorLabel;
  } else if (!isLoadingOutputs && isSearching) {
    announcement = t(ProjectsI18nKeys.ViewContextResultCount, {
      count: matchCount,
    });
  }

  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h3
        ref={headingRef}
        tabIndex={-1}
        className="dial-tiny-text text-secondary"
      >
        {title}
      </h3>
      <div role="search">
        <Search
          value={query}
          onChange={handleSearchChange}
          placeholder={t(BasicI18nKeys.SearchPlaceholder)}
          aria-label={t(ProjectsI18nKeys.ViewProjectFilesSearch)}
          clearLabel={t(BasicI18nKeys.ClearSearch)}
        />
      </div>
      <LiveRegion visuallyHidden>{announcement}</LiveRegion>
      {items.length > 0 && (
        <DialFoldersTree
          items={items}
          showFiles
          areHiddenFilesVisible
          ariaLabel={title}
          searchQuery={search}
          selectedPath={selectedPath}
          expandedPaths={
            isSearching ? (searchExpandedPaths ?? folderPaths) : expandedPaths
          }
          onExpandedPathsChange={
            isSearching ? setSearchExpandedPaths : setExpandedPaths
          }
          loadedPaths={folderPaths}
          loadingPaths={isLoadingOutputs ? LOADING_OUTPUT_PATHS : undefined}
          loadingLabel={loadingLabel}
          onItemClick={handleItemClick}
          getContextMenuItems={getContextMenuItems}
          contextMenuButtonLabel={t(ButtonsI18nKeys.MoreActions)}
        />
      )}
      {!isLoadingOutputs && hasOutputsError && (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <p aria-hidden className="dial-tiny-text text-secondary">
            {errorLabel}
          </p>
          <GhostButton
            ref={retryButtonRef}
            label={t(ButtonsI18nKeys.Retry)}
            onClick={handleRetryOutputs}
          />
        </div>
      )}
      {!isLoadingOutputs &&
        !hasOutputsError &&
        isSearching &&
        items.length === 0 && (
          <p className="dial-tiny-text text-secondary">
            {t(ProjectsI18nKeys.ViewNoContextMatches)}
          </p>
        )}
    </section>
  );
};

export default memo(ProjectFilesSection);
