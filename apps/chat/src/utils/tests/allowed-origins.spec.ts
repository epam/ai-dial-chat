import { describe, expect, it } from 'vitest';
import { normalizeAllowedOrigins } from '../allowed-origins';

describe('normalizeAllowedOrigins', () => {
  it('keeps exact origins in their serialized form', () => {
    expect(
      normalizeAllowedOrigins([
        'https://IMG.example.com',
        'https://img.example.com:443',
        'http://localhost:4207',
      ]),
    ).toEqual([
      'https://img.example.com',
      'https://img.example.com',
      'http://localhost:4207',
    ]);
  });

  it('keeps a leading wildcard label as a pattern', () => {
    expect(normalizeAllowedOrigins(['https://*.CDN.example.com:8443'])).toEqual(
      ['https://*.cdn.example.com:8443'],
    );
  });

  it('drops entries that do not parse', () => {
    expect(
      normalizeAllowedOrigins(['not an origin', 'https://ok.example.com']),
    ).toEqual(['https://ok.example.com']);
  });
});
