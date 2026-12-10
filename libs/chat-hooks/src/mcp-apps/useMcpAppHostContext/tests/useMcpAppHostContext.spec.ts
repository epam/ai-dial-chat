import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ColorScheme } from '../../../shared/theme-colors';
import { useMcpAppHostContext } from '../useMcpAppHostContext';

const root = document.documentElement;

describe('useMcpAppHostContext style extensions', () => {
  afterEach(() => {
    root.style.removeProperty('--mcp-ext-button-radius');
    root.style.removeProperty('--mcp-ext-button-primary-gradient-start');
    root.style.removeProperty('--mcp-ext-button-primary-text');
  });

  it('sends set --mcp-ext-* variables under their wire names', () => {
    root.style.setProperty('--mcp-ext-button-radius', '9999px');
    root.style.setProperty(
      '--mcp-ext-button-primary-gradient-start',
      '#1d4ed8',
    );
    root.style.setProperty('--mcp-ext-button-primary-text', '#fcfcfc');

    const { result } = renderHook(() =>
      useMcpAppHostContext('inline', { theme: 'light', locale: 'en' }),
    );

    expect(result.current['styleExtensions']).toEqual({
      variables: {
        '--button-radius': '9999px',
        '--button-primary-gradient-start': '#1d4ed8',
        '--button-primary-text': '#fcfcfc',
      },
    });
  });

  it('omits variables that are not set', () => {
    const { result } = renderHook(() =>
      useMcpAppHostContext('inline', { theme: 'light', locale: 'en' }),
    );

    expect(result.current['styleExtensions']).toEqual({ variables: {} });
  });
});

describe('useMcpAppHostContext theme', () => {
  it.each([
    [
      'a custom dark theme with its resolved scheme',
      { theme: 'acme-night', colorScheme: ColorScheme.Dark },
      'dark',
    ],
    [
      'a custom light theme with its resolved scheme',
      { theme: 'acme-day', colorScheme: ColorScheme.Light },
      'light',
    ],
    [
      'an admin override over the resolved scheme',
      {
        theme: 'acme-night',
        colorScheme: ColorScheme.Dark,
        mcpAppTheme: 'light',
      },
      'light',
    ],
    ['the dark ID without a scheme', { theme: 'dark' }, 'dark'],
    ['a custom ID without a scheme', { theme: 'acme-night' }, 'light'],
    [
      'an override that is not light or dark',
      {
        theme: 'acme-night',
        colorScheme: ColorScheme.Dark,
        mcpAppTheme: 'dim',
      },
      'dark',
    ],
  ])('sends only light or dark for %s', (_case, params, expected) => {
    const { result } = renderHook(() =>
      useMcpAppHostContext('inline', { ...params, locale: 'en' }),
    );

    expect(result.current.theme).toBe(expected);
  });
});
