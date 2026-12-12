import {
  BadGatewayException,
  ForbiddenException,
  HttpException,
  INestApplication,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TEST_USER,
  MOCK_LIST_RESPONSE,
  buildApp,
} from './files-controller.fixtures';

describe('FilesController — listFiles', () => {
  let app: INestApplication;
  let service: {
    uploadFile: ReturnType<typeof vi.fn>;
    downloadFile: ReturnType<typeof vi.fn>;
    listFiles: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    service = {
      uploadFile: vi.fn(),
      downloadFile: vi.fn(),
      listFiles: vi.fn().mockResolvedValue(MOCK_LIST_RESPONSE),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it('returns 200 with ListFilesResponseDto shape for valid bucket', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/files/list')
      .query({ bucket: 'my-bucket' })
      .expect(200);

    expect(res.body).toMatchObject({
      bucket: 'my-bucket',
      items: expect.any(Array),
    });
  });

  it('returns 200 with items array for bucket + path + limit', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/files/list')
      .query({ bucket: 'my-bucket', path: 'folder/', limit: '10' })
      .expect(200);

    expect(res.body.items).toBeInstanceOf(Array);
  });

  it('returns 400 when bucket is missing', async () => {
    await request(app.getHttpServer()).get('/api/v1/files/list').expect(400);
    expect(service.listFiles).not.toHaveBeenCalled();
  });

  it('returns 400 for bucket with slash', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/files/list')
      .query({ bucket: 'my/bucket' })
      .expect(400);
    expect(service.listFiles).not.toHaveBeenCalled();
  });

  it('returns 400 for path with ..', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/files/list')
      .query({ bucket: 'my-bucket', path: '../../etc' })
      .expect(400);
    expect(service.listFiles).not.toHaveBeenCalled();
  });

  it('returns 400 for limit=0', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/files/list')
      .query({ bucket: 'my-bucket', limit: '0' })
      .expect(400);
    expect(service.listFiles).not.toHaveBeenCalled();
  });

  it('returns 400 for limit=1001', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/files/list')
      .query({ bucket: 'my-bucket', limit: '1001' })
      .expect(400);
    expect(service.listFiles).not.toHaveBeenCalled();
  });

  it('returns 403 when service throws ForbiddenException', async () => {
    service.listFiles.mockRejectedValue(new ForbiddenException());
    await request(app.getHttpServer())
      .get('/api/v1/files/list')
      .query({ bucket: 'my-bucket' })
      .expect(403);
  });

  it('returns 404 when service throws NotFoundException', async () => {
    service.listFiles.mockRejectedValue(new NotFoundException());
    await request(app.getHttpServer())
      .get('/api/v1/files/list')
      .query({ bucket: 'my-bucket' })
      .expect(404);
  });

  it('returns 429 when service throws TooManyRequestsException', async () => {
    service.listFiles.mockRejectedValue(
      new HttpException('Too many requests', 429),
    );
    await request(app.getHttpServer())
      .get('/api/v1/files/list')
      .query({ bucket: 'my-bucket' })
      .expect(429);
  });

  it('returns 502 when service throws BadGatewayException', async () => {
    service.listFiles.mockRejectedValue(new BadGatewayException());
    await request(app.getHttpServer())
      .get('/api/v1/files/list')
      .query({ bucket: 'my-bucket' })
      .expect(502);
  });

  it('returns 503 when service throws ServiceUnavailableException', async () => {
    service.listFiles.mockRejectedValue(new ServiceUnavailableException());
    await request(app.getHttpServer())
      .get('/api/v1/files/list')
      .query({ bucket: 'my-bucket' })
      .expect(503);
  });

  it('returns 401 when unauthenticated (no user on request)', async () => {
    service.listFiles.mockRejectedValue(new UnauthorizedException());
    await request(app.getHttpServer())
      .get('/api/v1/files/list')
      .query({ bucket: 'my-bucket' })
      .expect(401);
  });
});

describe('FilesController — getFileMetadata', () => {
  const MOCK_METADATA = {
    name: 'file.pdf',
    nodeType: 'item',
    bucket: 'my-bucket',
    parentPath: 'folder/',
    url: 'files/my-bucket/folder/file.pdf',
    resourceType: 'file',
    etag: '"abc123"',
    contentLength: 204800,
    contentType: 'application/pdf',
    updatedAt: 1712345678000,
    permissions: ['READ'],
  };

  let app: INestApplication;
  let service: {
    uploadFile: ReturnType<typeof vi.fn>;
    downloadFile: ReturnType<typeof vi.fn>;
    listFiles: ReturnType<typeof vi.fn>;
    getFileMetadata: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    service = {
      uploadFile: vi.fn(),
      downloadFile: vi.fn(),
      listFiles: vi.fn(),
      getFileMetadata: vi.fn().mockResolvedValue(MOCK_METADATA),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it('returns 200 with FileMetadataResponseDto shape for a valid request', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/files/metadata')
      .query({ bucket: 'my-bucket', path: 'folder/file.pdf' })
      .expect(200);

    expect(res.body).toMatchObject({
      name: 'file.pdf',
      nodeType: 'item',
      etag: '"abc123"',
    });
    expect(service.getFileMetadata).toHaveBeenCalledWith(
      'my-bucket',
      'folder/file.pdf',
      TEST_USER.at,
    );
  });

  it('returns 400 when bucket is missing', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/files/metadata')
      .query({ path: 'folder/file.pdf' })
      .expect(400);
    expect(service.getFileMetadata).not.toHaveBeenCalled();
  });

  it.each([
    [
      'returns 400 when bucket contains invalid characters',
      { bucket: 'bad/bucket', path: 'file.pdf' },
    ],
    ['returns 400 when path is empty', { bucket: 'my-bucket', path: '' }],
    [
      'returns 400 when path ends with /',
      { bucket: 'my-bucket', path: 'folder/' },
    ],
    [
      'returns 400 when path contains ..',
      { bucket: 'my-bucket', path: '../../etc/passwd' },
    ],
  ])('%s', async (_title, query) => {
    await request(app.getHttpServer())
      .get('/api/v1/files/metadata')
      .query(query)
      .expect(400);
    expect(service.getFileMetadata).not.toHaveBeenCalled();
  });

  it('returns 400 when path is absent', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/files/metadata')
      .query({ bucket: 'my-bucket' })
      .expect(400);
    expect(service.getFileMetadata).not.toHaveBeenCalled();
  });

  it('returns 401 when service throws UnauthorizedException', async () => {
    service.getFileMetadata.mockRejectedValue(new UnauthorizedException());
    await request(app.getHttpServer())
      .get('/api/v1/files/metadata')
      .query({ bucket: 'my-bucket', path: 'file.pdf' })
      .expect(401);
  });

  it('returns 403 when service throws ForbiddenException', async () => {
    service.getFileMetadata.mockRejectedValue(new ForbiddenException());
    await request(app.getHttpServer())
      .get('/api/v1/files/metadata')
      .query({ bucket: 'my-bucket', path: 'file.pdf' })
      .expect(403);
  });

  it('returns 404 when service throws NotFoundException', async () => {
    service.getFileMetadata.mockRejectedValue(new NotFoundException());
    await request(app.getHttpServer())
      .get('/api/v1/files/metadata')
      .query({ bucket: 'my-bucket', path: 'file.pdf' })
      .expect(404);
  });

  it('returns 502 when service throws BadGatewayException', async () => {
    service.getFileMetadata.mockRejectedValue(new BadGatewayException());
    await request(app.getHttpServer())
      .get('/api/v1/files/metadata')
      .query({ bucket: 'my-bucket', path: 'file.pdf' })
      .expect(502);
  });

  it('returns 503 when service throws ServiceUnavailableException', async () => {
    service.getFileMetadata.mockRejectedValue(
      new ServiceUnavailableException(),
    );
    await request(app.getHttpServer())
      .get('/api/v1/files/metadata')
      .query({ bucket: 'my-bucket', path: 'file.pdf' })
      .expect(503);
  });
});

describe('FilesController — listPublicFiles', () => {
  const MOCK_PUBLIC_RESPONSE = {
    bucket: 'public',
    path: '',
    items: [
      {
        name: 'readme.md',
        path: 'readme.md',
        folderId: 'public:',
        nodeType: 'item',
        bucket: 'public',
      },
    ],
  };

  let app: INestApplication;
  let service: {
    listPublicFiles: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    service = {
      listPublicFiles: vi.fn().mockResolvedValue(MOCK_PUBLIC_RESPONSE),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it('returns 200 with ListFilesResponseDto shape on success', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/files/public')
      .expect(200);

    expect(res.body).toMatchObject({
      bucket: 'public',
      items: expect.any(Array),
    });
    expect(service.listPublicFiles).toHaveBeenCalledWith(
      {
        path: undefined,
        token: undefined,
        limit: undefined,
        recursive: undefined,
      },
      TEST_USER.at,
    );
  });

  it('returns 200 with empty items array when public bucket is empty', async () => {
    service.listPublicFiles.mockResolvedValue({
      bucket: 'public',
      path: '',
      items: [],
    });
    const res = await request(app.getHttpServer())
      .get('/api/v1/files/public')
      .expect(200);

    expect(res.body.items).toEqual([]);
  });

  it('returns 400 for path with ..', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/files/public')
      .query({ path: '../../etc' })
      .expect(400);
    expect(service.listPublicFiles).not.toHaveBeenCalled();
  });

  it('returns 401 when service throws UnauthorizedException', async () => {
    service.listPublicFiles.mockRejectedValue(new UnauthorizedException());
    await request(app.getHttpServer()).get('/api/v1/files/public').expect(401);
  });

  it('returns 502 when service throws BadGatewayException', async () => {
    service.listPublicFiles.mockRejectedValue(new BadGatewayException());
    await request(app.getHttpServer()).get('/api/v1/files/public').expect(502);
  });
});

describe('FilesController — listSharedFiles', () => {
  const MOCK_SHARED_RESPONSE = {
    bucket: '',
    path: '',
    items: [
      {
        name: 'shared-doc.pdf',
        path: 'shared-doc.pdf',
        folderId: 'user-bucket:',
        nodeType: 'item',
        bucket: 'user-bucket',
      },
    ],
  };

  let app: INestApplication;
  let service: {
    listSharedFiles: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    service = {
      listSharedFiles: vi.fn().mockResolvedValue(MOCK_SHARED_RESPONSE),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it('returns 200 with shared items on success', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/files/shared')
      .expect(200);

    expect(res.body).toMatchObject({ items: expect.any(Array) });
    expect(service.listSharedFiles).toHaveBeenCalledWith(
      { path: undefined, token: undefined, limit: undefined },
      TEST_USER.at,
    );
  });

  it('returns 200 with empty items array when no files are shared', async () => {
    service.listSharedFiles.mockResolvedValue({
      bucket: '',
      path: '',
      items: [],
    });
    const res = await request(app.getHttpServer())
      .get('/api/v1/files/shared')
      .expect(200);

    expect(res.body.items).toEqual([]);
  });

  it('returns 401 when service throws UnauthorizedException', async () => {
    service.listSharedFiles.mockRejectedValue(new UnauthorizedException());
    await request(app.getHttpServer()).get('/api/v1/files/shared').expect(401);
  });

  it('returns 502 when service throws BadGatewayException', async () => {
    service.listSharedFiles.mockRejectedValue(new BadGatewayException());
    await request(app.getHttpServer()).get('/api/v1/files/shared').expect(502);
  });
});

describe('FilesController — listSharedByMe', () => {
  const MOCK_SHARED_BY_ME_RESPONSE = {
    bucket: 'user-bucket',
    path: '',
    items: [
      {
        name: 'shared-by-me.pdf',
        path: 'shared-by-me.pdf',
        folderId: 'user-bucket:',
        nodeType: 'item',
        bucket: 'user-bucket',
      },
    ],
  };

  let app: INestApplication;
  let service: { listSharedByMe: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    service = {
      listSharedByMe: vi.fn().mockResolvedValue(MOCK_SHARED_BY_ME_RESPONSE),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it('returns 200 with shared-by-me items on a valid request', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/files/shared-by-me')
      .query({ bucket: 'user-bucket' })
      .expect(200);

    expect(res.body).toMatchObject({ items: expect.any(Array) });
    expect(service.listSharedByMe).toHaveBeenCalledWith(
      'user-bucket',
      TEST_USER.at,
    );
  });

  it('returns 400 when bucket is missing', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/files/shared-by-me')
      .expect(400);
    expect(service.listSharedByMe).not.toHaveBeenCalled();
  });

  it('returns 401 when service throws UnauthorizedException', async () => {
    service.listSharedByMe.mockRejectedValue(new UnauthorizedException());
    await request(app.getHttpServer())
      .get('/api/v1/files/shared-by-me')
      .query({ bucket: 'user-bucket' })
      .expect(401);
  });
});

describe('FilesController — listFileFolders', () => {
  let app: INestApplication;
  let service: { listFileFolders: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    service = {
      listFileFolders: vi.fn().mockResolvedValue({
        folders: [
          { name: 'Reports', path: 'Reports' },
          { name: 'Design', path: 'Design' },
        ],
      }),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it("returns 200 with the root folders of the session's own bucket", async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/files/folders')
      .expect(200);

    expect(res.body).toEqual({
      folders: [
        { name: 'Reports', path: 'Reports' },
        { name: 'Design', path: 'Design' },
      ],
    });
    expect(service.listFileFolders).toHaveBeenCalledWith(
      TEST_USER.bucket,
      '',
      TEST_USER.at,
    );
  });

  it('passes a nested path through to the service', async () => {
    service.listFileFolders.mockResolvedValue({
      folders: [{ name: 'Mockups', path: 'Design/Mockups' }],
    });

    const res = await request(app.getHttpServer())
      .get('/api/v1/files/folders')
      .query({ path: 'Design' })
      .expect(200);

    expect(res.body.folders).toEqual([
      { name: 'Mockups', path: 'Design/Mockups' },
    ]);
    expect(service.listFileFolders).toHaveBeenCalledWith(
      TEST_USER.bucket,
      'Design',
      TEST_USER.at,
    );
  });

  it.each(['a//b', '../x', '/Design', 'Design/'])(
    'returns 400 for the invalid path %s without calling the service',
    async (path) => {
      await request(app.getHttpServer())
        .get('/api/v1/files/folders')
        .query({ path })
        .expect(400);
      expect(service.listFileFolders).not.toHaveBeenCalled();
    },
  );

  it('returns 400 for an unknown query parameter', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/files/folders')
      .query({ bucket: 'other-bucket' })
      .expect(400);
    expect(service.listFileFolders).not.toHaveBeenCalled();
  });

  it.each([
    [401, new UnauthorizedException()],
    [502, new BadGatewayException()],
    [503, new ServiceUnavailableException()],
  ])('returns %i when the service throws it', async (status, error) => {
    service.listFileFolders.mockRejectedValue(error);

    await request(app.getHttpServer())
      .get('/api/v1/files/folders')
      .expect(status);
  });
});
