import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { SkillEditorStyles } from '../../models/skill-editor-props';
import { useSkillEditorStyles } from '../useSkillEditorStyles';

const renderStyles = (styles?: SkillEditorStyles) =>
  renderHook(
    (props: { styles?: SkillEditorStyles }) =>
      useSkillEditorStyles({ styles: props.styles }),
    { initialProps: { styles } },
  );

describe('useSkillEditorStyles', () => {
  it('defaults the typography classes', () => {
    const { result } = renderStyles();

    expect(result.current.typography).toEqual({});
    expect(result.current.titleClassName).toBe('dial-body-semi-text');
    expect(result.current.helperTextClassName).toBe('dial-tiny-semi-text');
    expect(result.current.removeIconClassName).toBeUndefined();
  });

  it('takes the host typography overrides', () => {
    const { result } = renderStyles({
      typography: {
        titleClassName: 'host-title',
        helperTextClassName: 'host-helper',
        removeIconClassName: 'host-remove',
      },
    });

    expect(result.current.titleClassName).toBe('host-title');
    expect(result.current.helperTextClassName).toBe('host-helper');
    expect(result.current.removeIconClassName).toBe('host-remove');
  });

  it('maps each set color to its --se-* variable and omits unset ones', () => {
    const { result } = renderStyles({
      colors: { title: '#111', filesCardBorder: '#222' },
    });

    expect(result.current.cssVars).toEqual({
      '--se-title-color': '#111',
      '--se-files-card-border': '#222',
    });
  });

  it('maps every root color field', () => {
    const { result } = renderStyles({
      colors: {
        title: '1',
        helperText: '2',
        refineActionText: '3',
        refineErrorText: '4',
        filesCardBackground: '5',
        filesCardBorder: '6',
        folderRowBorder: '7',
        folderRowHoverBackground: '8',
        dropOverlayIcon: '9',
      },
    });

    expect(result.current.cssVars).toEqual({
      '--se-title-color': '1',
      '--se-helper-text-color': '2',
      '--se-refine-action-text': '3',
      '--se-refine-error-text': '4',
      '--se-files-card-bg': '5',
      '--se-files-card-border': '6',
      '--se-folder-row-border': '7',
      '--se-folder-row-hover-bg': '8',
      '--se-drop-overlay-icon': '9',
    });
  });

  it('keeps the menu icon variables across rerenders with the same menuIcon and renews them when it changes', () => {
    const { result, rerender } = renderStyles({ colors: { menuIcon: '#123' } });
    const first = result.current.menuIconCssVars;

    expect(first).toEqual({ '--se-menu-icon': '#123' });

    rerender({ styles: { colors: { menuIcon: '#123' } } });
    expect(result.current.menuIconCssVars).toBe(first);

    rerender({ styles: { colors: { menuIcon: '#456' } } });
    expect(result.current.menuIconCssVars).not.toBe(first);
    expect(result.current.menuIconCssVars).toEqual({
      '--se-menu-icon': '#456',
    });
  });

  it('leaves each EntityEditor style section undefined without its color', () => {
    const { result } = renderStyles();

    expect(result.current.editorStyles).toEqual({
      layout: undefined,
      section: undefined,
    });
  });

  it('derives the EntityEditor layout and section colors from border and title', () => {
    const { result } = renderStyles({
      colors: { border: '#b00', title: '#t00' },
    });

    expect(result.current.editorStyles).toEqual({
      layout: {
        colors: { headerBorderColor: '#b00', sidebarBorderColor: '#b00' },
      },
      section: { colors: { titleColor: '#t00' } },
    });
  });

  it('maps the two dialog footer colors', () => {
    const { result } = renderStyles({
      colors: { dialogFooterBackground: '#bg', dialogFooterBorder: '#bd' },
    });

    expect(result.current.dialogColors).toEqual({
      footerBackground: '#bg',
      footerBorder: '#bd',
    });
  });
});
