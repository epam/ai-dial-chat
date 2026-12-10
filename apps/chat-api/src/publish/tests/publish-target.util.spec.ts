import { Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { DialResourceType } from '../../common/utils/dial-resource-transfer';
import type { DialClientService } from '../../dial/dial-client.service';
import {
  getPublicTargetFolder,
  getPublishedAttachmentsFolderUrl,
  getPublishedAttachmentTargetUrl,
  getPublishedDependencyTargetUrl,
  getPublishableIconUrl,
  getPublishTargetLocation,
  getPublishedIconTargetUrl,
  getPublishedTargetUrl,
  readPublishableApplicationIconUrl,
  getResourceName,
  getResourceTypePrefix,
  getVersionedTargetResourceName,
  resolvePublishTarget,
  stripPublicTargetFolder,
} from '../publish-target.util';

/*
 * `getPublishedTargetUrl` is the single derivation shared by catalog
 * publish/unpublish and conversation publish/unpublish. A DELETE resource
 * whose `targetUrl` does not match the published copy removes nothing and
 * still gets accepted, so these assert the exact strings rather than a shape.
 */
describe('getPublishedTargetUrl', () => {
  it.each([
    [
      'targets the public root when folderPath is empty',
      {
        type: 'toolsets',
        folderPath: '',
        name: 'tool-abc123__1.2.0',
        expected: 'toolsets/public/tool-abc123__1.2.0',
      },
    ],
    [
      'percent-encodes a folder name containing spaces',
      {
        type: 'applications',
        folderPath: 'Organization/Data Science',
        name: 'app',
        expected: 'applications/public/Organization/Data%20Science/app',
      },
    ],
    [
      'percent-encodes a non-ASCII folder name',
      {
        type: 'prompts',
        folderPath: 'test 14.04/Ünïcode',
        name: 'p',
        expected: 'prompts/public/test%2014.04/%C3%9Cn%C3%AFcode/p',
      },
    ],
    [
      'keeps a nested skill grouping folder intact',
      {
        type: 'skills',
        folderPath: 'Organization/Data Science/Published models',
        name: 'skill-a',
        expected:
          'skills/public/Organization/Data%20Science/Published%20models/skill-a',
      },
    ],
    /*
     * [#8974](https://github.com/epam/ai-dial-chat/issues/8974): the folder's plain name really contains `%20`. The percent
     * sign itself has to be escaped, or Core decodes the target folder back to
     * `test folder` and the published copy lands under the wrong name.
     */
    [
      'escapes a literal percent escape in a plain folder name',
      {
        type: 'skills',
        folderPath: 'test%20folder',
        name: 'skill-a',
        expected: 'skills/public/test%2520folder/skill-a',
      },
    ],
  ])('%s', (_name, { type, folderPath, name, expected }) => {
    expect(getPublishedTargetUrl(type, folderPath, name)).toBe(expected);
  });

  it('round-trips a literal percent escape back through stripPublicTargetFolder', () => {
    const folderPath = 'test%20folder/nested%2Fname';

    expect(stripPublicTargetFolder(getPublicTargetFolder(folderPath))).toBe(
      folderPath,
    );
  });

  it('composes the same string publish assembled inline', () => {
    const sourceUrl = 'toolsets/bucket-123/tool-abc123__1.2.0';
    const folderPath = 'Organization/Data Science';

    expect(
      getPublishedTargetUrl(
        getResourceTypePrefix(sourceUrl),
        folderPath,
        getResourceName(sourceUrl),
      ),
    ).toBe(
      `${getResourceTypePrefix(sourceUrl)}/${getPublicTargetFolder(folderPath)}${getResourceName(sourceUrl)}`,
    );
  });
});

describe('getVersionedTargetResourceName', () => {
  it.each([
    ['toolsets', 'my-tool__1.0.0', '1.0.1', 'my-tool__1.0.1'],
    ['applications', 'my-app__0.0.1', '2.0.0-beta.1', 'my-app__2.0.0-beta.1'],
    ['toolsets', 'my-tool__1.0.0', '1.0.0+build.5', 'my-tool__1.0.0%2Bbuild.5'],
    ['applications', 'my-app__1.0+b1', '2.0+b2', 'my-app__2.0%2Bb2'],
    ['toolsets', 'my-tool__1.0.0', '_beta', 'my-tool___beta'],
    ['toolsets', 'my-tool__1.0.0', '1__2', 'my-tool__1__2'],
  ])(
    'replaces the version suffix of a %s resource name',
    (prefix, name, version, expected) => {
      expect(getVersionedTargetResourceName(prefix, name, version)).toBe(
        expected,
      );
    },
  );

  it.each([
    ['prompts', 'a__b', '1.0.1'],
    ['skills', 'my-skill', '1.0.1'],
    ['toolsets', 'no-suffix', '1.0.1'],
    ['toolsets', 'my-tool__1.0.0', undefined],
    ['toolsets', 'my-tool__1.0.0', '../evil'],
    ['applications', 'my-app__1.0.0', '..'],
    ['applications', 'my-app__1.0.0', 'a'.repeat(65)],
  ])('keeps %s "%s" unchanged for version %s', (prefix, name, version) => {
    expect(getVersionedTargetResourceName(prefix, name, version)).toBe(name);
  });
});

describe('getPublishableIconUrl', () => {
  it('returns an uploaded icon in the app bucket, without query or fragment', () => {
    expect(
      getPublishableIconUrl(
        { iconUrl: 'files/bucket-123/icons/app.png?v=2#x' },
        'bucket-123',
      ),
    ).toBe('files/bucket-123/icons/app.png');
  });

  it('falls back to icon_url', () => {
    expect(
      getPublishableIconUrl(
        { icon_url: 'files/bucket-123/app.png' },
        'bucket-123',
      ),
    ).toBe('files/bucket-123/app.png');
  });

  it('matches a percent-encoded bucket segment', () => {
    expect(
      getPublishableIconUrl(
        { iconUrl: 'files/My%20Bucket/app.png' },
        'My Bucket',
      ),
    ).toBe('files/My%20Bucket/app.png');
  });

  it.each([
    'files/public/icons/app.png',
    'files/other-bucket/app.png',
    'files/bucket-123/../other/app.png',
    'files/bucket-123/..%2Fother%2Fapp.png',
    'https://example.com/app.png',
    'app-theme-icon.svg',
    '',
  ])('returns undefined for %s', (iconUrl) => {
    expect(getPublishableIconUrl({ iconUrl }, 'bucket-123')).toBeUndefined();
  });

  it('returns undefined when the icon is absent or the application is not an object', () => {
    expect(getPublishableIconUrl({}, 'bucket-123')).toBeUndefined();
    expect(
      getPublishableIconUrl({ iconUrl: 42 }, 'bucket-123'),
    ).toBeUndefined();
    expect(getPublishableIconUrl(null, 'bucket-123')).toBeUndefined();
  });
});

describe('getPublishedIconTargetUrl', () => {
  it('nests the icon under the app versioned target name in the public folder', () => {
    expect(
      getPublishedIconTargetUrl(
        'Team A',
        'My%20App__1.0.1',
        'files/bucket-123/icons/app%20icon.png',
      ),
    ).toBe('files/public/Team%20A/My%20App__1.0.1/app%20icon.png');
  });

  it('targets the public root when folderPath is empty', () => {
    expect(
      getPublishedIconTargetUrl('', 'my-app__1.0.0', 'files/b/app.png'),
    ).toBe('files/public/my-app__1.0.0/app.png');
  });
});

/*
 * Publish writes the files to `getPublishedAttachmentTargetUrl`, unpublish lists
 * `getPublishedAttachmentsFolderUrl` and the read path rewrites folder links to
 * it, so these pin the exact strings and that the two derivations agree.
 */
describe('published attachment paths', () => {
  it.each([
    [
      'nests a file under the published conversation name and its source bucket, keeping the bucket-relative path',
      {
        folderPath: 'Organization/Data Science',
        conversationName: 'my-chat',
        bucket: 'bucket1',
        path: 'docs/sub/b.pdf',
        expected:
          'files/public/Organization/Data%20Science/my-chat/bucket1/docs/sub/b.pdf',
      },
    ],
    [
      'uses the public root when folderPath is empty',
      {
        folderPath: '',
        conversationName: 'my-chat',
        bucket: 'b',
        path: 'a.pdf',
        expected: 'files/public/my-chat/b/a.pdf',
      },
    ],
    [
      'percent-encodes a non-ASCII folder name like every other published path',
      {
        folderPath: 'test 14.04/Ünïcode',
        conversationName: 'c',
        bucket: 'b',
        path: 'a.pdf',
        expected: 'files/public/test%2014.04/%C3%9Cn%C3%AFcode/c/b/a.pdf',
      },
    ],
  ])(
    '%s',
    (_name, { folderPath, conversationName, bucket, path, expected }) => {
      expect(
        getPublishedAttachmentTargetUrl(
          folderPath,
          conversationName,
          bucket,
          path,
        ),
      ).toBe(expected);
    },
  );

  it('derives the attachments folder from the published conversation url', () => {
    expect(
      getPublishedAttachmentsFolderUrl('conversations/public/Org/my-chat'),
    ).toBe('files/public/Org/my-chat/');
  });

  it('is the folder every published attachment file path starts with', () => {
    const folder = getPublishedAttachmentsFolderUrl(
      getPublishedTargetUrl('conversations', 'Org/Chats', 'my-chat'),
    );
    expect(
      getPublishedAttachmentTargetUrl(
        'Org/Chats',
        'my-chat',
        'b',
        'docs/a.pdf',
      ),
    ).toBe(`${folder}b/docs/a.pdf`);
  });
});

describe('getPublishedDependencyTargetUrl', () => {
  const FOLDER = 'Organization/Agents';
  const APP = 'Helper__1.0.0';

  it("keeps a prompt's folder structure under the application's namespace", () => {
    expect(
      getPublishedDependencyTargetUrl(
        FOLDER,
        APP,
        'prompts/bucket-123/Support/Greeting',
      ),
    ).toBe(
      'prompts/public/Organization/Agents/.Helper__1.0.0.deps/bucket-123/Support/Greeting',
    );
  });

  it('encodes a folder name with an ampersand and a space, as the application target does', () => {
    const folder = 'Organization/AI & Data';

    expect(
      getPublishedDependencyTargetUrl(
        folder,
        APP,
        'prompts/bucket-123/Support/Greeting',
      ),
    ).toBe(
      'prompts/public/Organization/AI%20%26%20Data/.Helper__1.0.0.deps/bucket-123/Support/Greeting',
    );
    expect(getPublishedTargetUrl('applications', folder, APP)).toBe(
      'applications/public/Organization/AI%20%26%20Data/Helper__1.0.0',
    );
  });

  it('places a dependency application beside the application, not under it', () => {
    const target = getPublishedDependencyTargetUrl(
      FOLDER,
      APP,
      'applications/bucket-123/Calculator__1.0.0',
    );
    const own = getPublishedTargetUrl('applications', FOLDER, APP);

    expect(target).toBe(
      'applications/public/Organization/Agents/.Helper__1.0.0.deps/bucket-123/Calculator__1.0.0',
    );
    expect(target.startsWith(`${own}/`)).toBe(false);
  });

  it('keeps the version suffix of a versioned toolset', () => {
    expect(
      getPublishedDependencyTargetUrl(
        FOLDER,
        APP,
        'toolsets/bucket-123/Search__1.0.0',
      )
        .split('/')
        .pop(),
    ).toBe('Search__1.0.0');
  });

  it("separates two authors' same-named dependencies by source bucket", () => {
    const first = getPublishedDependencyTargetUrl(
      FOLDER,
      'A__1',
      'skills/b1/Docs helper',
    );
    const second = getPublishedDependencyTargetUrl(
      FOLDER,
      'B__1',
      'skills/b2/Docs helper',
    );
    const sameApp = getPublishedDependencyTargetUrl(
      FOLDER,
      'A__1',
      'skills/b2/Docs helper',
    );

    expect(first).not.toBe(second);
    expect(first).not.toBe(sameApp);
  });

  it('encodes a plain path and leaves an encoded one as it is', () => {
    const expected =
      'skills/public/Organization/Agents/.Helper__1.0.0.deps/bucket-123/Docs%20helper';

    expect(
      getPublishedDependencyTargetUrl(
        FOLDER,
        APP,
        'skills/bucket-123/Docs helper',
      ),
    ).toBe(expected);
    expect(
      getPublishedDependencyTargetUrl(
        FOLDER,
        APP,
        'skills/bucket-123/Docs%20helper',
      ),
    ).toBe(expected);
  });

  it("encodes the publish folder like the application's own target", () => {
    expect(
      getPublishedDependencyTargetUrl('My Org/Agents', APP, 'skills/b/S'),
    ).toBe('skills/public/My%20Org/Agents/.Helper__1.0.0.deps/b/S');
  });

  it("puts every target below the application's publication folder so folder rules are inherited", () => {
    for (const id of [
      'prompts/b/Support/Greeting',
      'skills/b/S',
      'applications/b/Calc__1.0.0',
      'toolsets/b/T__2.0.0',
    ]) {
      const target = getPublishedDependencyTargetUrl(FOLDER, APP, id);
      const type = id.split('/')[0];

      expect(
        target.startsWith(`${type}/${getPublicTargetFolder(FOLDER)}`),
      ).toBe(true);
    }
  });
});

describe('resolvePublishTarget', () => {
  it('encodes the source and derives a versioned target for an application', () => {
    expect(
      resolvePublishTarget(
        'applications/b1/My App__1.0.0',
        'Org/Data Science',
        '2.0.0',
      ),
    ).toEqual({
      sourceUrl: 'applications/b1/My%20App__1.0.0',
      resourceTypePrefix: 'applications',
      targetResourceName: 'My%20App__2.0.0',
      targetUrl: 'applications/public/Org/Data%20Science/My%20App__2.0.0',
    });
  });

  it.each([
    ['prompts/b1/Folder/greet', 'prompts/public/Org/greet'],
    ['skills/b1/Folder/review', 'skills/public/Org/review'],
    ['projects/b1/q4-launch', 'projects/public/Org/q4-launch'],
  ])('keeps the leaf name of %s and ignores a version', (entityId, target) => {
    expect(resolvePublishTarget(entityId, 'Org', '3.0.0').targetUrl).toBe(
      target,
    );
  });
});

describe('getPublishTargetLocation', () => {
  it.each([
    ['applications', DialResourceType.Applications],
    ['toolsets', DialResourceType.Toolsets],
    ['prompts', DialResourceType.Prompts],
    ['skills', DialResourceType.Skills],
    ['projects', DialResourceType.Projects],
  ])('reads the %s target in the public bucket', (prefix, type) => {
    expect(
      getPublishTargetLocation(`${prefix}/public/Org/Data%20Science/x`),
    ).toEqual({
      type,
      location: { bucket: 'public', path: 'Org/Data%20Science/x' },
    });
  });

  it('has no location for a url that is not a published copy', () => {
    expect(getPublishTargetLocation('models/public/x')).toBeUndefined();
    expect(getPublishTargetLocation('applications/b1/x')).toBeUndefined();
  });
});

describe('readPublishableApplicationIconUrl', () => {
  const logger = new Logger('test');
  const sourceUrl = 'applications/bucket-123/Design/Helper__1.0.0';
  const read = (getCustomApplication: unknown) =>
    readPublishableApplicationIconUrl(
      { getCustomApplication } as unknown as DialClientService['client'],
      'token',
      sourceUrl,
      logger,
      'copying',
    );

  it('returns the own uploaded icon of the application', async () => {
    const getCustomApplication = vi.fn().mockResolvedValue({
      data: { iconUrl: 'files/bucket-123/icons/logo.png' },
      response: { status: 200 },
    });

    await expect(read(getCustomApplication)).resolves.toBe(
      'files/bucket-123/icons/logo.png',
    );
    expect(getCustomApplication).toHaveBeenCalledWith(
      'bucket-123',
      'Design/Helper__1.0.0',
      { headers: { Authorization: 'Bearer token' } },
    );
  });

  it('answers undefined and warns when the read fails or throws', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);

    await expect(
      read(vi.fn().mockResolvedValue({ error: {}, response: { status: 500 } })),
    ).resolves.toBeUndefined();
    await expect(
      read(vi.fn().mockRejectedValue(new Error('network'))),
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn.mock.calls[0][0]).toContain('copying without its icon');
  });

  it('answers undefined for a path that is not an application', async () => {
    const getCustomApplication = vi.fn();

    await expect(
      readPublishableApplicationIconUrl(
        { getCustomApplication } as unknown as DialClientService['client'],
        'token',
        'prompts/bucket-123/x',
        logger,
        'copying',
      ),
    ).resolves.toBeUndefined();
    expect(getCustomApplication).not.toHaveBeenCalled();
  });
});
