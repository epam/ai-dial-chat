import { mergeClasses } from '@epam/ai-dial-chat-shared';
import { FC } from 'react';
import { MAX_INDENTED_STAGE_DEPTH } from '../../constants/stage-accordion';
import type { StageExpansion, StageNode } from '../../models/stage-tree';
import type {
  StagesPanelLabels,
  StagesPanelProps,
  StageTypography,
} from '../../models/stages-props';
import { getStageExpansionKey } from '../../utils/stage-tree';
import { StageItem } from '../StageItem/StageItem';

/** Props shared by every level of the recursive stage list. */
interface StageLevelProps {
  /** Whether the run is still streaming; unresolved stages then show a spinner. */
  isStreaming: boolean;
  /** Panel-local disclosure state keyed by stage identity. */
  expansion: StageExpansion;
  /** Typography configuration applied to stage text elements. */
  typography?: StageTypography;
  /** User-visible strings. */
  labels?: StagesPanelLabels;
  /** Called when a stage attachment tile is clicked/activated. See {@link StagesPanelProps.onAttachmentClick}. */
  onAttachmentClick?: StagesPanelProps['onAttachmentClick'];
  /** Called when a stage attachment tile's download button is activated. See {@link StagesPanelProps.onAttachmentDownload}. */
  onAttachmentDownload?: StagesPanelProps['onAttachmentDownload'];
  /** Whether a stage attachment can be downloaded. See {@link StagesPanelProps.isAttachmentDownloadable}. */
  isAttachmentDownloadable?: StagesPanelProps['isAttachmentDownloadable'];
  /** Host-owned URL resolvers for stage attachment tiles. See {@link StagesPanelProps.attachmentDisplayResolvers}. */
  attachmentDisplayResolvers?: StagesPanelProps['attachmentDisplayResolvers'];
  /** Host-owned renderer for `<cit>` elements in stage content. See {@link StagesPanelProps.renderCitation}. */
  renderCitation?: StagesPanelProps['renderCitation'];
}

/** Props for {@link StageList}. */
export interface StageListProps extends StageLevelProps {
  /** Sibling nodes to render, in encounter order. */
  nodes: StageNode[];
  /** Number of indented levels above this list; the root list is `0`. */
  depth: number;
  /** Extra class name(s) merged onto the list element. */
  className?: string;
}

/** Props for {@link StageNodeItem}. */
interface StageNodeItemProps extends StageLevelProps {
  /** The stage node to render with its descendants. */
  node: StageNode;
  /** Indented levels above this node. */
  depth: number;
}

/* Literal classes keep Tailwind's content scan able to see them. */
const getChildListIndentClass = (depth: number): string =>
  depth <= MAX_INDENTED_STAGE_DEPTH ? 'ps-4' : 'ps-0';

/** One stage row whose disclosure also reveals its own child list. */
const StageNodeItem: FC<StageNodeItemProps> = ({
  node,
  depth,
  isStreaming,
  expansion,
  typography,
  labels,
  onAttachmentClick,
  onAttachmentDownload,
  isAttachmentDownloadable,
  attachmentDisplayResolvers,
  renderCitation,
}) => {
  const key = getStageExpansionKey(node.stage.index);
  const childDepth = depth + 1;

  return (
    <StageItem
      stage={node.stage}
      isLive={isStreaming && node.stage.status == null}
      typography={typography}
      labels={labels}
      onAttachmentClick={onAttachmentClick}
      onAttachmentDownload={onAttachmentDownload}
      isAttachmentDownloadable={isAttachmentDownloadable}
      attachmentDisplayResolvers={attachmentDisplayResolvers}
      renderCitation={renderCitation}
      isExpanded={expansion.isExpanded(key)}
      onToggle={(isExpanded) => expansion.onToggle(key, isExpanded)}
      childList={
        node.children.length > 0 ? (
          <StageList
            nodes={node.children}
            depth={childDepth}
            className={getChildListIndentClass(childDepth)}
            isStreaming={isStreaming}
            expansion={expansion}
            typography={typography}
            labels={labels}
            onAttachmentClick={onAttachmentClick}
            onAttachmentDownload={onAttachmentDownload}
            isAttachmentDownloadable={isAttachmentDownloadable}
            attachmentDisplayResolvers={attachmentDisplayResolvers}
            renderCitation={renderCitation}
          />
        ) : undefined
      }
    />
  );
};

/** Renders one sibling list of stages, each with its own nested child list. */
export const StageList: FC<StageListProps> = ({
  nodes,
  depth,
  className,
  ...levelProps
}) => (
  <ul
    role="list"
    className={mergeClasses('flex min-w-0 flex-col gap-0.5', className)}
  >
    {nodes.map((node) => (
      <li key={node.stage.index} role="listitem" className="min-w-0">
        <StageNodeItem node={node} depth={depth} {...levelProps} />
      </li>
    ))}
  </ul>
);
