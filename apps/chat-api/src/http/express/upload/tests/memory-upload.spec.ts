import {
  Controller,
  type INestApplication,
  Post,
  Put,
  UseInterceptors,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import type { UploadedMemoryFile as UploadedMemoryFilePart } from '../../../uploaded-file';
import {
  MemoryFilesUploadInterceptor,
  MemoryFileUploadInterceptor,
  MemoryUploadModule,
  UploadedMemoryFile,
  UploadedMemoryFiles,
} from '../memory-upload';

const LIMITS = { fileSize: 16, fieldSize: 16, files: 2 };

@Controller('probe')
class ProbeController {
  @Post('many')
  @UseInterceptors(MemoryFilesUploadInterceptor())
  many(@UploadedMemoryFiles() files: UploadedMemoryFilePart[] | undefined) {
    return {
      files: files?.map((file) => ({
        ...file,
        buffer: file.buffer.toString('utf8'),
      })),
    };
  }

  @Put('one')
  @UseInterceptors(MemoryFileUploadInterceptor('file'))
  one(@UploadedMemoryFile() file: UploadedMemoryFilePart | undefined) {
    return { file: file && { ...file, buffer: file.buffer.toString('utf8') } };
  }
}

describe('MemoryUploadModule', () => {
  let app: INestApplication;

  const start = async (): Promise<void> => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        MemoryUploadModule.registerAsync({
          useFactory: () => LIMITS,
        }),
      ],
      controllers: [ProbeController],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  };

  afterEach(async () => {
    await app.close();
  });

  it('maps parsed parts to UploadedMemoryFile', async () => {
    await start();

    const res = await request(app.getHttpServer())
      .post('/probe/many')
      .attach('a', Buffer.from('one'), {
        filename: 'a.txt',
        contentType: 'text/plain',
      })
      .attach('b', Buffer.from('two'), {
        filename: 'b.md',
        contentType: 'text/markdown',
      })
      .expect(201);

    expect(res.body.files).toEqual([
      {
        fieldName: 'a',
        originalName: 'a.txt',
        mimeType: 'text/plain',
        size: 3,
        buffer: 'one',
      },
      {
        fieldName: 'b',
        originalName: 'b.md',
        mimeType: 'text/markdown',
        size: 3,
        buffer: 'two',
      },
    ]);
  });

  it('maps the single part and leaves a missing part undefined', async () => {
    await start();

    const present = await request(app.getHttpServer())
      .put('/probe/one')
      .attach('file', Buffer.from('xyz'), 'x.txt')
      .expect(200);
    const absent = await request(app.getHttpServer())
      .put('/probe/one')
      .field('note', 'n')
      .expect(200);

    expect(present.body.file).toMatchObject({
      fieldName: 'file',
      originalName: 'x.txt',
      size: 3,
      buffer: 'xyz',
    });
    expect(absent.body).toEqual({});
  });

  it('applies the factory limits', async () => {
    await start();

    await request(app.getHttpServer())
      .post('/probe/many')
      .attach('a', Buffer.alloc(LIMITS.fileSize), 'ok.bin')
      .expect(201);
    const tooBig = await request(app.getHttpServer())
      .post('/probe/many')
      .attach('a', Buffer.alloc(LIMITS.fileSize + 1), 'big.bin')
      .expect(413);
    const tooMany = await request(app.getHttpServer())
      .post('/probe/many')
      .attach('a', Buffer.from('1'), 'a')
      .attach('b', Buffer.from('1'), 'b')
      .attach('c', Buffer.from('1'), 'c')
      .expect(400);
    const longField = await request(app.getHttpServer())
      .post('/probe/many')
      .field('note', 'x'.repeat(LIMITS.fieldSize + 1))
      .expect(400);

    expect(tooBig.body.message).toBe('File too large');
    expect(tooMany.body.message).toBe('Too many files');
    expect(longField.body.message).toContain('Field value too long');
  });

  it('keeps the default parts limit of 1000', async () => {
    await start();
    const agent = request(app.getHttpServer()).post('/probe/many');
    for (let i = 0; i < 1001; i += 1) agent.field(`f${i}`, 'v');

    const res = await agent.expect(400);

    expect(res.body.message).toBe('Too many parts');
  });

  it('rejects prototype-polluting field names', async () => {
    await start();

    const res = await request(app.getHttpServer())
      .post('/probe/many')
      .field('__proto__[x]', '1')
      .expect(400);

    expect(res.body.message).toBe('Invalid field name');
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });
});
