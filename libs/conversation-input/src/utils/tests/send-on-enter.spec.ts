import { afterEach, describe, expect, it, vi } from 'vitest';
import { SendOnEnter } from '../../models/Input';
import { getSendModifierLabel, parseSendOnEnter } from '../send-on-enter';

describe('parseSendOnEnter', () => {
  it('keeps the meta-enter value', () => {
    expect(parseSendOnEnter(SendOnEnter.MetaEnter)).toBe(SendOnEnter.MetaEnter);
  });

  it.each([
    ['enter', SendOnEnter.Enter],
    ['undefined', undefined],
    ['null', null],
    ['an unknown string', 'foo'],
    ['a number', 42],
  ])('falls back to Enter for %s', (_name, value) => {
    expect(parseSendOnEnter(value)).toBe(SendOnEnter.Enter);
  });
});

describe('getSendModifierLabel', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the command glyph on macOS and Ctrl elsewhere', () => {
    expect(getSendModifierLabel('MacIntel')).toBe('⌘');
    expect(getSendModifierLabel('Win32')).toBe('Ctrl');
    expect(getSendModifierLabel('Linux x86_64')).toBe('Ctrl');
  });

  it('reads the current platform by default', () => {
    vi.stubGlobal('navigator', { platform: 'MacIntel', userAgent: '' });

    expect(getSendModifierLabel()).toBe('⌘');
  });

  it('falls back to the user agent when the platform is empty', () => {
    vi.stubGlobal('navigator', {
      platform: '',
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)',
    });

    expect(getSendModifierLabel()).toBe('⌘');
  });

  it('returns Ctrl when navigator is undefined', () => {
    vi.stubGlobal('navigator', undefined);

    expect(getSendModifierLabel()).toBe('Ctrl');
  });
});
