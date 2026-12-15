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

  describe('icon', () => {
    it('is sent after the dependencies and is not listed', () => {
      const result = plan({
        dependencies: dependenciesOf('toolsets/owner-bucket/Search__1.0.0'),
        iconUrl: 'files/owner-bucket/icons/app%20icon.png',
      });

      expect(result.resources.map(({ url }) => url)).toEqual([
        'toolsets/owner-bucket/Search__1.0.0',
        'files/owner-bucket/icons/app%20icon.png',
      ]);
      expect(result.shared.map(({ type }) => type)).toEqual(['toolset']);
    });

    it('is encoded', () => {
      const result = plan({ iconUrl: 'files/owner-bucket/icons/app icon.png' });

      expect(result.resources).toEqual([
        {
          url: 'files/owner-bucket/icons/app%20icon.png',
          permissions: ['READ'],
        },
      ]);
    });

    it('is dropped when it is also a schema file, compared decoded', () => {
      const result = plan({
        dependencies: dependenciesOf('files/owner-bucket/icons/app icon.png'),
        iconUrl: 'files/owner-bucket/icons/app%20icon.png',
      });

      expect(result.resources).toEqual([]);
      expect(result.shared.map(({ type }) => type)).toEqual(['file']);
    });

    it('is dropped when it is in another bucket', () => {
      const result = plan({ iconUrl: 'files/other-bucket/icon.png' });

      expect(result.resources).toEqual([]);
      expect(result.notShared).toEqual([]);
    });
  });

  describe('permissions', () => {
    it('gives every added resource the view permissions of the item', () => {
      const result = plan({
        permissions: ['READ'],
        dependencies: dependenciesOf(
          'toolsets/owner-bucket/Search__1.0.0',
          'prompts/owner-bucket/Greeting',
        ),
        iconUrl: 'files/owner-bucket/icon.png',
      });

      expect(result.resources.map(({ permissions }) => permissions)).toEqual([
        ['READ'],
        ['READ'],
        ['READ'],
      ]);
    });

    it('gives every added resource the edit permissions of the item', () => {
      const result = plan({
        permissions: ['READ', 'WRITE'],
        dependencies: dependenciesOf(
          'toolsets/owner-bucket/Search__1.0.0',
          'applications/owner-bucket/Agent__1.0.0',
        ),
        iconUrl: 'files/owner-bucket/icon.png',
      });

      expect(result.resources).toHaveLength(3);
      for (const { permissions } of result.resources) {
        expect(permissions).toEqual(['READ', 'WRITE']);
      }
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
    });
  });
});
