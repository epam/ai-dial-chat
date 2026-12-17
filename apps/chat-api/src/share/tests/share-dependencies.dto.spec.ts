import { UnprocessableEntityException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { AcceptInvitationQueryDto } from '../dto/accept-invitation-query.dto';
import {
  ShareDependenciesDto,
  ShareNotSharedDependencyDto,
  ShareNotSharedReason,
} from '../dto/share-dependencies.dto';
import { createShareDependencyException } from '../dto/share-dependency-error.dto';
import { ShareDependencyErrorCode } from '../types/share-dependency-error-code.enum';

const dependency = {
  id: 'toolsets/bucket-1/Search__1.0.0',
  name: 'Search',
  version: '1.0.0',
  type: 'toolset',
  location: '',
};

const validateDependencies = (body: Record<string, unknown>) =>
  validate(
    plainToInstance(ShareDependenciesDto, {
      isComplete: true,
      shared: [dependency],
      notShared: [{ dependency, reason: ShareNotSharedReason.NotOwned }],
      ...body,
    }),
    { whitelist: true, forbidNonWhitelisted: true },
  );

describe('ShareDependenciesDto', () => {
  it('accepts both lists with a dependency each', async () => {
    expect(await validateDependencies({})).toHaveLength(0);
  });

  it.each([true, false])(
    'accepts hasUnexpandedApplications %s',
    async (hasUnexpandedApplications) => {
      expect(
        await validateDependencies({ hasUnexpandedApplications }),
      ).toHaveLength(0);
    },
  );

  it('accepts a body without hasUnexpandedApplications, as an older backend sends it', async () => {
    expect(await validateDependencies({})).toHaveLength(0);
  });

  it('accepts empty lists', async () => {
    expect(
      await validateDependencies({ shared: [], notShared: [] }),
    ).toHaveLength(0);
  });

  it.each([
    ['isComplete is not a boolean', { isComplete: 'yes' }],
    ['shared is not an array', { shared: dependency }],
    [
      'a shared entry has an unknown type',
      { shared: [{ ...dependency, type: 'model' }] },
    ],
    ['notShared is not an array', { notShared: 'none' }],
    [
      'hasUnexpandedApplications is not a boolean',
      { hasUnexpandedApplications: 'yes' },
    ],
    [
      'a notShared entry has an unknown reason',
      { notShared: [{ dependency, reason: 'missing' }] },
    ],
    [
      'a notShared entry has no dependency',
      { notShared: [{ reason: 'notOwned' }] },
    ],
  ])('rejects the body when %s', async (_name, body) => {
    expect((await validateDependencies(body)).length).toBeGreaterThan(0);
  });
});

describe('ShareNotSharedDependencyDto', () => {
  it('has the reasons notOwned and unavailable', async () => {
    expect(Object.values(ShareNotSharedReason)).toEqual([
      'notOwned',
      'unavailable',
    ]);
    for (const reason of ['notOwned', 'unavailable']) {
      const entry = plainToInstance(ShareNotSharedDependencyDto, {
        dependency,
        reason,
      });
      expect(await validate(entry)).toHaveLength(0);
    }
  });
});

describe('createShareDependencyException', () => {
  it.each([
    [ShareDependencyErrorCode.NotFound, 'shareDependencyNotFound'],
    [ShareDependencyErrorCode.Rejected, 'shareDependencyRejected'],
    [
      ShareDependencyErrorCode.ApplicationFileRejected,
      'shareApplicationFileRejected',
    ],
  ])('builds the 422 body for %s', (code, value) => {
    const exception = createShareDependencyException(
      code,
      'applications/bucket-1/Helper__1.0.0',
    );

    expect(exception).toBeInstanceOf(UnprocessableEntityException);
    expect(exception.getStatus()).toBe(422);
    expect(exception.getResponse()).toEqual({
      statusCode: 422,
      error: 'Unprocessable Entity',
      code: value,
      message: expect.any(String),
      resourceUrl: 'applications/bucket-1/Helper__1.0.0',
    });
  });
});

const validateQuery = (query: Record<string, unknown>) =>
  validate(plainToInstance(AcceptInvitationQueryDto, query), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

describe('AcceptInvitationQueryDto', () => {
  it('accepts a query without itemId', async () => {
    expect(await validateQuery({})).toHaveLength(0);
  });

  it.each([
    'applications/bucket-1/Helper__1.0.0',
    'applications/bucket-1/My%20App__1.0.0',
    'conversations/bucket-1/Team%2FApp%20One__0.0.1__hello',
    'prompts/bucket-1/My folder/My prompt, v2',
  ])('accepts the itemId %s', async (itemId) => {
    expect(await validateQuery({ itemId })).toHaveLength(0);
  });

  it.each([
    '',
    '/applications/bucket-1/app',
    'applications/bucket-1/../other/app',
    'applications/bucket-1/%2e%2e/other/app',
    'applications/bucket-1/a{b',
    'applications/bucket-1/a?b',
    'applications/bucket-1/a#b',
    'applications/bucket-1/a%zzb',
    'not a resource id at all',
  ])(
    'lets the malformed hint %j through, because it is only compared and never used',
    async (itemId) => {
      expect(await validateQuery({ itemId })).toHaveLength(0);
    },
  );

  it('rejects a hint that is not a string', async () => {
    expect(await validateQuery({ itemId: ['a', 'b'] })).toHaveLength(1);
    expect(await validateQuery({ itemId: 42 })).toHaveLength(1);
  });

  it('accepts a hint of any length, because the service ignores one it cannot have written', async () => {
    const prefix = 'applications/bucket-1/';

    expect(
      await validateQuery({ itemId: `${prefix}${'a'.repeat(5000)}` }),
    ).toHaveLength(0);
    expect(
      await validateQuery({
        itemId: `${prefix}${'a'.repeat(2048 - prefix.length)}`,
      }),
    ).toHaveLength(0);
  });

  it('rejects an unknown query field', async () => {
    expect(await validateQuery({ item: 'applications/b/a' })).toHaveLength(1);
  });
});
