import {
  type IncomingMessage,
  type ServerResponse,
  createServer,
  request as httpRequest,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  INestApplication,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SVG_CONTENT_SECURITY_POLICY } from '../../common/utils/svg-content-security-policy';
import { createHtmlPreviewCspHeader } from '../../config/csp';
import {
  HTML_PREVIEW_FRAME_DOCUMENT,
  HTML_PREVIEW_FRAME_RENDER_MESSAGE,
} from '../html-preview-frame';
import {
  TEST_USER,
  buildApp,
  getShellCspHeader,
} from './files-controller.fixtures';

describe('FilesController — download', () => {
  let app: INestApplication;
  let service: {
    uploadFile: ReturnType<typeof vi.fn>;
    downloadFile: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    const body = 'binary-content';
    const webStream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(body));
        controller.close();
      },
    });
    service = {
      uploadFile: vi.fn(),
      downloadFile: vi.fn().mockResolvedValue({
        stream: webStream,
        headers: {
          'content-type': 'application/pdf',
          'content-disposition': 'attachment; filename="file.pdf"',
          'content-length': String(body.length),
        },
      }),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it('returns 200 with binary body and forwarded headers', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/files/download')
      .query({ bucket: 'my-bucket', path: 'folder/file.pdf' })
      .expect(200);

    expect(res.headers['content-type']).toMatch('application/pdf');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="file.pdf"',
    );
    expect(service.downloadFile).toHaveBeenCalledWith(
      'my-bucket',
      'folder/file.pdf',
      TEST_USER.at,
    );
  });

  it('cancels the DIAL Core body when the client disconnected before piping started', async () => {
    const server = app.getHttpServer() as ReturnType<typeof createServer>;
    const onCancel = vi.fn();
    let resolveDownload: (value: unknown) => void = () => undefined;
    service.downloadFile.mockReturnValue(
      new Promise((done) => {
        resolveDownload = done;
      }),
    );
    /* Answer only after the server has seen the client go away. */
    server.once('request', (_req: IncomingMessage, res: ServerResponse) => {
      res.once('close', () =>
        resolveDownload({
          stream: new ReadableStream({ cancel: onCancel }),
          headers: { 'content-type': 'text/html; charset=utf-8' },
        }),
      );
    });

    const client = httpRequest({
      port: (server.address() as AddressInfo).port,
      host: '127.0.0.1',
      path: '/api/v1/files/download?bucket=my-bucket&path=folder%2Fpage.html',
    });
    client.on('error', () => undefined);
    client.end();
    await vi.waitFor(() => expect(service.downloadFile).toHaveBeenCalled());
    client.destroy();

    await vi.waitFor(() => expect(onCancel).toHaveBeenCalledOnce());
  });

  it('returns 400 for invalid bucket (contains colon)', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/files/download')
      .query({ bucket: 'bad:bucket', path: 'file.pdf' })
      .expect(400);
  });

  it('returns 400 for path traversal', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/files/download')
      .query({ bucket: 'my-bucket', path: '../etc/passwd' })
      .expect(400);
  });

  it('returns 404 when service throws NotFoundException', async () => {
    service.downloadFile.mockRejectedValue(new NotFoundException());
    await request(app.getHttpServer())
      .get('/api/v1/files/download')
      .query({ bucket: 'my-bucket', path: 'missing.pdf' })
      .expect(404);
  });

  it('returns 401 when service throws UnauthorizedException', async () => {
    service.downloadFile.mockRejectedValue(new UnauthorizedException());
    await request(app.getHttpServer())
      .get('/api/v1/files/download')
      .query({ bucket: 'my-bucket', path: 'file.pdf' })
      .expect(401);
  });

  it('returns 503 when service throws ServiceUnavailableException', async () => {
    service.downloadFile.mockRejectedValue(new ServiceUnavailableException());
    await request(app.getHttpServer())
      .get('/api/v1/files/download')
      .query({ bucket: 'my-bucket', path: 'file.pdf' })
      .expect(503);
  });

  it('keeps the forwarded headers unmodified for a non-HTML response', async () => {
    await app.close();
    app = await buildApp(service, { useHelmet: true });

    const res = await request(app.getHttpServer())
      .get('/api/v1/files/download')
      .query({ bucket: 'my-bucket', path: 'folder/file.pdf' })
      .expect(200);

    expect(res.headers['content-security-policy']).toBe(
      await getShellCspHeader(),
    );
  });

  it('overwrites the response CSP with the preview policy for an HTML response', async () => {
    const body = '<html><body>Hi</body></html>';
    service.downloadFile.mockResolvedValue({
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(body));
          controller.close();
        },
      }),
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-disposition': 'attachment; filename="page.html"',
        'content-length': String(body.length),
        'content-security-policy-report-only': "default-src 'self'",
      },
    });

    const res = await request(app.getHttpServer())
      .get('/api/v1/files/download')
      .query({ bucket: 'my-bucket', path: 'folder/page.html' })
      .expect(200);

    expect(res.headers['content-security-policy']).toBe(
      createHtmlPreviewCspHeader([]),
    );
    expect(res.headers['content-security-policy-report-only']).toBeUndefined();
  });

  describe('preview image and reporting settings', () => {
    const htmlResponse = () => ({
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('<p>hi</p>'));
          controller.close();
        },
      }),
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-disposition': 'attachment; filename="page.html"',
      },
    });
    const download = async () => {
      service.downloadFile.mockResolvedValue(htmlResponse());
      return request(app.getHttpServer())
        .get('/api/v1/files/download')
        .query({ bucket: 'my-bucket', path: 'folder/page.html' })
        .expect(200);
    };

    afterEach(async () => {
      await app.close();
    });

    it('allows only content image origins in an HTML download, never UI origins', async () => {
      await app.close();
      app = await buildApp(service, {
        useHelmet: true,
        contentImageOrigins: ['https://img.example.com'],
        uiImageOrigins: ['https://avatars.example.com'],
      });

      const res = await download();
      const policy: string = res.headers['content-security-policy'];

      expect(policy).toBe(
        createHtmlPreviewCspHeader([], {
          contentImageOrigins: ['https://img.example.com'],
        }),
      );
      expect(policy).toContain('img-src data: blob: https://img.example.com');
      expect(policy).not.toContain('avatars.example.com');
      expect(
        res.headers['content-security-policy-report-only'],
      ).toBeUndefined();
      expect(res.headers['reporting-endpoints']).toBeUndefined();
    });

    it('reports directly from the sandbox when a collector is configured', async () => {
      await app.close();
      app = await buildApp(service, {
        useHelmet: true,
        reportUri: 'https://collector.example.com/csp',
      });

      const res = await download();

      expect(res.headers['content-security-policy']).toContain(
        'report-uri https://collector.example.com/csp',
      );
      expect(res.headers['reporting-endpoints']).toBeUndefined();
      expect(res.headers['content-security-policy']).not.toContain('report-to');
      expect(
        res.headers['content-security-policy-report-only'],
      ).toBeUndefined();
    });

    it('keeps the bootstrap document on the same content-only policy with reporting', async () => {
      await app.close();
      app = await buildApp(
        {},
        {
          useHelmet: true,
          contentImageOrigins: ['https://img.example.com'],
          uiImageOrigins: ['https://avatars.example.com'],
          reportUri: 'https://collector.example.com/csp',
        },
      );

      const res = await request(app.getHttpServer())
        .get('/api/v1/files/html-preview-frame')
        .expect(200);

      expect(res.headers['content-security-policy']).toBe(
        createHtmlPreviewCspHeader([], {
          contentImageOrigins: ['https://img.example.com'],
          reportUri: 'https://collector.example.com/csp',
        }),
      );
      expect(res.headers['reporting-endpoints']).toBeUndefined();
      expect(res.headers['content-security-policy']).not.toContain('report-to');
    });

    it('leaves a non-HTML download on the shell policy without preview directives', async () => {
      await app.close();
      app = await buildApp(service, {
        useHelmet: true,
        contentImageOrigins: ['https://img.example.com'],
        reportUri: 'https://collector.example.com/csp',
      });

      const res = await request(app.getHttpServer())
        .get('/api/v1/files/download')
        .query({ bucket: 'my-bucket', path: 'folder/file.pdf' })
        .expect(200);

      expect(res.headers['content-security-policy']).not.toContain('sandbox');
      expect(res.headers['reporting-endpoints']).toBeUndefined();
    });
  });

  it('matches on a mixed-case HTML content-type', async () => {
    const body = '<html><body>Hi</body></html>';
    service.downloadFile.mockResolvedValue({
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(body));
          controller.close();
        },
      }),
      headers: {
        'content-type': 'Text/HTML; charset=utf-8',
        'content-disposition': 'attachment; filename="page.html"',
        'content-length': String(body.length),
      },
    });

    const res = await request(app.getHttpServer())
      .get('/api/v1/files/download')
      .query({ bucket: 'my-bucket', path: 'folder/page.html' })
      .expect(200);

    expect(res.headers['content-security-policy']).toBe(
      createHtmlPreviewCspHeader([]),
    );
  });

  it.each([
    'image/svg+xml',
    'Image/SVG+XML; charset=utf-8',
    'application/xhtml+xml',
    'text/xml',
    'application/xml; charset=utf-8',
  ])(
    'overwrites the response CSP with the sandboxing XML policy for %s',
    async (contentType) => {
      const body = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
      service.downloadFile.mockResolvedValue({
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(body));
            controller.close();
          },
        }),
        headers: {
          'content-type': contentType,
          'content-length': String(body.length),
          'content-security-policy-report-only': "default-src 'self'",
        },
      });

      const res = await request(app.getHttpServer())
        .get('/api/v1/files/download')
        .query({ bucket: 'my-bucket', path: 'folder/icon.svg' })
        .expect(200);

      expect(res.headers['content-security-policy']).toBe(
        SVG_CONTENT_SECURITY_POLICY,
      );
      expect(res.headers['content-security-policy']).toContain('sandbox');
      expect(
        res.headers['content-security-policy-report-only'],
      ).toBeUndefined();
      expect(res.headers['content-type']).toBe(contentType);
    },
  );

  it('leaves the forwarded CSP alone for a non-XML type that merely contains xml', async () => {
    await app.close();
    app = await buildApp(service, { useHelmet: true });
    service.downloadFile.mockResolvedValue({
      stream: new ReadableStream({
        start: (controller) => controller.close(),
      }),
      headers: { 'content-type': 'application/vnd.ms-excel.xml-data' },
    });

    const res = await request(app.getHttpServer())
      .get('/api/v1/files/download')
      .query({ bucket: 'my-bucket', path: 'folder/data.bin' })
      .expect(200);

    expect(res.headers['content-security-policy']).toBe(
      await getShellCspHeader(),
    );
  });

  it('rewrites an attachment content-disposition to inline for an HTML response', async () => {
    const body = '<html><body>Hi</body></html>';
    service.downloadFile.mockResolvedValue({
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(body));
          controller.close();
        },
      }),
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-disposition': 'attachment; filename="page.html"',
        'content-length': String(body.length),
      },
    });

    const res = await request(app.getHttpServer())
      .get('/api/v1/files/download')
      .query({ bucket: 'my-bucket', path: 'folder/page.html' })
      .expect(200);

    expect(res.headers['content-disposition']).toBe(
      'inline; filename="page.html"',
    );
  });

  it('includes the sandbox directive in the HTML preview CSP', async () => {
    const body = '<html><body>Hi</body></html>';
    service.downloadFile.mockResolvedValue({
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(body));
          controller.close();
        },
      }),
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-disposition': 'attachment; filename="page.html"',
        'content-length': String(body.length),
      },
    });

    const res = await request(app.getHttpServer())
      .get('/api/v1/files/download')
      .query({ bucket: 'my-bucket', path: 'folder/page.html' })
      .expect(200);

    expect(res.headers['content-security-policy']).toContain(
      'sandbox allow-scripts',
    );
  });

  it('includes the configured overlay origins in frame-ancestors for an HTML response', async () => {
    await app.close();
    const body = '<html><body>Hi</body></html>';
    service.downloadFile.mockResolvedValue({
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(body));
          controller.close();
        },
      }),
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-disposition': 'attachment; filename="page.html"',
        'content-length': String(body.length),
      },
    });
    app = await buildApp(service, {
      allowedIframeOrigins: ['https://overlay-host.example.com'],
    });

    const res = await request(app.getHttpServer())
      .get('/api/v1/files/download')
      .query({ bucket: 'my-bucket', path: 'folder/page.html' })
      .expect(200);

    expect(res.headers['content-security-policy']).toBe(
      createHtmlPreviewCspHeader(['https://overlay-host.example.com']),
    );
    expect(res.headers['content-security-policy']).toContain(
      "frame-ancestors 'self' https://overlay-host.example.com",
    );
  });
});

describe('FilesController — downloadArchive', () => {
  let app: INestApplication;
  let service: {
    uploadFile: ReturnType<typeof vi.fn>;
    downloadArchive: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    service = {
      uploadFile: vi.fn(),
      downloadArchive: vi.fn(),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it('pipes the returned stream and forwards headers, without passing Response into the service', async () => {
    const { Readable } = await import('node:stream');
    const stream = Readable.from([Buffer.from('zip-bytes')]);
    const abortOnDisconnect = vi.fn();
    service.downloadArchive.mockResolvedValue({
      stream,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="files.zip"',
        'Cache-Control': 'no-store',
      },
      abortOnDisconnect,
    });

    const res = await request(app.getHttpServer())
      .post('/api/v1/files/download-archive')
      .send({
        items: [
          {
            bucket: 'my-bucket',
            path: 'reports/',
            name: 'reports',
            nodeType: 'folder',
          },
        ],
      })
      .expect(200);

    expect(res.headers['content-type']).toMatch('application/zip');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="files.zip"',
    );
    expect(res.text).toBe('zip-bytes');
    expect(service.downloadArchive).toHaveBeenCalledWith(
      [
        {
          bucket: 'my-bucket',
          path: 'reports/',
          name: 'reports',
          nodeType: 'folder',
        },
      ],
      TEST_USER.at,
    );
  });

  it('returns 413 when service throws for too many items', async () => {
    const { PayloadTooLargeException } = await import('@nestjs/common');
    service.downloadArchive.mockRejectedValue(
      new PayloadTooLargeException('Too many items'),
    );

    await request(app.getHttpServer())
      .post('/api/v1/files/download-archive')
      .send({
        items: [
          {
            bucket: 'my-bucket',
            path: 'reports/',
            name: 'reports',
            nodeType: 'folder',
          },
        ],
      })
      .expect(413);
  });
});

describe('FilesController — html-preview-frame', () => {
  let app: INestApplication;

  afterEach(async () => {
    await app.close();
  });

  it('returns the bootstrap document with the preview CSP instead of the shell policy', async () => {
    app = await buildApp({}, { useHelmet: true });

    const res = await request(app.getHttpServer())
      .get('/api/v1/files/html-preview-frame')
      .expect(200);

    expect(res.headers['content-type']).toMatch('text/html');
    expect(res.headers['content-security-policy']).toBe(
      createHtmlPreviewCspHeader([]),
    );
    expect(res.headers['content-security-policy']).not.toBe(
      await getShellCspHeader(),
    );
    expect(res.headers['content-security-policy-report-only']).toBeUndefined();
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.text).toBe(HTML_PREVIEW_FRAME_DOCUMENT);
    expect(res.text).toContain(HTML_PREVIEW_FRAME_RENDER_MESSAGE);
  });

  it('serves the complete document body with Content-Type, Content-Length, ETag and a 304 on revalidation', async () => {
    app = await buildApp({}, { useHelmet: true });

    const first = await request(app.getHttpServer())
      .get('/api/v1/files/html-preview-frame')
      .expect(200);

    expect(first.text).toBe(HTML_PREVIEW_FRAME_DOCUMENT);
    expect(first.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(first.headers['content-length']).toBe(
      String(Buffer.byteLength(HTML_PREVIEW_FRAME_DOCUMENT)),
    );
    expect(first.headers['etag']).toBeTruthy();

    const second = await request(app.getHttpServer())
      .get('/api/v1/files/html-preview-frame')
      .set('If-None-Match', first.headers['etag'])
      .expect(304);

    expect(second.headers['etag']).toBe(first.headers['etag']);
    expect(second.headers['cache-control']).toBe('no-cache');
    expect(second.headers['content-security-policy']).toBe(
      createHtmlPreviewCspHeader([]),
    );
    expect(second.text).toBe('');
  });

  it('allows the configured iframe origins as frame ancestors', async () => {
    const allowedIframeOrigins = ['https://host.example.com'];
    app = await buildApp({}, { allowedIframeOrigins });

    const res = await request(app.getHttpServer())
      .get('/api/v1/files/html-preview-frame')
      .expect(200);

    expect(res.headers['content-security-policy']).toBe(
      createHtmlPreviewCspHeader(allowedIframeOrigins),
    );
    expect(res.headers['content-security-policy']).toContain(
      'https://host.example.com',
    );
  });
});
