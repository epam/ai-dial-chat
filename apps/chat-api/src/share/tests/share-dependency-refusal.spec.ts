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

describe('DIAL Core refusal of a dependency application of a conversation', () => {
  const CONVERSATION = 'conversations/owner-bucket/Chat';
  const AGENT_A = 'applications/owner-bucket/AgentA__1.0.0';
  const AGENT_B = 'applications/owner-bucket/AgentB__1.0.0';
  const ONLY_A = 'toolsets/owner-bucket/OnlyA__1.0.0';
  const SEARCH = 'toolsets/owner-bucket/Search__1.0.0';
  const ICON_A = 'files/owner-bucket/a.png';
  const ICON_B = 'files/owner-bucket/b.png';

  const dependency = (id: string, type: string) => ({
    id,
    name: id.split('/').at(-1) ?? id,
    type: type as never,
    location: '',
  });

  const setupConversation = (answers: never[]) => {
    const harness = makeService();
    vi.mocked(harness.dialClient.client.getConversation).mockResolvedValue(
      okResponse({
        model: { id: AGENT_A },
        selectedAddons: [AGENT_B],
      }),
    );
    vi.mocked(
      harness.dialClient.client.getCustomApplication,
    ).mockImplementation((async (_bucket: string, path: string) =>
      okResponse({
        application_type_schema_id: 'https://schema/quick',
        iconUrl: path.startsWith('AgentA') ? ICON_A : ICON_B,
        application_properties: { agent: path.slice(0, 6) },
      })) as never);
    vi.mocked(harness.dependencyResolver.resolveFromValues).mockImplementation(
      (async (_context: unknown, _schema: string, properties: unknown) =>
        (properties as { agent: string }).agent === 'AgentA'
          ? [dependency(ONLY_A, 'toolset'), dependency(SEARCH, 'toolset')]
          : [dependency(SEARCH, 'toolset')]) as never,
    );
    const shareResource = vi.mocked(harness.dialClient.client.shareResource);
    for (const answer of answers) shareResource.mockResolvedValueOnce(answer);
    const share = () =>
      harness.service.createShareLink(
        'secret-token',
        'owner-bucket',
        { itemId: CONVERSATION, access: [ShareAccess.View] },
        'user-1',
      );
    const sentUrls = (call: number): string[] =>
      (
        shareResource.mock.calls[call][0] as {
          body: { resources: { url: string }[] };
        }
      ).body.resources.map(({ url }) => url);
    return { ...harness, share, shareResource, sentUrls };
  };

  const accepted = okResponse({ invitationLink: '/invite/conv' });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('sends the request again without the agent DIAL Core names, its dependencies and its icon, and reports it as unavailable', async () => {
    const { share, shareResource, sentUrls } = setupConversation([
      rejected(400, refusal(AGENT_A)),
      accepted,
    ]);
    const warn = vi.spyOn(Logger.prototype, 'warn');

    const result = await share();

    expect(shareResource).toHaveBeenCalledTimes(2);
    expect(sentUrls(0)).toEqual([
      CONVERSATION,
      AGENT_A,
      AGENT_B,
      ONLY_A,
      SEARCH,
      ICON_A,
      ICON_B,
    ]);
    expect(sentUrls(1)).toEqual([CONVERSATION, AGENT_B, SEARCH, ICON_B]);
    expect(result.dependencies?.shared.map(({ id }) => id)).toEqual([
      AGENT_B,
      SEARCH,
    ]);
    expect(result.dependencies?.notShared).toEqual([
      {
        dependency: expect.objectContaining({ id: AGENT_A }),
        reason: 'unavailable',
      },
    ]);
    expect(result.dependencies?.isComplete).toBe(true);
    expect(JSON.stringify(warn.mock.calls)).toContain(AGENT_A);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret-token');
    expect(JSON.stringify(warn.mock.calls)).not.toContain(
      'should belong to a requester',
    );
  });

  it('follows two refusals in a row and ends with the conversation alone', async () => {
    const { share, shareResource, sentUrls } = setupConversation([
      rejected(400, refusal(AGENT_A)),
      rejected(400, refusal(AGENT_B)),
      accepted,
    ]);

    const result = await share();

    expect(shareResource).toHaveBeenCalledTimes(3);
    expect(sentUrls(2)).toEqual([CONVERSATION]);
    expect(result.dependencies?.shared).toEqual([]);
    expect(
      result.dependencies?.notShared.map(({ dependency, reason }) => [
        dependency.id,
        reason,
      ]),
    ).toEqual([
      [AGENT_A, 'unavailable'],
      [AGENT_B, 'unavailable'],
    ]);
  });

  it('keeps the old mapping when the 400 names no dependency application of the conversation', async () => {
    const { share, shareResource } = setupConversation([
      rejected(400, refusal('applications/owner-bucket/Unrelated__1.0.0')),
    ]);

    await expect(share()).rejects.toBeInstanceOf(BadRequestException);
    expect(shareResource).toHaveBeenCalledOnce();
  });

  it('keeps the old mapping when a later answer is not a refusal of a known application', async () => {
    const { share, shareResource } = setupConversation([
      rejected(400, refusal(AGENT_A)),
      rejected(400, 'Duplicated resource'),
    ]);

    await expect(share()).rejects.toBeInstanceOf(BadRequestException);
    expect(shareResource).toHaveBeenCalledTimes(2);
  });

  it.each([
    [500, BadGatewayException],
    [403, ForbiddenException],
  ])(
    'does not retry and keeps the old mapping for status %s',
    async (status, expected) => {
      const { share, shareResource } = setupConversation([
        rejected(status, refusal(AGENT_A)),
      ]);

      await expect(share()).rejects.toBeInstanceOf(expected);
      expect(shareResource).toHaveBeenCalledOnce();
    },
  );

  it('still fails the request of an application share with 422', async () => {
    const { share } = setup(rejected(400, refusal(AGENT_ENCODED)));

    await expect(share()).rejects.toMatchObject({
      response: { code: 'shareDependencyRejected', resourceUrl: AGENT_ID },
    });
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
