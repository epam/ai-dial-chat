import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A legacy `config.json` carrying every allowlisted key plus keys the
 * canonical catalog drops (Model Garden and admin images, `topicColors`,
 * `authColors`, new C1 metadata). Read fresh on every call so tests can
 * freeze or mutate their copy.
 */
export const readLegacyThemeConfig = (): Record<string, unknown> =>
  JSON.parse(
    readFileSync(
      join(__dirname, 'fixtures', 'theme-config.legacy.json'),
      'utf8',
    ),
  ) as Record<string, unknown>;

/** The catalog the legacy fixture normalizes to. */
export const EXPECTED_LEGACY_CATALOG = {
  themes: [
    {
      id: 'light',
      displayName: 'Light',
      colors: { 'bg-layer-0': '#FCFCFC', 'text-primary': '#141A23' },
    },
    {
      id: 'dark',
      displayName: 'Dark',
      colors: { 'bg-layer-0': '#090D13', 'text-primary': '#F3F4F6' },
      appLogo: 'logo-dark.svg',
    },
  ],
  images: {
    chatLogoLight: 'chat-logo-light.svg',
    chatLogoDark: 'chat-logo-dark.svg',
    chatFavicon: 'chat-favicon.png',
    defaultAddon: 'default-addon.svg',
    defaultModel: 'default-model.svg',
    favicon: 'favicon.png',
  },
};

export const deepFreeze = <T>(value: T): T => {
  if (typeof value === 'object' && value != null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};
