import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { NextFunction, Response } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DialClientService } from '../../dial/dial-client.service';
import type { HttpRequest } from '../../http';
import { TranscriptionController } from '../transcription.controller';
import { TranscriptionService } from '../transcription.service';

const BODY = { audioUrl: 'files/bucket/voice.webm', mimeType: 'audio/webm' };

describe('POST /transcription — X-DIAL-BUDGET (integration)', () => {
  let app: INestApplication;
  const send = vi.fn();

  beforeEach(async () => {
    send.mockReset().mockResolvedValue({
      data: { choices: [{ message: { content: 'hello' } }] },
      response: { ok: true, status: 200 },
    });
    const module = await Test.createTestingModule({
      controllers: [TranscriptionController],
      providers: [
        TranscriptionService,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) => (key === 'ASR_MODEL' ? 'asr' : ''),
          },
        },
        {
          provide: DialClientService,
          useValue: {
            client: { sendChatCompletionRequest: send },
            dialApiVersion: '2024-10-21',
          },
        },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    app.use((req: HttpRequest, _res: Response, next: NextFunction) => {
      req.user = {
        at: 'test-token',
        claims: {},
      } as unknown as HttpRequest['user'];
      next();
    });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterEach(async () => app.close());

  it('sends a valid budget to the ASR call', async () => {
    await request(app.getHttpServer())
      .post('/transcription')
      .set('X-DIAL-BUDGET', 'PRJ/team-a')
      .send(BODY)
      .expect(201);

    expect(send.mock.calls[0][1].headers).toMatchObject({
      Authorization: 'Bearer test-token',
      'X-DIAL-BUDGET': 'PRJ/team-a',
    });
  });

  it('sends no budget header without one', async () => {
    await request(app.getHttpServer()).post('/transcription').send(BODY);

    expect(send.mock.calls[0][1].headers).not.toHaveProperty('X-DIAL-BUDGET');
  });

  it.each(['TKT-1', 'a/b/c', 'PRJ/team%20a', 'PRJ/team a'])(
    'returns 400 without calling DIAL Core for X-DIAL-BUDGET %s',
    async (value) => {
      await request(app.getHttpServer())
        .post('/transcription')
        .set('X-DIAL-BUDGET', value)
        .send(BODY)
        .expect(400);

      expect(send).not.toHaveBeenCalled();
    },
  );
});
