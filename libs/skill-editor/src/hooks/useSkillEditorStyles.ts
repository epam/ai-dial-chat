import type { EntityEditorProps } from '@epam/ai-dial-builder-form';
import { buildCssVars } from '@epam/ai-dial-chat-shared';
import { type CSSProperties, useMemo } from 'react';
import type { SkillEditorDialogColors } from '../models/skill-editor-dialog-props';
import type {
  SkillEditorColors,
  SkillEditorStyles,
  SkillEditorTypography,
} from '../models/skill-editor-props';

/** Options accepted by `useSkillEditorStyles`. */
export interface UseSkillEditorStylesOptions {
  /** The `styles` prop of `SkillEditor`. */
  styles: SkillEditorStyles | undefined;
}

/** Return value of `useSkillEditorStyles`. */
export interface UseSkillEditorStylesResult {
  /** The host color overrides, or `undefined` when none are set. */
  colors: SkillEditorColors | undefined;
  /** The host typography overrides; `{}` when none are set. */
  typography: SkillEditorTypography;
  /** Class of the "Files" heading; defaults to `'dial-body-semi-text'`. */
  titleClassName: string;
  /** Class of the hand-rendered Instructions label; defaults to `'dial-tiny-semi-text'`. */
  helperTextClassName: string;
  /** Color class of the Delete icons; unset by default. */
  removeIconClassName: string | undefined;
  /** The `--se-menu-icon` variable for the Add-menu icons, which render in a portal. */
  menuIconCssVars: CSSProperties;
  /** The root `--se-*` color variables. */
  cssVars: CSSProperties;
  /** Footer colors of the upload and create-folder dialogs. */
  dialogColors: SkillEditorDialogColors;
  /** `EntityEditor` styles derived from the border and title colors. */
  editorStyles: EntityEditorProps['styles'];
}

/** Derives `SkillEditor`'s CSS variables, typography defaults and child styles from its `styles` prop. */
export const useSkillEditorStyles = ({
  styles: stylesProp,
}: UseSkillEditorStylesOptions): UseSkillEditorStylesResult => {
  const colors = stylesProp?.colors;
  const typography = stylesProp?.typography ?? {};
  const titleClassName = typography.titleClassName ?? 'dial-body-semi-text';
  const helperTextClassName =
    typography.helperTextClassName ?? 'dial-tiny-semi-text';
  const removeIconClassName = typography.removeIconClassName;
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
  const dialogColors = {
    footerBackground: colors?.dialogFooterBackground,
    footerBorder: colors?.dialogFooterBorder,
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
    colors,
    typography,
    titleClassName,
    helperTextClassName,
    removeIconClassName,
    menuIconCssVars,
    cssVars,
    dialogColors,
    editorStyles,
  };
};
