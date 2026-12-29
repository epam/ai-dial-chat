import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import express from 'express';
import helmet from 'helmet';
import request from 'supertest';
import { vi } from 'vitest';
import { createHelmetOptions } from '../../config/csp';
import { ArchiveUploadInterceptor } from '../archive-upload.interceptor';
import { FileUploadInterceptor } from '../file-upload.interceptor';
import { FilesController } from '../files.controller';
import { FilesService } from '../files.service';

export const TEST_USER = {
  sub: 'user-123',
  at: 'test-access-token',
  bucket: 'user-bucket',
};

export const MOCK_LIST_RESPONSE = {
  bucket: 'my-bucket',
  path: '',
  items: [
    {
      name: 'folder',
      path: 'folder/',
      folderId: 'my-bucket:folder/',
      nodeType: 'folder',
      bucket: 'my-bucket',
    },
  ],
};

export const buildApp = async (
  service: unknown,
  opts: {
    fileSizeLimit?: number;
    injectUser?: boolean;
    allowedIframeOrigins?: string[];
    contentImageOrigins?: string[];
    uiImageOrigins?: string[];
    reportUri?: string;
    useHelmet?: boolean;
  } = {},
): Promise<INestApplication> => {
  const {
    fileSizeLimit,
    injectUser = true,
    allowedIframeOrigins,
    contentImageOrigins,
    uiImageOrigins,
    reportUri,
    useHelmet = false,
  } = opts;
  const module: TestingModule = await Test.createTestingModule({
    controllers: [FilesController],
    providers: [
      ArchiveUploadInterceptor,
      FileUploadInterceptor,
      { provide: FilesService, useValue: service },
      {
        provide: ConfigService,
        useValue: {
          get: vi.fn((key: string) => {
            if (
              key === 'ARCHIVE_UPLOAD_MAX_BYTES' ||
              key === 'FILE_UPLOAD_MAX_BYTES'
            ) {
              return fileSizeLimit;
            }
            if (key === 'ALLOWED_IFRAME_ORIGINS') {
              return allowedIframeOrigins;
            }
            if (key === 'CONTENT_IMAGE_ALLOWED_ORIGINS') {
              return contentImageOrigins;
            }
            if (key === 'UI_IMAGE_ALLOWED_ORIGINS') {
              return uiImageOrigins;
            }
            if (key === 'CSP_REPORT_URI') {
              return reportUri;
            }
            return undefined;
          }),
        },
      },
    ],
  }).compile();

  const app = module.createNestApplication();
  if (useHelmet) {
    app.use(
      helmet(
        createHelmetOptions(allowedIframeOrigins ?? []) as Parameters<
          typeof helmet
        >[0],
      ),
    );
  }
  if (injectUser) {
    app.use(
      (
        req: Express.Request & { user?: unknown },
        _res: unknown,
        next: () => void,
      ) => {
        req.user = TEST_USER;
        next();
      },
    );
  }
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();
  await app.listen(0, '127.0.0.1');
  return app;
};

/**
 * Returns the `Content-Security-Policy` header Helmet alone produces for
 * `allowedIframeOrigins`, from a bare Express app with no route-level
 * override — the same shell policy `bootstrap.ts` applies globally. Used to prove
 * the download endpoint's non-HTML path leaves that header untouched, rather
 * than asserting it is merely `undefined` (which a Helmet-less test app would
 * also satisfy, proving nothing about override behavior).
 */
export const getShellCspHeader = async (
  allowedIframeOrigins: string[] = [],
): Promise<string> => {
  const referenceApp = express();
  referenceApp.use(
    helmet(
      createHelmetOptions(allowedIframeOrigins) as Parameters<typeof helmet>[0],
    ),
  );
  referenceApp.get('/reference', (_req, res) => res.sendStatus(200));

  const res = await request(referenceApp).get('/reference').expect(200);
  return res.headers['content-security-policy'];
};
