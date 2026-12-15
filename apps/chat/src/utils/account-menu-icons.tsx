import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  type UserMenuItem,
} from '@epam/ai-dial-ui-kit';
import {
  IconApps,
  IconBook,
  IconBug,
  IconCode,
  IconExternalLink,
  IconKey,
  IconLayoutGrid,
  IconLink,
  IconMessageChatbot,
  IconPlayerPlay,
  IconPlugConnected,
  IconShieldLock,
  type Icon,
} from '@tabler/icons-react';
import type { AccountMenuIconKey, AccountMenuLink } from './account-menu';

type IconSource =
  { kind: 'tabler'; icon: Icon } | { kind: 'product'; src: string };

const tabler = (icon: Icon): IconSource => ({ kind: 'tabler', icon });
const product = (src: string): IconSource => ({ kind: 'product', src });

/*
 * Bundled DIAL product artwork, served from `public/account-menu/`. It keeps
 * its own brand colours in every theme. The themes catalog serves only Chat's
 * own favicon, so `dial-chat` prefers it and every other product uses the
 * bundled file.
 */
const ICON_SOURCES: Record<AccountMenuIconKey, IconSource> = {
  apps: tabler(IconApps),
  book: tabler(IconBook),
  bug: tabler(IconBug),
  code: tabler(IconCode),
  'external-link': tabler(IconExternalLink),
  key: tabler(IconKey),
  'layout-grid': tabler(IconLayoutGrid),
  'message-chatbot': tabler(IconMessageChatbot),
  'player-play': tabler(IconPlayerPlay),
  'plug-connected': tabler(IconPlugConnected),
  'shield-lock': tabler(IconShieldLock),
  'dial-model-garden': product('/account-menu/model-garden-favicon.svg'),
  'dial-chat': product('/account-menu/chat-favicon.png'),
  'dial-launchpad': product('/account-menu/launchpad-favicon.svg'),
  'dial-user-profile': product('/account-menu/user-portal-favicon.svg'),
  'dial-proxy': product('/account-menu/dial-proxy.svg'),
};

const APPLICATION_FALLBACK: IconSource = tabler(IconApps);
const RESOURCE_FALLBACK: IconSource = tabler(IconLink);

type RowIcon = Pick<UserMenuItem, 'icon' | 'iconSrc'>;

/*
 * The kit row draws a 20px slot: artwork is passed as a decorative image
 * source, a Tabler icon as a node in the row's secondary text colour.
 */
const toRowIcon = (source: IconSource): RowIcon => {
  if (source.kind === 'product') return { iconSrc: source.src };
  const TablerIcon = source.icon;
  return {
    icon: (
      <TablerIcon
        size={DIAL_ICON_SIZE.MD}
        stroke={DIAL_KIT_ICON_STROKE}
        aria-hidden
      />
    ),
  };
};

/**
 * The icon of a configured row: its key, else its image URL, else the
 * group's default (the apps glyph, or a link glyph for a resource).
 * `chatIconUrl` is the resolved theme's favicon, used for `dial-chat`.
 */
export const getAccountMenuRowIcon = (
  { iconKey, iconUrl }: Pick<AccountMenuLink, 'iconKey' | 'iconUrl'>,
  isApplication: boolean,
  chatIconUrl?: string,
): RowIcon => {
  if (iconKey === 'dial-chat' && chatIconUrl) return { iconSrc: chatIconUrl };
  if (iconKey) return toRowIcon(ICON_SOURCES[iconKey]);
  if (iconUrl) return { iconSrc: iconUrl };
  return toRowIcon(isApplication ? APPLICATION_FALLBACK : RESOURCE_FALLBACK);
};
