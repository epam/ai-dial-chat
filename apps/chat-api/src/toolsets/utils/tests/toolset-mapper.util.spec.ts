import { describe, expect, it } from 'vitest';
import {
  ToolsetAuthType,
  ToolsetTransport,
  type ToolsetBodyDto,
} from '../../dto/toolset-body.dto';
import {
  getStoredForwardAuthToken,
  mapDialToolsetToDto,
  toDialToolsetBody,
  type RawDialToolset,
} from '../toolset-mapper.util';

const body: ToolsetBodyDto = {
  name: 'My toolset',
  endpoint: 'https://my-toolset.example.com/mcp',
  transport: ToolsetTransport.Http,
  authSettings: { authenticationType: ToolsetAuthType.None },
};

describe('toDialToolsetBody', () => {
  it.each([true, false])(
    'carries the stored forward_auth_token %s back to DIAL Core',
    (stored) => {
      const dialBody = toDialToolsetBody(body, '1.0.0', undefined, stored);

      expect(dialBody.forward_auth_token).toBe(stored);
    },
  );

  it('leaves forward_auth_token out when none is known', () => {
    const dialBody = toDialToolsetBody(body, '1.0.0', {
      authentication_type: 'NONE',
    });

    expect(dialBody).not.toHaveProperty('forward_auth_token');
    expect(dialBody).not.toHaveProperty('forwardAuthToken');
  });

  it('never sends analytics_secured, which DIAL Core keeps when a write omits it', () => {
    const dialBody = toDialToolsetBody(body, '1.0.0', undefined, true);

    expect(dialBody).not.toHaveProperty('analytics_secured');
    expect(dialBody).not.toHaveProperty('analyticsSecured');
  });
});

describe('getStoredForwardAuthToken', () => {
  const stored = (overrides: Record<string, unknown>) =>
    ({ id: 'toolsets/b/my__1.0.0', ...overrides }) as RawDialToolset;

  it('reads the snake_case and camelCase spellings and ignores a non-boolean', () => {
    expect(
      getStoredForwardAuthToken(stored({ forward_auth_token: true })),
    ).toBe(true);
    expect(getStoredForwardAuthToken(stored({ forwardAuthToken: false }))).toBe(
      false,
    );
    expect(getStoredForwardAuthToken(stored({}))).toBeUndefined();
    expect(getStoredForwardAuthToken(undefined)).toBeUndefined();
    expect(
      getStoredForwardAuthToken(stored({ forward_auth_token: 'yes' })),
    ).toBeUndefined();
  });
});

describe('mapDialToolsetToDto isHidden', () => {
  const hiddenTags = new Set(['internal']);
  const raw = (keywords?: unknown): RawDialToolset =>
    ({
      id: 'toolsets/b/t',
      toolset: 'toolsets/b/t',
      description_keywords: keywords,
    }) as RawDialToolset;

  it('is true when a description keyword is a hidden tag', () => {
    expect(
      mapDialToolsetToDto(raw(['x', 'internal']), hiddenTags).isHidden,
    ).toBe(true);
  });

  it('reads the camelCase descriptionKeywords spelling too', () => {
    expect(
      mapDialToolsetToDto(
        { ...raw(), descriptionKeywords: ['internal'] } as RawDialToolset,
        hiddenTags,
      ).isHidden,
    ).toBe(true);
  });

  it('is false without a matching tag, without keywords, or with no hidden tags configured', () => {
    expect(mapDialToolsetToDto(raw(['Internal']), hiddenTags).isHidden).toBe(
      false,
    );
    expect(mapDialToolsetToDto(raw(), hiddenTags).isHidden).toBe(false);
    expect(mapDialToolsetToDto(raw(['internal']), new Set()).isHidden).toBe(
      false,
    );
  });
});
