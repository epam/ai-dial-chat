import { describe, expect, it } from 'vitest';
import { formatProjectChatLastUsed } from '../project-chat-last-used';

const NOW = new Date(2026, 11, 15, 12, 0).getTime();

describe('formatProjectChatLastUsed', () => {
  it.each([
    [NOW, 'Now'],
    [NOW - 30_000, 'Now'],
    [NOW - 60_000, '1 minute ago'],
    [NOW - 59 * 60_000, '59 minutes ago'],
    [NOW - 60 * 60_000, '1 hour ago'],
    [NOW - 3 * 60 * 60_000, '3 hours ago'],
    [new Date(2026, 11, 14, 23, 59).getTime(), 'Yesterday'],
    [new Date(2026, 11, 13, 18).getTime(), 'Dec 13, 2026'],
    [new Date(2025, 11, 13, 18).getTime(), 'Dec 13, 2025'],
    [NOW + 60_000, 'Now'],
  ])('formats %s as %s', (timestamp, expected) => {
    expect(formatProjectChatLastUsed(timestamp, 'en', NOW)).toBe(expected);
  });

  it.each([undefined, NaN, Infinity, 8.65e15])(
    'omits a missing or invalid timestamp (%s)',
    (timestamp) => {
      expect(formatProjectChatLastUsed(timestamp, 'en', NOW)).toBeUndefined();
    },
  );

  it.each([
    ['es', NOW, 'Ahora'],
    ['es', NOW - 2 * 60_000, 'Hace 2 minutos'],
    ['es', new Date(2026, 11, 14, 23, 59).getTime(), 'Ayer'],
    ['tr', NOW, 'Şimdi'],
    ['ru', new Date(2026, 11, 14, 23, 59).getTime(), 'Вчера'],
    ['ar', new Date(2026, 11, 14, 23, 59).getTime(), 'أمس'],
  ])(
    'capitalizes the label in %s as %s → %s',
    (locale, timestamp, expected) => {
      expect(formatProjectChatLastUsed(timestamp, locale, NOW)).toBe(expected);
    },
  );

  it('uses calendar yesterday even immediately after midnight', () => {
    const now = new Date(2026, 11, 15, 0, 5).getTime();
    const timestamp = new Date(2026, 11, 14, 23, 55).getTime();

    expect(formatProjectChatLastUsed(timestamp, 'en', now)).toBe('Yesterday');
  });
});
