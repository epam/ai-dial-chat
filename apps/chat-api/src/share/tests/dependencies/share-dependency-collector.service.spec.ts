import { Logger, UnprocessableEntityException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toResourceDependency } from '../../../publish/dependencies/publish-dependency.util';
import type { ResourceDependencyDto } from '../../../publish/dto/resource-dependency.dto';
import type {
  ApplicationShareDependencies,
  ApplicationShareDependenciesReader,
} from '../../dependencies/application-share-dependencies.reader';
import type {
  ConversationShareDependencies,
  ConversationShareDependenciesReader,
} from '../../dependencies/conversation-share-dependencies.reader';
import type { DependencyApplicationExistenceCheck } from '../../dependencies/dependency-application-existence.check';
import { ShareDependencyCollector } from '../../dependencies/share-dependency-collector.service';
import { ShareNotSharedReason } from '../../dto/share-dependencies.dto';

const CONTEXT = {
  accessToken: 'secret-token',
  userSub: 'user-1',
  bucket: 'session-bucket',
};
const APP_URL = 'applications/owner-bucket/Helper__1.0.0';

const dependenciesOf = (...urls: string[]): ResourceDependencyDto[] =>
  urls.flatMap((url) => toResourceDependency(url) ?? []);

const CONVERSATION_URL = 'conversations/owner-bucket/Chat';

const makeCollector = (
  read: Partial<ApplicationShareDependencies> = {},
  conversationRead: Partial<ConversationShareDependencies> = {},
) => {
  const applicationReader = {
    read: vi.fn().mockResolvedValue({
      dependencies: [],
      isComplete: true,
      ...read,
    }),
  };
  const conversationReader = {
    read: vi.fn().mockResolvedValue({
      ownerBucket: 'owner-bucket',
      attachmentFileUrls: [],
      dependencies: [],
      ...conversationRead,
    }),
  };
  const existenceCheck = {
    findMissingApplication: vi.fn().mockResolvedValue(undefined),
  };
  const collector = new ShareDependencyCollector(
    applicationReader as unknown as ApplicationShareDependenciesReader,
    conversationReader as unknown as ConversationShareDependenciesReader,
    existenceCheck as unknown as DependencyApplicationExistenceCheck,
  );
  return { collector, applicationReader, conversationReader, existenceCheck };
};

describe('ShareDependencyCollector', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('builds the plan of an application from what the reader found', async () => {
    const { collector, applicationReader } = makeCollector({
      dependencies: dependenciesOf(
        'toolsets/owner-bucket/Search__1.0.0',
        'skills/other-bucket/Docs',
        'toolsets/public/search',
        'files/owner-bucket/data.pdf',
      ),
      iconUrl: 'files/owner-bucket/icon.png',
    });

    const plan = await collector.collect(CONTEXT, APP_URL, ['READ']);

    expect(applicationReader.read).toHaveBeenCalledWith(
      { accessToken: 'secret-token', userSub: 'user-1' },
      APP_URL,
    );
    expect(plan?.resources).toEqual([
      { url: 'toolsets/owner-bucket/Search__1.0.0', permissions: ['READ'] },
      { url: 'files/owner-bucket/icon.png', permissions: ['READ'] },
    ]);
    expect(plan?.shared.map(({ id }) => id)).toEqual([
      'toolsets/owner-bucket/Search__1.0.0',
      'files/owner-bucket/data.pdf',
    ]);
    expect(plan?.notShared).toEqual([
      {
        dependency: toResourceDependency('skills/other-bucket/Docs'),
        reason: ShareNotSharedReason.NotOwned,
      },
    ]);
    expect(plan?.isComplete).toBe(true);
  });

  it('gives the dependencies the edit permissions of the item', async () => {
    const { collector } = makeCollector({
      dependencies: dependenciesOf(
        'toolsets/owner-bucket/Search__1.0.0',
        'applications/owner-bucket/Agent__1.0.0',
      ),
    });

    const plan = await collector.collect(CONTEXT, APP_URL, ['READ', 'WRITE']);

    expect(plan?.resources.map(({ permissions }) => permissions)).toEqual([
      ['READ', 'WRITE'],
      ['READ', 'WRITE'],
    ]);
  });

  it('passes isComplete from the reader through', async () => {
    const { collector } = makeCollector({ isComplete: false });

    const plan = await collector.collect(CONTEXT, APP_URL, ['READ']);

    expect(plan).toEqual({
      resources: [],
      shared: [],
      notShared: [],
      isComplete: false,
    });
  });

  it('checks that the shared dependency applications exist, with the sharer token', async () => {
    const { collector, existenceCheck } = makeCollector({
      dependencies: dependenciesOf(
        'applications/owner-bucket/Agent__1.0.0',
        'applications/other-bucket/Foreign__1.0.0',
      ),
    });

    await collector.collect(CONTEXT, APP_URL, ['READ']);

    expect(existenceCheck.findMissingApplication).toHaveBeenCalledWith(
      'secret-token',
      dependenciesOf('applications/owner-bucket/Agent__1.0.0'),
    );
  });

  it('answers 422 shareDependencyNotFound naming a missing dependency application', async () => {
    const { collector, existenceCheck } = makeCollector({
      dependencies: dependenciesOf('applications/owner-bucket/Gone__1.0.0'),
    });
    existenceCheck.findMissingApplication.mockResolvedValue(
      'applications/owner-bucket/Gone__1.0.0',
    );

    const error = await collector
      .collect(CONTEXT, APP_URL, ['READ'])
      .catch((err: unknown) => err);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect((error as UnprocessableEntityException).getResponse()).toMatchObject(
      {
        statusCode: 422,
        code: 'shareDependencyNotFound',
        resourceUrl: 'applications/owner-bucket/Gone__1.0.0',
      },
    );
  });

  describe('conversation', () => {
    it('builds the plan from the conversation reader with READ-only dependencies', async () => {
      const { collector, conversationReader, applicationReader } =
        makeCollector(
          {},
          {
            attachmentFileUrls: ['files/owner-bucket/report.pdf'],
            dependencies: dependenciesOf(
              'applications/owner-bucket/Agent__1.0.0',
              'toolsets/owner-bucket/Search__1.0.0',
              'skills/owner-bucket/Docs',
              'files/other-bucket/theirs.pdf',
            ),
          },
        );

      const plan = await collector.collect(CONTEXT, CONVERSATION_URL, [
        'READ',
        'WRITE',
      ]);

      expect(conversationReader.read).toHaveBeenCalledWith(
        CONTEXT,
        CONVERSATION_URL,
      );
      expect(applicationReader.read).not.toHaveBeenCalled();
      expect(plan?.resources).toEqual([
        {
          url: 'files/owner-bucket/report.pdf',
          permissions: ['READ', 'WRITE'],
        },
        {
          url: 'applications/owner-bucket/Agent__1.0.0',
          permissions: ['READ'],
        },
        { url: 'toolsets/owner-bucket/Search__1.0.0', permissions: ['READ'] },
        { url: 'skills/owner-bucket/Docs', permissions: ['READ'] },
      ]);
      expect(plan?.shared.map(({ type }) => type)).toEqual([
        'file',
        'application',
        'toolset',
        'skill',
      ]);
      expect(plan?.notShared.map(({ reason }) => reason)).toEqual([
        ShareNotSharedReason.NotOwned,
      ]);
      expect(plan?.isComplete).toBe(true);
    });

    it('checks that the dependency applications of a conversation exist', async () => {
      const { collector, existenceCheck } = makeCollector(
        {},
        {
          dependencies: dependenciesOf('applications/owner-bucket/Gone__1.0.0'),
        },
      );
      existenceCheck.findMissingApplication.mockResolvedValue(
        'applications/owner-bucket/Gone__1.0.0',
      );

      const error = await collector
        .collect(CONTEXT, CONVERSATION_URL, ['READ'])
        .catch((err: unknown) => err);

      expect(error).toBeInstanceOf(UnprocessableEntityException);
      expect(
        (error as UnprocessableEntityException).getResponse(),
      ).toMatchObject({
        code: 'shareDependencyNotFound',
        resourceUrl: 'applications/owner-bucket/Gone__1.0.0',
      });
      expect(existenceCheck.findMissingApplication).toHaveBeenCalledWith(
        'secret-token',
        dependenciesOf('applications/owner-bucket/Gone__1.0.0'),
      );
    });

    it('does not catch a failed read, so no incomplete set is shared', async () => {
      const { collector, conversationReader, existenceCheck } = makeCollector();
      conversationReader.read.mockRejectedValue(new Error('read failed'));

      await expect(
        collector.collect(CONTEXT, CONVERSATION_URL, ['READ']),
      ).rejects.toThrow('read failed');
      expect(existenceCheck.findMissingApplication).not.toHaveBeenCalled();
    });
  });

  it.each([
    'toolsets/owner-bucket/Search__1.0.0',
    'skills/owner-bucket/Docs',
    'prompts/owner-bucket/Greeting',
    'projects/owner-bucket/Q4',
    'gpt-4o',
  ])('reads nothing for the item %s', async (itemUrl) => {
    const { collector, applicationReader, existenceCheck } = makeCollector();

    await expect(
      collector.collect(CONTEXT, itemUrl, ['READ']),
    ).resolves.toBeUndefined();

    expect(applicationReader.read).not.toHaveBeenCalled();
    expect(existenceCheck.findMissingApplication).not.toHaveBeenCalled();
  });

  it('logs the counts at debug level without the token or any body', async () => {
    const { collector } = makeCollector({
      dependencies: dependenciesOf(
        'toolsets/owner-bucket/Search__1.0.0',
        'prompts/owner-bucket/Greeting',
        'skills/other-bucket/Docs',
      ),
    });
    const debug = vi.spyOn(Logger.prototype, 'debug');

    await collector.collect(CONTEXT, APP_URL, ['READ']);

    expect(debug).toHaveBeenCalledOnce();
    const [message] = debug.mock.calls[0] as [string];
    expect(message).toContain('shared=2');
    expect(message).toContain('notShared=1');
    expect(message).not.toContain('secret-token');
  });
});
