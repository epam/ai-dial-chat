import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  type UserMenuAppearance,
  type UserMenuSection,
} from '@epam/ai-dial-ui-kit';
import { IconRefresh, IconSettings } from '@tabler/icons-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BasicI18nKeys,
  NavigationI18nKeys,
} from '../../constants/translation-keys';
import { useAppConfig } from '../../context/AppConfigContext';
import { useOptionalOverlay } from '../../context/overlay/OverlayContext';
import { useTheme } from '../../context/ThemeContext';
import { AccountMenuSectionId } from '../../types/account-menu';
import { getAccountMenuRowIcon } from '../../utils/account-menu-icons';
import { resetOnboardingTour } from '../../utils/onboarding-tour-reset';
import { useThemeOptions } from '../theme/useThemeOptions';
import { useUiFeature } from '../useUiFeature';

interface Params {
  /** Opens Settings; the row is omitted when the overlay host hides the Settings page. */
  onOpenSettings: () => void;
}

interface AccountMenu {
  sections: UserMenuSection[];
  appearance?: UserMenuAppearance;
}

/**
 * The rows of the kit `UserMenu` between its header and Log out, in order:
 * the configured product links, the configured help links, Chat's own actions
 * (Settings, Reset tour) and the Appearance submenu. The kit skips an empty
 * section and hides Appearance with fewer than two themes.
 */
export const useAccountMenu = ({ onOpenSettings }: Params): AccountMenu => {
  const { t } = useTranslation();
  const {
    config: { onboardingHints, accountMenuSections },
  } = useAppConfig();
  const { currentThemeFaviconUrl } = useTheme();
  const { options, selectedTheme, setTheme } = useThemeOptions();
  const isSettingsPageHidden = useUiFeature(OverlayFeature.HideSettingsPage);
  const isUserSettingsHidden = useUiFeature(OverlayFeature.HideUserSettings);
  const hasTour = onboardingHints.length > 0;
  /* The overlay frame cannot navigate the top window and a link would replace the embedded chat. */
  const isOverlay = useOptionalOverlay() != null;

  const sections = useMemo<UserMenuSection[]>(() => {
    const linkSections = accountMenuSections.map(({ id, items }) => ({
      id,
      items: items.map((link) => ({
        id: link.id,
        label: link.label,
        href: link.href,
        ...(link.opensInNewTab || isOverlay ? { target: '_blank' } : {}),
        ...getAccountMenuRowIcon(
          link,
          id === AccountMenuSectionId.Applications,
          currentThemeFaviconUrl,
        ),
      })),
    }));

    const actions: UserMenuSection['items'] = [];
    if (!isSettingsPageHidden) {
      actions.push({
        id: 'settings',
        label: t(BasicI18nKeys.Settings),
        icon: (
          <IconSettings
            size={DIAL_ICON_SIZE.MD}
            stroke={DIAL_KIT_ICON_STROKE}
            aria-hidden
          />
        ),
        onClick: onOpenSettings,
      });
    }
    if (hasTour) {
      actions.push({
        id: 'reset-tour',
        label: t(NavigationI18nKeys.ResetTour),
        icon: (
          <IconRefresh
            size={DIAL_ICON_SIZE.MD}
            stroke={DIAL_KIT_ICON_STROKE}
            aria-hidden
          />
        ),
        onClick: resetOnboardingTour,
      });
    }

    return [
      ...linkSections,
      { id: AccountMenuSectionId.Actions, items: actions },
    ];
  }, [
    accountMenuSections,
    currentThemeFaviconUrl,
    hasTour,
    isOverlay,
    isSettingsPageHidden,
    onOpenSettings,
    t,
  ]);

  const appearance = useMemo<UserMenuAppearance | undefined>(
    () =>
      isUserSettingsHidden
        ? undefined
        : {
            label: t(NavigationI18nKeys.Appearance),
            options: options.map(({ value, label }) => ({ id: value, label })),
            selectedId: selectedTheme,
            onSelect: setTheme,
          },
    [isUserSettingsHidden, options, selectedTheme, setTheme, t],
  );

  return { sections, appearance };
};
