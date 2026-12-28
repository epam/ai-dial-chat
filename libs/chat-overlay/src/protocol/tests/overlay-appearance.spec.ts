import { describe, expect, it } from 'vitest';
import {
  OVERLAY_APPEARANCE_LIMITS,
  validateOverlayAppearance,
} from '../overlay-appearance';
import { OverlayPayloadIssueReason } from '../overlay-protocol';

const manyTokens = (count: number, value = '#ffffff'): Record<string, string> =>
  Object.fromEntries(
    Array.from({ length: count }, (_, index) => [`bg-token-${index}`, value]),
  );

const manyPacks = (count: number): Record<string, unknown> =>
  Object.fromEntries(
    Array.from({ length: count }, (_, index) => [
      `event-${index}`,
      { packId: 'acme-pack', version: '1.0.0' },
    ]),
  );

describe('OVERLAY_APPEARANCE_LIMITS', () => {
  it('publishes the agreed limits', () => {
    expect(OVERLAY_APPEARANCE_LIMITS).toEqual({
      maxTokens: 256,
      maxTokenNameLength: 64,
      maxTokenValueLength: 128,
      maxPackRefs: 16,
      maxSerializedBytes: 32768,
      maxIssues: 32,
    });
    expect(Object.isFrozen(OVERLAY_APPEARANCE_LIMITS)).toBe(true);
  });
});

describe('validateOverlayAppearance', () => {
  it.each([
    ['null', null],
    ['an empty object', {}],
    ['empty sections', { tokens: {}, celebrationPacks: {} }],
    ['an omitted section written as undefined', { tokens: undefined }],
    [
      'tokens of all three families and a pack reference',
      {
        tokens: {
          'bg-layer-base': '#f7f9fc',
          'text-accent': 'oklch(55% 0.2 260)',
          'stroke-accent': 'rgb(39 100 217)',
        },
        celebrationPacks: {
          'new-year': { packId: 'acme-new-year', version: '1.0.0' },
        },
      },
    ],
    ['the most tokens allowed', { tokens: manyTokens(256) }],
    ['the most pack references allowed', { celebrationPacks: manyPacks(16) }],
    ['an object without a prototype', Object.create(null)],
  ])('accepts %s', (_label, value) => {
    expect(validateOverlayAppearance(value)).toEqual([]);
  });

  it.each([
    ['an array', [], 'appearance'],
    ['a string', 'dark', 'appearance'],
    ['a class instance', new Date(0), 'appearance'],
    ['a non-object tokens section', { tokens: ['#fff'] }, 'appearance.tokens'],
    [
      'a non-object pack section',
      { celebrationPacks: 'new-year' },
      'appearance.celebrationPacks',
    ],
  ])('reports %s as not an object', (_label, value, path) => {
    expect(validateOverlayAppearance(value)).toEqual([
      { path, reason: OverlayPayloadIssueReason.NotAnObject },
    ]);
  });

  it('refuses token names outside the colour families', () => {
    expect(
      validateOverlayAppearance({
        tokens: {
          'shadow-md': '#000000',
          'theme-font': 'red',
          'BG-Layer': '#fff',
        },
      }),
    ).toEqual([
      {
        path: 'appearance.tokens.shadow-md',
        reason: OverlayPayloadIssueReason.TokenNotAllowed,
      },
      {
        path: 'appearance.tokens.theme-font',
        reason: OverlayPayloadIssueReason.TokenNotAllowed,
      },
      {
        path: 'appearance.tokens.BG-Layer',
        reason: OverlayPayloadIssueReason.TokenNotAllowed,
      },
    ]);
  });

  it.each([
    ['a bare family prefix', 'bg-'],
    ['a trailing hyphen', 'bg-layer-'],
    ['a double hyphen', 'text--primary'],
    ['a name over 64 characters', `bg-${'a'.repeat(62)}`],
  ])('refuses %s as a token name', (_label, name) => {
    expect(validateOverlayAppearance({ tokens: { [name]: '#fff' } })).toEqual([
      expect.objectContaining({
        reason: OverlayPayloadIssueReason.TokenNotAllowed,
      }),
    ]);
  });

  it('accepts a 64-character token name', () => {
    expect(
      validateOverlayAppearance({
        tokens: { [`bg-${'a'.repeat(61)}`]: '#fff' },
      }),
    ).toEqual([]);
  });

  it('refuses unknown keys, including URL-shaped ones', () => {
    expect(
      validateOverlayAppearance({
        tokens: {},
        logoUrl: 'https://cdn.example.com/logo.svg',
      }),
    ).toEqual([
      {
        path: 'appearance.logoUrl',
        reason: OverlayPayloadIssueReason.UnknownField,
      },
    ]);
  });

  it.each([
    ['a number', 7],
    ['an empty string', ''],
    ['a 129-character string', 'a'.repeat(129)],
    ['null', null],
  ])('refuses %s as a token value', (_label, value) => {
    expect(
      validateOverlayAppearance({ tokens: { 'bg-layer-base': value } }),
    ).toEqual([
      {
        path: 'appearance.tokens.bg-layer-base',
        reason: OverlayPayloadIssueReason.InvalidColor,
      },
    ]);
  });

  it('leaves colour validity to the embedded app', () => {
    expect(
      validateOverlayAppearance({ tokens: { 'bg-layer-base': 'notacolor' } }),
    ).toEqual([]);
  });

  it.each([
    ['an uppercase pack id', { packId: 'Acme', version: '1.0.0' }],
    ['a two-part version', { packId: 'acme-new-year', version: '1.0' }],
    [
      'a pre-release version',
      { packId: 'acme-new-year', version: '1.0.0-rc.1' },
    ],
    ['a leading-zero version', { packId: 'acme-new-year', version: '01.0.0' }],
    ['a missing version', { packId: 'acme-new-year' }],
    [
      'an extra key',
      { packId: 'acme-new-year', version: '1.0.0', url: 'https://x.example' },
    ],
    ['a string reference', 'acme-new-year@1.0.0'],
  ])('refuses %s as a pack reference', (_label, ref) => {
    expect(
      validateOverlayAppearance({ celebrationPacks: { 'new-year': ref } }),
    ).toEqual([
      {
        path: 'appearance.celebrationPacks.new-year',
        reason: OverlayPayloadIssueReason.InvalidPackRef,
      },
    ]);
  });

  it('refuses an event id outside the pack-id grammar', () => {
    expect(
      validateOverlayAppearance({
        celebrationPacks: {
          New_Year: { packId: 'acme-new-year', version: '1.0.0' },
        },
      }),
    ).toEqual([
      {
        path: 'appearance.celebrationPacks.New_Year',
        reason: OverlayPayloadIssueReason.InvalidPackRef,
      },
    ]);
  });

  it.each([
    ['tokens', { tokens: manyTokens(257) }, 'appearance.tokens'],
    [
      'pack references',
      { celebrationPacks: manyPacks(17) },
      'appearance.celebrationPacks',
    ],
  ])(
    'reports too many %s once without per-entry checks',
    (_label, value, path) => {
      expect(validateOverlayAppearance(value)).toEqual([
        { path, reason: OverlayPayloadIssueReason.TooManyEntries },
      ]);
    },
  );

  it('reports only TOO_LARGE for an appearance over 32 KiB', () => {
    const value = {
      tokens: manyTokens(256, 'x'.repeat(128)),
      extra: 'ignored',
    };

    expect(validateOverlayAppearance(value)).toEqual([
      { path: 'appearance', reason: OverlayPayloadIssueReason.TooLarge },
    ]);
  });

  it('reports every issue of a multi-field update in one pass', () => {
    expect(
      validateOverlayAppearance({
        tokens: { 'shadow-md': '#000' },
        celebrationPacks: {
          'new-year': { packId: 'acme-new-year', version: 'latest' },
        },
        script: 'alert(1)',
      }),
    ).toEqual([
      {
        path: 'appearance.tokens.shadow-md',
        reason: OverlayPayloadIssueReason.TokenNotAllowed,
      },
      {
        path: 'appearance.celebrationPacks.new-year',
        reason: OverlayPayloadIssueReason.InvalidPackRef,
      },
      {
        path: 'appearance.script',
        reason: OverlayPayloadIssueReason.UnknownField,
      },
    ]);
  });

  it('writes an unsafe key as its index', () => {
    expect(
      validateOverlayAppearance({
        tokens: {
          'bg-layer-base': '#fff',
          'text-primary': '#000',
          'bg-x<img>': '#fff',
        },
      }),
    ).toEqual([
      {
        path: 'appearance.tokens[2]',
        reason: OverlayPayloadIssueReason.TokenNotAllowed,
      },
    ]);
  });

  it('caps the issue list at 32', () => {
    expect(
      validateOverlayAppearance({ tokens: manyTokens(40, '') }),
    ).toHaveLength(OVERLAY_APPEARANCE_LIMITS.maxIssues);
  });

  it('never repeats a refused value in an issue', () => {
    const secret = '</style><script>alert(1)</script>';
    const issues = validateOverlayAppearance({
      tokens: { 'bg-layer-base': `${secret}${'x'.repeat(128)}` },
      celebrationPacks: { 'new-year': { packId: secret, version: secret } },
      [secret]: secret,
    });

    expect(issues).toHaveLength(3);
    expect(JSON.stringify(issues)).not.toContain('script');
  });
});
