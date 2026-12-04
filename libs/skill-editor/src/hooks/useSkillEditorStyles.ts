import type { EntityEditorProps } from '@epam/ai-dial-builder-form';
import { buildCssVars, mergeClasses } from '@epam/ai-dial-chat-shared';
import { type CSSProperties, useMemo } from 'react';
import type { SkillFileUploadDialogColors } from '../components/SkillFileUploadDialog/SkillFileUploadDialog';
import { SKILL_EDITOR_CLASS } from '../constants/public-class-names';
import type { SkillEditorDialogColors } from '../models/skill-editor-dialog-props';
import type { SkillEditorStyles } from '../models/skill-editor-props';
import type { SkillInstructionsFieldProps } from '../models/skill-instructions-field-props';

/** `SkillEditor`'s CSS-module classes the derived styles combine with the host overrides. */
export interface SkillEditorModuleClassNames {
  /** Color class of the "Files" heading. */
  title: string | undefined;
  /** Color class of the hand-rendered Instructions label. */
  helperText: string | undefined;
  /** Color class of the refinement feedback, applied only when `refineActionText` is set. */
  refineFeedback: string | undefined;
  /** Color class of the refinement error. */
  refineError: string | undefined;
}

/** Options accepted by `useSkillEditorStyles`. */
export interface UseSkillEditorStylesOptions {
  /** The `styles` prop of `SkillEditor`. */
  styles: SkillEditorStyles | undefined;
  /** `SkillEditor`'s CSS-module classes. */
  moduleClassNames: SkillEditorModuleClassNames;
}

/** Return value of `useSkillEditorStyles`. */
export interface UseSkillEditorStylesResult {
  /** Classes of the "Files" heading; the typography defaults to `'dial-body-semi-text'`. */
  titleClassName: string;
  /** Classes of the hand-rendered Instructions label; the typography defaults to `'dial-tiny-semi-text'`. */
  instructionsLabelClassName: string;
  /** Color class of the Delete icons; unset by default. */
  removeIconClassName: string | undefined;
  /** The `--se-menu-icon` variable for the Add-menu icons, which render in a portal. */
  menuIconCssVars: CSSProperties;
  /** The root `--se-*` color variables. */
  cssVars: CSSProperties;
  /** Classes of the Description and Instructions refinement feedback and error. */
  refinementStyles: SkillInstructionsFieldProps['refinementStyles'];
  /** Footer colors of the upload and create-folder dialogs. */
  dialogColors: SkillEditorDialogColors;
  /** Colors of the upload dialog's drop zone and rows. */
  uploadColors: SkillFileUploadDialogColors;
  /** Typography of the upload dialog's message and row captions. */
  uploadTypography: { messageClassName?: string; rowCaptionClassName?: string };
  /** Typography of the drop overlay's title and subtitle. */
  dropOverlayTypography: {
    titleClassName?: string;
    subtitleClassName?: string;
  };
  /** Typography of the mobile Files summary's label and file name. */
  filesSummaryTypography: {
    labelClassName?: string;
    fileNameClassName?: string;
  };
  /** Typography of the folder preview's item count. */
  folderItemCountClassName: string | undefined;
  /** `EntityEditor` styles derived from the border and title colors. */
  editorStyles: EntityEditorProps['styles'];
}

/** Derives every style `SkillEditor` and its children use from its `styles` prop and CSS-module classes. */
export const useSkillEditorStyles = ({
  styles: stylesProp,
  moduleClassNames,
}: UseSkillEditorStylesOptions): UseSkillEditorStylesResult => {
  const colors = stylesProp?.colors;
  const typography = stylesProp?.typography ?? {};
  const titleClassName = mergeClasses(
    moduleClassNames.title,
    typography.titleClassName ?? 'dial-body-semi-text',
  );
  const instructionsLabelClassName = mergeClasses(
    moduleClassNames.helperText,
    typography.helperTextClassName ?? 'dial-tiny-semi-text',
  );
  /* The Add menu renders in a portal outside the editor root, so its icons carry their own var. */
  const menuIconCssVars = useMemo(
    () => buildCssVars({ '--se-menu-icon': colors?.menuIcon }),
    [colors?.menuIcon],
  );

  const cssVars = buildCssVars({
    '--se-title-color': colors?.title,
    '--se-helper-text-color': colors?.helperText,
    '--se-refine-action-text': colors?.refineActionText,
    '--se-refine-error-text': colors?.refineErrorText,
    '--se-files-card-bg': colors?.filesCardBackground,
    '--se-files-card-border': colors?.filesCardBorder,
    '--se-folder-row-border': colors?.folderRowBorder,
    '--se-folder-row-hover-bg': colors?.folderRowHoverBackground,
    '--se-drop-overlay-icon': colors?.dropOverlayIcon,
  });

  const refinementStyles: SkillInstructionsFieldProps['refinementStyles'] = {
    feedbackClassName: mergeClasses(
      // Unset overrides keep the kit CaptionText input-caption styling.
      colors?.refineActionText && moduleClassNames.refineFeedback,
      typography.refineFeedbackClassName,
      SKILL_EDITOR_CLASS.refineFeedback,
    ),
    errorClassName: moduleClassNames.refineError,
  };

  const editorStyles: EntityEditorProps['styles'] = {
    layout: colors?.border
      ? {
          colors: {
            headerBorderColor: colors.border,
            sidebarBorderColor: colors.border,
          },
        }
      : undefined,
    section: colors?.title
      ? { colors: { titleColor: colors.title } }
      : undefined,
  };

  return {
    titleClassName,
    instructionsLabelClassName,
    removeIconClassName: typography.removeIconClassName,
    menuIconCssVars,
    cssVars,
    refinementStyles,
    dialogColors: {
      footerBackground: colors?.dialogFooterBackground,
      footerBorder: colors?.dialogFooterBorder,
    },
    uploadColors: {
      invalidDropZoneBorder: colors?.uploadInvalidDropZoneBorder,
      rowBorder: colors?.uploadRowBorder,
    },
    uploadTypography: {
      messageClassName: typography.uploadMessageClassName,
      rowCaptionClassName: typography.uploadRowCaptionClassName,
    },
    dropOverlayTypography: {
      titleClassName: typography.dropOverlayTitleClassName,
      subtitleClassName: typography.dropOverlaySubtitleClassName,
    },
    filesSummaryTypography: {
      labelClassName: typography.editingFileLabelClassName,
      fileNameClassName: typography.editingFileNameClassName,
    },
    folderItemCountClassName: typography.folderItemCountClassName,
    editorStyles,
  };
};
