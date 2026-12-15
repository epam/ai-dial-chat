import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import {
  CONSENT_APP_ID_MAX_LENGTH,
  GetResourceConsentParamsDto,
  GrantResourceConsentDto,
} from '../dto/resource-consent.dto';

const validateDto = async <T extends object>(
  cls: new () => T,
  plain: Record<string, unknown>,
) =>
  validate(plainToInstance(cls, plain), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

describe('GetResourceConsentParamsDto', () => {
  it.each([
    'applications/public/pg/test/roman/scheduling-assistant__1.0.0',
    'applications/bucket/My%20App__1.0',
    'applications/bucket/C# Expert__1.0',
    'my-config-app',
  ])('accepts the application id %s', async (appId) => {
    expect(await validateDto(GetResourceConsentParamsDto, { appId })).toEqual(
      [],
    );
  });

  it.each([
    'applications/public/../secret',
    'applications/public/%2e%2e/secret',
    'applications/public/..%2Fsecret',
    '/applications/public/app',
    'applications//app',
    'applications/public/{app}',
    '',
  ])('rejects the application id "%s"', async (appId) => {
    const errors = await validateDto(GetResourceConsentParamsDto, { appId });
    expect(errors.some((error) => error.property === 'appId')).toBe(true);
  });

  it('rejects an application id over the length limit', async () => {
    const appId = `applications/bucket/${'a'.repeat(CONSENT_APP_ID_MAX_LENGTH)}`;
    const errors = await validateDto(GetResourceConsentParamsDto, { appId });
    expect(errors.some((error) => error.property === 'appId')).toBe(true);
  });
});

describe('GrantResourceConsentDto', () => {
  it.each([[['read']], [['write']], [['read', 'write']]])(
    'accepts the access list %j',
    async (access) => {
      expect(await validateDto(GrantResourceConsentDto, { access })).toEqual(
        [],
      );
    },
  );

  it.each([
    ['an empty list', []],
    ['an unknown right', ['admin']],
    ['an upper-case right', ['READ']],
    ['a repeated right', ['read', 'read']],
    ['a string instead of a list', 'read'],
  ])('rejects %s', async (_label, access) => {
    const errors = await validateDto(GrantResourceConsentDto, { access });
    expect(errors.some((error) => error.property === 'access')).toBe(true);
  });

  it('rejects a body without access', async () => {
    const errors = await validateDto(GrantResourceConsentDto, {});
    expect(errors.some((error) => error.property === 'access')).toBe(true);
  });

  it('rejects an extra field such as the deployment consent', async () => {
    const errors = await validateDto(GrantResourceConsentDto, {
      access: ['read'],
      consent: {},
    });
    expect(errors.some((error) => error.property === 'consent')).toBe(true);
  });
});
