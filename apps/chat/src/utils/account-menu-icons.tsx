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
 * Chat's own artwork, served from `public/account-menu/`; it keeps its brand
 * colours in every theme. `dial-chat` prefers the theme favicon and falls back
 * to the bundled file. Other products name an image URL or a themes-service
 * file in `icon` instead of a bundled key.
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
  'dial-chat': product('/account-menu/chat-favicon.png'),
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
