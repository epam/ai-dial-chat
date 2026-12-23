import { useAttachmentCanvas } from '@epam/ai-dial-attachment-canvas';
import { mapStages } from '@epam/ai-dial-chat-hooks/conversation';
import { prepareStageCitations } from '@epam/ai-dial-chat-hooks/conversation-sources';
import {
  annotationToDisplayAttachment,
  isDialStoredFileId,
  openAnnotationAttachment,
} from '@epam/ai-dial-chat-hooks/file-manager';
import { resolveAnnotationCanvasContent } from '@epam/ai-dial-chat-hooks/file-manager-canvas';
import {
  isExternalSourcePreviewable,
  resolveExternalSourceContentType,
} from '@epam/ai-dial-chat-hooks/source-content';
import {
  type Annotation,
  AttachmentType,
  COMPACT_MARKDOWN_CLASS_NAMES,
  useMarkdownImagePolicy,
} from '@epam/ai-dial-chat-shared';
import {
  groupAnnotations,
  replaceCitTagsWithSourceNames,
  useAnnotations,
  useCitationCard,
  useCitationMarkdownComponents,
  useCitationTagRenderer,
  type AnnotationGroup,
} from '@epam/ai-dial-quotations';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConversationMessageItemProps } from '../../components/ConversationView/ConversationMessageItem';
import { buildCitationMarkerLabels } from '../../components/ConversationView/utils/citation-labels';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  ChatI18nKeys,
  CitationsI18nKeys,
} from '../../constants/translation-keys';
import {
  attachmentCanvasUrlResolvers,
  isBlockedImageSource,
  resolveAllowedImageUrl,
} from '../../utils/attachment-display-resolvers';
import { resolveAttachmentDownloadUrl } from '../../utils/dial-file';
import type { useMessageAttachments } from './useMessageAttachments';

const MESSAGE_TEXT_STYLES = {
  typography: { fontClassName: 'dial-body-text' },
};

/*
 * One type-scale step down for narrow viewports: the full-size body copy costs
 * too much vertical space on a phone. Desktop keeps the wider scale.
 */
const COMPACT_MESSAGE_TEXT_STYLES = {
  typography: { fontClassName: 'dial-small-paragraph-text' },
};

const isCitationPreviewable = (annotation: Annotation): boolean => {
  const attachment = annotation.body?.source?.attachment;
  return (
    attachment != null &&
    (isDialStoredFileId(attachment.url) ||
      isExternalSourcePreviewable(attachment.type, attachment.url))
  );
};

interface UseMessageCitationsParams extends Pick<
  ConversationMessageItemProps,
  'msg' | 'isCompactTypography'
> {
  fallbackCitationGroups: NonNullable<
    ConversationMessageItemProps['fallbackCitationGroups']
  >;
  isStreaming: boolean;
  /** Whether a marker click always opens the citation card (`always-show-citation-card`). */
  isCitationCardAlwaysShown?: boolean;
  stages: NonNullable<ReturnType<typeof mapStages>>;
  handleAttachmentClick: ReturnType<
    typeof useMessageAttachments
  >['handleAttachmentClick'];
}

/*
 * Declared rather than inferred: the inferred type reaches `Components` in
 * `react-markdown/lib`, which declaration emit cannot name (TS2883).
 */
export interface UseMessageCitationsResult {
  citationCard: ReturnType<typeof useCitationCard>;
  messageTextStyles: typeof MESSAGE_TEXT_STYLES;
  markdownClassNames: typeof COMPACT_MARKDOWN_CLASS_NAMES | undefined;
  processedContent: ReturnType<
    typeof useCitationMarkdownComponents
  >['processedContent'];
  markdownComponents: ReturnType<
    typeof useCitationMarkdownComponents
  >['markdownComponents'];
  renderStageCitation: ReturnType<typeof useCitationTagRenderer>;
  displayStages: ReturnType<typeof prepareStageCitations>;
  copyContent: string;
}

/**
 * Citations for one message: its annotations merged with the conversation's
 * fallback pool, the citation card and preview/open-in-browser callbacks,
 * the markdown components and processed content that render citation
 * markers, stage citations, and the copy text. Reads the i18n and canvas
 * contexts itself.
 */
export const useMessageCitations = ({
  msg,
  isStreaming,
  isCitationCardAlwaysShown = false,
  stages,
  fallbackCitationGroups,
  isCompactTypography,
  handleAttachmentClick,
}: UseMessageCitationsParams): UseMessageCitationsResult => {
  const { t } = useTranslation();
  const { openCanvas, isOpen: isCanvasOpen } = useAttachmentCanvas();
  const { isImageAllowed } = useMarkdownImagePolicy();
  const isCitationBlocked = useCallback(
    (annotation: Annotation): boolean => {
      const attachment = annotation.body?.source?.attachment;
      return (
        attachment != null && isBlockedImageSource(attachment, isImageAllowed)
      );
    },
    [isImageAllowed],
  );
  const isPreviewable = useCallback(
    (annotation: Annotation): boolean =>
      !isCitationBlocked(annotation) && isCitationPreviewable(annotation),
    [isCitationBlocked],
  );

  const annotations = useAnnotations(msg, isStreaming);
  const citationGroups = useMemo(
    () => groupAnnotations(annotations),
    [annotations],
  );
  /*
   * Union used only for Preview/Open-in-browser lookups (design D7), so
   * `annotationToPdfCanvasContent`/`annotationToOoxmlCanvasContent` can find
   * a pooled annotation's siblings. Never passed as the citation hook's
   * `groups` — that stays message-scoped (design D6).
   */
  const citationGroupsWithFallback = useMemo(
    () => [...citationGroups, ...fallbackCitationGroups],
    [citationGroups, fallbackCitationGroups],
  );
  const annotationsWithFallback = useMemo(
    () => [
      ...annotations,
      ...fallbackCitationGroups.flatMap((group) => group.annotations),
    ],
    [annotations, fallbackCitationGroups],
  );
  const citationCard = useCitationCard();
  const messageTextStyles = isCompactTypography
    ? COMPACT_MESSAGE_TEXT_STYLES
    : MESSAGE_TEXT_STYLES;
  const markdownClassNames = isCompactTypography
    ? COMPACT_MARKDOWN_CLASS_NAMES
    : undefined;
  const handleCitationPreview = useCallback(
    (annotation: Annotation) => {
      if (isCitationBlocked(annotation)) return;
      const source = annotation.body?.source?.attachment;
      if (!source) return;
      const contentType = resolveExternalSourceContentType(
        source.type ?? '',
        source.url,
      );
      if (contentType.startsWith('image/')) {
        const display = annotationToDisplayAttachment(annotation);
        const previewUrl = resolveAllowedImageUrl(source.url, isImageAllowed);
        if (display && previewUrl) {
          handleAttachmentClick({
            ...display,
            type: AttachmentType.Image,
            contentType,
            previewUrl,
          });
        }
        return;
      }
      const canvas = resolveAnnotationCanvasContent(
        annotation,
        citationGroupsWithFallback,
        annotationsWithFallback,
        attachmentCanvasUrlResolvers,
      );
      if (canvas != null) {
        openCanvas(canvas.content, canvas.fileName);
        return;
      }
      const display = annotationToDisplayAttachment(annotation);
      if (display) handleAttachmentClick(display);
    },
    [
      citationGroupsWithFallback,
      annotationsWithFallback,
      openCanvas,
      handleAttachmentClick,
      isImageAllowed,
      isCitationBlocked,
    ],
  );
  const handleCitationOpenInBrowser = useCallback(
    (annotation: Annotation) => {
      if (isCitationBlocked(annotation)) return;
      const attachment = annotation.body?.source?.attachment;
      if (attachment)
        openAnnotationAttachment(attachment, resolveAttachmentDownloadUrl);
    },
    [isCitationBlocked],
  );
  const buildCitationLabels = useCallback(
    (group: AnnotationGroup) => {
      const markerLabels = buildCitationMarkerLabels(t, group);
      const cardLabels = {
        ariaLabel: markerLabels.ariaLabel,
        previousCitation: t(CitationsI18nKeys.PopupPreviousCitation),
        nextCitation: t(CitationsI18nKeys.PopupNextCitation),
        formatSwitcherText: (current: number, total: number) =>
          t(CitationsI18nKeys.PopupSwitcher, { current, total }),
        preview: t(BasicI18nKeys.Preview),
        openInBrowser: t(CitationsI18nKeys.PopupOpenInBrowser),
        download: t(ButtonsI18nKeys.Download),
        showMore: t(ButtonsI18nKeys.ShowMore),
        showLess: t(ButtonsI18nKeys.ShowLess),
        codeBlockCopyLabel: t(ButtonsI18nKeys.Copy),
        codeBlockCopiedLabel: t(ButtonsI18nKeys.Copied),
        codeBlockDownloadLabel: t(ButtonsI18nKeys.Download),
        tableScrollRegionAriaLabel: t(ChatI18nKeys.ScrollableTable),
        mathScrollRegionAriaLabel: t(ChatI18nKeys.ScrollableFormula),
      };
      return { cardLabels, markerLabels };
    },
    [t],
  );
  const citationCallbacks = useMemo(
    () => ({
      onPreview: handleCitationPreview,
      isPreviewable,
      onOpenInBrowser: handleCitationOpenInBrowser,
      isPreviewOpen: isCanvasOpen,
      previewFilesOnMarkerClick: true,
      alwaysShowCard: isCitationCardAlwaysShown,
      buildLabels: buildCitationLabels,
    }),
    [
      handleCitationPreview,
      handleCitationOpenInBrowser,
      isPreviewable,
      isCanvasOpen,
      isCitationCardAlwaysShown,
      buildCitationLabels,
    ],
  );
  const { processedContent, markdownComponents } =
    useCitationMarkdownComponents(
      msg.content,
      citationGroups,
      citationCallbacks,
      isStreaming,
      isCompactTypography,
      fallbackCitationGroups,
    );
  /*
   * Stage markers resolve against the same message-level annotations as the
   * body: producers send annotations on the message, never on a stage.
   */
  const renderStageCitation = useCitationTagRenderer(
    citationGroups,
    citationCallbacks,
    fallbackCitationGroups,
  );
  const displayStages = useMemo(
    () => prepareStageCitations(stages, isStreaming),
    [stages, isStreaming],
  );
  /*
   * The Copy actions serialize markdown outside the renderer, so a `<cit>`
   * element has to be swapped for the label its marker shows — a
   * references-table title cell is otherwise copied empty (issue #9245).
   */
  const copyContent = useMemo(
    () =>
      replaceCitTagsWithSourceNames(
        msg.content,
        citationGroups,
        fallbackCitationGroups,
        (group) => buildCitationMarkerLabels(t, group).label,
      ),
    [msg.content, citationGroups, fallbackCitationGroups, t],
  );

  return {
    citationCard,
    messageTextStyles,
    markdownClassNames,
    processedContent,
    markdownComponents,
    renderStageCitation,
    displayStages,
    copyContent,
  };
};
