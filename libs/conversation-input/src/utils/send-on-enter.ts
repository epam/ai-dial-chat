import { SendOnEnter } from '../models/Input';

const MAC_PLATFORM_PATTERN = /mac/i;

/** Returns `SendOnEnter.MetaEnter` only for that exact stored value, and `SendOnEnter.Enter` for anything else. */
export const parseSendOnEnter = (value: unknown): SendOnEnter =>
  value === SendOnEnter.MetaEnter ? SendOnEnter.MetaEnter : SendOnEnter.Enter;

const readPlatform = (): string =>
  typeof navigator === 'undefined'
    ? ''
    : navigator.platform || navigator.userAgent;

/** Returns the send-shortcut modifier glyph for a platform: `'⌘'` on macOS, `'Ctrl'` elsewhere. Defaults to the current browser's platform. */
export const getSendModifierLabel = (
  platform: string = readPlatform(),
): string => (MAC_PLATFORM_PATTERN.test(platform) ? '⌘' : 'Ctrl');
