import { describe, expect, it } from 'vitest';
import { formatProjectChatLastUsed } from '../project-chat-last-used';

const NOW = new Date(2026, 11, 15, 12, 0).getTime();

describe('formatProjectChatLastUsed', () => {
  it.each([
    [NOW, 'now'],
    [NOW - 30_000, 'now'],
    [NOW - 60_000, '1 minute ago'],
    [NOW - 59 * 60_000, '59 minutes ago'],
    [NOW - 60 * 60_000, '1 hour ago'],
    [NOW - 3 * 60 * 60_000, '3 hours ago'],
    [new Date(2026, 11, 14, 23, 59).getTime(), 'yesterday'],
    [new Date(2026, 11, 13, 18).getTime(), 'Dec 13, 2026'],
    [new Date(2025, 11, 13, 18).getTime(), 'Dec 13, 2025'],
    [NOW + 60_000, 'now'],
  ])('formats %s as %s', (timestamp, expected) => {
    expect(formatProjectChatLastUsed(timestamp, 'en', NOW)).toBe(expected);
  });

  it.each([undefined, NaN, Infinity, 8.65e15])(
    'omits a missing or invalid timestamp (%s)',
    (timestamp) => {
      expect(formatProjectChatLastUsed(timestamp, 'en', NOW)).toBeUndefined();
    },
  );

  it('uses the display locale for relative text', () => {
    expect(formatProjectChatLastUsed(NOW - 2 * 60_000, 'es', NOW)).toBe(
      'hace 2 minutos',
    );
  });

  it('uses calendar yesterday even immediately after midnight', () => {
    const now = new Date(2026, 11, 15, 0, 5).getTime();
    const timestamp = new Date(2026, 11, 14, 23, 55).getTime();

    expect(formatProjectChatLastUsed(timestamp, 'en', now)).toBe('yesterday');
  });
});
