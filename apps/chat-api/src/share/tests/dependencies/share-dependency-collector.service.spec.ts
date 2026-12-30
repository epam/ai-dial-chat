import { Logger, UnprocessableEntityException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CoreDependencyGraphResolver } from '../../../publish/dependencies/core-dependency-graph.resolver';
import { toResourceDependency } from '../../../publish/dependencies/publish-dependency.util';
import type { ResourceDependencyDto } from '../../../publish/dto/resource-dependency.dto';
import type {
  ApplicationShareDependencies,
  ApplicationShareDependenciesReader,
} from '../../dependencies/application-share-dependencies.reader';
import { ApplicationShareDependenciesReader as RealApplicationReader } from '../../dependencies/application-share-dependencies.reader';
import type {
  ConversationShareDependencies,
  ConversationShareDependenciesReader,
} from '../../dependencies/conversation-share-dependencies.reader';
import { DependencyApplicationExistenceCheck as RealExistenceCheck } from '../../dependencies/dependency-application-existence.check';
import type { DependencyApplicationExistenceCheck } from '../../dependencies/dependency-application-existence.check';
import { ShareDependencyCollector } from '../../dependencies/share-dependency-collector.service';
import { ShareNotSharedReason } from '../../dto/share-dependencies.dto';
import { ApplicationReadStatus } from '../../types/application-read-status.enum';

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
      status: ApplicationReadStatus.Read,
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
    findMissingApplications: vi.fn().mockResolvedValue([]),
  };
  const collector = new ShareDependencyCollector(
    applicationReader as unknown as ApplicationShareDependenciesReader,
    conversationReader as unknown as ConversationShareDependenciesReader,
    existenceCheck as unknown as DependencyApplicationExistenceCheck,
  );
  return { collector, applicationReader, conversationReader, existenceCheck };
};

const readsOf =
  (
    byUrl: Record<string, Partial<ApplicationShareDependencies>>,
  ): ((
    context: unknown,
    url: string,
  ) => Promise<ApplicationShareDependencies>) =>
  (_context, url) =>
    Promise.resolve({
      dependencies: [],
      isComplete: true,
      status: ApplicationReadStatus.Read,
      ...byUrl[url],
    });

const collectPlan = async (
  collector: ShareDependencyCollector,
  ...args: Parameters<ShareDependencyCollector['collect']>
) => (await collector.collect(...args))?.plan;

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

    const plan = await collectPlan(collector, CONTEXT, APP_URL, ['READ']);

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

  it('gives the dependencies of an edited application READ only', async () => {
    const { collector } = makeCollector({
      dependencies: dependenciesOf(
        'toolsets/owner-bucket/Search__1.0.0',
        'applications/owner-bucket/Agent__1.0.0',
      ),
    });

    const plan = await collectPlan(collector, CONTEXT, APP_URL, [
      'READ',
      'WRITE',
    ]);

    expect(plan?.resources.map(({ permissions }) => permissions)).toEqual([
      ['READ'],
      ['READ'],
    ]);
  });

  it('passes isComplete from the reader through', async () => {
    const { collector } = makeCollector({ isComplete: false });

    const plan = await collectPlan(collector, CONTEXT, APP_URL, ['READ']);

    expect(plan).toEqual({
      resources: [],
      shared: [],
      notShared: [],
      isComplete: false,
      hasUnexpandedApplications: false,
    });
  });

  it('checks that the shared dependency applications exist, with the sharer token', async () => {
    const { collector, existenceCheck } = makeCollector({
      dependencies: dependenciesOf(
        'applications/owner-bucket/Agent__1.0.0',
        'applications/other-bucket/Foreign__1.0.0',
      ),
    });

    await collectPlan(collector, CONTEXT, APP_URL, ['READ']);

    expect(existenceCheck.findMissingApplications).toHaveBeenCalledWith(
      'secret-token',
      dependenciesOf('applications/owner-bucket/Agent__1.0.0'),
      [],
    );
  });

  it('answers 422 shareDependencyNotFound naming a missing dependency application', async () => {
    const { collector, existenceCheck } = makeCollector({
      dependencies: dependenciesOf('applications/owner-bucket/Gone__1.0.0'),
    });
    existenceCheck.findMissingApplications.mockResolvedValue([
      'applications/owner-bucket/Gone__1.0.0',
    ]);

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

  it('offers no way to leave an application out for an application share', async () => {
    const { collector } = makeCollector({
      dependencies: dependenciesOf('applications/owner-bucket/Agent__1.0.0'),
    });

    const collection = await collector.collect(CONTEXT, APP_URL, ['READ']);

    expect(collection?.withoutApplications).toBeUndefined();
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

      const plan = await collectPlan(collector, CONTEXT, CONVERSATION_URL, [
        'READ',
        'WRITE',
      ]);

      expect(conversationReader.read).toHaveBeenCalledWith(
        CONTEXT,
        CONVERSATION_URL,
      );
      expect(applicationReader.read).toHaveBeenCalledOnce();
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

    describe('the dependencies of the dependency applications', () => {
      const AGENT = 'applications/owner-bucket/Agent__1.0.0';
      const AGENT_CONTEXT = { accessToken: 'secret-token', userSub: 'user-1' };

      it('reads each own dependency application once and grants what it refers to, all READ and listed', async () => {
        const { collector, applicationReader } = makeCollector(
          {},
          { dependencies: dependenciesOf(AGENT) },
        );
        applicationReader.read.mockImplementation(
          readsOf({
            [AGENT]: {
              dependencies: dependenciesOf(
                'toolsets/owner-bucket/Search__1.0.0',
                'skills/owner-bucket/Docs',
                'files/owner-bucket/uploads/docs/a%20b.pdf',
              ),
              iconUrl: 'files/owner-bucket/agent.png',
            },
          }),
        );

        const plan = await collectPlan(collector, CONTEXT, CONVERSATION_URL, [
          'READ',
          'WRITE',
        ]);

        expect(applicationReader.read).toHaveBeenCalledOnce();
        expect(applicationReader.read).toHaveBeenCalledWith(
          AGENT_CONTEXT,
          AGENT,
        );
        expect(plan?.resources).toEqual([
          { url: AGENT, permissions: ['READ'] },
          { url: 'toolsets/owner-bucket/Search__1.0.0', permissions: ['READ'] },
          { url: 'skills/owner-bucket/Docs', permissions: ['READ'] },
          { url: 'files/owner-bucket/agent.png', permissions: ['READ'] },
        ]);
        expect(plan?.shared.map(({ type }) => type)).toEqual([
          'application',
          'toolset',
          'skill',
          'file',
        ]);
        expect(plan?.hasUnexpandedApplications).toBe(false);
        expect(plan?.isComplete).toBe(true);
      });

      it('does not read a dependency application in another bucket or in the public bucket', async () => {
        const { collector, applicationReader } = makeCollector(
          {},
          {
            dependencies: dependenciesOf(
              'applications/other-bucket/Theirs__1.0.0',
              'applications/public/Shared__1.0.0',
            ),
          },
        );

        const plan = await collectPlan(collector, CONTEXT, CONVERSATION_URL, [
          'READ',
        ]);

        expect(applicationReader.read).not.toHaveBeenCalled();
        expect(plan?.notShared).toHaveLength(1);
      });

      it('reads an application named in two encodings once, and the agents in parallel', async () => {
        const { collector, applicationReader } = makeCollector(
          {},
          {
            dependencies: [
              ...dependenciesOf('applications/owner-bucket/My Agent__1.0.0'),
              ...dependenciesOf('applications/owner-bucket/My%20Agent__1.0.0'),
              ...dependenciesOf('applications/owner-bucket/Other__1.0.0'),
            ],
          },
        );
        const gates: (() => void)[] = [];
        applicationReader.read.mockImplementation(
          () =>
            new Promise((resolve) => {
              gates.push(() =>
                resolve({
                  dependencies: [],
                  isComplete: true,
                  status: ApplicationReadStatus.Read,
                }),
              );
            }),
        );

        const pending = collectPlan(collector, CONTEXT, CONVERSATION_URL, [
          'READ',
        ]);
        await vi.waitFor(() => expect(gates).toHaveLength(2));
        gates.forEach((release) => release());
        await pending;

        expect(applicationReader.read).toHaveBeenCalledTimes(2);
      });

      it('grants a toolset two agents share once, so no url repeats in the request', async () => {
        const { collector, applicationReader } = makeCollector(
          {},
          {
            dependencies: dependenciesOf(
              AGENT,
              'applications/owner-bucket/Other__1.0.0',
            ),
          },
        );
        applicationReader.read.mockImplementation(
          readsOf({
            [AGENT]: {
              dependencies: dependenciesOf(
                'toolsets/owner-bucket/Search__1.0.0',
              ),
            },
            'applications/owner-bucket/Other__1.0.0': {
              dependencies: dependenciesOf(
                'toolsets/owner-bucket/Search__1.0.0',
              ),
              iconUrl: 'files/owner-bucket/shared-icon.png',
            },
          }),
        );

        const plan = await collectPlan(collector, CONTEXT, CONVERSATION_URL, [
          'READ',
        ]);

        const urls = plan?.resources.map(({ url }) => url) ?? [];
        expect(new Set(urls).size).toBe(urls.length);
        expect(urls.filter((url) => url.startsWith('toolsets/'))).toHaveLength(
          1,
        );
        expect(
          plan?.shared.filter(({ type }) => type === 'toolset'),
        ).toHaveLength(1);
      });

      it('reports a foreign skill of the agent as not shared and leaves a public one out', async () => {
        const { collector, applicationReader } = makeCollector(
          {},
          { dependencies: dependenciesOf(AGENT) },
        );
        applicationReader.read.mockImplementation(
          readsOf({
            [AGENT]: {
              dependencies: dependenciesOf(
                'skills/other-bucket/Docs',
                'skills/public/Shared',
              ),
            },
          }),
        );

        const plan = await collectPlan(collector, CONTEXT, CONVERSATION_URL, [
          'READ',
        ]);

        expect(plan?.notShared.map(({ dependency }) => dependency.id)).toEqual([
          'skills/other-bucket/Docs',
        ]);
        expect(plan?.resources.map(({ url }) => url)).toEqual([AGENT]);
      });

      it('lists a nested agent of the agent without reading it, raises the flag and grants its url', async () => {
        const nested = 'applications/owner-bucket/Nested__1.0.0';
        const { collector, applicationReader } = makeCollector(
          {},
          { dependencies: dependenciesOf(AGENT) },
        );
        applicationReader.read.mockImplementation(
          readsOf({ [AGENT]: { dependencies: dependenciesOf(nested) } }),
        );

        const plan = await collectPlan(collector, CONTEXT, CONVERSATION_URL, [
          'READ',
        ]);

        expect(applicationReader.read).toHaveBeenCalledOnce();
        expect(plan?.shared.map(({ id }) => id)).toEqual([AGENT, nested]);
        expect(plan?.resources.map(({ url }) => url)).toContain(nested);
        expect(plan?.hasUnexpandedApplications).toBe(true);
      });

      it('keeps the agent and sets isComplete false when its read fails', async () => {
        const { collector, applicationReader } = makeCollector(
          {},
          { dependencies: dependenciesOf(AGENT) },
        );
        applicationReader.read.mockResolvedValue({
          dependencies: [],
          isComplete: false,
          status: ApplicationReadStatus.Failed,
        });

        const plan = await collectPlan(collector, CONTEXT, CONVERSATION_URL, [
          'READ',
        ]);

        expect(plan?.shared.map(({ id }) => id)).toEqual([AGENT]);
        expect(plan?.resources.map(({ url }) => url)).toEqual([AGENT]);
        expect(plan?.isComplete).toBe(false);
      });

      it('does not send an icon that is also a schema file of the agent', async () => {
        const { collector, applicationReader } = makeCollector(
          {},
          { dependencies: dependenciesOf(AGENT) },
        );
        applicationReader.read.mockImplementation(
          readsOf({
            [AGENT]: {
              dependencies: dependenciesOf('files/owner-bucket/icons/a b.png'),
              iconUrl: 'files/owner-bucket/icons/a%20b.png',
            },
          }),
        );

        const plan = await collectPlan(collector, CONTEXT, CONVERSATION_URL, [
          'READ',
        ]);

        expect(plan?.resources.map(({ url }) => url)).toEqual([AGENT]);
      });

      it('leaves out a second-level application that does not exist and reports it as unavailable, before DIAL Core is asked', async () => {
        const nested = 'applications/owner-bucket/Nested__1.0.0';
        const { collector, applicationReader, existenceCheck } = makeCollector(
          {},
          { dependencies: dependenciesOf(AGENT) },
        );
        applicationReader.read.mockImplementation(
          readsOf({
            [AGENT]: {
              dependencies: dependenciesOf(
                nested,
                'toolsets/owner-bucket/Search__1.0.0',
              ),
            },
          }),
        );
        existenceCheck.findMissingApplications.mockImplementation(
          (_token: string, shared: ResourceDependencyDto[]) =>
            Promise.resolve(
              shared.filter(({ id }) => id === nested).map(({ id }) => id),
            ),
        );
        const warn = vi.spyOn(Logger.prototype, 'warn');

        const plan = await collectPlan(collector, CONTEXT, CONVERSATION_URL, [
          'READ',
        ]);

        expect(plan?.resources.map(({ url }) => url)).toEqual([
          AGENT,
          'toolsets/owner-bucket/Search__1.0.0',
        ]);
        expect(plan?.shared.map(({ id }) => id)).toEqual([
          AGENT,
          'toolsets/owner-bucket/Search__1.0.0',
        ]);
        expect(plan?.notShared).toEqual([
          {
            dependency: toResourceDependency(nested),
            reason: ShareNotSharedReason.Unavailable,
          },
        ]);
        expect(plan?.isComplete).toBe(true);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining(nested));
        expect(JSON.stringify(warn.mock.calls)).not.toContain('secret-token');
      });

      it('leaves sharing an application as it was: one read, first level only', async () => {
        const { collector, applicationReader } = makeCollector({
          dependencies: dependenciesOf(AGENT),
        });

        const plan = await collectPlan(collector, CONTEXT, APP_URL, ['READ']);

        expect(applicationReader.read).toHaveBeenCalledOnce();
        expect(applicationReader.read).toHaveBeenCalledWith(
          AGENT_CONTEXT,
          APP_URL,
        );
        expect(plan?.hasUnexpandedApplications).toBe(true);
      });
    });

    it('checks that the dependency applications of a conversation exist and leaves a missing one out', async () => {
      const { collector, existenceCheck } = makeCollector(
        {},
        {
          dependencies: dependenciesOf('applications/owner-bucket/Gone__1.0.0'),
        },
      );
      existenceCheck.findMissingApplications.mockResolvedValue([
        'applications/owner-bucket/Gone__1.0.0',
      ]);

      const plan = await collectPlan(collector, CONTEXT, CONVERSATION_URL, [
        'READ',
      ]);

      expect(existenceCheck.findMissingApplications).toHaveBeenCalledWith(
        'secret-token',
        dependenciesOf('applications/owner-bucket/Gone__1.0.0'),
        ['applications/owner-bucket/Gone__1.0.0'],
      );
      expect(plan?.resources).toEqual([]);
      expect(plan?.shared).toEqual([]);
      expect(plan?.notShared).toEqual([
        {
          dependency: toResourceDependency(
            'applications/owner-bucket/Gone__1.0.0',
          ),
          reason: ShareNotSharedReason.Unavailable,
        },
      ]);
    });

    describe('reading each dependency application once', () => {
      const AGENT = 'applications/owner-bucket/Agent__1.0.0';
      const OTHER = 'applications/owner-bucket/Other__1.0.0';

      it('leaves out an agent whose read answered 404 with what it refers to, reports it as unavailable and keeps isComplete true', async () => {
        const { collector, applicationReader } = makeCollector(
          {},
          { dependencies: dependenciesOf(AGENT, OTHER) },
        );
        applicationReader.read.mockImplementation(
          (_context: unknown, url: string) =>
            Promise.resolve(
              url === OTHER
                ? {
                    dependencies: dependenciesOf(
                      'toolsets/owner-bucket/Search__1.0.0',
                    ),
                    iconUrl: 'files/owner-bucket/other.png',
                    isComplete: true,
                    status: ApplicationReadStatus.Read,
                  }
                : {
                    dependencies: [],
                    isComplete: false,
                    status: ApplicationReadStatus.NotFound,
                  },
            ),
        );
        const warn = vi.spyOn(Logger.prototype, 'warn');

        const plan = await collectPlan(collector, CONTEXT, CONVERSATION_URL, [
          'READ',
        ]);

        expect(plan?.resources.map(({ url }) => url)).toEqual([
          OTHER,
          'toolsets/owner-bucket/Search__1.0.0',
          'files/owner-bucket/other.png',
        ]);
        expect(plan?.notShared).toEqual([
          {
            dependency: toResourceDependency(AGENT),
            reason: ShareNotSharedReason.Unavailable,
          },
        ]);
        expect(plan?.isComplete).toBe(true);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining(AGENT));
        expect(JSON.stringify(warn.mock.calls)).not.toContain('secret-token');
      });

      it('rebuilds the plan without an application DIAL Core refuses, from what was read and without reading again', async () => {
        const { collector, applicationReader } = makeCollector(
          {},
          { dependencies: dependenciesOf(AGENT, OTHER) },
        );
        applicationReader.read.mockImplementation(
          readsOf({
            [AGENT]: {
              dependencies: dependenciesOf(
                'toolsets/owner-bucket/Only__1.0.0',
                'skills/owner-bucket/Docs',
              ),
              iconUrl: 'files/owner-bucket/agent.png',
            },
            [OTHER]: {
              dependencies: dependenciesOf('skills/owner-bucket/Docs'),
            },
          }),
        );

        const collection = await collector.collect(CONTEXT, CONVERSATION_URL, [
          'READ',
        ]);
        const readsBefore = applicationReader.read.mock.calls.length;
        const rebuilt = collection?.withoutApplications?.([AGENT]);

        expect(applicationReader.read).toHaveBeenCalledTimes(readsBefore);
        expect(rebuilt?.resources.map(({ url }) => url)).toEqual([
          OTHER,
          'skills/owner-bucket/Docs',
        ]);
        expect(rebuilt?.notShared).toEqual([
          {
            dependency: toResourceDependency(AGENT),
            reason: ShareNotSharedReason.Unavailable,
          },
        ]);
        expect(collection?.plan.resources.map(({ url }) => url)).toContain(
          AGENT,
        );
      });

      it('keeps what an earlier rebuild left out when it is asked again with another application', async () => {
        const { collector, applicationReader } = makeCollector(
          {},
          { dependencies: dependenciesOf(AGENT, OTHER) },
        );
        applicationReader.read.mockImplementation(
          (_context: unknown, url: string) =>
            Promise.resolve({
              dependencies: [],
              isComplete: true,
              status:
                url === AGENT
                  ? ApplicationReadStatus.NotFound
                  : ApplicationReadStatus.Read,
            }),
        );

        const collection = await collector.collect(CONTEXT, CONVERSATION_URL, [
          'READ',
        ]);
        const rebuilt = collection?.withoutApplications?.([OTHER]);

        expect(rebuilt?.resources).toEqual([]);
        expect(rebuilt?.notShared.map(({ reason }) => reason)).toEqual([
          ShareNotSharedReason.Unavailable,
          ShareNotSharedReason.Unavailable,
        ]);
      });

      it('hands the agents it read to the existence check as confirmed, and not the one whose read failed', async () => {
        const { collector, applicationReader, existenceCheck } = makeCollector(
          {},
          { dependencies: dependenciesOf(AGENT, OTHER) },
        );
        applicationReader.read.mockImplementation(
          (_context: unknown, url: string) =>
            Promise.resolve({
              dependencies: [],
              isComplete: url === AGENT,
              status:
                url === AGENT
                  ? ApplicationReadStatus.Read
                  : ApplicationReadStatus.Failed,
            }),
        );

        await collectPlan(collector, CONTEXT, CONVERSATION_URL, ['READ']);

        expect(existenceCheck.findMissingApplications).toHaveBeenCalledWith(
          'secret-token',
          dependenciesOf(AGENT, OTHER),
          [AGENT],
        );
      });

      it('confirms nothing for the applications of an application share, which the check reads itself', async () => {
        const { collector, existenceCheck } = makeCollector({
          dependencies: dependenciesOf(AGENT),
        });

        await collectPlan(collector, CONTEXT, APP_URL, ['READ']);

        expect(existenceCheck.findMissingApplications).toHaveBeenCalledWith(
          'secret-token',
          dependenciesOf(AGENT),
          [],
        );
      });

      it('keeps the old behaviour when the shared application itself answers 404: no shareDependencyNotFound', async () => {
        const { collector, existenceCheck } = makeCollector({
          isComplete: false,
          status: ApplicationReadStatus.NotFound,
        });

        const plan = await collectPlan(collector, CONTEXT, APP_URL, ['READ']);

        expect(plan).toEqual({
          resources: [],
          shared: [],
          notShared: [],
          isComplete: false,
          hasUnexpandedApplications: false,
        });
        expect(existenceCheck.findMissingApplications).toHaveBeenCalledOnce();
      });
    });

    describe('without dependencies', () => {
      const AGENT = 'applications/owner-bucket/Agent__1.0.0';
      const withDependencies = {
        attachmentFileUrls: ['files/owner-bucket/report.pdf'],
        dependencies: dependenciesOf(
          AGENT,
          'toolsets/owner-bucket/Search__1.0.0',
          'skills/owner-bucket/Docs',
          'files/other-bucket/theirs.pdf',
        ),
      };

      it('reads no agent and runs no existence check, and keeps the attachment files with the request permissions', async () => {
        const { collector, applicationReader, existenceCheck } = makeCollector(
          {},
          withDependencies,
        );

        const plan = await collectPlan(
          collector,
          CONTEXT,
          CONVERSATION_URL,
          ['READ', 'WRITE'],
          { includeDependencies: false },
        );

        expect(applicationReader.read).not.toHaveBeenCalled();
        expect(existenceCheck.findMissingApplications).not.toHaveBeenCalled();
        expect(plan?.resources).toEqual([
          {
            url: 'files/owner-bucket/report.pdf',
            permissions: ['READ', 'WRITE'],
          },
        ]);
        expect(plan?.shared.map(({ id }) => id)).toEqual([
          'files/owner-bucket/report.pdf',
        ]);
        expect(plan?.notShared).toEqual([
          {
            dependency: toResourceDependency('files/other-bucket/theirs.pdf'),
            reason: ShareNotSharedReason.NotOwned,
          },
        ]);
        expect(plan?.isComplete).toBe(true);
        expect(plan?.hasUnexpandedApplications).toBe(false);
      });

      it('still reads the conversation, so the hidden-model check runs', async () => {
        const { collector, conversationReader } = makeCollector(
          {},
          withDependencies,
        );

        await collectPlan(collector, CONTEXT, CONVERSATION_URL, ['READ'], {
          includeDependencies: false,
        });

        expect(conversationReader.read).toHaveBeenCalledWith(
          CONTEXT,
          CONVERSATION_URL,
        );
      });

      it('includes the dependencies when the option is true or absent', async () => {
        const { collector, applicationReader } = makeCollector(
          {},
          withDependencies,
        );

        const withTrue = await collectPlan(
          collector,
          CONTEXT,
          CONVERSATION_URL,
          ['READ'],
          { includeDependencies: true },
        );

        expect(applicationReader.read).toHaveBeenCalledOnce();
        expect(withTrue?.shared.map(({ type }) => type)).toContain(
          'application',
        );
      });

      it('is ignored for an application share', async () => {
        const { collector, applicationReader } = makeCollector({
          dependencies: dependenciesOf('toolsets/owner-bucket/Search__1.0.0'),
        });

        const plan = await collectPlan(collector, CONTEXT, APP_URL, ['READ'], {
          includeDependencies: false,
        });

        expect(applicationReader.read).toHaveBeenCalledOnce();
        expect(plan?.resources.map(({ url }) => url)).toEqual([
          'toolsets/owner-bucket/Search__1.0.0',
        ]);
      });
    });

    it('does not catch a failed read, so no incomplete set is shared', async () => {
      const { collector, conversationReader, existenceCheck } = makeCollector();
      conversationReader.read.mockRejectedValue(new Error('read failed'));

      await expect(
        collectPlan(collector, CONTEXT, CONVERSATION_URL, ['READ']),
      ).rejects.toThrow('read failed');
      expect(existenceCheck.findMissingApplications).not.toHaveBeenCalled();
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
      collectPlan(collector, CONTEXT, itemUrl, ['READ']),
    ).resolves.toBeUndefined();

    expect(applicationReader.read).not.toHaveBeenCalled();
    expect(existenceCheck.findMissingApplications).not.toHaveBeenCalled();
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

    await collectPlan(collector, CONTEXT, APP_URL, ['READ']);

    expect(debug).toHaveBeenCalledOnce();
    const [message] = debug.mock.calls[0] as [string];
    expect(message).toContain('shared=2');
    expect(message).toContain('notShared=1');
    expect(message).not.toContain('secret-token');
  });
});

/*
 * The collector over the real application reader, listing resolver and
 * existence check, with only the SDK client faked: what Core is asked per
 * dependency application and what survives a listing that fails or leaves a
 * resource out.
 */
describe('ShareDependencyCollector over the real dependency listing', () => {
  const AGENT_A = 'applications/owner-bucket/AgentA__1.0.0';
  const AGENT_B = 'applications/owner-bucket/AgentB__1.0.0';
  const NESTED = 'applications/owner-bucket/Nested__1.0.0';
  const SEARCH = 'toolsets/owner-bucket/Search__1.0.0';
  const DOCS = 'skills/owner-bucket/Docs';

  const node = (id: number, type: string, url: string) => ({
    id,
    type,
    url,
    name: url,
    origin: 'private',
  });
  /** What Core lists for `root`: each url is a node named under `/application_properties/`. */
  const listingOf = (root: string, ...urls: string[]) => ({
    data: {
      roots: [0],
      nodes: [
        node(0, 'application', root),
        ...urls.map((url, index) =>
          node(index + 1, url.split('/')[0].replace(/s$/, ''), url),
        ),
      ],
      edges: urls.map((_, index) => ({
        from: 0,
        to: index + 1,
        pointers: [`/application_properties/ref${index}`],
      })),
    },
    response: { status: 200 },
  });

  const makeReal = (
    listings: Record<string, unknown>,
    existing: Record<string, boolean> = {},
  ) => {
    const listDependencies = vi
      .fn()
      .mockImplementation(
        async (init: { body: { resources: { url: string }[] } }) =>
          listings[init.body.resources[0].url],
      );
    const getCustomApplication = vi
      .fn()
      .mockImplementation(async (bucket: string, path: string) =>
        existing[`applications/${bucket}/${path}`] === false
          ? { error: {}, response: { status: 404 } }
          : {
              data: { application_properties: {} },
              response: { status: 200 },
            },
      );
    const dialClient = {
      client: { listDependencies, getCustomApplication },
    } as never;
    const conversationReader = {
      read: vi.fn().mockResolvedValue({
        ownerBucket: 'owner-bucket',
        attachmentFileUrls: [],
        dependencies: dependenciesOf(AGENT_A, AGENT_B),
      }),
    };
    const collector = new ShareDependencyCollector(
      new RealApplicationReader(
        dialClient,
        new CoreDependencyGraphResolver(dialClient),
      ),
      conversationReader as unknown as ConversationShareDependenciesReader,
      new RealExistenceCheck(dialClient),
    );
    return { collector, listDependencies, getCustomApplication };
  };

  const share = (collector: ShareDependencyCollector) =>
    collectPlan(collector, CONTEXT, CONVERSATION_URL, ['READ']);

  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'warn').mockReturnValue(undefined);
  });

  it('asks for one listing per dependency application and grants what each lists', async () => {
    const { collector, listDependencies } = makeReal({
      [AGENT_A]: listingOf(AGENT_A, SEARCH),
      [AGENT_B]: listingOf(AGENT_B, DOCS),
    });

    const plan = await share(collector);

    expect(listDependencies).toHaveBeenCalledTimes(2);
    expect(
      listDependencies.mock.calls.map(([init]) => init.body.resources[0].url),
    ).toEqual([AGENT_A, AGENT_B]);
    expect(plan?.resources.map(({ url }) => url)).toEqual([
      AGENT_A,
      AGENT_B,
      SEARCH,
      DOCS,
    ]);
    expect(plan?.isComplete).toBe(true);
  });

  it('keeps the other agents, and the failing one itself, when one listing fails', async () => {
    const { collector } = makeReal({
      [AGENT_A]: { error: {}, response: { status: 500 } },
      [AGENT_B]: listingOf(AGENT_B, DOCS),
    });

    const plan = await share(collector);

    expect(plan?.resources.map(({ url }) => url)).toEqual([
      AGENT_A,
      AGENT_B,
      DOCS,
    ]);
    expect(plan?.isComplete).toBe(false);
    expect(plan?.notShared).toEqual([]);
  });

  it('has a sub-agent Core left out of the listing in neither list', async () => {
    const { collector } = makeReal({
      [AGENT_A]: listingOf(AGENT_A, SEARCH),
      [AGENT_B]: listingOf(AGENT_B),
    });

    const plan = await share(collector);

    expect(plan?.shared.map(({ id }) => id)).not.toContain(NESTED);
    expect(plan?.notShared).toEqual([]);
    expect(plan?.isComplete).toBe(true);
  });

  it('reports a sub-agent that was deleted after the listing as unavailable', async () => {
    const { collector } = makeReal(
      {
        [AGENT_A]: listingOf(AGENT_A, NESTED, SEARCH),
        [AGENT_B]: listingOf(AGENT_B),
      },
      { [NESTED]: false },
    );

    const plan = await share(collector);

    expect(plan?.resources.map(({ url }) => url)).toEqual([
      AGENT_A,
      AGENT_B,
      SEARCH,
    ]);
    expect(plan?.notShared).toEqual([
      {
        dependency: toResourceDependency(NESTED),
        reason: ShareNotSharedReason.Unavailable,
      },
    ]);
  });

  it('answers 422 shareDependencyNotFound for an application share whose dependency application vanished after the listing', async () => {
    const { collector } = makeReal(
      { [APP_URL]: listingOf(APP_URL, NESTED) },
      { [NESTED]: false },
    );

    const error = await collector
      .collect(CONTEXT, APP_URL, ['READ'])
      .catch((err: unknown) => err);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect((error as UnprocessableEntityException).getResponse()).toMatchObject(
      { code: 'shareDependencyNotFound', resourceUrl: NESTED },
    );
  });

  it('grants what the listing of an application names, after one listing request', async () => {
    const { collector, listDependencies } = makeReal({
      [APP_URL]: listingOf(APP_URL, SEARCH),
    });

    const plan = await collectPlan(collector, CONTEXT, APP_URL, ['READ']);

    expect(listDependencies).toHaveBeenCalledOnce();
    expect(plan?.resources.map(({ url }) => url)).toEqual([SEARCH]);
  });
});
