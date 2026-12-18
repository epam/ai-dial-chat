import { BadGatewayException, Logger, NotFoundException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DialClientService } from '../../dial/dial-client.service';
import { ProjectArtifactsListService } from '../artifacts/projects-artifacts-list.service';
import { parseProjectId } from '../utils/project-id.util';

const PROJECT = parseProjectId('projects/a1b2c3/q4-launch')!;

const listing = (items: unknown[], nextToken?: string) => ({
  data: { items, ...(nextToken ? { nextToken } : {}) },
  error: undefined,
  response: new Response(null, { status: 200 }),
});

const failure = (status: number) => ({
  data: undefined,
  error: { message: 'failed' },
  response: new Response(null, { status }),
});

const file = (path: string, updatedAt?: number, author = 'Jane Doe') => ({
  name: path.slice(path.lastIndexOf('/') + 1),
  url: artifactUrl(path),
  nodeType: 'ITEM',
  author,
  ...(updatedAt != null ? { updatedAt } : {}),
});

const artifactUrl = (path: string): string =>
  `${PROJECT.id}/files/artifacts/${path.split('/').map(encodeURIComponent).join('/')}`;

const makeService = (responses: unknown[]) => {
  const queue = [...responses];
  const client = {
    listProjectFileMetadata: vi.fn(async () => queue.shift()),
  };
  const service = new ProjectArtifactsListService({
    client,
  } as unknown as DialClientService);
  return { service, client };
};

describe('ProjectArtifactsListService', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lists the outputs newest first, then by name', async () => {
    const { service, client } = makeService([
      listing([
        file('report.pdf', 100),
        file('summary.md', 300),
        file('deck.pptx', 200),
        file('b.csv', 50),
        file('a.csv', 50),
      ]),
    ]);

    const result = await service.listArtifacts(PROJECT, 'token', 'a1b2c3');

    expect(result.items.map((item) => item.path)).toEqual([
      'summary.md',
      'deck.pptx',
      'report.pdf',
      'a.csv',
      'b.csv',
    ]);
    expect(result.items[0]).toEqual({
      name: 'summary.md',
      path: 'summary.md',
      updatedAt: 300,
      author: 'Jane Doe',
    });
    expect(client.listProjectFileMetadata).toHaveBeenCalledWith(
      'a1b2c3',
      'q4-launch',
      'artifacts/',
      expect.objectContaining({
        headers: { Authorization: 'Bearer token' },
        params: { query: { limit: 1000, recursive: true } },
      }),
    );
  });

  it('omits the time and author when Core sends none', async () => {
    const { service } = makeService([
      listing([
        { name: 'raw.bin', url: artifactUrl('raw.bin'), nodeType: 'ITEM' },
      ]),
    ]);

    const result = await service.listArtifacts(PROJECT, 'token', 'a1b2c3');

    expect(result.items).toEqual([{ name: 'raw.bin', path: 'raw.bin' }]);
  });

  it('does not list nested folders', async () => {
    const { service } = makeService([
      listing([file('report.pdf', 1), { name: 'run-1', nodeType: 'FOLDER' }]),
    ]);

    const result = await service.listArtifacts(PROJECT, 'token', 'a1b2c3');

    expect(result.items.map((item) => item.path)).toEqual(['report.pdf']);
  });

  it('preserves nested output paths and equal basenames in different folders', async () => {
    const { service } = makeService([
      listing([
        { ...file('report.pdf', 100), url: artifactUrl('run-2/report.pdf') },
        { ...file('report.pdf', 100), url: artifactUrl('run-1/report.pdf') },
        { ...file('data.csv', 200), url: artifactUrl('run-1/data.csv') },
        { name: 'run-1', nodeType: 'FOLDER' },
      ]),
    ]);

    const result = await service.listArtifacts(PROJECT, 'token', 'a1b2c3');

    expect(result.items.map((item) => item.path)).toEqual([
      'run-1/data.csv',
      'run-1/report.pdf',
      'run-2/report.pdf',
    ]);
    expect(result.items.map((item) => item.name)).toEqual([
      'data.csv',
      'report.pdf',
      'report.pdf',
    ]);
  });

  it.each(['projects', 'artifacts'])(
    'preserves a nested %s folder in canonical parent metadata',
    async (folder) => {
      const { service } = makeService([
        listing([
          {
            ...file('report.pdf'),
            url: undefined,
            parentPath: `${PROJECT.path}/files/artifacts/${folder}/run-1`,
          },
        ]),
      ]);
      const result = await service.listArtifacts(PROJECT, 'token', 'a1b2c3');
      expect(result.items).toEqual([
        {
          name: 'report.pdf',
          path: `${folder}/run-1/report.pdf`,
          author: 'Jane Doe',
        },
      ]);
    },
  );

  it('does not retarget a reserved files segment to another artifact', async () => {
    const { service } = makeService([
      listing([
        {
          ...file('report.pdf'),
          url: undefined,
          parentPath: `${PROJECT.path}/files/artifacts/files/run-1`,
        },
      ]),
    ]);
    await expect(
      service.listArtifacts(PROJECT, 'token', 'a1b2c3'),
    ).resolves.toEqual({ items: [] });
  });

  it('extracts filenames from long task output paths without losing their locations', async () => {
    const prefix =
      '3f9c2a7e5b1d4e8f9a6c0d2b7e4f1a85/task/8d2e6b1f4a9c47e3b5d0f8a2c6e91b47';
    const paths = [
      `${prefix}/work/test_presentation.json`,
      `${prefix}/outputs/r1/test_presentation.pptx`,
    ];
    const { service } = makeService([
      listing([
        file(paths[0], 1797336309663, 'Aliaksandr Kezik'),
        file(paths[1], 1797336309641, 'Aliaksandr Kezik'),
      ]),
    ]);
    const result = await service.listArtifacts(PROJECT, 'token', 'a1b2c3');
    expect(result.items).toEqual([
      {
        name: 'test_presentation.json',
        path: paths[0],
        updatedAt: 1797336309663,
        author: 'Aliaksandr Kezik',
      },
      {
        name: 'test_presentation.pptx',
        path: paths[1],
        updatedAt: 1797336309641,
        author: 'Aliaksandr Kezik',
      },
    ]);
  });

  it('orders timestamp ties by complete path rather than display name', async () => {
    const { service } = makeService([
      listing([file('b/a.pdf', 100), file('a/z.pdf', 100)]),
    ]);
    const result = await service.listArtifacts(PROJECT, 'token', 'a1b2c3');
    expect(result.items.map(({ name, path }) => ({ name, path }))).toEqual([
      { name: 'z.pdf', path: 'a/z.pdf' },
      { name: 'a.pdf', path: 'b/a.pdf' },
    ]);
  });

  it.each([
    '.env',
    '.dial_folder',
    '.cache/report.pdf',
    'run-1/.env',
    'run-1/.dial_folder',
    'run-1/.cache/report.pdf',
    'run-1/data/.cache/report.pdf',
  ])('excludes the hidden artifact path %s', async (path) => {
    const { service } = makeService([
      listing([
        { ...file(path.split('/').pop()!), url: artifactUrl(path) },
        file('report.v2.pdf'),
      ]),
    ]);

    const result = await service.listArtifacts(PROJECT, 'token', 'a1b2c3');

    expect(result.items.map((item) => item.path)).toEqual(['report.v2.pdf']);
  });

  it.each([
    'report.pdf',
    'run-1/report.pdf',
    '.env',
    'run-1/.cache/report.pdf',
  ])(
    'omits metadata without a locator rather than inventing an identity for %s',
    async (name) => {
      const { service } = makeService([
        listing([
          { name, nodeType: 'ITEM' },
          { name, url: undefined, parentPath: null, nodeType: 'ITEM' },
        ]),
      ]);

      const result = await service.listArtifacts(PROJECT, 'token', 'a1b2c3');

      expect(result.items).toEqual([]);
    },
  );

  it.each([
    `${PROJECT.path}/files/artifacts/run-1`,
    `${PROJECT.path}/files/artifacts/run-1/`,
  ])('preserves ancestry from the plain parent path %s', async (parentPath) => {
    const { service } = makeService([
      listing([{ ...file('report v2.pdf'), url: undefined, parentPath }]),
    ]);

    const result = await service.listArtifacts(PROJECT, 'token', 'a1b2c3');

    expect(result.items.map((item) => item.path)).toEqual([
      'run-1/report v2.pdf',
    ]);
  });

  it('lists a direct file from the canonical artifact-root parent', async () => {
    const { service } = makeService([
      listing([
        {
          ...file('report.pdf'),
          url: undefined,
          parentPath: `${PROJECT.path}/files/artifacts`,
        },
      ]),
    ]);
    const result = await service.listArtifacts(PROJECT, 'token', 'a1b2c3');
    expect(result.items).toEqual([
      { name: 'report.pdf', path: 'report.pdf', author: 'Jane Doe' },
    ]);
  });

  it('does not lose a hidden parent when the metadata name is visible', async () => {
    const { service } = makeService([
      listing([
        {
          ...file('report.pdf'),
          url: undefined,
          parentPath: `${PROJECT.path}/files/artifacts/run-1/.cache`,
        },
      ]),
    ]);

    await expect(
      service.listArtifacts(PROJECT, 'token', 'a1b2c3'),
    ).resolves.toEqual({
      items: [],
    });
  });

  it('uses the supplied URL instead of falling back to a visible parent or basename', async () => {
    const { service } = makeService([
      listing([
        {
          ...file('report.pdf'),
          parentPath: `${PROJECT.path}/files/artifacts/run-1`,
          url: `${PROJECT.id}/files/artifacts/run-1/%2Ecache/report.pdf`,
        },
      ]),
    ]);

    await expect(
      service.listArtifacts(PROJECT, 'token', 'a1b2c3'),
    ).resolves.toEqual({
      items: [],
    });
  });

  it('decodes only URL segments once and preserves repeated artifact folder names', async () => {
    const { service } = makeService([
      listing([
        {
          ...file('report v2.pdf'),
          url: artifactUrl('run 1/данные/artifacts/report v2.pdf'),
        },
      ]),
    ]);

    const result = await service.listArtifacts(PROJECT, 'token', 'a1b2c3');

    expect(result.items.map((item) => item.path)).toEqual([
      'run 1/данные/artifacts/report v2.pdf',
    ]);
  });

  it.each([
    `${PROJECT.id}/files/context/report.pdf`,
    'projects/other-bucket/q4-launch/files/artifacts/report.pdf',
    `${PROJECT.id}/files/artifacts-other/report.pdf`,
    `${PROJECT.id}/files/artifacts/%E0%A4%A.pdf`,
    `${PROJECT.id}/files/artifacts/../report.pdf`,
    `${PROJECT.id}/files/artifacts/run-1%2Freport.pdf`,
    `${PROJECT.id}/files/artifacts/run-1//report.pdf`,
    '',
  ])('omits an unusable URL without a basename fallback: %s', async (url) => {
    const { service } = makeService([
      listing([
        {
          ...file('report.pdf'),
          parentPath: `${PROJECT.path}/files/artifacts/run-1`,
          url,
        },
      ]),
    ]);

    await expect(
      service.listArtifacts(PROJECT, 'token', 'a1b2c3'),
    ).resolves.toEqual({
      items: [],
    });
  });

  it.each([
    `${PROJECT.path}/files/context`,
    'other-project/files/artifacts',
    `${PROJECT.path}/files/artifacts-other`,
    `${PROJECT.id}/files/artifacts`,
    'artifacts/run-1',
    'projects/run-1',
    'files/artifacts/run-1',
  ])(
    'omits an out-of-scope parent without a basename fallback: %s',
    async (parentPath) => {
      const { service } = makeService([
        listing([{ ...file('report.pdf'), url: undefined, parentPath }]),
      ]);

      await expect(
        service.listArtifacts(PROJECT, 'token', 'a1b2c3'),
      ).resolves.toEqual({
        items: [],
      });
    },
  );

  it('does not decode plain percent text into a different valid file name', async () => {
    const { service } = makeService([
      listing([
        {
          ...file('report%20v2.pdf'),
          url: undefined,
          parentPath: `${PROJECT.path}/files/artifacts/run-1`,
        },
        file('run-1/report%20v2.pdf'),
        {
          ...file('report%20v2.pdf'),
          url: artifactUrl('run-1/report%20v2.pdf'),
        },
        file('run-1/report v2.pdf'),
      ]),
    ]);

    const result = await service.listArtifacts(PROJECT, 'token', 'a1b2c3');

    expect(result.items.map((item) => item.path)).toEqual([
      'run-1/report v2.pdf',
    ]);
  });

  it.each([
    { name: 'report.pdf', parentPath: 42 },
    { name: 42, parentPath: `${PROJECT.path}/files/artifacts/run-1` },
    { name: true, parentPath: `${PROJECT.path}/files/artifacts/run-1` },
    { name: null, parentPath: `${PROJECT.path}/files/artifacts/run-1` },
    {
      name: 'nested/report.pdf',
      parentPath: `${PROJECT.path}/files/artifacts/run-1`,
    },
  ])(
    'omits malformed plain path metadata instead of coercing or throwing',
    async (metadata) => {
      const { service } = makeService([
        listing([{ nodeType: 'ITEM', ...metadata }]),
      ]);

      await expect(
        service.listArtifacts(PROJECT, 'token', 'a1b2c3'),
      ).resolves.toEqual({ items: [] });
    },
  );

  it('filters only below the artifact root, not hidden segments in the project path', async () => {
    const project = parseProjectId('projects/a1b2c3/.team/q4')!;
    const { service } = makeService([
      listing([
        {
          ...file('report.pdf'),
          url: `${project.id}/files/artifacts/run-1/report.pdf`,
        },
      ]),
    ]);

    const result = await service.listArtifacts(project, 'token', 'a1b2c3');

    expect(result.items.map((item) => item.path)).toEqual(['run-1/report.pdf']);
  });

  it.each([
    { items: [] },
    { items: [file('.env'), file('run-1/.cache/report.pdf')] },
  ])('continues through an empty or fully filtered page', async ({ items }) => {
    const { service, client } = makeService([
      listing(items, 't1'),
      listing([file('run-1/report.pdf', 200)]),
    ]);

    const result = await service.listArtifacts(PROJECT, 'token', 'a1b2c3');

    expect(result.items.map((item) => item.path)).toEqual(['run-1/report.pdf']);
    expect(client.listProjectFileMetadata).toHaveBeenCalledTimes(2);
    expect(client.listProjectFileMetadata).toHaveBeenLastCalledWith(
      'a1b2c3',
      'q4-launch',
      'artifacts/',
      expect.objectContaining({
        params: { query: { limit: 1000, recursive: true, token: 't1' } },
      }),
    );
  });

  it('lists none when the project has no artifacts folder', async () => {
    const { service } = makeService([failure(404)]);

    await expect(
      service.listArtifacts(PROJECT, 'token', 'a1b2c3'),
    ).resolves.toEqual({ items: [] });
  });

  it("follows Core's pages", async () => {
    const { service, client } = makeService([
      listing([file('a.csv', 1)], 't1'),
      listing([file('b.csv', 2)]),
    ]);

    const result = await service.listArtifacts(PROJECT, 'token', 'a1b2c3');

    expect(client.listProjectFileMetadata).toHaveBeenCalledTimes(2);
    expect(client.listProjectFileMetadata).toHaveBeenLastCalledWith(
      'a1b2c3',
      'q4-launch',
      'artifacts/',
      expect.objectContaining({
        params: { query: { limit: 1000, recursive: true, token: 't1' } },
      }),
    );
    expect(result.items.map((item) => item.path)).toEqual(['b.csv', 'a.csv']);
  });

  it("reports Core's 403 in the caller's own bucket as a missing project", async () => {
    const { service } = makeService([failure(403)]);

    await expect(
      service.listArtifacts(PROJECT, 'token', 'a1b2c3'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('maps an upstream failure to a gateway error', async () => {
    const { service } = makeService([failure(500)]);

    await expect(
      service.listArtifacts(PROJECT, 'token', 'a1b2c3'),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });
});
