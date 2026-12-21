import { existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import {
  BadRequestException,
  Controller,
  type INestApplication,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import type { UploadedDiskFile } from '../../../uploaded-file';
import { interceptDiskFileUpload } from '../disk-file-upload.engine';

const MAX_BYTES = 8;
let staged: UploadedDiskFile | undefined;
let handlerThrows = false;

@Injectable()
class ProbeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    return interceptDiskFileUpload(context, next, {
      maxBytes: MAX_BYTES,
      tooLargeMessage: 'Probe payload too large',
    });
  }
}

@Controller('probe')
class ProbeController {
  @Post()
  @UseInterceptors(ProbeInterceptor)
  upload(@UploadedFile() file: UploadedDiskFile | undefined) {
    staged = file;
    if (!file) throw new BadRequestException('file is required');
    if (handlerThrows) throw new Error('handler failed');
    return { size: file.size, existedInHandler: existsSync(file.path) };
  }
}

const tmpEntries = (): string[] => readdirSync(tmpdir());

describe('disk file upload engine', () => {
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
    staged = undefined;
    handlerThrows = false;
    await app.close();
  });

  const waitForRemoval = async (path: string): Promise<void> => {
    for (let i = 0; i < 50 && existsSync(path); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };

  it('stages the part to disk, exposes it as UploadedDiskFile and removes it afterwards', async () => {
    await start();

    const res = await request(app.getHttpServer())
      .post('/probe')
      .attach('file', Buffer.from('12345'), {
        filename: 'a.txt',
        contentType: 'text/plain',
      })
      .expect(201);

    expect(res.body).toEqual({ size: 5, existedInHandler: true });
    expect(staged).toMatchObject({
      fieldName: 'file',
      originalName: 'a.txt',
      mimeType: 'text/plain',
      size: 5,
    });
    await waitForRemoval(staged?.path ?? '');
    expect(existsSync(staged?.path ?? '')).toBe(false);
  });

  it('yields undefined when the request carries no file part', async () => {
    await start();

    const res = await request(app.getHttpServer())
      .post('/probe')
      .field('note', 'x')
      .expect(400);

    expect(res.body.message).toBe('file is required');
    expect(staged).toBeUndefined();
  });

  it('answers 413 with the caller message and leaves no file behind', async () => {
    await start();
    const before = tmpEntries();

    const res = await request(app.getHttpServer())
      .post('/probe')
      .attach('file', Buffer.alloc(MAX_BYTES + 1), 'big.bin')
      .expect(413);

    expect(res.body.message).toBe('Probe payload too large');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(tmpEntries().filter((name) => !before.includes(name))).toEqual([]);
  });

  it('rejects a second file part with 400', async () => {
    await start();

    const res = await request(app.getHttpServer())
      .post('/probe')
      .attach('file', Buffer.from('1'), 'a')
      .attach('file', Buffer.from('2'), 'b')
      .expect(400);

    expect(res.body.message).toBe('Too many files');
  });

  it('removes the staged file when the handler throws', async () => {
    await start();
    handlerThrows = true;

    await request(app.getHttpServer())
      .post('/probe')
      .attach('file', Buffer.from('12'), 'a.txt')
      .expect(500);

    await waitForRemoval(staged?.path ?? '');
    expect(existsSync(staged?.path ?? '')).toBe(false);
  });
});
