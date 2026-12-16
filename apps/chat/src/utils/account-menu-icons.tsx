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

/*
 * `dial-chat` is drawn from the resolved theme's favicon (see
 * `getAccountMenuRowIcon`); this glyph is used while the theme has none. Other
 * products name an image URL or a themes-service file in `icon`.
 */
const ICON_SOURCES: Record<AccountMenuIconKey, Icon> = {
  apps: IconApps,
  book: IconBook,
  bug: IconBug,
  code: IconCode,
  'external-link': IconExternalLink,
  key: IconKey,
  'layout-grid': IconLayoutGrid,
  'message-chatbot': IconMessageChatbot,
  'player-play': IconPlayerPlay,
  'plug-connected': IconPlugConnected,
  'shield-lock': IconShieldLock,
  'dial-chat': IconMessageChatbot,
};

const APPLICATION_FALLBACK: Icon = IconApps;
const RESOURCE_FALLBACK: Icon = IconLink;

type RowIcon = Pick<UserMenuItem, 'icon' | 'iconSrc'>;

/*
 * The kit row draws a 20px slot: a Tabler icon is passed as a node in the
 * row's secondary text colour; an image is passed as `iconSrc` instead.
 */
const toRowIcon = (TablerIcon: Icon): RowIcon => ({
  icon: (
    <TablerIcon
      size={DIAL_ICON_SIZE.MD}
      stroke={DIAL_KIT_ICON_STROKE}
      aria-hidden
    />
  ),
});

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
