import { existsSync, readdirSync } from 'node:fs';
import {
  type IncomingHttpHeaders,
  type IncomingMessage,
  type ServerResponse,
  createServer,
  request as httpRequest,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { resolve, sep } from 'node:path';
import {
  BadGatewayException,
  ConflictException,
  ForbiddenException,
  HttpException,
  INestApplication,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import type { DialClientService } from '../../dial/dial-client.service';
import { streamingFetch } from '../../dial/streaming-fetch';
import { FilesService } from '../files.service';
import { FilesUploadService } from '../upload/files-upload.service';
import { TEST_USER, buildApp } from './files-controller.fixtures';

describe('FilesController — upload', () => {
  let app: INestApplication;
  let service: {
    uploadFile: ReturnType<typeof vi.fn>;
    downloadFile: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    service = {
      uploadFile: vi
        .fn()
        .mockResolvedValue({ url: 'files/my-bucket/folder/file.pdf' }),
      downloadFile: vi.fn(),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it('returns 201 with url on successful upload', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/files')
      .field('bucket', 'my-bucket')
      .field('path', 'folder/file.pdf')
      .attach('file', Buffer.from('hello'), 'file.pdf')
      .expect(201);

    expect(res.body).toEqual({ url: 'files/my-bucket/folder/file.pdf' });
    expect(service.uploadFile).toHaveBeenCalledWith(
      'my-bucket',
      'folder/file.pdf',
      expect.objectContaining({
        path: expect.any(String),
        size: 5,
        mimetype: expect.any(String),
      }),
      TEST_USER.at,
      undefined,
    );
  });

  it('accepts percent-encoded file names in user upload paths', async () => {
    const path = 'uploads/2026-06/IMG_4740%202.jpg';

    const res = await request(app.getHttpServer())
      .post('/api/v1/files')
      .field('bucket', 'user-bucket')
      .field('path', path)
      .attach('file', Buffer.from('hello'), 'IMG_4740 2.jpg')
      .expect(201);

    expect(res.body).toEqual({ url: 'files/my-bucket/folder/file.pdf' });
    expect(service.uploadFile).toHaveBeenCalledWith(
      'user-bucket',
      path,
      expect.objectContaining({
        path: expect.any(String),
        size: 5,
        mimetype: expect.any(String),
      }),
      TEST_USER.at,
      undefined,
    );
  });

  it.each([
    [
      'returns 400 for invalid bucket (contains slash)',
      { bucket: 'bad/bucket', path: 'folder/file.pdf', fileName: 'file.pdf' },
    ],
    [
      'returns 400 for path traversal (..)',
      { bucket: 'my-bucket', path: '../etc/passwd', fileName: 'file.pdf' },
    ],
    [
      'returns 400 for URL-encoded path traversal',
      {
        bucket: 'my-bucket',
        path: 'files/my-bucket/uploads/2026-06/%2E%2E%2Fsecret.txt',
        fileName: 'secret.txt',
      },
    ],
    [
      'returns 400 for path starting with /',
      { bucket: 'my-bucket', path: '/etc/passwd', fileName: 'file.pdf' },
    ],
  ])('%s', async (_title, { bucket, path, fileName }) => {
    await request(app.getHttpServer())
      .post('/api/v1/files')
      .field('bucket', bucket)
      .field('path', path)
      .attach('file', Buffer.from('hello'), fileName)
      .expect(400);
    expect(service.uploadFile).not.toHaveBeenCalled();
  });

  it('returns 401 when no session (unauthenticated)', async () => {
    service.uploadFile.mockRejectedValue(new UnauthorizedException());
    await request(app.getHttpServer())
      .post('/api/v1/files')
      .field('bucket', 'my-bucket')
      .field('path', 'folder/file.pdf')
      .attach('file', Buffer.from('hello'), 'file.pdf')
      .expect(401);
  });

  it('returns 413 when multer rejects oversized file', async () => {
    await app.close();
    app = await buildApp(service, { fileSizeLimit: 1 });
    const res = await request(app.getHttpServer())
      .post('/api/v1/files')
      .field('bucket', 'my-bucket')
      .field('path', 'folder/file.pdf')
      .attach('file', Buffer.from('hello world'), 'file.pdf')
      .expect(413);
    expect(res.body.message).toBe('File too large');
    expect(service.uploadFile).not.toHaveBeenCalled();
  });

  it('returns 400 when the file field is missing', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files')
      .field('bucket', 'my-bucket')
      .field('path', 'folder/file.pdf')
      .expect(400);
    expect(service.uploadFile).not.toHaveBeenCalled();
  });

  it('hands the service a staged file that is removed after the response', async () => {
    let stagedPath = '';
    let existedDuringUpload = false;
    service.uploadFile.mockImplementation(
      async (_bucket: string, _path: string, file: { path: string }) => {
        stagedPath = file.path;
        existedDuringUpload = existsSync(file.path);
        return { url: 'files/my-bucket/folder/file.pdf' };
      },
    );

    await request(app.getHttpServer())
      .post('/api/v1/files')
      .field('bucket', 'my-bucket')
      .field('path', 'folder/file.pdf')
      .attach('file', Buffer.from('hello'), 'file.pdf')
      .expect(201);

    expect(existedDuringUpload).toBe(true);
    await vi.waitFor(() => expect(existsSync(stagedPath)).toBe(false));
  });

  it('removes the staged file when the upload fails', async () => {
    let stagedPath = '';
    service.uploadFile.mockImplementation(
      async (_bucket: string, _path: string, file: { path: string }) => {
        stagedPath = file.path;
        throw new BadGatewayException();
      },
    );

    await request(app.getHttpServer())
      .post('/api/v1/files')
      .field('bucket', 'my-bucket')
      .field('path', 'folder/file.pdf')
      .attach('file', Buffer.from('hello'), 'file.pdf')
      .expect(502);

    expect(stagedPath).not.toBe('');
    await vi.waitFor(() => expect(existsSync(stagedPath)).toBe(false));
  });

  it('returns 403 when service throws ForbiddenException', async () => {
    service.uploadFile.mockRejectedValue(new ForbiddenException());
    await request(app.getHttpServer())
      .post('/api/v1/files')
      .field('bucket', 'my-bucket')
      .field('path', 'folder/file.pdf')
      .attach('file', Buffer.from('hello'), 'file.pdf')
      .expect(403);
  });

  it('returns 429 when service throws 429 HttpException', async () => {
    service.uploadFile.mockRejectedValue(
      new HttpException('Too many requests', 429),
    );
    await request(app.getHttpServer())
      .post('/api/v1/files')
      .field('bucket', 'my-bucket')
      .field('path', 'folder/file.pdf')
      .attach('file', Buffer.from('hello'), 'file.pdf')
      .expect(429);
  });

  it('returns 503 when service throws ServiceUnavailableException', async () => {
    service.uploadFile.mockRejectedValue(new ServiceUnavailableException());
    await request(app.getHttpServer())
      .post('/api/v1/files')
      .field('bucket', 'my-bucket')
      .field('path', 'folder/file.pdf')
      .attach('file', Buffer.from('hello'), 'file.pdf')
      .expect(503);
  });

  it('passes uploadMode to service when provided', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files')
      .field('bucket', 'my-bucket')
      .field('path', 'folder/file.pdf')
      .field('uploadMode', 'create-only')
      .attach('file', Buffer.from('hello'), 'file.pdf')
      .expect(201);

    expect(service.uploadFile).toHaveBeenCalledWith(
      'my-bucket',
      'folder/file.pdf',
      expect.any(Object),
      TEST_USER.at,
      'create-only',
    );
  });

  it('returns 400 for invalid uploadMode value', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files')
      .field('bucket', 'my-bucket')
      .field('path', 'folder/file.pdf')
      .field('uploadMode', 'invalid-mode')
      .attach('file', Buffer.from('hello'), 'file.pdf')
      .expect(400);
    expect(service.uploadFile).not.toHaveBeenCalled();
  });

  it('returns 409 when service throws ConflictException (race in create-only mode)', async () => {
    service.uploadFile.mockRejectedValue(
      new ConflictException('File already exists at this path'),
    );
    await request(app.getHttpServer())
      .post('/api/v1/files')
      .field('bucket', 'my-bucket')
      .field('path', 'folder/file.pdf')
      .field('uploadMode', 'create-only')
      .attach('file', Buffer.from('hello'), 'file.pdf')
      .expect(409);
  });

  it('still stages the multipart file under the OS temp dir', async () => {
    let stagedPath = '';
    service.uploadFile.mockImplementation(
      async (_bucket: string, _path: string, file: { path: string }) => {
        stagedPath = file.path;
        return { url: 'files/my-bucket/folder/file.pdf' };
      },
    );

    await request(app.getHttpServer())
      .post('/api/v1/files')
      .field('bucket', 'my-bucket')
      .field('path', 'folder/file.pdf')
      .attach('file', Buffer.from('hello'), 'file.pdf')
      .expect(201);

    expect(stagedPath.startsWith(`${resolve(tmpdir())}${sep}`)).toBe(true);
  });
});

interface CoreRequestRecord {
  url: string;
  headers: IncomingHttpHeaders;
  chunks: Buffer[];
  isAborted: boolean;
}

type CoreHandler = (
  req: IncomingMessage,
  res: ServerResponse,
  record: CoreRequestRecord,
) => void;

const answerAfterBody =
  (status: number): CoreHandler =>
  (req, res) => {
    req.on('end', () => res.writeHead(status).end());
  };

/* Multer's diskStorage names staged files with 16 random bytes in hex. */
const STAGED_FILE_NAME = /^[0-9a-f]{32}$/;
const listStagedFiles = (): string[] =>
  readdirSync(tmpdir()).filter((name) => STAGED_FILE_NAME.test(name));

describe('FilesController — uploadFileContent (DIAL Core stubbed)', () => {
  let app: INestApplication;
  let core: ReturnType<typeof createServer>;
  let requests: CoreRequestRecord[];
  let coreHandler: CoreHandler;
  let appPort: number;

  const body = (record: CoreRequestRecord): Buffer =>
    Buffer.concat(record.chunks);

  const startApp = async (fileSizeLimit?: number): Promise<void> => {
    const { port: corePort } = core.address() as AddressInfo;
    const dialClient = {
      baseUrl: `http://127.0.0.1:${corePort}`,
      fetchCore: globalThis.fetch,
      uploadCore: streamingFetch,
    } as unknown as DialClientService;
    const uploadConfig = {
      get: (key: string) =>
        key === 'FILE_TRANSFER_TIMEOUT_MS' ? 30_000 : undefined,
    } as unknown as ConfigService<EnvironmentVariables>;
    const uploadService = new FilesUploadService(dialClient, uploadConfig);
    const unused = {} as never;
    const filesService = new FilesService(
      unused,
      uploadService,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
    );
    app = await buildApp(filesService, { fileSizeLimit });
    appPort = (app.getHttpServer().address() as AddressInfo).port;
  };

  const put = (query: string) =>
    request(app.getHttpServer())
      .put(`/api/v1/files/content?${query}`)
      .set('Content-Type', 'application/octet-stream');

  beforeEach(async () => {
    requests = [];
    coreHandler = answerAfterBody(201);
    core = createServer((req, res) => {
      const record: CoreRequestRecord = {
        url: req.url ?? '',
        headers: req.headers,
        chunks: [],
        isAborted: false,
      };
      requests.push(record);
      req.on('data', (chunk: Buffer) => record.chunks.push(chunk));
      req.on('close', () => {
        if (!req.complete) {
          record.isAborted = true;
        }
      });
      coreHandler(req, res, record);
    });
    await new Promise<void>((done) => core.listen(0, '127.0.0.1', done));
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app?.close();
    core.closeAllConnections();
    await new Promise<void>((done) => core.close(() => done()));
  });

  it('streams a multi-megabyte body to DIAL Core with the exact Content-Length and returns 201', async () => {
    await startApp();
    const payload = Buffer.from(
      Array.from({ length: 4 * 1024 * 1024 }, (_, i) => i % 251),
    );

    const res = await put(
      'bucket=my-bucket&path=reports%2Fq3.csv&uploadMode=create-only&contentType=text%2Fcsv',
    )
      .send(payload)
      .expect(201);

    expect(res.body).toEqual({ url: 'files/my-bucket/reports/q3.csv' });
    expect(requests).toHaveLength(1);
    const [record] = requests;
    const received = body(record);
    expect(record.url).toBe('/v1/files/my-bucket/reports/q3.csv');
    expect(record.headers.authorization).toBe(`Bearer ${TEST_USER.at}`);
    expect(record.headers['if-none-match']).toBe('*');
    expect(record.headers['transfer-encoding']).toBeUndefined();
    expect(record.headers['content-length']).toBe(String(received.length));
    expect(received.includes(payload)).toBe(true);
    expect(received.toString('latin1')).toContain(
      'filename="q3.csv"\r\nContent-Type: text/csv\r\n',
    );
  });

  it('writes nothing to the OS temp dir while streaming', async () => {
    await startApp();
    const before = new Set(listStagedFiles());
    let duringTransfer: string[] = [];
    coreHandler = (req, res) => {
      req.once('data', () => {
        duringTransfer = listStagedFiles();
      });
      req.on('end', () => res.writeHead(201).end());
    };

    await put('bucket=my-bucket&path=big.bin')
      .send(Buffer.alloc(2 * 1024 * 1024, 'z'))
      .expect(201);

    const created = [...duringTransfer, ...listStagedFiles()].filter(
      (name) => !before.has(name),
    );
    expect(created).toEqual([]);
  });

  it('delivers a JSON file intact, unread by the JSON body parser', async () => {
    await startApp();
    const json = Buffer.from('{"rows":[1,2,3],"name":"report"}');

    await put('bucket=my-bucket&path=data.json&contentType=application%2Fjson')
      .send(json)
      .expect(201);

    const received = body(requests[0]).toString();
    expect(received).toContain('Content-Type: application/json\r\n\r\n');
    expect(received).toContain(json.toString());
  });

  it.each([
    ['an invalid bucket', 'bucket=bad%2Fbucket&path=file.txt'],
    ['an invalid contentType', 'bucket=my-bucket&path=f.csv&contentType=text'],
    ['an undeclared parameter', 'bucket=my-bucket&path=f.csv&admin=true'],
  ])('returns 400 for %s without calling DIAL Core', async (_label, query) => {
    await startApp();

    await put(query).send(Buffer.from('hello')).expect(400);

    expect(requests).toHaveLength(0);
  });

  it('returns 415 for a request type other than application/octet-stream', async () => {
    await startApp();

    await request(app.getHttpServer())
      .put('/api/v1/files/content?bucket=my-bucket&path=file.json')
      .set('Content-Type', 'application/json')
      .send('{"a":1}')
      .expect(415);
    await request(app.getHttpServer())
      .put('/api/v1/files/content?bucket=my-bucket&path=file.txt')
      .attach('file', Buffer.from('hello'), 'file.txt')
      .expect(415);

    expect(requests).toHaveLength(0);
  });

  it('returns 411 for a chunked body without Content-Length', async () => {
    await startApp();

    const status = await new Promise<number>((done, fail) => {
      const req = httpRequest(
        {
          port: appPort,
          host: '127.0.0.1',
          method: 'PUT',
          path: '/api/v1/files/content?bucket=my-bucket&path=file.bin',
          headers: { 'Content-Type': 'application/octet-stream' },
        },
        (res) => {
          res.resume();
          done(res.statusCode ?? 0);
        },
      );
      req.on('error', fail);
      req.write(Buffer.from('hello'));
      req.end();
    });

    expect(status).toBe(411);
    expect(requests).toHaveLength(0);
  });

  it('returns 413 for a declared size over FILE_UPLOAD_MAX_BYTES without calling DIAL Core', async () => {
    await startApp(1024);

    const res = await put('bucket=my-bucket&path=file.bin')
      .send(Buffer.alloc(2048))
      .expect(413);

    expect(res.body.message).toBe('File too large');
    expect(requests).toHaveLength(0);
  });

  it.each([
    [412, 409],
    [413, 413],
    [401, 401],
    [500, 502],
  ])('maps a DIAL Core %i to %i', async (coreStatus, status) => {
    await startApp();
    coreHandler = answerAfterBody(coreStatus);

    await put('bucket=my-bucket&path=file.bin&uploadMode=create-only')
      .send(Buffer.from('hello'))
      .expect(status);
  });

  it('sends an early DIAL Core rejection with Connection: close before the body ends', async () => {
    await startApp();
    coreHandler = (req, res) => {
      req.once('data', () => res.writeHead(413).end());
    };

    const response = await new Promise<{
      status: number;
      connection: string | undefined;
    }>((done, fail) => {
      const req = httpRequest(
        {
          port: appPort,
          host: '127.0.0.1',
          method: 'PUT',
          path: '/api/v1/files/content?bucket=my-bucket&path=file.bin',
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Length': String(8 * 1024 * 1024),
          },
        },
        (res) => {
          res.resume();
          done({
            status: res.statusCode ?? 0,
            connection: res.headers.connection,
          });
          req.destroy();
        },
      );
      req.on('error', fail);
      req.write(Buffer.alloc(256 * 1024));
    });

    expect(response).toEqual({ status: 413, connection: 'close' });
  });

  it('aborts the DIAL Core request when the client disconnects mid-body', async () => {
    await startApp();
    let onCoreData: () => void = () => undefined;
    const coreReceivedData = new Promise<void>((done) => {
      onCoreData = done;
    });
    coreHandler = (req) => {
      req.once('data', onCoreData);
    };

    const client = httpRequest({
      port: appPort,
      host: '127.0.0.1',
      method: 'PUT',
      path: '/api/v1/files/content?bucket=my-bucket&path=file.bin',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(8 * 1024 * 1024),
      },
    });
    client.on('error', () => undefined);
    client.write(Buffer.alloc(256 * 1024));
    await coreReceivedData;
    client.destroy();

    await vi.waitFor(() => expect(requests[0].isAborted).toBe(true));
  });
});

describe('FilesController — upload-archive', () => {
  let app: INestApplication;
  let service: {
    uploadFile: ReturnType<typeof vi.fn>;
    uploadArchive: ReturnType<typeof vi.fn>;
    downloadFile: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    service = {
      uploadFile: vi.fn(),
      uploadArchive: vi.fn().mockResolvedValue({
        results: [{ path: 'reports/a.txt', success: true }],
      }),
      downloadFile: vi.fn(),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it('returns 200 with results on a valid multipart request', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/files/upload-archive')
      .field('bucket', 'my-bucket')
      .field('destinationPath', 'reports')
      .attach('file', Buffer.from('zip-bytes'), 'archive.zip')
      .expect(200);

    expect(res.body).toEqual({
      results: [{ path: 'reports/a.txt', success: true }],
    });
    expect(service.uploadArchive).toHaveBeenCalledWith(
      'my-bucket',
      'reports',
      expect.objectContaining({
        path: expect.any(String),
        size: expect.any(Number),
      }),
      TEST_USER.at,
    );
  });

  it('accepts an empty destinationPath for bucket-root archive upload', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/upload-archive')
      .field('bucket', 'my-bucket')
      .field('destinationPath', '')
      .attach('file', Buffer.from('zip-bytes'), 'archive.zip')
      .expect(200);

    expect(service.uploadArchive).toHaveBeenCalledWith(
      'my-bucket',
      '',
      expect.objectContaining({
        path: expect.any(String),
        size: expect.any(Number),
      }),
      TEST_USER.at,
    );
  });

  it('returns 400 when the file field is missing', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/upload-archive')
      .field('bucket', 'my-bucket')
      .field('destinationPath', 'reports')
      .expect(400);
    expect(service.uploadArchive).not.toHaveBeenCalled();
  });

  it('returns 400 for a missing bucket', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/upload-archive')
      .field('destinationPath', 'reports')
      .attach('file', Buffer.from('zip-bytes'), 'archive.zip')
      .expect(400);
    expect(service.uploadArchive).not.toHaveBeenCalled();
  });

  it('returns 400 for an invalid destinationPath (path traversal)', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/upload-archive')
      .field('bucket', 'my-bucket')
      .field('destinationPath', '../etc')
      .attach('file', Buffer.from('zip-bytes'), 'archive.zip')
      .expect(400);
    expect(service.uploadArchive).not.toHaveBeenCalled();
  });

  it('returns 401 when unauthenticated', async () => {
    service.uploadArchive.mockRejectedValue(new UnauthorizedException());
    await request(app.getHttpServer())
      .post('/api/v1/files/upload-archive')
      .field('bucket', 'my-bucket')
      .field('destinationPath', 'reports')
      .attach('file', Buffer.from('zip-bytes'), 'archive.zip')
      .expect(401);
  });

  it('returns 413 when multer rejects an oversized archive', async () => {
    await app.close();
    app = await buildApp(service, { fileSizeLimit: 1 });
    await request(app.getHttpServer())
      .post('/api/v1/files/upload-archive')
      .field('bucket', 'my-bucket')
      .field('destinationPath', 'reports')
      .attach('file', Buffer.from('zip-bytes-too-large'), 'archive.zip')
      .expect(413);
  });
});
