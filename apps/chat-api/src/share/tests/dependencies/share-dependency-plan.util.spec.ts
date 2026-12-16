import { describe, expect, it } from 'vitest';
import { toResourceDependency } from '../../../publish/dependencies/publish-dependency.util';
import type { ResourceDependencyDto } from '../../../publish/dto/resource-dependency.dto';
import {
  buildShareDependencyPlan,
  ShareItemKind,
  type ShareDependencyPlanInput,
} from '../../dependencies/share-dependency-plan.util';
import { ShareNotSharedReason } from '../../dto/share-dependencies.dto';

const OWNER = 'owner-bucket';
const APP_URL = 'applications/owner-bucket/Helper__1.0.0';

const dependenciesOf = (...urls: string[]): ResourceDependencyDto[] =>
  urls.flatMap((url) => toResourceDependency(url) ?? []);

const plan = (input: Partial<ShareDependencyPlanInput>) =>
  buildShareDependencyPlan({
    itemKind: ShareItemKind.Application,
    itemUrl: APP_URL,
    ownerBucket: OWNER,
    permissions: ['READ'],
    dependencies: [],
    isComplete: true,
    ...input,
  });

describe('buildShareDependencyPlan', () => {
  it('sends own dependencies, lists them as shared and reports foreign ones as not owned', () => {
    const own = 'toolsets/owner-bucket/Search__1.0.0';
    const foreign = 'skills/other-bucket/Docs';

    const result = plan({ dependencies: dependenciesOf(own, foreign) });

    expect(result.resources).toEqual([{ url: own, permissions: ['READ'] }]);
    expect(result.shared.map(({ id }) => id)).toEqual([own]);
    expect(result.notShared).toEqual([
      {
        dependency: toResourceDependency(foreign),
        reason: ShareNotSharedReason.NotOwned,
      },
    ]);
    expect(result.isComplete).toBe(true);
  });

  it('puts a public-bucket dependency in neither list', () => {
    const result = plan({
      dependencies: dependenciesOf('toolsets/public/search'),
    });

    expect(result).toEqual({
      resources: [],
      shared: [],
      notShared: [],
      isComplete: true,
      hasUnexpandedApplications: false,
    });
  });

  it('compares the owner bucket percent-decoded', () => {
    const result = plan({
      ownerBucket: 'My Bucket',
      dependencies: dependenciesOf('prompts/My%20Bucket/Greeting'),
    });

    expect(result.resources).toEqual([
      { url: 'prompts/My%20Bucket/Greeting', permissions: ['READ'] },
    ]);
    expect(result.notShared).toEqual([]);
  });

  it('grants a dependency named raw and encoded once, in the encoding DIAL Core expects', () => {
    const result = plan({
      dependencies: [
        ...dependenciesOf('prompts/owner-bucket/My prompt'),
        ...dependenciesOf('prompts/owner-bucket/My%20prompt'),
      ],
    });

    expect(result.resources).toEqual([
      { url: 'prompts/owner-bucket/My%20prompt', permissions: ['READ'] },
    ]);
    expect(result.shared).toHaveLength(1);
    expect(result.shared[0].name).toBe('My prompt');
  });

  it('writes the item and every dependency in the form DIAL Core writes it', () => {
    const result = plan({
      itemUrl: 'applications/owner-bucket/Q%26A__1.0.0',
      dependencies: dependenciesOf(
        'prompts/owner-bucket/Q%26A, final',
        'prompts/owner-bucket/Q&A, final',
      ),
    });

    expect(result.resources).toEqual([
      { url: 'prompts/owner-bucket/Q&A,%20final', permissions: ['READ'] },
    ]);
    expect(result.shared).toHaveLength(1);
  });

  it('does not add the item itself when a dependency names it in another spelling', () => {
    const result = plan({
      itemUrl: 'applications/owner-bucket/Q&A__1.0.0',
      dependencies: dependenciesOf('applications/owner-bucket/Q%26A__1.0.0'),
    });

    expect(result.resources).toEqual([]);
    expect(result.shared).toEqual([]);
  });

  it('does not add the item itself when a dependency names it', () => {
    const result = plan({ dependencies: dependenciesOf(APP_URL) });

    expect(result.resources).toEqual([]);
    expect(result.shared).toEqual([]);
  });

  it('lists a schema file as shared without sending it', () => {
    const result = plan({
      dependencies: dependenciesOf(
        'files/owner-bucket/data/report.pdf',
        'prompts/owner-bucket/Greeting',
      ),
    });

    expect(result.shared.map(({ id }) => id)).toEqual([
      'files/owner-bucket/data/report.pdf',
      'prompts/owner-bucket/Greeting',
    ]);
    expect(result.resources).toEqual([
      { url: 'prompts/owner-bucket/Greeting', permissions: ['READ'] },
    ]);
  });

  it('lists a folder of files as shared without sending it', () => {
    const result = plan({
      dependencies: dependenciesOf('files/owner-bucket/Docs/'),
    });

    expect(result.shared.map(({ id }) => id)).toEqual([
      'files/owner-bucket/Docs/',
    ]);
    expect(result.resources).toEqual([]);
  });

  it('reports a file in another bucket as not owned', () => {
    const result = plan({
      dependencies: dependenciesOf('files/other-bucket/report.pdf'),
    });

    expect(result.shared).toEqual([]);
    expect(result.notShared.map(({ reason }) => reason)).toEqual([
      ShareNotSharedReason.NotOwned,
    ]);
  });

  it('lists a knowledge-base file and folder of the owner as shared, never sends them, and reports a foreign folder as not owned', () => {
    const result = plan({
      dependencies: dependenciesOf(
        'files/owner-bucket/uploads/docs/a%20b.pdf',
        'files/owner-bucket/uploads/docs/',
        'files/other-bucket/Theirs/',
      ),
    });

    expect(result.resources).toEqual([]);
    expect(result.shared.map(({ id }) => id)).toEqual([
      'files/owner-bucket/uploads/docs/a%20b.pdf',
      'files/owner-bucket/uploads/docs/',
    ]);
    expect(result.shared[1]).toMatchObject({ name: 'docs', type: 'file' });
    expect(result.notShared.map(({ dependency }) => dependency.id)).toEqual([
      'files/other-bucket/Theirs/',
    ]);
  });

  describe('a conversation with the dependencies of its dependency applications', () => {
    const CONVERSATION = 'conversations/owner-bucket/Chat';
    const AGENT = 'applications/owner-bucket/Agent__1.0.0';
    const conversationPlan = (input: Partial<ShareDependencyPlanInput>) =>
      plan({
        itemKind: ShareItemKind.Conversation,
        itemUrl: CONVERSATION,
        permissions: ['READ'],
        dependencies: dependenciesOf(AGENT),
        ...input,
      });

    it('grants and lists the toolset, skill and file of the agent, all READ', () => {
      const result = conversationPlan({
        agents: [
          {
            applicationUrl: AGENT,
            dependencies: dependenciesOf(
              'toolsets/owner-bucket/Search__1.0.0',
              'skills/owner-bucket/Docs',
              'files/owner-bucket/uploads/a%20b.pdf',
            ),
          },
        ],
      });

      expect(result.resources).toEqual([
        { url: AGENT, permissions: ['READ'] },
        { url: 'toolsets/owner-bucket/Search__1.0.0', permissions: ['READ'] },
        { url: 'skills/owner-bucket/Docs', permissions: ['READ'] },
      ]);
      expect(result.shared.map(({ type }) => type)).toEqual([
        'application',
        'toolset',
        'skill',
        'file',
      ]);
      expect(result.hasUnexpandedApplications).toBe(false);
    });

    it('keeps everything READ when edit is named for the conversation', () => {
      const result = conversationPlan({
        permissions: ['READ', 'WRITE'],
        agents: [
          {
            applicationUrl: AGENT,
            dependencies: dependenciesOf(
              'toolsets/owner-bucket/Search__1.0.0',
              'skills/owner-bucket/Docs',
            ),
            iconUrl: 'files/owner-bucket/agent-icon.png',
          },
        ],
      });

      expect(result.resources).toHaveLength(4);
      for (const { permissions } of result.resources) {
        expect(permissions).toEqual(['READ']);
      }
    });

    it('grants a toolset two agents share once and lists it once', () => {
      const result = conversationPlan({
        dependencies: dependenciesOf(
          AGENT,
          'applications/owner-bucket/Other__1.0.0',
        ),
        agents: [
          {
            applicationUrl: AGENT,
            dependencies: dependenciesOf('toolsets/owner-bucket/Search__1.0.0'),
          },
          {
            applicationUrl: 'applications/owner-bucket/Other__1.0.0',
            dependencies: dependenciesOf('toolsets/owner-bucket/Search__1.0.0'),
          },
        ],
      });

      expect(
        result.resources.filter(({ url }) => url.startsWith('toolsets/')),
      ).toHaveLength(1);
      expect(
        result.shared.filter(({ type }) => type === 'toolset'),
      ).toHaveLength(1);
      expect(new Set(result.resources.map(({ url }) => url)).size).toBe(
        result.resources.length,
      );
    });

    it('reports a foreign skill of the agent as not owned and leaves a public one out', () => {
      const result = conversationPlan({
        agents: [
          {
            applicationUrl: AGENT,
            dependencies: dependenciesOf(
              'skills/other-bucket/Docs',
              'skills/public/Shared',
            ),
          },
        ],
      });

      expect(result.resources.map(({ url }) => url)).toEqual([AGENT]);
      expect(result.notShared.map(({ dependency }) => dependency.id)).toEqual([
        'skills/other-bucket/Docs',
      ]);
      expect(result.shared.map(({ id }) => id)).toEqual([AGENT]);
    });

    it('lists a nested agent without reading it further and raises the flag', () => {
      const nested = 'applications/owner-bucket/Nested__1.0.0';
      const result = conversationPlan({
        agents: [
          { applicationUrl: AGENT, dependencies: dependenciesOf(nested) },
        ],
      });

      expect(result.resources.map(({ url }) => url)).toEqual([AGENT, nested]);
      expect(result.shared.map(({ id }) => id)).toEqual([AGENT, nested]);
      expect(result.hasUnexpandedApplications).toBe(true);
    });

    it('does not raise the flag for an agent that is also a direct dependency', () => {
      const result = conversationPlan({
        agents: [
          { applicationUrl: AGENT, dependencies: dependenciesOf(AGENT) },
        ],
      });

      expect(result.shared.map(({ id }) => id)).toEqual([AGENT]);
      expect(result.hasUnexpandedApplications).toBe(false);
    });

    it('does not raise the flag for a nested agent in another bucket, which is not shared', () => {
      const result = conversationPlan({
        agents: [
          {
            applicationUrl: AGENT,
            dependencies: dependenciesOf(
              'applications/other-bucket/Theirs__1.0.0',
            ),
          },
        ],
      });

      expect(result.notShared).toHaveLength(1);
      expect(result.hasUnexpandedApplications).toBe(false);
    });
  });

  describe('applications left out as unavailable', () => {
    const CONVERSATION = 'conversations/owner-bucket/Chat';
    const AGENT = 'applications/owner-bucket/Agent__1.0.0';
    const OTHER = 'applications/owner-bucket/Other__1.0.0';
    const SEARCH = 'toolsets/owner-bucket/Search__1.0.0';
    const ONLY_AGENT = 'toolsets/owner-bucket/Only__1.0.0';
    const conversationPlan = (input: Partial<ShareDependencyPlanInput>) =>
      plan({
        itemKind: ShareItemKind.Conversation,
        itemUrl: CONVERSATION,
        dependencies: dependenciesOf(AGENT, OTHER),
        agents: [
          {
            applicationUrl: AGENT,
            dependencies: dependenciesOf(ONLY_AGENT, SEARCH),
            iconUrl: 'files/owner-bucket/agent.png',
          },
          {
            applicationUrl: OTHER,
            dependencies: dependenciesOf(SEARCH),
            iconUrl: 'files/owner-bucket/other.png',
          },
        ],
        ...input,
      });

    it('sends everything of every agent when none is left out', () => {
      const result = conversationPlan({});

      expect(result.resources.map(({ url }) => url)).toEqual([
        AGENT,
        OTHER,
        ONLY_AGENT,
        SEARCH,
        'files/owner-bucket/agent.png',
        'files/owner-bucket/other.png',
      ]);
      expect(result.notShared).toEqual([]);
    });

    it('leaves out the agent with its dependencies and icon, reports only the agent, and keeps what another agent also uses', () => {
      const result = conversationPlan({ unavailableApplicationUrls: [AGENT] });

      expect(result.resources.map(({ url }) => url)).toEqual([
        OTHER,
        SEARCH,
        'files/owner-bucket/other.png',
      ]);
      expect(result.shared.map(({ id }) => id)).toEqual([OTHER, SEARCH]);
      expect(result.notShared).toEqual([
        {
          dependency: toResourceDependency(AGENT),
          reason: ShareNotSharedReason.Unavailable,
        },
      ]);
    });

    it('keeps a dependency that is also a first-level dependency of the conversation', () => {
      const result = conversationPlan({
        dependencies: dependenciesOf(AGENT, OTHER, ONLY_AGENT),
        unavailableApplicationUrls: [AGENT],
      });

      expect(result.resources.map(({ url }) => url)).toContain(ONLY_AGENT);
      expect(result.shared.map(({ id }) => id)).toContain(ONLY_AGENT);
    });

    it('keeps an icon that a surviving agent also names', () => {
      const result = conversationPlan({
        agents: [
          {
            applicationUrl: AGENT,
            dependencies: [],
            iconUrl: 'files/owner-bucket/shared.png',
          },
          {
            applicationUrl: OTHER,
            dependencies: [],
            iconUrl: 'files/owner-bucket/shared.png',
          },
        ],
        unavailableApplicationUrls: [AGENT],
      });

      expect(result.resources.map(({ url }) => url)).toEqual([
        OTHER,
        'files/owner-bucket/shared.png',
      ]);
    });

    it('leaves out every agent that is named and compares the urls percent-decoded', () => {
      const result = conversationPlan({
        unavailableApplicationUrls: [
          'applications/owner-bucket/Agent__1.0.0',
          'applications/owner-bucket/Other%5F%5F1.0.0',
        ],
        dependencies: dependenciesOf(
          'applications/owner-bucket/Agent__1.0.0',
          'applications/owner-bucket/Other__1.0.0',
        ),
      });

      expect(result.resources).toEqual([]);
      expect(result.shared).toEqual([]);
      expect(result.notShared.map(({ reason }) => reason)).toEqual([
        ShareNotSharedReason.Unavailable,
        ShareNotSharedReason.Unavailable,
      ]);
    });

    it('reports a sub-agent found through an agent as unavailable and no longer raises the flag', () => {
      const nested = 'applications/owner-bucket/Nested__1.0.0';
      const withNested = conversationPlan({
        dependencies: dependenciesOf(AGENT),
        agents: [
          { applicationUrl: AGENT, dependencies: dependenciesOf(nested) },
        ],
      });
      const result = conversationPlan({
        dependencies: dependenciesOf(AGENT),
        agents: [
          { applicationUrl: AGENT, dependencies: dependenciesOf(nested) },
        ],
        unavailableApplicationUrls: [nested],
      });

      expect(withNested.hasUnexpandedApplications).toBe(true);
      expect(result.resources.map(({ url }) => url)).toEqual([AGENT]);
      expect(result.notShared).toEqual([
        {
          dependency: toResourceDependency(nested),
          reason: ShareNotSharedReason.Unavailable,
        },
      ]);
      expect(result.hasUnexpandedApplications).toBe(false);
    });

    it('does not mark the plan incomplete by itself', () => {
      expect(
        conversationPlan({ unavailableApplicationUrls: [AGENT] }).isComplete,
      ).toBe(true);
    });
  });

  describe('icons of several applications', () => {
    const conversationPlan = (input: Partial<ShareDependencyPlanInput>) =>
      plan({
        itemKind: ShareItemKind.Conversation,
        itemUrl: 'conversations/owner-bucket/Chat',
        dependencies: dependenciesOf('applications/owner-bucket/Agent__1.0.0'),
        ...input,
      });

    it('grants each own icon READ once, without listing it', () => {
      const result = conversationPlan({
        permissions: ['READ', 'WRITE'],
        agents: [
          {
            applicationUrl: 'applications/owner-bucket/Agent__1.0.0',
            dependencies: [],
            iconUrl: 'files/owner-bucket/a.png',
          },
          {
            applicationUrl: 'applications/owner-bucket/Other__1.0.0',
            dependencies: [],
            iconUrl: 'files/owner-bucket/b.png',
          },
          {
            applicationUrl: 'applications/owner-bucket/Third__1.0.0',
            dependencies: [],
            iconUrl: 'files/owner-bucket/a.png',
          },
        ],
      });

      expect(result.resources.slice(1)).toEqual([
        { url: 'files/owner-bucket/a.png', permissions: ['READ'] },
        { url: 'files/owner-bucket/b.png', permissions: ['READ'] },
      ]);
      expect(result.shared.map(({ type }) => type)).toEqual(['application']);
    });

    it('skips an icon that is a schema file of a dependency application, compared decoded', () => {
      const result = conversationPlan({
        agents: [
          {
            applicationUrl: 'applications/owner-bucket/Agent__1.0.0',
            dependencies: dependenciesOf(
              'files/owner-bucket/icons/app icon.png',
            ),
            iconUrl: 'files/owner-bucket/icons/app%20icon.png',
          },
        ],
      });

      expect(result.resources.map(({ url }) => url)).toEqual([
        'applications/owner-bucket/Agent__1.0.0',
      ]);
    });

    it('skips an icon that is already granted and one in another bucket', () => {
      const result = conversationPlan({
        agents: [
          {
            applicationUrl: 'applications/owner-bucket/Agent__1.0.0',
            dependencies: [],
            iconUrl: 'applications/owner-bucket/Agent__1.0.0',
          },
          {
            applicationUrl: 'applications/owner-bucket/Other__1.0.0',
            dependencies: [],
            iconUrl: 'files/other-bucket/theirs.png',
          },
        ],
      });

      expect(result.resources).toHaveLength(1);
    });
  });

  describe('the flag for an application share', () => {
    it('is raised when the shared list holds an application', () => {
      expect(
        plan({
          dependencies: dependenciesOf(
            'applications/owner-bucket/Agent__1.0.0',
          ),
        }).hasUnexpandedApplications,
      ).toBe(true);
    });

    it('stays down without an application, or when the application is not shared', () => {
      expect(
        plan({
          dependencies: dependenciesOf('toolsets/owner-bucket/Search__1.0.0'),
        }).hasUnexpandedApplications,
      ).toBe(false);
      expect(
        plan({
          dependencies: dependenciesOf(
            'applications/other-bucket/Theirs__1.0.0',
          ),
        }).hasUnexpandedApplications,
      ).toBe(false);
    });
  });

  describe('a url with a dot segment', () => {
    const traversal = [
      'applications/owner-bucket/../../x',
      'toolsets/owner-bucket/%2e%2e/%2e%2e/y',
      'skills/owner-bucket/./docs',
      'prompts/owner-bucket/..#fragment',
    ];

    it('is neither listed, reported nor sent, as a dependency', () => {
      const result = plan({
        dependencies: [
          ...dependenciesOf(...traversal),
          ...dependenciesOf('toolsets/owner-bucket/Search__1.0.0'),
        ],
      });

      expect(result.resources.map(({ url }) => url)).toEqual([
        'toolsets/owner-bucket/Search__1.0.0',
      ]);
      expect(result.shared.map(({ id }) => id)).toEqual([
        'toolsets/owner-bucket/Search__1.0.0',
      ]);
      expect(result.notShared).toEqual([]);
    });

    it('is dropped as a second-level dependency, an attachment file and an icon', () => {
      const result = plan({
        itemKind: ShareItemKind.Conversation,
        itemUrl: 'conversations/owner-bucket/Chat',
        agents: [
          {
            applicationUrl: 'applications/owner-bucket/Agent__1.0.0',
            dependencies: dependenciesOf(
              'skills/owner-bucket/%2e%2e/%2e%2e/secret',
            ),
            iconUrl: 'files/owner-bucket/%2E%2E/icon.png',
          },
        ],
        attachmentFileUrls: ['files/owner-bucket/../other/report.pdf'],
      });

      expect(result.resources).toEqual([]);
      expect(result.shared).toEqual([]);
      expect(result.notShared).toEqual([]);
    });
  });

  describe('icon', () => {
    it('is sent after the dependencies and is not listed', () => {
      const result = plan({
        dependencies: dependenciesOf('toolsets/owner-bucket/Search__1.0.0'),
        itemIconUrl: 'files/owner-bucket/icons/app%20icon.png',
      });

      expect(result.resources.map(({ url }) => url)).toEqual([
        'toolsets/owner-bucket/Search__1.0.0',
        'files/owner-bucket/icons/app%20icon.png',
      ]);
      expect(result.shared.map(({ type }) => type)).toEqual(['toolset']);
    });

    it('is encoded', () => {
      const result = plan({
        itemIconUrl: 'files/owner-bucket/icons/app icon.png',
      });

      expect(result.resources).toEqual([
        {
          url: 'files/owner-bucket/icons/app%20icon.png',
          permissions: ['READ'],
        },
      ]);
    });

    it('is written in the form DIAL Core writes it', () => {
      const result = plan({
        itemIconUrl: 'files/owner-bucket/icons/Q%26A, 2.png',
      });

      expect(result.resources).toEqual([
        {
          url: 'files/owner-bucket/icons/Q&A,%202.png',
          permissions: ['READ'],
        },
      ]);
    });

    it('is dropped when it is also a schema file, compared decoded', () => {
      const result = plan({
        dependencies: dependenciesOf('files/owner-bucket/icons/app icon.png'),
        itemIconUrl: 'files/owner-bucket/icons/app%20icon.png',
      });

      expect(result.resources).toEqual([]);
      expect(result.shared.map(({ type }) => type)).toEqual(['file']);
    });

    it('is dropped when it is in another bucket', () => {
      const result = plan({ itemIconUrl: 'files/other-bucket/icon.png' });

      expect(result.resources).toEqual([]);
      expect(result.notShared).toEqual([]);
    });
  });

  describe('permissions', () => {
    it('gives every dependency READ when the item is viewed', () => {
      const result = plan({
        permissions: ['READ'],
        dependencies: dependenciesOf(
          'toolsets/owner-bucket/Search__1.0.0',
          'prompts/owner-bucket/Greeting',
        ),
        itemIconUrl: 'files/owner-bucket/icon.png',
      });

      expect(result.resources.map(({ permissions }) => permissions)).toEqual([
        ['READ'],
        ['READ'],
        ['READ'],
      ]);
    });

    it('gives every dependency of an edited application READ only, whatever the kind', () => {
      const result = plan({
        permissions: ['READ', 'WRITE'],
        dependencies: dependenciesOf(
          'toolsets/owner-bucket/Search__1.0.0',
          'skills/owner-bucket/Docs',
          'applications/owner-bucket/SubAgent__1.0.0',
          'prompts/owner-bucket/Greeting',
        ),
        itemIconUrl: 'files/owner-bucket/icon.png',
      });

      expect(result.resources).toEqual([
        { url: 'toolsets/owner-bucket/Search__1.0.0', permissions: ['READ'] },
        { url: 'skills/owner-bucket/Docs', permissions: ['READ'] },
        {
          url: 'applications/owner-bucket/SubAgent__1.0.0',
          permissions: ['READ'],
        },
        { url: 'prompts/owner-bucket/Greeting', permissions: ['READ'] },
        { url: 'files/owner-bucket/icon.png', permissions: ['READ'] },
      ]);
    });

    it('gives the dependencies of a conversation READ even when edit is named', () => {
      const result = plan({
        itemKind: ShareItemKind.Conversation,
        itemUrl: 'conversations/owner-bucket/Chat',
        permissions: ['READ', 'WRITE'],
        dependencies: dependenciesOf(
          'toolsets/owner-bucket/Search__1.0.0',
          'applications/owner-bucket/Agent__1.0.0',
          'skills/owner-bucket/Docs',
        ),
      });

      expect(result.resources).toHaveLength(3);
      for (const { permissions } of result.resources) {
        expect(permissions).toEqual(['READ']);
      }
    });

    it('gives the attachment files of a conversation the permissions of the item', () => {
      const result = plan({
        itemKind: ShareItemKind.Conversation,
        itemUrl: 'conversations/owner-bucket/Chat',
        permissions: ['READ', 'WRITE'],
        attachmentFileUrls: ['files/owner-bucket/report.pdf'],
        dependencies: dependenciesOf('toolsets/owner-bucket/Search__1.0.0'),
      });

      expect(result.resources).toEqual([
        {
          url: 'files/owner-bucket/report.pdf',
          permissions: ['READ', 'WRITE'],
        },
        {
          url: 'toolsets/owner-bucket/Search__1.0.0',
          permissions: ['READ'],
        },
      ]);
    });
  });

  describe('attachment files', () => {
    it('are sent and listed once, even when also named as a dependency', () => {
      const result = plan({
        itemKind: ShareItemKind.Conversation,
        itemUrl: 'conversations/owner-bucket/Chat',
        attachmentFileUrls: [
          'files/owner-bucket/My report.pdf',
          'files/owner-bucket/My%20report.pdf',
        ],
        dependencies: dependenciesOf('files/owner-bucket/My%20report.pdf'),
      });

      expect(result.resources).toEqual([
        { url: 'files/owner-bucket/My%20report.pdf', permissions: ['READ'] },
      ]);
      expect(result.shared).toHaveLength(1);
    });

    it('is sent once, in the form DIAL Core writes it, when an agent schema also names it encoded', () => {
      const result = plan({
        itemKind: ShareItemKind.Conversation,
        itemUrl: 'conversations/owner-bucket/Chat',
        attachmentFileUrls: ['files/owner-bucket/Q&A.pdf'],
        dependencies: dependenciesOf(APP_URL),
        agents: [
          {
            applicationUrl: APP_URL,
            dependencies: dependenciesOf('files/owner-bucket/Q%26A.pdf'),
          },
        ],
      });

      expect(result.resources.map(({ url }) => url)).toEqual([
        'files/owner-bucket/Q&A.pdf',
        APP_URL,
      ]);
      expect(result.shared.map(({ id }) => id)).toEqual([
        'files/owner-bucket/Q&A.pdf',
        APP_URL,
      ]);
    });

    it.each([
      ['Report, final.pdf', 'files/owner-bucket/Report,%20final.pdf'],
      ['Q4+Q1.pdf', 'files/owner-bucket/Q4+Q1.pdf'],
      ['a;b=c:d@e$f.pdf', 'files/owner-bucket/a;b=c:d@e$f.pdf'],
    ])('is sent once in the Core form for %s', (name, expectedUrl) => {
      const encoded = encodeURIComponent(name);
      const result = plan({
        itemKind: ShareItemKind.Conversation,
        itemUrl: 'conversations/owner-bucket/Chat',
        attachmentFileUrls: [
          `files/owner-bucket/${name}`,
          `files/owner-bucket/${encoded}`,
        ],
        dependencies: dependenciesOf(`files/owner-bucket/${encoded}`),
      });

      expect(result.resources).toEqual([
        { url: expectedUrl, permissions: ['READ'] },
      ]);
      expect(result.shared).toHaveLength(1);
    });

    it('in another bucket are reported as not owned', () => {
      const result = plan({
        itemKind: ShareItemKind.Conversation,
        itemUrl: 'conversations/owner-bucket/Chat',
        attachmentFileUrls: ['files/other-bucket/report.pdf'],
      });

      expect(result.resources).toEqual([]);
      expect(result.notShared).toHaveLength(1);
    });
  });

  it('keeps isComplete as given', () => {
    expect(plan({ isComplete: false }).isComplete).toBe(false);
  });

  it('returns empty lists for empty input', () => {
    expect(plan({})).toEqual({
      resources: [],
      shared: [],
      notShared: [],
      isComplete: true,
      hasUnexpandedApplications: false,
    });
  });
});
