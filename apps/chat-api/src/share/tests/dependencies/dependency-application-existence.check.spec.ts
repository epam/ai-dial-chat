import { Logger } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DialClientService } from '../../../dial/dial-client.service';
import { toResourceDependency } from '../../../publish/dependencies/publish-dependency.util';
import type { ResourceDependencyDto } from '../../../publish/dto/resource-dependency.dto';
import { DependencyApplicationExistenceCheck } from '../../dependencies/dependency-application-existence.check';

const ok = (data: unknown): never =>
  ({ data, response: { status: 200 } }) as never;
const failed = (status: number): never =>
  ({ error: {}, response: { status } }) as never;

const dependenciesOf = (...urls: string[]): ResourceDependencyDto[] =>
  urls.flatMap((url) => toResourceDependency(url) ?? []);

const makeCheck = () => {
  const getCustomApplication = vi.fn().mockResolvedValue(ok({}));
  const dialClient = {
    client: { getCustomApplication },
  } as unknown as DialClientService;
  return {
    check: new DependencyApplicationExistenceCheck(dialClient),
    getCustomApplication,
  };
};

describe('DependencyApplicationExistenceCheck', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns nothing when every dependency application exists', async () => {
    const { check, getCustomApplication } = makeCheck();

    await expect(
      check.findMissingApplications(
        'token-abc',
        dependenciesOf(
          'applications/owner-bucket/Agent__1.0.0',
          'applications/owner-bucket/Other Agent__2.0.0',
        ),
      ),
    ).resolves.toEqual([]);

    expect(getCustomApplication).toHaveBeenCalledTimes(2);
    expect(getCustomApplication).toHaveBeenCalledWith(
      'owner-bucket',
      'Other%20Agent__2.0.0',
      { headers: { Authorization: 'Bearer token-abc' } },
    );
  });

  it('returns the urls of the applications that answer 404, in order', async () => {
    const { check, getCustomApplication } = makeCheck();
    getCustomApplication.mockImplementation((_bucket: string, path: string) =>
      Promise.resolve(path.startsWith('Gone') ? failed(404) : ok({})),
    );

    await expect(
      check.findMissingApplications(
        'token-abc',
        dependenciesOf(
          'applications/owner-bucket/Gone__1.0.0',
          'applications/owner-bucket/Agent__1.0.0',
          'applications/owner-bucket/Gone__2.0.0',
        ),
      ),
    ).resolves.toEqual([
      'applications/owner-bucket/Gone__1.0.0',
      'applications/owner-bucket/Gone__2.0.0',
    ]);
  });

  it.each([
    ['a 500 answer', () => Promise.resolve(failed(500))],
    ['a 403 answer', () => Promise.resolve(failed(403))],
    ['a network error', () => Promise.reject(new TypeError('fetch failed'))],
  ])(
    'logs a warning without the token and does not block on %s',
    async (_name, respond) => {
      const { check, getCustomApplication } = makeCheck();
      getCustomApplication.mockImplementation(respond);
      const warn = vi.spyOn(Logger.prototype, 'warn');

      await expect(
        check.findMissingApplications(
          'secret-token',
          dependenciesOf('applications/owner-bucket/Agent__1.0.0'),
        ),
      ).resolves.toEqual([]);

      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('applications/owner-bucket/Agent__1.0.0'),
      );
      expect(JSON.stringify(warn.mock.calls)).not.toContain('secret-token');
    },
  );

  it.each([
    'applications/owner-bucket/../../x',
    'applications/owner-bucket/%2e%2e/%2e%2e/x',
    'applications/owner-bucket/./x',
    'applications/owner-bucket/..#fragment',
  ])(
    'never fetches the application %s and does not report it missing',
    async (url) => {
      const { check, getCustomApplication } = makeCheck();
      getCustomApplication.mockResolvedValue(failed(404));

      await expect(
        check.findMissingApplications('token-abc', dependenciesOf(url)),
      ).resolves.toEqual([]);

      expect(getCustomApplication).not.toHaveBeenCalled();
    },
  );

  it('does not read an application the caller already confirmed, compared decoded, and still reads the others', async () => {
    const { check, getCustomApplication } = makeCheck();
    getCustomApplication.mockImplementation((_bucket: string, path: string) =>
      Promise.resolve(path === 'Gone__1.0.0' ? failed(404) : ok({})),
    );

    await expect(
      check.findMissingApplications(
        'token-abc',
        dependenciesOf(
          'applications/owner-bucket/My Agent__1.0.0',
          'applications/owner-bucket/Nested__1.0.0',
          'applications/owner-bucket/Gone__1.0.0',
        ),
        ['applications/owner-bucket/My%20Agent__1.0.0'],
      ),
    ).resolves.toEqual(['applications/owner-bucket/Gone__1.0.0']);

    expect(getCustomApplication).toHaveBeenCalledTimes(2);
    expect(getCustomApplication).not.toHaveBeenCalledWith(
      'owner-bucket',
      'My%20Agent__1.0.0',
      expect.anything(),
    );
  });

  it('reads nothing when every application is confirmed', async () => {
    const { check, getCustomApplication } = makeCheck();

    await expect(
      check.findMissingApplications(
        'token-abc',
        dependenciesOf('applications/owner-bucket/Agent__1.0.0'),
        ['applications/owner-bucket/Agent__1.0.0'],
      ),
    ).resolves.toEqual([]);

    expect(getCustomApplication).not.toHaveBeenCalled();
  });

  it('does not read anything when no dependency is an application', async () => {
    const { check, getCustomApplication } = makeCheck();

    await expect(
      check.findMissingApplications(
        'token-abc',
        dependenciesOf(
          'toolsets/owner-bucket/Search__1.0.0',
          'prompts/owner-bucket/Greeting',
        ),
      ),
    ).resolves.toEqual([]);
    await expect(
      check.findMissingApplications('token-abc', []),
    ).resolves.toEqual([]);

    expect(getCustomApplication).not.toHaveBeenCalled();
  });
});
