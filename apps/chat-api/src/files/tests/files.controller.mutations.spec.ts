import {
  ConflictException,
  INestApplication,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_USER, buildApp } from './files-controller.fixtures';

describe('FilesController — createFolder', () => {
  let app: INestApplication;
  let service: {
    uploadFile: ReturnType<typeof vi.fn>;
    downloadFile: ReturnType<typeof vi.fn>;
    listFiles: ReturnType<typeof vi.fn>;
    createFolder: ReturnType<typeof vi.fn>;
  };

  const MOCK_FOLDER_RESPONSE = {
    name: 'reports',
    path: 'reports/',
    parentPath: '',
    bucket: 'my-bucket',
    nodeType: 'folder',
    folderId: 'my-bucket:reports/',
  };

  beforeEach(async () => {
    service = {
      uploadFile: vi.fn(),
      downloadFile: vi.fn(),
      listFiles: vi.fn(),
      createFolder: vi.fn().mockResolvedValue(MOCK_FOLDER_RESPONSE),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it('returns 201 with CreateFolderResponseDto on success', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/files/folders')
      .send({ bucket: 'my-bucket', name: 'reports' })
      .expect(201);

    expect(res.body).toEqual(MOCK_FOLDER_RESPONSE);
    expect(service.createFolder).toHaveBeenCalledWith(
      'my-bucket',
      '',
      'reports',
      TEST_USER.at,
    );
  });

  it('returns 201 with parentPath when provided', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/folders')
      .send({ bucket: 'my-bucket', parentPath: 'parent/', name: 'child' })
      .expect(201);

    expect(service.createFolder).toHaveBeenCalledWith(
      'my-bucket',
      'parent/',
      'child',
      TEST_USER.at,
    );
  });

  it('returns 400 for missing name', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/folders')
      .send({ bucket: 'my-bucket' })
      .expect(400);
    expect(service.createFolder).not.toHaveBeenCalled();
  });

  it('returns 201 for a hidden folder name starting with a dot', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/folders')
      .send({ bucket: 'my-bucket', name: '.hidden' })
      .expect(201);
    expect(service.createFolder).toHaveBeenCalledWith(
      'my-bucket',
      '',
      '.hidden',
      TEST_USER.at,
    );
  });

  it.each(['.', '..', '...'])(
    'returns 400 for name consisting only of dots (%s)',
    async (name) => {
      await request(app.getHttpServer())
        .post('/api/v1/files/folders')
        .send({ bucket: 'my-bucket', name })
        .expect(400);
      expect(service.createFolder).not.toHaveBeenCalled();
    },
  );

  it('returns 400 for name containing slash', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/folders')
      .send({ bucket: 'my-bucket', name: 'a/b' })
      .expect(400);
    expect(service.createFolder).not.toHaveBeenCalled();
  });

  it('returns 400 for reserved marker name', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/folders')
      .send({ bucket: 'my-bucket', name: '.dial_folder' })
      .expect(400);
    expect(service.createFolder).not.toHaveBeenCalled();
  });

  it('returns 409 when service throws ConflictException', async () => {
    service.createFolder.mockRejectedValue(new ConflictException());
    await request(app.getHttpServer())
      .post('/api/v1/files/folders')
      .send({ bucket: 'my-bucket', name: 'reports' })
      .expect(409);
  });

  it('returns 401 when service throws UnauthorizedException', async () => {
    service.createFolder.mockRejectedValue(new UnauthorizedException());
    await request(app.getHttpServer())
      .post('/api/v1/files/folders')
      .send({ bucket: 'my-bucket', name: 'reports' })
      .expect(401);
  });

  it('returns 503 when service throws ServiceUnavailableException', async () => {
    service.createFolder.mockRejectedValue(new ServiceUnavailableException());
    await request(app.getHttpServer())
      .post('/api/v1/files/folders')
      .send({ bucket: 'my-bucket', name: 'reports' })
      .expect(503);
  });
});

describe('FilesController — deleteFiles', () => {
  const MOCK_DELETE_RESPONSE = {
    results: [
      { path: 'reports/q1.pdf', success: true },
      { path: 'old-data/', success: true },
    ],
  };

  let app: INestApplication;
  let service: { deleteFiles: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    service = {
      deleteFiles: vi.fn().mockResolvedValue(MOCK_DELETE_RESPONSE),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it('returns 200 with results array on success', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/files/delete')
      .send({
        items: [
          {
            bucket: 'user-files',
            path: 'reports/q1.pdf',
            name: 'q1.pdf',
            nodeType: 'item',
          },
          {
            bucket: 'user-files',
            path: 'old-data/',
            name: 'old-data',
            nodeType: 'folder',
          },
        ],
      })
      .expect(200);

    expect(res.body).toEqual(MOCK_DELETE_RESPONSE);
    expect(service.deleteFiles).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ path: 'reports/q1.pdf', nodeType: 'item' }),
        expect.objectContaining({ path: 'old-data/', nodeType: 'folder' }),
      ]),
      TEST_USER.at,
    );
  });

  it('returns 400 when items array is missing', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/delete')
      .send({})
      .expect(400);
    expect(service.deleteFiles).not.toHaveBeenCalled();
  });

  it('returns 400 when items array is empty', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/delete')
      .send({ items: [] })
      .expect(400);
    expect(service.deleteFiles).not.toHaveBeenCalled();
  });

  it('returns 401 when service throws UnauthorizedException', async () => {
    service.deleteFiles.mockRejectedValue(new UnauthorizedException());
    await request(app.getHttpServer())
      .post('/api/v1/files/delete')
      .send({
        items: [
          {
            bucket: 'user-files',
            path: 'file.pdf',
            name: 'file.pdf',
            nodeType: 'item',
          },
        ],
      })
      .expect(401);
  });
});

describe('FilesController — renameFiles', () => {
  const MOCK_RENAME_RESPONSE = {
    results: [
      {
        sourcePath: 'reports/q1.pdf',
        destinationPath: 'reports/q1-renamed.pdf',
        success: true,
      },
    ],
  };

  let app: INestApplication;
  let service: { renameFiles: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    service = {
      renameFiles: vi.fn().mockResolvedValue(MOCK_RENAME_RESPONSE),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it('returns 200 with results array for a valid single-file rename', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/files/rename')
      .send({
        items: [
          {
            bucket: 'user-files',
            sourcePath: 'reports/q1.pdf',
            destinationPath: 'reports/q1-renamed.pdf',
            nodeType: 'item',
            name: 'q1-renamed.pdf',
          },
        ],
      })
      .expect(200);

    expect(res.body).toEqual(MOCK_RENAME_RESPONSE);
    expect(service.renameFiles).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          sourcePath: 'reports/q1.pdf',
          destinationPath: 'reports/q1-renamed.pdf',
          nodeType: 'item',
        }),
      ]),
      TEST_USER.at,
    );
  });

  it('returns 200 with results array for a valid folder rename', async () => {
    service.renameFiles.mockResolvedValue({
      results: [
        {
          sourcePath: 'reports/',
          destinationPath: 'archived/',
          success: true,
        },
      ],
    });

    const res = await request(app.getHttpServer())
      .post('/api/v1/files/rename')
      .send({
        items: [
          {
            bucket: 'user-files',
            sourcePath: 'reports/',
            destinationPath: 'archived/',
            nodeType: 'folder',
            name: 'archived',
          },
        ],
      })
      .expect(200);

    expect(res.body.results[0]).toMatchObject({ success: true });
  });

  it('returns 400 when items array is missing', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/rename')
      .send({})
      .expect(400);
    expect(service.renameFiles).not.toHaveBeenCalled();
  });

  it('returns 400 when items array is empty', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/rename')
      .send({ items: [] })
      .expect(400);
    expect(service.renameFiles).not.toHaveBeenCalled();
  });

  it('returns 400 when items array exceeds 100 entries', async () => {
    const items = Array.from({ length: 101 }, (_, i) => ({
      bucket: 'user-files',
      sourcePath: `file${i}.pdf`,
      destinationPath: `file${i}-renamed.pdf`,
      nodeType: 'item',
      name: `file${i}-renamed.pdf`,
    }));

    await request(app.getHttpServer())
      .post('/api/v1/files/rename')
      .send({ items })
      .expect(400);
    expect(service.renameFiles).not.toHaveBeenCalled();
  });

  it('returns 400 when the destination is the reserved marker name', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/rename')
      .send({
        items: [
          {
            bucket: 'user-files',
            sourcePath: 'reports/notes',
            destinationPath: 'reports/.dial_folder',
            nodeType: 'item',
            name: '.dial_folder',
          },
        ],
      })
      .expect(400);
    expect(service.renameFiles).not.toHaveBeenCalled();
  });

  it('returns 401 when service throws UnauthorizedException', async () => {
    service.renameFiles.mockRejectedValue(new UnauthorizedException());
    await request(app.getHttpServer())
      .post('/api/v1/files/rename')
      .send({
        items: [
          {
            bucket: 'user-files',
            sourcePath: 'file.pdf',
            destinationPath: 'file-renamed.pdf',
            nodeType: 'item',
            name: 'file-renamed.pdf',
          },
        ],
      })
      .expect(401);
  });
});

describe('FilesController — copyFiles', () => {
  const MOCK_COPY_RESPONSE = {
    results: [
      {
        sourcePath: 'reports/q1.pdf',
        destinationPath: 'archive/q1.pdf',
        success: true,
      },
    ],
  };

  let app: INestApplication;
  let service: { copyFiles: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    service = {
      copyFiles: vi.fn().mockResolvedValue(MOCK_COPY_RESPONSE),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it('returns 200 with results array for a valid single-file copy', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/files/copy')
      .send({
        items: [
          {
            bucket: 'user-files',
            sourcePath: 'reports/q1.pdf',
            destinationPath: 'archive/q1.pdf',
            overwrite: true,
            nodeType: 'item',
            name: 'q1.pdf',
          },
        ],
      })
      .expect(200);

    expect(res.body).toEqual(MOCK_COPY_RESPONSE);
    expect(service.copyFiles).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          sourcePath: 'reports/q1.pdf',
          destinationPath: 'archive/q1.pdf',
          overwrite: true,
          nodeType: 'item',
        }),
      ]),
      TEST_USER.at,
    );
  });

  it('returns 200 with results array for a valid folder copy', async () => {
    service.copyFiles.mockResolvedValue({
      results: [
        {
          sourcePath: 'reports/',
          destinationPath: 'archive/reports/',
          success: true,
        },
      ],
    });

    const res = await request(app.getHttpServer())
      .post('/api/v1/files/copy')
      .send({
        items: [
          {
            bucket: 'user-files',
            sourcePath: 'reports/',
            destinationPath: 'archive/reports/',
            nodeType: 'folder',
            name: 'reports',
          },
        ],
      })
      .expect(200);

    expect(res.body.results[0]).toMatchObject({ success: true });
  });

  it('returns 400 when items array is empty', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/copy')
      .send({ items: [] })
      .expect(400);
    expect(service.copyFiles).not.toHaveBeenCalled();
  });

  it('returns 400 when items array exceeds 100 entries', async () => {
    const items = Array.from({ length: 101 }, (_, i) => ({
      bucket: 'user-files',
      sourcePath: `file${i}.pdf`,
      destinationPath: `archive/file${i}.pdf`,
      nodeType: 'item',
      name: `file${i}.pdf`,
    }));

    await request(app.getHttpServer())
      .post('/api/v1/files/copy')
      .send({ items })
      .expect(400);
    expect(service.copyFiles).not.toHaveBeenCalled();
  });

  it('returns 400 when the destination is the reserved marker name', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/copy')
      .send({
        items: [
          {
            bucket: 'user-files',
            sourcePath: 'reports/notes',
            destinationPath: 'reports/.dial_folder',
            overwrite: false,
            nodeType: 'item',
            name: '.dial_folder',
          },
        ],
      })
      .expect(400);
    expect(service.copyFiles).not.toHaveBeenCalled();
  });

  it('returns 401 when service throws UnauthorizedException', async () => {
    service.copyFiles.mockRejectedValue(new UnauthorizedException());
    await request(app.getHttpServer())
      .post('/api/v1/files/copy')
      .send({
        items: [
          {
            bucket: 'user-files',
            sourcePath: 'file.pdf',
            destinationPath: 'archive/file.pdf',
            nodeType: 'item',
            name: 'file.pdf',
          },
        ],
      })
      .expect(401);
  });
});

describe('FilesController — moveFiles', () => {
  const MOCK_MOVE_RESPONSE = {
    results: [
      {
        sourcePath: 'inbox/draft.pdf',
        destinationPath: 'reports/draft.pdf',
        success: true,
      },
    ],
  };

  let app: INestApplication;
  let service: { moveFiles: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    service = {
      moveFiles: vi.fn().mockResolvedValue(MOCK_MOVE_RESPONSE),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it('returns 200 with results array for a valid single-file move', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/files/move')
      .send({
        items: [
          {
            bucket: 'user-files',
            sourcePath: 'inbox/draft.pdf',
            destinationPath: 'reports/draft.pdf',
            overwrite: true,
            nodeType: 'item',
            name: 'draft.pdf',
          },
        ],
      })
      .expect(200);

    expect(res.body).toEqual(MOCK_MOVE_RESPONSE);
    expect(service.moveFiles).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          sourcePath: 'inbox/draft.pdf',
          destinationPath: 'reports/draft.pdf',
          overwrite: true,
          nodeType: 'item',
        }),
      ]),
      TEST_USER.at,
    );
  });

  it('returns 200 with results array for a valid folder move', async () => {
    service.moveFiles.mockResolvedValue({
      results: [
        {
          sourcePath: 'drafts/',
          destinationPath: 'final/drafts/',
          success: true,
        },
      ],
    });

    const res = await request(app.getHttpServer())
      .post('/api/v1/files/move')
      .send({
        items: [
          {
            bucket: 'user-files',
            sourcePath: 'drafts/',
            destinationPath: 'final/drafts/',
            nodeType: 'folder',
            name: 'drafts',
          },
        ],
      })
      .expect(200);

    expect(res.body.results[0]).toMatchObject({ success: true });
  });

  it('returns 400 when items array is empty', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/move')
      .send({ items: [] })
      .expect(400);
    expect(service.moveFiles).not.toHaveBeenCalled();
  });

  it('returns 400 when items array exceeds 100 entries', async () => {
    const items = Array.from({ length: 101 }, (_, i) => ({
      bucket: 'user-files',
      sourcePath: `file${i}.pdf`,
      destinationPath: `moved/file${i}.pdf`,
      nodeType: 'item',
      name: `file${i}.pdf`,
    }));

    await request(app.getHttpServer())
      .post('/api/v1/files/move')
      .send({ items })
      .expect(400);
    expect(service.moveFiles).not.toHaveBeenCalled();
  });

  it('returns 400 when the destination is the reserved marker name', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/move')
      .send({
        items: [
          {
            bucket: 'user-files',
            sourcePath: 'reports/notes',
            destinationPath: 'reports/.dial_folder',
            overwrite: false,
            nodeType: 'item',
            name: '.dial_folder',
          },
        ],
      })
      .expect(400);
    expect(service.moveFiles).not.toHaveBeenCalled();
  });

  it('returns 401 when service throws UnauthorizedException', async () => {
    service.moveFiles.mockRejectedValue(new UnauthorizedException());
    await request(app.getHttpServer())
      .post('/api/v1/files/move')
      .send({
        items: [
          {
            bucket: 'user-files',
            sourcePath: 'file.pdf',
            destinationPath: 'moved/file.pdf',
            nodeType: 'item',
            name: 'file.pdf',
          },
        ],
      })
      .expect(401);
  });
});
