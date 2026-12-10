import type {
  ThemeCatalogSystemThemeIdsDto,
  ThemeCatalogThemeDto,
} from '@epam/ai-dial-chat-api-client';
import { ColorScheme } from '@epam/ai-dial-chat-hooks/utils';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsI18nKeys } from '../../../constants/translation-keys';
import * as ThemeContextModule from '../../../context/ThemeContext';
import { ThemeId } from '../../../types/theme-id';
import { getSystemThemePair } from '../../../utils/theme-resolution';
import { useThemeOptions } from '../useThemeOptions';

vi.mock('../../../context/ThemeContext');

const makeTheme = (id: string, displayName?: string): ThemeCatalogThemeDto => ({
  id,
  displayName: displayName ?? '',
  colors: {},
});

describe('useThemeOptions', () => {
  const mockUseTheme = vi.mocked(ThemeContextModule.useTheme);
  const setTheme = vi.fn();

  const renderWithThemes = (
    themes?: ThemeCatalogThemeDto[],
    selectedTheme: string = ThemeId.Light,
    systemThemeIds?: ThemeCatalogSystemThemeIdsDto,
  ) => {
    mockUseTheme.mockReturnValue({
      themes,
      selectedTheme,
      setTheme,
      currentTheme: selectedTheme,
      colorScheme: ColorScheme.Light,
      systemThemePair: themes
        ? getSystemThemePair({ themes, images: {}, systemThemeIds })
        : null,
      isLoading: false,
    });
    return renderHook(() => useThemeOptions());
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('offers Light, Dark and System when both are configured', () => {
    const { result } = renderWithThemes([
      makeTheme(ThemeId.Dark, 'Dark Theme'),
      makeTheme(ThemeId.Light, 'Light Theme'),
    ]);

    expect(result.current.options).toEqual([
      { value: ThemeId.Light, label: SettingsI18nKeys.ThemeLight },
      { value: ThemeId.Dark, label: SettingsI18nKeys.ThemeDark },
      { value: ThemeId.System, label: SettingsI18nKeys.ThemeSystem },
    ]);
  });

  it('offers a custom theme under its display name, after Light and Dark', () => {
    const { result } = renderWithThemes([
      makeTheme(ThemeId.Light, 'Light Theme'),
      makeTheme(ThemeId.Dark, 'Dark Theme'),
      makeTheme('contoso-night', 'Contoso Night'),
    ]);

    expect(result.current.options).toEqual([
      { value: ThemeId.Light, label: SettingsI18nKeys.ThemeLight },
      { value: ThemeId.Dark, label: SettingsI18nKeys.ThemeDark },
      { value: 'contoso-night', label: 'Contoso Night' },
      { value: ThemeId.System, label: SettingsI18nKeys.ThemeSystem },
    ]);
  });

  it('puts Light and Dark first even when the configuration lists them later', () => {
    const { result } = renderWithThemes([
      makeTheme('contoso-night', 'Contoso Night'),
      makeTheme(ThemeId.Dark, 'Dark Theme'),
      makeTheme('contoso-day', 'Contoso Day'),
      makeTheme(ThemeId.Light, 'Light Theme'),
    ]);

    expect(result.current.options).toEqual([
      { value: ThemeId.Light, label: SettingsI18nKeys.ThemeLight },
      { value: ThemeId.Dark, label: SettingsI18nKeys.ThemeDark },
      { value: 'contoso-night', label: 'Contoso Night' },
      { value: 'contoso-day', label: 'Contoso Day' },
      { value: ThemeId.System, label: SettingsI18nKeys.ThemeSystem },
    ]);
  });

  it('withholds System when only one of light and dark is configured', () => {
    const { result } = renderWithThemes([
      makeTheme(ThemeId.Light, 'Light Theme'),
      makeTheme('contoso-night', 'Contoso Night'),
    ]);

    expect(result.current.options).toEqual([
      { value: ThemeId.Light, label: SettingsI18nKeys.ThemeLight },
      { value: 'contoso-night', label: 'Contoso Night' },
    ]);
  });

  it('falls back to the theme id when the server sends no display name', () => {
    const { result } = renderWithThemes([makeTheme('contoso-night')]);

    expect(result.current.options).toEqual([
      { value: 'contoso-night', label: 'contoso-night' },
    ]);
  });

  it('returns no options when the configuration has not loaded', () => {
    const { result } = renderWithThemes(undefined);

    expect(result.current.options).toEqual([]);
  });

  it('passes the current selection and setter straight through', () => {
    const { result } = renderWithThemes(
      [makeTheme(ThemeId.Light), makeTheme(ThemeId.Dark)],
      ThemeId.Dark,
    );

    expect(result.current.selectedTheme).toBe(ThemeId.Dark);

    result.current.setTheme('contoso-night');
    expect(setTheme).toHaveBeenCalledWith('contoso-night');
  });

  it('puts a custom system pair first and offers System for it', () => {
    const { result } = renderWithThemes(
      [
        makeTheme(ThemeId.Light, 'Light Theme'),
        makeTheme('acme-night', 'Acme Night'),
        makeTheme('acme-day', 'Acme Day'),
      ],
      ThemeId.Light,
      { light: 'acme-day', dark: 'acme-night' },
    );

    expect(result.current.options).toEqual([
      { value: 'acme-day', label: 'Acme Day' },
      { value: 'acme-night', label: 'Acme Night' },
      { value: ThemeId.Light, label: SettingsI18nKeys.ThemeLight },
      { value: ThemeId.System, label: SettingsI18nKeys.ThemeSystem },
    ]);
  });

  it('offers no System when there is neither a pair nor light and dark', () => {
    const { result } = renderWithThemes([
      makeTheme('acme-day', 'Acme Day'),
      makeTheme('acme-night', 'Acme Night'),
    ]);

    expect(result.current.options).toEqual([
      { value: 'acme-day', label: 'Acme Day' },
      { value: 'acme-night', label: 'Acme Night' },
    ]);
  });
});
