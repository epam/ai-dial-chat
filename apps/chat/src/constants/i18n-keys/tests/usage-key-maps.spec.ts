import {
  BUDGET_DATA_I18N_KEYS,
  USAGE_DATA_I18N_KEYS,
  USAGE_MODEL_LIMITS_I18N_KEYS,
} from '@epam/ai-dial-chat-hooks/usage';
import {
  USAGE_BANNER_I18N_KEYS,
  USAGE_RESET_I18N_KEYS,
} from '@epam/ai-dial-chat-hooks/usage-limits';
import { describe, expect, it } from 'vitest';
import en from '../../../i18n/locales/en.json';
import { ConversationInputUsageBannerI18nKeys } from '../conversation-input-usage-banner';
import { UsageI18nKeys } from '../usage';

/*
 * The chat-hooks usage mappers pass these keys to the host's `t()`, so each
 * one must be a member of the app's key enums (which is why some
 * `UsageI18nKeys` members are tagged `@public`) and must exist in en.json.
 */
const KEY_MAPS = {
  USAGE_DATA_I18N_KEYS,
  USAGE_MODEL_LIMITS_I18N_KEYS,
  BUDGET_DATA_I18N_KEYS,
  USAGE_RESET_I18N_KEYS,
  USAGE_BANNER_I18N_KEYS,
};

const APP_KEYS = new Set<string>([
  ...Object.values(UsageI18nKeys),
  ...Object.values(ConversationInputUsageBannerI18nKeys),
]);

const resolveKey = (key: string): unknown =>
  key
    .split('.')
    .reduce<unknown>(
      (node, segment) =>
        (node as Record<string, unknown> | undefined)?.[segment],
      en,
    );

const MAPPED_KEYS = Object.entries(KEY_MAPS).flatMap(([mapName, keys]) =>
  Object.values(keys).map((key) => [mapName, key] as const),
);

describe('chat-hooks usage key maps', () => {
  it.each(MAPPED_KEYS)('%s value %s is an app i18n key', (_mapName, key) => {
    expect(APP_KEYS.has(key)).toBe(true);
  });

  it.each(MAPPED_KEYS)(
    '%s value %s resolves to a non-empty string in en.json',
    (_mapName, key) => {
      const value = resolveKey(key);

      expect(typeof value).toBe('string');
      expect((value as string).length).toBeGreaterThan(0);
    },
  );

  it('has an en.json string for every usage banner enum member', () => {
    const missing = Object.values(ConversationInputUsageBannerI18nKeys).filter(
      (key) => typeof resolveKey(key) !== 'string',
    );

    expect(missing).toEqual([]);
  });

  it('has an enum member and a lib key for every en.json usage banner leaf', () => {
    const bannerNamespace = 'conversationInput.usageBanner';
    const leaves = Object.keys(
      resolveKey(bannerNamespace) as Record<string, unknown>,
    ).map((leaf) => `${bannerNamespace}.${leaf}`);
    const enumKeys = new Set<string>(
      Object.values(ConversationInputUsageBannerI18nKeys),
    );
    /* The reset sentences live in `usageBanner` too but belong to `USAGE_RESET_I18N_KEYS`. */
    const libKeys = new Set<string>([
      ...Object.values(USAGE_BANNER_I18N_KEYS),
      ...Object.values(USAGE_RESET_I18N_KEYS),
    ]);

    expect(leaves.filter((key) => !enumKeys.has(key))).toEqual([]);
    expect(leaves.filter((key) => !libKeys.has(key))).toEqual([]);
  });
});
