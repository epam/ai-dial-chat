import type { SettingsPanelItem } from '@epam/ai-dial-settings-panel';
import { DIAL_ICON_SIZE, DIAL_KIT_ICON_STROKE } from '@epam/ai-dial-ui-kit';
import {
  IconAdjustmentsHorizontal,
  IconPackage,
  IconPlugConnected,
} from '@tabler/icons-react';
import type { ComponentType } from 'react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { SettingsI18nKeys } from '../constants/translation-keys';
import { useFeatureFlag } from '../context/AppConfigContext';
import { useUserBudgetsContext } from '../context/UserBudgetsContext';
import ExtensionsTab from '../pages/SettingsPage/ExtensionsTab/ExtensionsTab';
import PreferencesTab from '../pages/SettingsPage/PreferencesTab/PreferencesTab';
import { SettingsSurface, SettingsTabs } from '../types/settings-tabs';

export interface SettingsTabConfigEntry {
  item: SettingsPanelItem;
  /** The tab's own component. Absent for a tab the dialog renders itself, such as Package. */
  Component?: ComponentType;
}

export interface UseSettingsTabConfigOptions {
  /** The surface the tab list is for; the dialog-only Package entry is withheld from the page. */
  surface: SettingsSurface;
}

export interface UseSettingsTabConfigResult {
  items: SettingsPanelItem[];
  tabComponents: Partial<Record<SettingsTabs, ComponentType>>;
}

/*
 * A single source of truth for the Settings tab list: adding a future tab is
 * one new entry here, with no change to SettingsPage's rendering logic. Usage is
 * not a tab: it is the standalone `/usage` page.
 */
export const useSettingsTabConfig = ({
  surface,
}: UseSettingsTabConfigOptions): UseSettingsTabConfigResult => {
  const { t } = useTranslation();
  const isScheduledTasksEnabled = useFeatureFlag('scheduledTasksEnabled');
  const { budgets } = useUserBudgetsContext();
  const hasPackages = budgets.length > 0;

  const entries: SettingsTabConfigEntry[] = useMemo(
    () => [
      /*
       * Package is dialog-only: the draft and Save live in the dialog, while the
       * page applies changes at once. It is also withheld while the user holds no
       * package. It has no `Component`: the dialog renders it with its draft.
       */
      ...(surface === SettingsSurface.Dialog && hasPackages
        ? [
            {
              item: {
                id: SettingsTabs.Package,
                label: t(SettingsI18nKeys.BudgetAssignments),
                icon: (
                  <IconPackage
                    size={DIAL_ICON_SIZE.MD}
                    aria-hidden
                    stroke={DIAL_KIT_ICON_STROKE}
                  />
                ),
              },
            },
          ]
        : []),
      {
        item: {
          id: SettingsTabs.Preferences,
          label: t(SettingsI18nKeys.Preferences),
          icon: (
            <IconAdjustmentsHorizontal
              size={DIAL_ICON_SIZE.MD}
              aria-hidden
              stroke={DIAL_KIT_ICON_STROKE}
            />
          ),
        },
        Component: PreferencesTab,
      },
      /*
       * The Extensions entry is withheld unless the feature behind its whole
       * domain is on: the BFF's offline-credentials endpoints 403 unless
       * `scheduledTasksEnabled`/`liveChatInteraction` is enabled, so an
       * always-rendered tab would show a permanently dead section.
       */
      ...(isScheduledTasksEnabled
        ? [
            {
              item: {
                id: SettingsTabs.Extensions,
                label: t(SettingsI18nKeys.Extensions),
                icon: (
                  <IconPlugConnected
                    size={DIAL_ICON_SIZE.MD}
                    aria-hidden
                    stroke={DIAL_KIT_ICON_STROKE}
                  />
                ),
              },
              Component: ExtensionsTab as ComponentType,
            },
          ]
        : []),
    ],
    [t, isScheduledTasksEnabled, surface, hasPackages],
  );

  return useMemo(
    () => ({
      items: entries.map((entry) => entry.item),
      tabComponents: entries.reduce(
        (acc, entry) => {
          if (entry.Component) {
            acc[entry.item.id as SettingsTabs] = entry.Component;
          }
          return acc;
        },
        {} as Partial<Record<SettingsTabs, ComponentType>>,
      ),
    }),
    [entries],
  );
};
