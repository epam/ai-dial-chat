import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { SettingsI18nKeys } from '../../constants/translation-keys';
import { useTheme } from '../../context/ThemeContext';
import type { SystemThemePair } from '../../models/theme';
import { ThemeId } from '../../types/theme-id';

export interface ThemeOption {
  value: string;
  label: string;
}

/*
 * The three ids every DIAL themes host ships are translated, so a shipped
 * theme reads in the user's language. A theme the operator added under some
 * other id has no key to translate and falls back to the `displayName` the
 * server supplies — untranslatable, and the accepted cost of supporting
 * arbitrary ids.
 */
const THEME_LABEL_KEYS: Record<string, SettingsI18nKeys> = {
  [ThemeId.Light]: SettingsI18nKeys.ThemeLight,
  [ThemeId.Dark]: SettingsI18nKeys.ThemeDark,
  [ThemeId.System]: SettingsI18nKeys.ThemeSystem,
};

/*
 * The themes `system` follows lead the picker, light member first, whatever
 * order the themes host lists them in — `config.json` order is incidental, not
 * a product decision. Without a system pair, `light` and `dark` lead when
 * configured. Any other theme follows in configuration order.
 */
const getPinnedIds = (pair: SystemThemePair | null): string[] =>
  pair ? [pair.light, pair.dark] : [ThemeId.Light, ThemeId.Dark];

const getPinnedRank = (pinnedIds: readonly string[], id: string) => {
  const index = pinnedIds.indexOf(id);
  return index === -1 ? pinnedIds.length : index;
};

/**
 * Builds the theme picker's option list from whatever the themes host serves,
 * rather than from a hardcoded light/dark/system triple.
 *
 * `system` is not a configured theme — it is a synthetic option that follows
 * `prefers-color-scheme`, so it is only offered when the catalog has a system
 * pair: its `systemThemeIds`, or both `light` and `dark`.
 */
export const useThemeOptions = () => {
  const { themes, systemThemePair, selectedTheme, setTheme } = useTheme();
  const { t } = useTranslation();

  const options = useMemo<ThemeOption[]>(() => {
    const configured = themes ?? [];
    const pinnedIds = getPinnedIds(systemThemePair);
    // `sort` is stable, so unpinned themes keep their configuration order.
    const ordered = [...configured].sort(
      (a, b) => getPinnedRank(pinnedIds, a.id) - getPinnedRank(pinnedIds, b.id),
    );
    const themeOptions = ordered.map((theme) => {
      const labelKey = THEME_LABEL_KEYS[theme.id];
      return {
        value: theme.id,
        label: labelKey ? t(labelKey) : theme.displayName || theme.id,
      };
    });

    if (systemThemePair) {
      themeOptions.push({
        value: ThemeId.System,
        label: t(SettingsI18nKeys.ThemeSystem),
      });
    }

    return themeOptions;
  }, [t, themes, systemThemePair]);

  return { options, selectedTheme, setTheme };
};
