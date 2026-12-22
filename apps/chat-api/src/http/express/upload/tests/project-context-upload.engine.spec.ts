import {
  BadRequestException,
  type CallHandler,
  Controller,
  type ExecutionContext,
  type INestApplication,
  Injectable,
  type NestInterceptor,
  Post,
  UseInterceptors,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Request, Response } from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { type UploadedMemoryFile, UploadedMemoryFiles } from '../memory-upload';
import {
  type ProjectContextUploadErrors,
  parseProjectContextUpload,
} from '../project-context-upload.engine';

const errors: ProjectContextUploadErrors = {
  totalTooLarge: (max) => new BadRequestException(`total>${max}`),
  fileTooLarge: (max) => new BadRequestException(`file>${max}`),
  tooManyFiles: (max) => new BadRequestException(`count>${max}`),
};

const options = {
  fieldName: 'files',
  maxFileBytes: 8,
  maxFiles: 3,
  maxTotalBytes: 12,
  fieldSize: 64,
  maxTextFields: 2,
  errors,
};

@Injectable()
class ProbeInterceptor implements NestInterceptor {
  async intercept(context: ExecutionContext, next: CallHandler) {
    const http = context.switchToHttp();
    await parseProjectContextUpload(
      http.getRequest<Request>(),
      http.getResponse<Response>(),
      options,
    );
    return next.handle();
  }
}

@Controller('probe')
class ProbeController {
  @Post()
  @UseInterceptors(ProbeInterceptor)
  create(@UploadedMemoryFiles() files: UploadedMemoryFile[] | undefined) {
    return {
      files: (files ?? []).map((file) => ({
        ...file,
        buffer: file.buffer.toString('utf8'),
      })),
    };
  }
}

describe('project context upload engine', () => {
  let app: INestApplication;

  const start = async (): Promise<void> => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ProbeController],
      providers: [ProbeInterceptor],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  };

  afterEach(async () => {
    await app.close();
  });

  it('returns the parts as ordered UploadedMemoryFile buffers', async () => {
    await start();

    const res = await request(app.getHttpServer())
      .post('/probe')
      .attach('files', Buffer.from('one'), {
        filename: 'a.txt',
        contentType: 'text/plain',
      })
      .attach('files', Buffer.from('two'), {
        filename: 'b.txt',
        contentType: 'text/plain',
      })
      .expect(201);

    expect(res.body.files).toEqual([
      {
        fieldName: 'files',
        originalName: 'a.txt',
        mimeType: 'text/plain',
        size: 3,
        buffer: 'one',
      },
      {
        fieldName: 'files',
        originalName: 'b.txt',
        mimeType: 'text/plain',
        size: 3,
        buffer: 'two',
      },
    ]);
  });

  it('yields an empty list when the request has no file part', async () => {
    await start();

    const res = await request(app.getHttpServer())
      .post('/probe')
      .field('name', 'n')
      .expect(201);

    expect(res.body.files).toEqual([]);
  });

  it('maps each limit to the typed error of the caller', async () => {
    await start();
    const post = () => request(app.getHttpServer()).post('/probe');

    const tooLarge = await post()
      .attach('files', Buffer.alloc(9), 'big')
      .expect(400);
    const tooMany = await post()
      .attach('files', Buffer.from('1'), 'a')
      .attach('files', Buffer.from('1'), 'b')
      .attach('files', Buffer.from('1'), 'c')
      .attach('files', Buffer.from('1'), 'd')
      .expect(400);
    const total = await post()
      .attach('files', Buffer.alloc(7), 'a')
      .attach('files', Buffer.alloc(7), 'b')
      .expect(400);

    expect(tooLarge.body.message).toBe('file>8');
    expect(tooMany.body.message).toBe('count>3');
    expect(total.body.message).toBe('total>12');
  });

  it('rejects an unexpected file field and an oversized text field', async () => {
    await start();

    const unexpected = await request(app.getHttpServer())
      .post('/probe')
      .attach('other', Buffer.from('1'), 'a')
      .expect(400);
    const longField = await request(app.getHttpServer())
      .post('/probe')
      .field('name', 'x'.repeat(65))
      .expect(400);

    expect(unexpected.body.message).toBe('Unexpected file field');
    expect(longField.body.message).toContain('Field value too long');
  });

  it('keeps the aggregate budget independent across requests', async () => {
    await start();
    const sendTenBytes = () =>
      request(app.getHttpServer())
        .post('/probe')
        .attach('files', Buffer.alloc(8), 'a')
        .attach('files', Buffer.alloc(2), 'b');

    await sendTenBytes().expect(201);
    await sendTenBytes().expect(201);
  });
});
