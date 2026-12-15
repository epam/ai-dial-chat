import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findRefusedApplication } from '../dependencies/share-dependency-refusal.util';
import { ShareAccess } from '../dto/create-share-link.dto';
import {
  makeService,
  okResponse,
} from '../invitation/tests/share-invitation.fixtures';

const APP_ID = 'applications/owner-bucket/Helper__1.0.0';
const AGENT_ID = 'applications/owner-bucket/My Agent__1.0.0';
const AGENT_ENCODED = 'applications/owner-bucket/My%20Agent__1.0.0';
const TOOLSET_ID = 'toolsets/owner-bucket/Search__1.0.0';

const refusal = (url: string): string =>
  `All files in the application ${url} should belong to a requester`;

const rejected = (status: number, body: unknown): never =>
  ({ error: body, response: { status } }) as never;

const setup = (coreAnswer: never) => {
  const harness = makeService();
  vi.mocked(harness.dialClient.client.getCustomApplication).mockResolvedValue(
    okResponse({
      application_type_schema_id: 'https://schema/quick',
      application_properties: {},
    }),
  );
  vi.mocked(harness.dependencyResolver.resolveFromValues).mockResolvedValue([
    {
      id: AGENT_ID,
      name: 'My Agent',
      version: '1.0.0',
      type: 'application' as never,
      location: '',
    },
    {
      id: TOOLSET_ID,
      name: 'Search',
      version: '1.0.0',
      type: 'toolset' as never,
      location: '',
    },
  ]);
  vi.mocked(harness.dialClient.client.shareResource).mockResolvedValue(
    coreAnswer,
  );
  const share = (itemId = APP_ID) =>
    harness.service.createShareLink(
      'secret-token',
      'owner-bucket',
      { itemId, access: [ShareAccess.View] },
      'user-1',
    );
  return { ...harness, share };
};

describe('DIAL Core refusal because of a dependency application', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('answers 422 shareDependencyRejected naming the dependency application', async () => {
    const { share, dialClient } = setup(rejected(400, refusal(AGENT_ENCODED)));

    const error = await share().catch((err: unknown) => err);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect((error as UnprocessableEntityException).getResponse()).toEqual({
      statusCode: 422,
      error: 'Unprocessable Entity',
      code: 'shareDependencyRejected',
      message: expect.any(String),
      resourceUrl: AGENT_ID,
    });
    expect(dialClient.client.shareResource).toHaveBeenCalledOnce();
  });

  it('matches the url in the text percent-decoded and an error object with a message', async () => {
    const { share } = setup(
      rejected(400, {
        error: { message: refusal(AGENT_ID.replace(' ', '%20')) },
      }),
    );

    await expect(share()).rejects.toMatchObject({
      response: { code: 'shareDependencyRejected', resourceUrl: AGENT_ID },
    });
  });

  it("never forwards DIAL Core's message and logs no token", async () => {
    const { share } = setup(rejected(400, refusal(AGENT_ENCODED)));
    const warn = vi.spyOn(Logger.prototype, 'warn');

    const error = (await share().catch(
      (err: unknown) => err,
    )) as UnprocessableEntityException;

    expect(JSON.stringify(error.getResponse())).not.toContain(
      'should belong to a requester',
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret-token');
  });

  it('answers 422 shareApplicationFileRejected naming the shared application when the text is about it', async () => {
    const { share, dialClient } = setup(rejected(400, refusal(APP_ID)));

    const error = await share().catch((err: unknown) => err);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect((error as UnprocessableEntityException).getResponse()).toEqual({
      statusCode: 422,
      error: 'Unprocessable Entity',
      code: 'shareApplicationFileRejected',
      message: expect.any(String),
      resourceUrl: APP_ID,
    });
    expect(dialClient.client.shareResource).toHaveBeenCalledOnce();
  });

  it('names a shared application with an encoded name and forwards no DIAL Core text', async () => {
    const itemId = 'applications/owner-bucket/My%20Helper__1.0.0';
    const { share } = setup(rejected(400, refusal(itemId)));

    const error = (await share(itemId).catch(
      (err: unknown) => err,
    )) as UnprocessableEntityException;

    expect(error.getResponse()).toMatchObject({
      code: 'shareApplicationFileRejected',
      resourceUrl: itemId,
    });
    expect(JSON.stringify(error.getResponse())).not.toContain(
      'should belong to a requester',
    );
  });

  it('keeps the dependency code when the text names a dependency application, not the shared one', async () => {
    const { share } = setup(rejected(400, refusal(AGENT_ENCODED)));

    await expect(share()).rejects.toMatchObject({
      response: { code: 'shareDependencyRejected' },
    });
  });

  it('keeps the old mapping when the text names an application that is not a dependency', async () => {
    const { share } = setup(
      rejected(400, refusal('applications/owner-bucket/Unrelated__1.0.0')),
    );

    await expect(share()).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each([
    ['Duplicated resource', 'Duplicated resource'],
    ['a different-owners refusal', 'Resources must belong to the same owner'],
  ])('keeps the old mapping for the 400 text %s', async (_name, text) => {
    const { share } = setup(rejected(400, text));

    await expect(share()).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each([
    [500, BadGatewayException],
    [403, ForbiddenException],
    [404, NotFoundException],
  ])(
    'keeps the old mapping for status %s even with the refusal text',
    async (status, expected) => {
      const { share } = setup(rejected(status, refusal(AGENT_ENCODED)));

      await expect(share()).rejects.toBeInstanceOf(expected);
    },
  );

  it('does not look at the refusal for an item without dependencies', async () => {
    const { share } = setup(rejected(400, refusal(TOOLSET_ID)));

    await expect(share(TOOLSET_ID)).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('findRefusedApplication', () => {
  it('returns the application whose decoded url the text names', () => {
    expect(
      findRefusedApplication(refusal(AGENT_ENCODED), [APP_ID, AGENT_ID]),
    ).toBe(AGENT_ID);
  });

  it.each([
    ['text without the pattern', 'Duplicated resource'],
    ['a missing body', undefined],
    ['a non-text body', 42],
  ])('returns undefined for %s', (_name, body) => {
    expect(findRefusedApplication(body, [AGENT_ID])).toBeUndefined();
  });

  it('returns the shared application when it is the one the text names', () => {
    expect(findRefusedApplication(refusal(APP_ID), [APP_ID])).toBe(APP_ID);
  });

  it('returns undefined when no listed application matches', () => {
    expect(findRefusedApplication(refusal(APP_ID), [AGENT_ID])).toBeUndefined();
  });
});
