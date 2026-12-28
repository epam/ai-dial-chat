import {
  type ProjectDetailsDto,
  ProjectSource as ProjectSourceDto,
} from '@epam/ai-dial-chat-api-client';
import { FilterTab } from '@epam/ai-dial-chat-shared';
import { ProjectSource } from '@epam/ai-dial-projects';
import { describe, expect, it } from 'vitest';
import {
  mapProjectArtifactsToOutputs,
  mapProjectDetailsToViewModel,
  mapProjectDtoToItem,
  mapProjectSourceToFilterTab,
  mapStoredContextFiles,
} from '../project-mapping';

const dto = {
  id: 'projects/b/alpha',
  name: 'alpha',
  bucket: 'b',
  path: 'alpha',
  source: ProjectSourceDto.Personal,
};

describe('mapProjectDtoToItem', () => {
  it('keeps the id and name and uses the update time', () => {
    expect(mapProjectDtoToItem({ ...dto, createdAt: 1, updatedAt: 2 })).toEqual(
      {
        id: 'projects/b/alpha',
        name: 'alpha',
        source: ProjectSource.Personal,
        updatedAt: 2,
      },
    );
  });

  it('keeps the grouping folder path for the card folder path', () => {
    expect(
      mapProjectDtoToItem({ ...dto, parentPath: 'marketing/2026' }).parentPath,
    ).toBe('marketing/2026');
  });

  it('falls back to the creation time when the update time is missing', () => {
    expect(mapProjectDtoToItem({ ...dto, createdAt: 1 }).updatedAt).toBe(1);
  });

  it('leaves the date unset when neither time is present', () => {
    expect(mapProjectDtoToItem(dto).updatedAt).toBeUndefined();
  });

  it.each([
    [ProjectSourceDto.Personal, ProjectSource.Personal],
    [ProjectSourceDto.Shared, ProjectSource.Shared],
    [ProjectSourceDto.Organization, ProjectSource.Organization],
  ])('maps the %s source onto the lib source', (source, expected) => {
    expect(mapProjectDtoToItem({ ...dto, source }).source).toBe(expected);
  });
});

describe('mapProjectDetailsToViewModel', () => {
  const details = {
    ...dto,
    description: 'About',
    instructions: '## Steps',
    contextFiles: [
      { name: 'tickets.csv', size: 2048 },
      { name: 'survey.xlsx', size: 4096 },
      { name: 'blob', size: 1 },
    ],
    etag: '"e1"',
    contentVersion: '"cv1"',
    conversationCount: 0,
    canEdit: true,
    canManage: true,
  };

  it('keeps the texts and infers each context file type from its name', () => {
    expect(mapProjectDetailsToViewModel(details)).toEqual({
      name: 'alpha',
      description: 'About',
      instructions: '## Steps',
      contextFiles: [
        { name: 'tickets.csv', contentType: 'text/csv' },
        /* No known MIME type: left empty so the card labels it `.xlsx`, not `.bin`. */
        { name: 'survey.xlsx', contentType: '' },
        { name: 'blob', contentType: '' },
      ],
    });
  });
});

describe('mapStoredContextFiles', () => {
  it('labels a stored file whose extension has no known MIME type by its own extension', () => {
    const [csv, xlsx] = mapStoredContextFiles({
      contextFiles: [
        { name: 'tickets.csv', size: 2048 },
        { name: 'survey.xlsx', size: 14723 },
      ],
    } as ProjectDetailsDto);

    expect(csv).toMatchObject({
      id: 'stored:tickets.csv',
      contentType: 'text/csv',
      size: 2048,
      isStored: true,
    });
    /* Empty, not octet-stream, so the card labels it `.xlsx` rather than `.bin`. */
    expect(xlsx.contentType).toBe('');
  });
});

describe('mapProjectArtifactsToOutputs', () => {
  it('keeps the listing order and infers each content type from the name', () => {
    expect(
      mapProjectArtifactsToOutputs([
        { name: 'summary.md', updatedAt: 3, author: 'Jane Doe' },
        { name: 'report.pdf', updatedAt: 2 },
        { name: 'raw.unknownext' },
      ]),
    ).toEqual([
      { id: 'summary.md', name: 'summary.md', contentType: 'text/markdown' },
      { id: 'report.pdf', name: 'report.pdf', contentType: 'application/pdf' },
      { id: 'raw.unknownext', name: 'raw.unknownext', contentType: '' },
    ]);
  });

  it('separates display names from duplicate-basename identities and accepts legacy paths', () => {
    expect(
      mapProjectArtifactsToOutputs([
        { name: 'report.pdf', path: 'run-1/report.pdf' },
        { name: 'report.pdf', path: 'run-2/report.pdf' },
        { name: 'run-3/report.pdf' },
      ]),
    ).toEqual([
      {
        id: 'run-1/report.pdf',
        name: 'report.pdf',
        contentType: 'application/pdf',
      },
      {
        id: 'run-2/report.pdf',
        name: 'report.pdf',
        contentType: 'application/pdf',
      },
      {
        id: 'run-3/report.pdf',
        name: 'report.pdf',
        contentType: 'application/pdf',
      },
    ]);
  });

  it.each(['work/test_presentation.json', 'outputs/r1/test_presentation.pptx'])(
    'shows only the filename of the task output %s',
    (suffix) => {
      const path = `3f9c2a7e5b1d4e8f9a6c0d2b7e4f1a85/task/8d2e6b1f4a9c47e3b5d0f8a2c6e91b47/${suffix}`;
      const [output] = mapProjectArtifactsToOutputs([{ name: path }]);
      expect(output.id).toBe(path);
      expect(output.name).toBe(suffix.split('/').pop());
    },
  );
});

describe('mapProjectSourceToFilterTab', () => {
  it('maps each project source onto its Origin tab', () => {
    expect(mapProjectSourceToFilterTab(ProjectSourceDto.Personal)).toBe(
      FilterTab.MyChats,
    );
    expect(mapProjectSourceToFilterTab(ProjectSourceDto.Shared)).toBe(
      FilterTab.Shared,
    );
    expect(mapProjectSourceToFilterTab(ProjectSourceDto.Organization)).toBe(
      FilterTab.Organization,
    );
  });
});
