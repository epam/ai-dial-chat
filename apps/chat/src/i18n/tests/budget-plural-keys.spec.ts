import i18next from 'i18next';
import { describe, expect, it } from 'vitest';
import { SettingsI18nKeys } from '../../constants/i18n-keys/settings';
import en from '../locales/en.json';

describe('settings.budgets plural keys', () => {
  const t = async () => {
    const instance = i18next.createInstance();
    await instance.init({
      lng: 'en',
      resources: { en: { translation: en } },
      interpolation: { escapeValue: false },
    });
    return instance.t.bind(instance);
  };

  it('reads one failed task in the singular', async () => {
    expect(
      (await t())(SettingsI18nKeys.BudgetsPartialSaveError, { count: 1 }),
    ).toBe('Could not update 1 scheduled task. Try again.');
  });

  it('reads several failed tasks in the plural', async () => {
    expect(
      (await t())(SettingsI18nKeys.BudgetsPartialSaveError, { count: 3 }),
    ).toBe('Could not update 3 scheduled tasks. Try again.');
  });
});
