import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsI18nKeys } from '../../constants/translation-keys';
import { SettingsSurface, SettingsTabs } from '../../types/settings-tabs';
import { useSettingsTabConfig } from '../useSettingsTabConfig';

const mocks = vi.hoisted(() => ({
  budgets: [] as { budget: string }[],
  isScheduledTasksEnabled: false,
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('../../context/AppConfigContext', () => ({
  useFeatureFlag: () => mocks.isScheduledTasksEnabled,
}));

vi.mock('../../context/UserBudgetsContext', () => ({
  useUserBudgetsContext: () => ({ budgets: mocks.budgets }),
}));

vi.mock('../../pages/SettingsPage/PreferencesTab/PreferencesTab', () => ({
  default: () => null,
}));
vi.mock('../../pages/SettingsPage/ExtensionsTab/ExtensionsTab', () => ({
  default: () => null,
}));

const renderConfig = (surface: SettingsSurface) =>
  renderHook(() => useSettingsTabConfig({ surface })).result.current;

describe('useSettingsTabConfig', () => {
  beforeEach(() => {
    mocks.budgets = [];
    mocks.isScheduledTasksEnabled = false;
  });

  it('has no Budget Assignments tab when the user holds no budget', () => {
    const { items } = renderConfig(SettingsSurface.Dialog);

    expect(items.map((item) => item.id)).toEqual([SettingsTabs.Preferences]);
  });

  it('lists Budget Assignments first in the dialog while the user holds a budget', () => {
    mocks.budgets = [{ budget: 'ORG/personal' }];
    mocks.isScheduledTasksEnabled = true;

    const { items } = renderConfig(SettingsSurface.Dialog);

    expect(items.map((item) => item.id)).toEqual([
      SettingsTabs.Package,
      SettingsTabs.Preferences,
      SettingsTabs.Extensions,
    ]);
    expect(items[0].label).toBe(SettingsI18nKeys.BudgetAssignments);
  });

  it('labels the tab "Budget Assignments" and keeps its id and an outline package icon', () => {
    mocks.budgets = [{ budget: 'ORG/personal' }];

    const { items } = renderConfig(SettingsSurface.Dialog);

    expect(items[0].id).toBe(SettingsTabs.Package);
    expect(items[0].label).toBe('settings.budgetAssignments');
    expect(items[0].icon).toBeTruthy();
  });

  it('keeps the tab with exactly one budget', () => {
    mocks.budgets = [{ budget: 'ORG/personal' }];

    const { items } = renderConfig(SettingsSurface.Dialog);

    expect(items.map((item) => item.id)).toEqual([
      SettingsTabs.Package,
      SettingsTabs.Preferences,
    ]);
  });

  it('gives the Budget Assignments tab no component of its own', () => {
    mocks.budgets = [{ budget: 'ORG/personal' }];

    const { tabComponents } = renderConfig(SettingsSurface.Dialog);

    expect(tabComponents[SettingsTabs.Package]).toBeUndefined();
    expect(tabComponents[SettingsTabs.Preferences]).toBeDefined();
  });

  it('withholds Budget Assignments from the page surface even when the user holds a budget', () => {
    mocks.budgets = [{ budget: 'ORG/personal' }];

    const { items } = renderConfig(SettingsSurface.Page);

    expect(items.map((item) => item.id)).toEqual([SettingsTabs.Preferences]);
  });
});
