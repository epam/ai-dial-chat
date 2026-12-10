import { describe, expect, it } from 'vitest';
import palettes from './fixtures/themes-palettes.json';

/*
 * Checks the text/background token pairs the UI renders against the WCAG 2.1
 * AAA target (7:1 for normal text) in the published light and dark palettes.
 * Chat never rejects a theme for contrast at runtime; a pair below the target
 * is recorded below with its measured ratio and reported to the Themes
 * repository, which owns the colours.
 */

const AAA_NORMAL_TEXT_RATIO = 7;

const TEXT_TOKENS = ['text-primary', 'text-secondary', 'text-tertiary'];
const SURFACE_TOKENS = ['bg-layer-base', 'bg-layer-raised', 'bg-layer-sunken'];
const STATUS_TOKENS = [
  'text-accent',
  'text-error',
  'text-success',
  'text-warning',
  'text-info',
];

/** The text pairs on primary surfaces, all normal-size text. */
const THEME_TEXT_PAIRS: readonly [string, string][] = [
  ...TEXT_TOKENS.flatMap((text) =>
    SURFACE_TOKENS.map((surface): [string, string] => [text, surface]),
  ),
  ...STATUS_TOKENS.map((text): [string, string] => [text, 'bg-layer-base']),
];

const MUTED_REASON =
  'Muted or status text in the published palette; reported to the Themes repository';

/*
 * Measured on 2026-12-10. A changed ratio fails the test, so a palette update
 * either fixes the pair (remove the row) or is re-measured on purpose.
 */
const KNOWN_EXCEPTIONS: Readonly<Record<string, number>> = {
  'dark:text-secondary/bg-layer-sunken': 6.83,
  'dark:text-tertiary/bg-layer-base': 5.51,
  'dark:text-tertiary/bg-layer-raised': 4.86,
  'dark:text-tertiary/bg-layer-sunken': 4.33,
  'dark:text-accent/bg-layer-base': 5.79,
  'dark:text-error/bg-layer-base': 6.06,
  'dark:text-info/bg-layer-base': 5.79,
  'light:text-secondary/bg-layer-base': 5.58,
  'light:text-secondary/bg-layer-raised': 5.83,
  'light:text-secondary/bg-layer-sunken': 5.29,
  'light:text-tertiary/bg-layer-base': 3.09,
  'light:text-tertiary/bg-layer-raised': 3.23,
  'light:text-tertiary/bg-layer-sunken': 2.93,
  'light:text-accent/bg-layer-base': 6.24,
  'light:text-error/bg-layer-base': 6.03,
  'light:text-success/bg-layer-base': 5.35,
  'light:text-warning/bg-layer-base': 5.31,
  'light:text-info/bg-layer-base': 6.24,
};

const channel = (value: number): number => {
  const srgb = value / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((start) =>
    parseInt(hex.slice(start, start + 2), 16),
  );
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};

/** WCAG 2.x contrast ratio of two opaque `#RRGGBB` colours. */
const getContrastRatio = (foreground: string, background: string): number => {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort(
    (a, b) => b - a,
  );
  return (lighter + 0.05) / (darker + 0.05);
};

const rows = (['light', 'dark'] as const).flatMap((theme) =>
  THEME_TEXT_PAIRS.map(([text, surface]) => ({
    theme,
    text,
    surface,
    key: `${theme}:${text}/${surface}`,
  })),
);

describe('published theme palettes', () => {
  it('computes the WCAG ratio of black on white as 21', () => {
    expect(getContrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  });

  it.each(rows)(
    '$key meets AAA or is a recorded exception',
    ({ theme, text, surface, key }) => {
      const palette: Record<string, string> = palettes[theme];
      const ratio = getContrastRatio(palette[text], palette[surface]);
      const recorded = KNOWN_EXCEPTIONS[key];

      if (recorded === undefined) {
        expect(ratio).toBeGreaterThanOrEqual(AAA_NORMAL_TEXT_RATIO);
      } else {
        expect(ratio, MUTED_REASON).toBeLessThan(AAA_NORMAL_TEXT_RATIO);
        expect(ratio).toBeCloseTo(recorded, 2);
      }
    },
  );

  it('records no exception for a pair it does not check', () => {
    const checked = new Set(rows.map(({ key }) => key));
    expect(
      Object.keys(KNOWN_EXCEPTIONS).filter((key) => !checked.has(key)),
    ).toEqual([]);
  });
});
