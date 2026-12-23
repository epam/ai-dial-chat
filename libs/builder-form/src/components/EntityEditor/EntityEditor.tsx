import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  NeutralButton,
  PrimaryButton,
  LiveRegion,
  LiveRegionPoliteness,
  SkeletonShimmer,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import { memo, type FC, type ReactNode } from 'react';
import { BUILDER_FORM_CLASS } from '../../constants/public-class-names';
import type { EntityEditorProps } from '../../models/entity-editor-props';
import { EditorLayout } from '../EditorLayout/EditorLayout';
import { EditorSection } from '../EditorSection/EditorSection';
import { FormFieldSkeleton } from '../FormFieldSkeleton/FormFieldSkeleton';
import { MetadataFormSkeleton } from '../MetadataFormSkeleton/MetadataFormSkeleton';

const SECTION_CLASS_NAME = 'border-0 p-4 desktop:p-8';
const UNPADDED_SECTION_CLASS_NAME = 'border-0';
/* On desktop the Setup section fills the column, so full-height content (an embedded editor) can stretch. */
const SETUP_SECTION_CLASS_NAME = 'desktop:flex-1';
const ALERT_CLASS_NAME = 'px-4 pt-4 desktop:px-6 desktop:pt-6';
/*
 * The slot holding a section's skeleton and content, and the layer for each.
 * They lay their children out as the section itself does — a column with the
 * section's own gap, filling the rest of it — so content renders exactly as
 * it would as the section's direct children. The slot is `relative` and
 * unpadded so the crossfading skeleton lies over the content box.
 */
const SLOT_CLASS_NAME = 'relative flex flex-1 flex-col gap-[inherit]';
const LAYER_CLASS_NAME = 'flex flex-1 flex-col gap-[inherit]';

const DEFAULT_SETUP_SKELETON = (
  <div className="flex flex-col gap-4">
    <FormFieldSkeleton />
    <FormFieldSkeleton />
    <FormFieldSkeleton />
  </div>
);

/** Standard entity editor: header with Cancel and a primary action, a Metadata column and a Setup column. */
const EntityEditorComponent: FC<EntityEditorProps> = ({
  title,
  onBack,
  onCancel,
  onSubmit,
  submitLabel,
  isSubmitting = false,
  isSubmitDisabled = false,
  isLoading = false,
  metadataSkeleton = <MetadataFormSkeleton />,
  setupSkeleton = DEFAULT_SETUP_SKELETON,
  extraActions,
  hideStandardActions = false,
  metadata,
  metadataTitle,
  metadataFooter,
  setup,
  setupTitle,
  asideData,
  asideTitle,
  asideSectionClassName,
  alert,
  resizableLeftColumn,
  metadataSectionClassName,
  setupSectionClassName,
  hasSetupSectionPadding = true,
  labels,
  styles,
  dir,
}) => {
  const {
    showPlaceholder,
    showSkeleton,
    placeholderClassName,
    showContent,
    contentClassName,
  } = useSkeletonTiming(isLoading, { crossfade: true });
  const loadingLabel = labels?.loadingLabel ?? 'Loading';

  /*
   * Always mounted so a message arriving later is announced: a live region
   * rendered together with its text is not read reliably. Empty, it takes no space.
   */
  const alertRegion = (
    <LiveRegion
      politeness={LiveRegionPoliteness.Assertive}
      className={alert != null ? ALERT_CLASS_NAME : undefined}
    >
      {alert}
    </LiveRegion>
  );
  const hasSetup = setup != null;

  /*
   * The skeleton and the content are siblings in one slot, so the leaving
   * skeleton fades out over the content as it fades in. One announcement for
   * the whole load: only the Metadata skeleton carries the label.
   */
  const renderSlot = (
    content: ReactNode,
    skeleton: ReactNode,
    isAnnounced: boolean,
  ) => (
    <div className={SLOT_CLASS_NAME}>
      {showPlaceholder && (
        <SkeletonShimmer
          label={isAnnounced && showSkeleton ? loadingLabel : undefined}
          className={mergeClasses(LAYER_CLASS_NAME, placeholderClassName)}
        >
          {skeleton}
        </SkeletonShimmer>
      )}
      {showContent && (
        <div className={mergeClasses(LAYER_CLASS_NAME, contentClassName)}>
          {content}
        </div>
      )}
    </div>
  );

  return (
    <EditorLayout
      title={title}
      onBack={onBack}
      backAriaLabel={labels?.backAriaLabel ?? 'Back'}
      isSaving={isSubmitting}
      resizableLeftColumn={resizableLeftColumn}
      labels={{
        savingStatusLabel: labels?.savingStatusLabel ?? 'Saving',
        resizeHandleLabel: labels?.resizeHandleLabel,
        resizeHandleTooltip: labels?.resizeHandleTooltip,
      }}
      rightContent={
        asideData != null ? (
          <EditorSection
            title={asideTitle}
            styles={styles?.section}
            className={mergeClasses(
              SECTION_CLASS_NAME,
              asideSectionClassName,
              BUILDER_FORM_CLASS.asideSection,
            )}
          >
            {asideData}
          </EditorSection>
        ) : undefined
      }
      styles={styles?.layout}
      dir={dir}
      actions={
        <>
          {extraActions}
          {!hideStandardActions && (
            <>
              <NeutralButton
                label={labels?.cancelLabel ?? 'Cancel'}
                disabled={isSubmitting}
                onClick={onCancel}
              />
              <PrimaryButton
                label={submitLabel}
                disabled={isSubmitting || isSubmitDisabled || !showContent}
                onClick={onSubmit}
              />
            </>
          )}
        </>
      }
      leftContent={
        <>
          {!hasSetup && alertRegion}
          <EditorSection
            title={
              metadataTitle === null
                ? undefined
                : (metadataTitle ?? labels?.metadataTitle ?? 'Metadata')
            }
            styles={styles?.section}
            className={mergeClasses(
              SECTION_CLASS_NAME,
              metadataSectionClassName,
              BUILDER_FORM_CLASS.metadataSection,
            )}
          >
            {renderSlot(metadata, metadataSkeleton, true)}
          </EditorSection>
          {metadataFooter}
        </>
      }
      centerContent={
        hasSetup ? (
          <>
            {alertRegion}
            <EditorSection
              title={
                setupTitle === null
                  ? undefined
                  : (setupTitle ?? labels?.setupTitle ?? 'Setup')
              }
              styles={styles?.section}
              className={mergeClasses(
                hasSetupSectionPadding
                  ? SECTION_CLASS_NAME
                  : UNPADDED_SECTION_CLASS_NAME,
                SETUP_SECTION_CLASS_NAME,
                setupSectionClassName,
                BUILDER_FORM_CLASS.setupSection,
              )}
            >
              {renderSlot(setup, setupSkeleton, false)}
            </EditorSection>
          </>
        ) : undefined
      }
    />
  );
};

/** Standard entity editor: header with Cancel and a primary action, a Metadata column and a Setup column. */
export const EntityEditor = memo(EntityEditorComponent);
