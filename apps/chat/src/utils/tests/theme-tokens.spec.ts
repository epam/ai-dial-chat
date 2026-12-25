import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  composeThemePalette,
  resetThemeTokenWarnings,
  validateThemeColors,
} from '../theme-tokens';

describe('validateThemeColors', () => {
  let warn: ReturnType<typeof vi.spyOn>;
  const supports = vi.fn((_property: string, value: string) =>
    /^(#[0-9a-f]{3,8}|rgba?\(.+\)|transparent)$/i.test(value),
  );

  beforeEach(() => {
    resetThemeTokenWarnings();
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('CSS', { supports });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps tokens the browser accepts as colours', () => {
    expect(
      validateThemeColors(
        { 'bg-layer-0': '#0C101D', 'text-primary': 'rgba(1, 2, 3, 0.5)' },
        'acme-night',
      ),
    ).toEqual({
      'bg-layer-0': '#0C101D',
      'text-primary': 'rgba(1, 2, 3, 0.5)',
    });
    expect(supports).toHaveBeenCalledWith('color', '#0C101D');
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ['a value the browser rejects', 'text-primary', 'not-a-colour'],
    ['a url() value', 'bg-layer-0', 'url(https://x.example/a.png)'],
    ['a non-string value', 'bg-layer-0', 12],
    ['a name with the -- prefix', '--bg-layer-0', '#000'],
    ['an uppercase name', 'Bg-Layer', '#000'],
  ])('drops %s and warns without the value', (_case, token, value) => {
    expect(validateThemeColors({ [token]: value }, 'acme-night')).toEqual({});
    expect(warn).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledWith(
      `Skipped invalid theme token "${token}" of "acme-night"`,
    );
  });

  /*
   * An engine treats any value with `var()` as valid at parse time, so the
   * allowlist and the function blocklist must hold whatever it answers.
   */
  it.each([
    ['a var() reference', 'var(--text-primary)'],
    ['a var() with a fallback', 'var(--x, #000)'],
    ['an env() value', 'env(safe-area-inset-top)'],
    ['an attr() value', 'attr(data-colour)'],
    ['an escaped url()', '\\75 rl(https://x.example/a.png)'],
    ['a quoted value', 'image-set("a.png" 1x)'],
  ])('drops %s even when the engine accepts it', (_case, value) => {
    vi.stubGlobal('CSS', { supports: () => true });

    expect(validateThemeColors({ 'bg-layer-0': value }, 'acme-night')).toEqual(
      {},
    );
    expect(warn).toHaveBeenCalledOnce();
  });

  it('warns once per theme and token across calls', () => {
    validateThemeColors({ 'text-primary': 'nope' }, 'acme-night');
    validateThemeColors({ 'text-primary': 'nope' }, 'acme-night');

    expect(warn).toHaveBeenCalledOnce();
  });

  it('falls back to the character allowlist when CSS.supports is missing', () => {
    vi.stubGlobal('CSS', undefined);

    expect(
      validateThemeColors(
        { 'bg-layer-0': 'color-mix(in oklch, #2D6CDF 80%, white)', bad: 'a;b' },
        'acme-night',
      ),
    ).toEqual({ 'bg-layer-0': 'color-mix(in oklch, #2D6CDF 80%, white)' });
  });
});

describe('composeThemePalette', () => {
  beforeEach(() => {
    resetThemeTokenWarnings();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('CSS', { supports: () => true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('lays the theme over its base', () => {
    expect(
      composeThemePalette(
        {
          id: 'dark',
          colors: { 'bg-layer-0': '#090D13', 'text-primary': '#F3F4F6' },
        },
        {
          id: 'acme-night',
          colors: { 'bg-layer-0': '#0C101D', 'bg-accent': '#2D6CDF' },
        },
      ),
    ).toEqual({
      'bg-layer-0': '#0C101D',
      'text-primary': '#F3F4F6',
      'bg-accent': '#2D6CDF',
    });
  });

  it('keeps the base value when the theme value is invalid', () => {
    vi.stubGlobal('CSS', { supports: (_p: string, v: string) => v !== 'nope' });

    expect(
      composeThemePalette(
        { id: 'dark', colors: { 'text-primary': '#F3F4F6' } },
        { id: 'acme-night', colors: { 'text-primary': 'nope' } },
      ),
    ).toEqual({ 'text-primary': '#F3F4F6' });
  });

  it('uses only the theme colours when there is no base', () => {
    expect(
      composeThemePalette(undefined, {
        id: 'acme-night',
        colors: { 'bg-layer-0': '#0C101D' },
      }),
    ).toEqual({ 'bg-layer-0': '#0C101D' });
  });

  it('returns undefined without a theme', () => {
    expect(
      composeThemePalette({ id: 'dark', colors: {} }, undefined),
    ).toBeUndefined();
  });
});
