import { describe, expect, it } from 'vitest';
import {
  ToolsetAuthType,
  ToolsetTransport,
  type ToolsetBodyDto,
} from '../../dto/toolset-body.dto';
import {
  getStoredForwardAuthToken,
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
