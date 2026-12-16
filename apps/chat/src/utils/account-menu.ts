import { ApiEndpoints } from '../server-api/base';
import { AccountMenuSectionId } from '../types/account-menu';

/*
 * The account menu's product and help links, read from the `accountMenu`
 * object of the shared `customVariables.launchpad` entry
 * (CUSTOM_CLIENT_VARIABLES). One value serves every DIAL application, so the
 * rules below are the shared contract. Every invalid entry is dropped on its
 * own; the parser never throws.
 */

/* The `launchpad` object version that carries `accountMenu`. */
export const LAUNCHPAD_CONFIG_VERSION = 1;
/* Per list, counting valid entries only, as the shared contract says. */
export const MAX_ACCOUNT_MENU_ENTRIES = 20;

/*
 * The icon keys of the contract: Tabler glyphs, and `dial-chat` for Chat's own
 * artwork. Any other product icon is an absolute URL or a themes-service file.
 */
export const ACCOUNT_MENU_ICON_KEYS = [
  'apps',
  'book',
  'bug',
  'code',
  'external-link',
  'key',
  'layout-grid',
  'message-chatbot',
  'player-play',
  'plug-connected',
  'shield-lock',
  'dial-chat',
] as const;

export type AccountMenuIconKey = (typeof ACCOUNT_MENU_ICON_KEYS)[number];

/* One configured link row, independent of the component that draws it. */
export interface AccountMenuLink {
  /* Generated from the entry's position among the accepted ones. */
  id: string;
  /* Operator content, shown as given (trimmed); not a translation key. */
  label: string;
  href: string;
  /* One of the contract's icon keys; wins over `iconUrl`. */
  iconKey?: AccountMenuIconKey;
  /* A resolved image URL: an absolute URL or the BFF theme-icon route. */
  iconUrl?: string;
  opensInNewTab: boolean;
}

export interface AccountMenuLinkSection {
  id: AccountMenuSectionId;
  items: AccountMenuLink[];
}

/* A themes-service filename, loaded through the BFF like other theme images. */
const ICON_FILE_NAME = /^[A-Za-z0-9._-]+\.(svg|png|webp|ico)$/i;
/* `URL.hostname` keeps the brackets of an IPv6 literal. */
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const ICON_KEYS: ReadonlySet<string> = new Set(ACCOUNT_MENU_ICON_KEYS);

export const isAccountMenuIconKey = (
  value: unknown,
): value is AccountMenuIconKey =>
  typeof value === 'string' && ICON_KEYS.has(value);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/*
 * An absolute `https:` URL, or `http:` on a loopback host for local
 * development, without credentials. Query and fragment are kept.
 */
const toLinkUrl = (value: unknown): URL | undefined => {
  if (typeof value !== 'string') return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  if (url.username || url.password) return undefined;
  if (url.protocol === 'https:') return url;
  if (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname)) return url;
  return undefined;
};

/* A link-rule URL as given, or a filename through the BFF; else no URL. */
const toIconUrl = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  if (ICON_FILE_NAME.test(value)) {
    return `${ApiEndpoints.THEME_ICON}?iconName=${encodeURIComponent(value)}`;
  }
  return toLinkUrl(value)?.href;
};

type LinkFields = Omit<AccountMenuLink, 'id' | 'opensInNewTab'>;

type ParsedLink = Omit<AccountMenuLink, 'id'>;

const toLinkFields = (
  entry: Record<string, unknown>,
  appOrigin: string,
): LinkFields | undefined => {
  const label = typeof entry['label'] === 'string' ? entry['label'].trim() : '';
  if (!label) return undefined;
  const url = toLinkUrl(entry['href']);
  /* A row leading to this application itself is left out. */
  if (!url || url.origin === appOrigin) return undefined;
  const icon = entry['icon'];
  /* A key names a bundled icon; any other value may still be a URL or file. */
  if (isAccountMenuIconKey(icon)) {
    return { label, href: url.href, iconKey: icon };
  }
  const iconUrl = toIconUrl(icon);
  return { label, href: url.href, ...(iconUrl ? { iconUrl } : {}) };
};

/* An application opens in the same tab unless `opensInNewTab` is true. */
const toApplication = (
  entry: Record<string, unknown>,
  appOrigin: string,
): ParsedLink | undefined => {
  const opensInNewTab = entry['opensInNewTab'] ?? false;
  if (typeof opensInNewTab !== 'boolean') return undefined;
  const fields = toLinkFields(entry, appOrigin);
  return fields && { ...fields, opensInNewTab };
};

/*
 * A resource opens a new tab. A `page` entry names a content page of the
 * host that defines the contract, which Chat does not have; it is dropped.
 */
const toResource = (
  entry: Record<string, unknown>,
  appOrigin: string,
): ParsedLink | undefined => {
  if ('page' in entry) return undefined;
  const fields = toLinkFields(entry, appOrigin);
  return fields && { ...fields, opensInNewTab: true };
};

/* The first valid entries, at most `MAX_ACCOUNT_MENU_ENTRIES`, with an ID. */
const toSection = (
  id: AccountMenuSectionId,
  value: unknown,
  parse: (entry: Record<string, unknown>) => ParsedLink | undefined,
): AccountMenuLinkSection | undefined => {
  if (!Array.isArray(value)) return undefined;
  const items: AccountMenuLink[] = [];
  for (const entry of value as unknown[]) {
    if (items.length === MAX_ACCOUNT_MENU_ENTRIES) break;
    const link = isRecord(entry) ? parse(entry) : undefined;
    if (link) items.push({ id: `${id}-${items.length}`, ...link });
  }
  return items.length > 0 ? { id, items } : undefined;
};

/*
 * The account menu's link sections from `customVariables.launchpad.accountMenu`:
 * the applications, then the resources; a list without a valid entry is left
 * out. Anything other than a version 1 `launchpad` object holding an
 * `accountMenu` object yields none. `appOrigin` is the running application's
 * origin, whose own links are skipped so one value serves every application.
 */
export const toAccountMenuSections = (
  customVariables: unknown,
  appOrigin: string,
): AccountMenuLinkSection[] => {
  if (!isRecord(customVariables)) return [];
  const launchpad = customVariables['launchpad'];
  if (
    !isRecord(launchpad) ||
    launchpad['version'] !== LAUNCHPAD_CONFIG_VERSION
  ) {
    return [];
  }
  const accountMenu = launchpad['accountMenu'];
  if (!isRecord(accountMenu)) return [];
  return [
    toSection(
      AccountMenuSectionId.Applications,
      accountMenu['applications'],
      (entry) => toApplication(entry, appOrigin),
    ),
    toSection(
      AccountMenuSectionId.Resources,
      accountMenu['resources'],
      (entry) => toResource(entry, appOrigin),
    ),
  ].filter((section): section is AccountMenuLinkSection => section != null);
};
