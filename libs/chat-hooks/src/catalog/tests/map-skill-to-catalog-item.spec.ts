import { CatalogContentNodeType } from '@epam/ai-dial-catalog';
import {
  SkillMetadataItemDtoNodeTypeEnum,
  type SkillMetadataItemDto,
} from '@epam/ai-dial-chat-api-client';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { describe, expect, it, vi } from 'vitest';
import { SKILL_MANIFEST_MAX_BYTES, SkillSource } from '../../skill/skill-types';
import type { DeploymentFolderLabels } from '../map-deployment-to-catalog-item';
import {
  buildSkillContentTree,
  buildSkillOverview,
  mapSkillToCatalogItem,
  readSkillFileBytes,
  readSkillFilePreviewBytes,
  readSkillManifest,
  resolveSkillFileDownloadPath,
  resolveSkillManifestFileId,
  type SkillOverviewLabels,
} from '../map-skill-to-catalog-item';

const folderLabels: DeploymentFolderLabels = {
  personal: 'Personal',
  shared: 'Shared with me',
  public: 'Organization',
};

const overviewLabels: SkillOverviewLabels = {
  whenToUseLabel: 'When to use',
  allowedToolsLabel: 'Allowed tools',
  bundledResourcesLabel: 'Bundled resources',
  specificationSectionTitle: 'Specification',
  authorLabel: 'Author',
  updatedLabel: 'Updated',
  fileCountLabel: 'File count',
};

const makeSkill = (
  overrides?: Partial<SkillMetadataItemDto>,
): SkillMetadataItemDto => ({
  name: 'revenue-skill',
  path: 'revenue-skill',
  url: 'skills/my-bucket/revenue-skill',
  bucket: 'my-bucket',
  nodeType: SkillMetadataItemDtoNodeTypeEnum.Item,
  updatedAt: Date.now(),
  ...overrides,
});

const mapPersonal = (
  skill?: Partial<SkillMetadataItemDto>,
  favoriteIds: ReadonlySet<string> = new Set(),
) =>
  mapSkillToCatalogItem(makeSkill(skill), {
    folderLabels,
    source: SkillSource.Personal,
    favoriteIds,
  });

describe('mapSkillToCatalogItem', () => {
  it('uses the resource URL as the catalog item id', () => {
    expect(mapPersonal().id).toBe('skills/my-bucket/revenue-skill');
  });

  it('maps a personal skill as owned and editable', () => {
    const item = mapPersonal();

    expect(item.type).toBe(CatalogEntityType.Skill);
    expect(item.isMyApp).toBe(true);
    expect(item.isEditable).toBe(true);
    expect(item.sharedWithMe).toBe(false);
  });

  it('maps a writable shared skill as editable but never owned', () => {
    const item = mapSkillToCatalogItem(
      makeSkill({
        url: 'skills/owner-bucket/revenue-skill',
        isMy: true,
        canEdit: true,
        sharedWithMe: true,
      }),
      {
        folderLabels,
        source: SkillSource.SharedWithMe,
        favoriteIds: new Set(),
      },
    );

    expect(item.isMyApp).toBe(false);
    expect(item.sharedWithMe).toBe(true);
    expect(item.isEditable).toBe(true);
    expect(item.folder[0]).toBe('Shared with me');
  });

  it('maps an organisation skill as not owned even when metadata claims ownership', () => {
    const item = mapSkillToCatalogItem(
      makeSkill({
        url: 'skills/public/shared-skill',
        isMy: true,
        canEdit: true,
      }),
      { folderLabels, source: SkillSource.Public, favoriteIds: new Set() },
    );

    expect(item.isMyApp).toBe(false);
    expect(item.isEditable).toBe(false);
  });

  it('marks the item favourite when the set contains its resource URL', () => {
    const item = mapPersonal(
      undefined,
      new Set(['skills/my-bucket/revenue-skill']),
    );

    expect(item.isUserFavorite).toBe(true);
    expect(item.isStarred).toBe(true);
  });

  it('leaves the item unstarred when the set does not contain it', () => {
    const item = mapPersonal(undefined, new Set(['skills/other/thing']));

    expect(item.isUserFavorite).toBe(false);
    expect(item.isStarred).toBe(false);
  });

  it('leaves version and topics empty rather than fabricating them', () => {
    const item = mapPersonal();

    expect(item.version).toBe('');
    expect(item.topics).toEqual([]);
  });

  it('forwards the listing description to the catalog item', () => {
    const item = mapPersonal({ description: 'Summarizes documents' });

    expect(item.description).toBe('Summarizes documents');
  });

  it('maps an absent listing description to an empty string', () => {
    const item = mapPersonal({ description: undefined });

    expect(item.description).toBe('');
  });

  it('prefixes a nested folder path with the Personal label', () => {
    const item = mapPersonal({
      parentPath: 'analysis/finance/',
      url: 'skills/my-bucket/analysis/finance/revenue-skill',
    });

    expect(item.folder).toEqual(['Personal', 'analysis', 'finance']);
  });

  describe('public skill editing', () => {
    const publicOptions = {
      folderLabels,
      source: SkillSource.Public,
      favoriteIds: new Set<string>(),
    };

    it('makes a public skill editable when the host says so, passing it the skill', () => {
      const skill = makeSkill({ canEdit: false });
      const canEditPublicSkill = vi.fn().mockReturnValue(true);

      const item = mapSkillToCatalogItem(skill, {
        ...publicOptions,
        canEditPublicSkill,
      });

      expect(item.isEditable).toBe(true);
      expect(canEditPublicSkill).toHaveBeenCalledWith(skill);
      expect(item.isMyApp).toBe(false);
      expect(item.sharedWithMe).toBe(false);
    });

    it('keeps a public skill read-only when the host says no, whatever canEdit says', () => {
      const item = mapSkillToCatalogItem(makeSkill({ canEdit: true }), {
        ...publicOptions,
        canEditPublicSkill: () => false,
      });

      expect(item.isEditable).toBe(false);
    });

    it('keeps a public skill read-only when the host passes nothing', () => {
      const item = mapSkillToCatalogItem(
        makeSkill({ canEdit: true }),
        publicOptions,
      );

      expect(item.isEditable).toBe(false);
    });

    it('never asks the host about a skill of another source', () => {
      const canEditPublicSkill = vi.fn().mockReturnValue(true);

      const item = mapSkillToCatalogItem(makeSkill({ canEdit: false }), {
        ...publicOptions,
        source: SkillSource.SharedWithMe,
        canEditPublicSkill,
      });

      expect(item.isEditable).toBe(false);
      expect(canEditPublicSkill).not.toHaveBeenCalled();
    });
  });

  it('gives a root-level organisation skill only the Public label', () => {
    const item = mapSkillToCatalogItem(makeSkill({ parentPath: undefined }), {
      folderLabels,
      source: SkillSource.Public,
      favoriteIds: new Set(),
    });

    expect(item.folder).toEqual(['Organization']);
  });

  it.each([
    [
      'decodes a folder whose parentPath arrived percent-encoded (Issue #8882)',
      {
        parentPath: 'test%20folder/',
        url: 'skills/my-bucket/test%20folder/revenue-skill',
        expected: ['Personal', 'test folder'],
      },
    ],
    [
      'preserves a folder literally named with a percent escape (Issue #8974)',
      {
        parentPath: 'test%20folder/',
        url: 'skills/my-bucket/test%2520folder/revenue-skill',
        expected: ['Personal', 'test%20folder'],
      },
    ],
    [
      'keeps a literal percent sign in a folder name',
      {
        parentPath: '100%/',
        url: 'skills/my-bucket/100%25/revenue-skill',
        expected: ['Personal', '100%'],
      },
    ],
    [
      'keeps a folder name containing a raw space intact',
      {
        parentPath: 'my folder/',
        url: 'skills/my-bucket/my%20folder/revenue-skill',
        expected: ['Personal', 'my folder'],
      },
    ],
    [
      'falls back to the verbatim parentPath when the url shape does not match',
      {
        parentPath: 'test%20folder/',
        url: 'skills/my-bucket/revenue-skill',
        expected: ['Personal', 'test%20folder'],
      },
    ],
  ])('%s', (_name, { parentPath, url, expected }) => {
    const item = mapPersonal({ parentPath, url });

    expect(item.folder).toEqual(expected);
  });

  it('carries the metadata timestamps through for sorting', () => {
    const item = mapPersonal({ createdAt: 1000, updatedAt: 2000 });

    expect(item.createdAt).toBe(1000);
    expect(item.updatedAt).toBe(2000);
  });
});

const makeFile = (
  path: string,
  nodeType: SkillMetadataItemDtoNodeTypeEnum = SkillMetadataItemDtoNodeTypeEnum.Item,
): SkillMetadataItemDto =>
  makeSkill({
    name: path.includes('/') ? path.slice(path.lastIndexOf('/') + 1) : path,
    path,
    nodeType,
    url: `skills/my-bucket/${path}`,
  });

const specificationOf = (overview: ReturnType<typeof buildSkillOverview>) =>
  overview.sections.find(
    (section) => section.title === overviewLabels.specificationSectionTitle,
  );

const FRONTMATTER_LABELS = new Set([
  overviewLabels.whenToUseLabel,
  overviewLabels.allowedToolsLabel,
  overviewLabels.bundledResourcesLabel,
]);

const frontmatterSpecsOf = (overview: ReturnType<typeof buildSkillOverview>) =>
  specificationOf(overview)?.specs.filter((spec) =>
    FRONTMATTER_LABELS.has(spec.label),
  );

describe('buildSkillOverview', () => {
  it('builds a Specification section from the parsed frontmatter', () => {
    const overview = buildSkillOverview(
      makeSkill(),
      [],
      {
        whenToUse: 'For research tasks',
        allowedTools: ['search', 'fetch'],
        bundledResources: ['scripts/run.py'],
      },
      overviewLabels,
    );

    expect(frontmatterSpecsOf(overview)).toEqual([
      { label: 'When to use', value: 'For research tasks' },
      { label: 'Allowed tools', value: 'search · fetch' },
      { label: 'Bundled resources', value: 'scripts/run.py' },
    ]);
  });

  it('renders one Specification section with frontmatter rows before the provenance rows', () => {
    const overview = buildSkillOverview(
      makeSkill({ author: 'ada' }),
      [],
      { whenToUse: 'For research' },
      overviewLabels,
    );

    expect(overview.sections.map((section) => section.title)).toEqual([
      'Specification',
    ]);
    expect(specificationOf(overview)?.specs.map((spec) => spec.label)).toEqual([
      'When to use',
      'Author',
      'Updated',
      'File count',
    ]);
  });

  it('omits absent Specification rows rather than rendering them empty', () => {
    const overview = buildSkillOverview(
      makeSkill(),
      [],
      { allowedTools: ['search'] },
      overviewLabels,
    );

    expect(frontmatterSpecsOf(overview)).toHaveLength(1);
  });

  it('renders only the provenance rows when no frontmatter resolved', () => {
    const overview = buildSkillOverview(
      makeSkill(),
      [],
      undefined,
      overviewLabels,
    );

    expect(overview.sections).toHaveLength(1);
    expect(frontmatterSpecsOf(overview)).toEqual([]);
  });

  it('renders no frontmatter rows when every about field is empty', () => {
    const overview = buildSkillOverview(
      makeSkill(),
      [],
      { allowedTools: [], bundledResources: [] },
      overviewLabels,
    );

    expect(frontmatterSpecsOf(overview)).toEqual([]);
  });

  /* The skill prompt repeats the manifest body the Content tab already shows. */
  it('never renders the skill prompt as a Specification row', () => {
    const overview = buildSkillOverview(
      makeSkill(),
      [],
      { skillPrompt: 'Follow the steps' },
      overviewLabels,
    );

    expect(frontmatterSpecsOf(overview)).toEqual([]);
  });

  it('omits the author row when the metadata carries none', () => {
    const overview = buildSkillOverview(
      makeSkill(),
      [],
      undefined,
      overviewLabels,
    );

    expect(
      specificationOf(overview)?.specs.some((spec) => spec.label === 'Author'),
    ).toBe(false);
  });

  it('includes the author row when the metadata carries one', () => {
    const overview = buildSkillOverview(
      makeSkill({ author: 'ada' }),
      [],
      undefined,
      overviewLabels,
    );

    expect(specificationOf(overview)?.specs[0]).toEqual({
      label: 'Author',
      value: 'ada',
    });
  });

  it('renders an always-present Updated row with an empty value when no timestamp resolved', () => {
    const overview = buildSkillOverview(
      makeSkill({ updatedAt: undefined }),
      [],
      undefined,
      overviewLabels,
    );

    expect(
      specificationOf(overview)?.specs.find((spec) => spec.label === 'Updated'),
    ).toEqual({ label: 'Updated', value: '' });
  });

  it('renders the Updated row as a formatted calendar date when the metadata carries a timestamp', () => {
    const overview = buildSkillOverview(
      makeSkill({ updatedAt: 1752100000000 }),
      [],
      undefined,
      overviewLabels,
    );

    const updated = specificationOf(overview)?.specs.find(
      (spec) => spec.label === 'Updated',
    )?.value;
    expect(updated).toBeTruthy();
    expect(updated).not.toBe('');
  });

  it('counts only files, excluding grouping folders', () => {
    const overview = buildSkillOverview(
      makeSkill(),
      [
        makeFile('SKILL.md'),
        makeFile('scripts', SkillMetadataItemDtoNodeTypeEnum.Folder),
        makeFile('scripts/run.py'),
      ],
      undefined,
      overviewLabels,
    );

    expect(
      specificationOf(overview)?.specs.find(
        (spec) => spec.label === 'File count',
      )?.value,
    ).toBe('2');
  });

  it('renders no per-file rows — the files live in the Content tab picker', () => {
    const overview = buildSkillOverview(
      makeSkill(),
      [makeFile('SKILL.md'), makeFile('scripts/run.py')],
      undefined,
      overviewLabels,
    );

    const labels = specificationOf(overview)?.specs.map((spec) => spec.label);
    expect(labels).toEqual(['Updated', 'File count']);
  });
});

describe('buildSkillContentTree', () => {
  const fileNode = (tree: ReturnType<typeof buildSkillContentTree>[number]) =>
    tree.type === CatalogContentNodeType.File ? tree : undefined;
  const folderNode = (
    tree: ReturnType<typeof buildSkillContentTree>[number],
  ) => (tree.type === CatalogContentNodeType.Folder ? tree : undefined);

  it('returns an empty tree for an empty listing', () => {
    expect(buildSkillContentTree([], '')).toEqual([]);
  });

  it('places a root-level file directly under the root', () => {
    const tree = buildSkillContentTree([makeFile('SKILL.md')], '');

    expect(tree).toEqual([
      { type: CatalogContentNodeType.File, id: 'SKILL.md', name: 'SKILL.md' },
    ]);
  });

  it('builds a two-level tree from a flat listing', () => {
    const tree = buildSkillContentTree(
      [
        makeFile('SKILL.md'),
        makeFile('scripts', SkillMetadataItemDtoNodeTypeEnum.Folder),
        makeFile('scripts/run.py'),
      ],
      '',
    );

    const scripts = folderNode(tree.find((node) => node.id === 'scripts')!);
    expect(scripts?.items).toEqual([
      {
        type: CatalogContentNodeType.File,
        id: 'scripts/run.py',
        name: 'run.py',
      },
    ]);
  });

  /* No 'agents' folder entry is ever listed — its own path is implied only by the nested file. */
  it('synthesizes an implicit intermediate folder a nested file implies but the listing never enumerated', () => {
    const tree = buildSkillContentTree(
      [makeFile('SKILL.md'), makeFile('agents/analyzer.md')],
      '',
    );

    const agents = folderNode(tree.find((node) => node.id === 'agents')!);
    expect(agents?.name).toBe('agents');
    expect(agents?.items).toEqual([
      {
        type: CatalogContentNodeType.File,
        id: 'agents/analyzer.md',
        name: 'analyzer.md',
      },
    ]);
  });

  describe('empty-folder markers', () => {
    const countFiles = (
      nodes: ReturnType<typeof buildSkillContentTree>,
    ): number =>
      nodes.reduce(
        (count, node) =>
          count +
          (node.type === CatalogContentNodeType.File
            ? 1
            : countFiles(node.items)),
        0,
      );

    it('shows a marked folder as an empty folder with no marker row', () => {
      const tree = buildSkillContentTree(
        [makeFile('SKILL.md'), makeFile('docs/.dial_folder')],
        '',
      );

      expect(tree).toEqual([
        { type: CatalogContentNodeType.File, id: 'SKILL.md', name: 'SKILL.md' },
        {
          type: CatalogContentNodeType.Folder,
          id: 'docs',
          name: 'docs',
          items: [],
        },
      ]);
    });

    it('leaves the marker out of the file count', () => {
      const tree = buildSkillContentTree(
        [
          makeFile('SKILL.md'),
          makeFile('docs/.dial_folder'),
          makeFile('scripts/run.py'),
        ],
        '',
      );

      expect(countFiles(tree)).toBe(2);
    });

    it('hides a Core-prefixed marker', () => {
      const tree = buildSkillContentTree(
        [
          makeFile('revenue-skill/files/SKILL.md'),
          makeFile('revenue-skill/files/docs/.dial_folder'),
        ],
        'revenue-skill',
      );

      const docs = folderNode(tree.find((node) => node.id === 'docs')!);
      expect(docs?.items).toEqual([]);
      expect(countFiles(tree)).toBe(1);
    });

    it('ignores a root-level marker', () => {
      const tree = buildSkillContentTree(
        [makeFile('SKILL.md'), makeFile('.dial_folder')],
        '',
      );

      expect(tree.map((node) => node.id)).toEqual(['SKILL.md']);
    });
  });

  it('still shows an explicit empty folder entry, with no items', () => {
    const tree = buildSkillContentTree(
      [
        makeFile('SKILL.md'),
        makeFile('assets', SkillMetadataItemDtoNodeTypeEnum.Folder),
      ],
      '',
    );

    const assets = folderNode(tree.find((node) => node.id === 'assets')!);
    expect(assets?.items).toEqual([]);
  });

  it('keeps two same-named files in different folders as distinct nodes', () => {
    const tree = buildSkillContentTree(
      [makeFile('SKILL.md'), makeFile('a/run.py'), makeFile('b/run.py')],
      '',
    );

    const a = folderNode(tree.find((node) => node.id === 'a')!);
    const b = folderNode(tree.find((node) => node.id === 'b')!);
    expect(fileNode(a!.items[0])?.id).toBe('a/run.py');
    expect(fileNode(b!.items[0])?.id).toBe('b/run.py');
  });

  /* The manifest is the file the panel opens on, so it heads the root regardless of name. */
  it('sorts the manifest first at the root, then the rest alphabetically', () => {
    const tree = buildSkillContentTree(
      [
        makeFile('scripts', SkillMetadataItemDtoNodeTypeEnum.Folder),
        makeFile('analyzer.md'),
        makeFile('SKILL.md'),
      ],
      '',
    );

    expect(tree.map((node) => node.id)).toEqual([
      'SKILL.md',
      'analyzer.md',
      'scripts',
    ]);
  });

  /*
   * Core lists a skill's files under its own path and an internal `files`
   * storage directory (e.g. `address-current-branch-review/files/SKILL.md`).
   * Neither should appear as a wrapping node in the displayed tree — the
   * panel already represents "inside this skill".
   */
  it('strips the skill path and internal files directory from every node', () => {
    const skillPath = 'address-current-branch-review';
    const tree = buildSkillContentTree(
      [
        makeFile(`${skillPath}/files`, SkillMetadataItemDtoNodeTypeEnum.Folder),
        makeFile(`${skillPath}/files/SKILL.md`),
        makeFile(`${skillPath}/files/agents/analyzer.md`),
      ],
      skillPath,
    );

    expect(tree.map((node) => node.id)).toEqual([
      `${skillPath}/files/SKILL.md`,
      'agents',
    ]);
    const agents = folderNode(tree.find((node) => node.name === 'agents')!);
    expect(fileNode(agents!.items[0])).toEqual({
      type: CatalogContentNodeType.File,
      id: `${skillPath}/files/agents/analyzer.md`,
      name: 'analyzer.md',
    });
  });

  it('never mistakes a grouping folder for a file', () => {
    const tree = buildSkillContentTree(
      [
        makeFile('SKILL.md'),
        makeFile('scripts', SkillMetadataItemDtoNodeTypeEnum.Folder),
      ],
      '',
    );

    const scripts = tree.find((node) => node.id === 'scripts');
    expect(scripts?.type).toBe(CatalogContentNodeType.Folder);
  });

  /* The id stays opaque until the app-edge download adapter receives it. */
  it('uses the listing entry path verbatim as the file id, through at least one nested level', () => {
    const tree = buildSkillContentTree([makeFile('scripts/run.py')], '');

    const scripts = folderNode(tree[0]);
    expect(fileNode(scripts!.items[0])).toEqual({
      type: CatalogContentNodeType.File,
      id: 'scripts/run.py',
      name: 'run.py',
    });
  });
});

describe('resolveSkillFileDownloadPath', () => {
  it.each([
    [
      'keeps a file-relative nested path unchanged',
      { fileId: 'scripts/run.py', expected: 'scripts/run.py' },
    ],
    [
      'removes the skill files-root prefix returned by Core',
      {
        fileId: 'address-current-branch-review/files/openai.yaml',
        expected: 'openai.yaml',
      },
    ],
    [
      'removes a files-root prefix without a skill-path prefix',
      { fileId: 'files/docs/notes.md', expected: 'docs/notes.md' },
    ],
  ])('%s', (_name, { fileId, expected }) => {
    expect(
      resolveSkillFileDownloadPath(fileId, 'address-current-branch-review'),
    ).toBe(expected);
  });

  it('rejects folder-root ids because they are not downloadable files', () => {
    expect(
      resolveSkillFileDownloadPath(
        'address-current-branch-review/files',
        'address-current-branch-review',
      ),
    ).toBeNull();
    expect(
      resolveSkillFileDownloadPath('', 'address-current-branch-review'),
    ).toBeNull();
  });
});

describe('resolveSkillManifestFileId', () => {
  it('keeps a file-relative manifest id unchanged', () => {
    expect(
      resolveSkillManifestFileId([makeFile('SKILL.md')], 'revenue-skill'),
    ).toBe('SKILL.md');
  });

  it('returns the verbatim manifest id when Core prefixes the skill files root', () => {
    const manifestPath = 'team-a/docs-helper/files/SKILL.md';

    expect(
      resolveSkillManifestFileId(
        [makeFile(manifestPath)],
        'team-a/docs-helper',
      ),
    ).toBe(manifestPath);
  });

  it('does not mistake a nested supporting manifest for the base file', () => {
    expect(
      resolveSkillManifestFileId(
        [makeFile('docs/SKILL.md'), makeFile('SKILL.md')],
        'revenue-skill',
      ),
    ).toBe('SKILL.md');
  });
});

describe('readSkillFileBytes', () => {
  it('returns the response body as bytes when within the size cap', async () => {
    const body = 'hello world';
    const response = new Response(body, {
      headers: { 'content-length': String(body.length) },
    });

    const bytes = await readSkillFileBytes(response);

    expect(bytes).not.toBeNull();
    expect(new TextDecoder().decode(bytes!)).toBe(body);
  });

  it('short-circuits before reading when the declared content-length exceeds the cap', async () => {
    const response = new Response('irrelevant', {
      headers: {
        'content-length': String(SKILL_MANIFEST_MAX_BYTES + 1),
      },
    });
    const arrayBufferSpy = vi.spyOn(response, 'arrayBuffer');

    const bytes = await readSkillFileBytes(response);

    expect(bytes).toBeNull();
    expect(arrayBufferSpy).not.toHaveBeenCalled();
  });

  it('rejects an oversized body when no declared length is present', async () => {
    const oversized = 'a'.repeat(SKILL_MANIFEST_MAX_BYTES + 1);
    const response = new Response(oversized);

    const bytes = await readSkillFileBytes(response);

    expect(bytes).toBeNull();
  });
});

describe('readSkillManifest', () => {
  it('decodes the response body as text', async () => {
    const response = new Response('# Instructions', {
      headers: { 'content-length': '14' },
    });

    expect(await readSkillManifest(response)).toBe('# Instructions');
  });

  it('returns null for an oversized manifest, applying the same guard as readSkillFileBytes', async () => {
    const response = new Response('irrelevant', {
      headers: {
        'content-length': String(SKILL_MANIFEST_MAX_BYTES + 1),
      },
    });

    expect(await readSkillManifest(response)).toBeNull();
  });
});

describe('readSkillFilePreviewBytes', () => {
  it('returns the response body as bytes when within the manifest cap', async () => {
    const body = 'hello world';
    const response = new Response(body, {
      headers: { 'content-length': String(body.length) },
    });

    expect(
      new TextDecoder().decode(await readSkillFilePreviewBytes(response)),
    ).toBe(body);
  });

  it('reads an oversized body in full instead of returning null', async () => {
    const oversized = 'a'.repeat(SKILL_MANIFEST_MAX_BYTES + 1);
    const response = new Response(oversized, {
      headers: { 'content-length': String(oversized.length) },
    });

    const bytes = await readSkillFilePreviewBytes(response);

    expect(bytes.byteLength).toBe(SKILL_MANIFEST_MAX_BYTES + 1);
  });
});
