import type { INestApplication } from '@nestjs/common';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthSource } from '../../auth/auth-source.enum';
import { BucketService } from '../../auth/bucket/bucket.service';
import { CsrfGuard } from '../../auth/csrf/csrf.guard';
import { SessionGuard } from '../../auth/session/session.guard';
import { AUTH_STRATEGIES } from '../../auth/strategies/auth-strategies.token';
import { DialClientService } from '../../dial/dial-client.service';
import { MetadataGenerationController } from '../metadata-generation.controller';
import { MetadataGenerationService } from '../metadata-generation.service';

const URL = '/api/v1/metadata-generation/description';
const BODY = {
  entityType: 'application',
  name: 'Travel Policy Helper',
  topics: ['travel'],
};
const ORIGIN = 'https://chat.example.com';

describe('POST /metadata-generation/description (integration)', () => {
  let app: INestApplication;
  const send = vi.fn();

  beforeEach(async () => {
    send.mockReset().mockResolvedValue({
      response: new Response(null, { status: 200 }),
      data: {
        choices: [
          {
            finish_reason: 'stop',
            message: { content: '{"description": "Helps with travel."}' },
          },
        ],
      },
    });
    const cookieStrategy = {
      source: AuthSource.Cookie,
      supports: (req: Request) => req.headers['x-test-session'] === 'on',
      authenticate: async () => ({
        at: 'caller-token',
        sub: 'author',
        csrf: 'csrf-token',
      }),
    };
    const module = await Test.createTestingModule({
      controllers: [MetadataGenerationController],
      providers: [
        MetadataGenerationService,
        { provide: BucketService, useValue: { getUserBucket: vi.fn() } },
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) =>
              ({
                UTILITY_MODEL: 'utility',
                CORS_ORIGIN: ORIGIN,
              })[key],
          },
        },
        {
          provide: DialClientService,
          useValue: {
            client: { sendChatCompletionRequest: send },
            dialApiVersion: '2024-10-21',
          },
        },
        { provide: AUTH_STRATEGIES, useValue: [cookieStrategy] },
        { provide: APP_GUARD, useClass: SessionGuard },
        { provide: APP_GUARD, useClass: CsrfGuard },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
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
  });

  afterEach(async () => app.close());

  const post = () =>
    request(app.getHttpServer())
      .post(URL)
      .set('x-test-session', 'on')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', 'csrf-token');

  it('answers 200 with the description and no-store caching', async () => {
    const res = await post().send(BODY).expect(200);
    expect(res.body).toEqual({ description: 'Helps with travel.' });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('forwards a valid budget header to the model call', async () => {
    await post().set('X-DIAL-BUDGET', 'PRJ/team-a').send(BODY).expect(200);
    expect(send.mock.calls[0][1].headers).toEqual({
      Authorization: 'Bearer caller-token',
      'X-DIAL-BUDGET': 'PRJ/team-a',
    });
  });

  it('answers 401 without a session and calls nothing', async () => {
    await request(app.getHttpServer()).post(URL).send(BODY).expect(401);
    expect(send).not.toHaveBeenCalled();
  });

  it('answers 403 for a wrong CSRF token and calls nothing', async () => {
    await post().set('X-CSRF-Token', 'wrong').send(BODY).expect(403);
    expect(send).not.toHaveBeenCalled();
  });

  it('answers 403 for a foreign origin and calls nothing', async () => {
    await post()
      .set('Origin', 'https://evil.example.org')
      .send(BODY)
      .expect(403);
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ['a blank name', { ...BODY, name: '   ' }],
    ['21 tags', { ...BODY, topics: Array(21).fill('t') }],
    ['an unknown entity type', { ...BODY, entityType: 'project' }],
    ['an unknown key', { ...BODY, extra: true }],
  ])('answers 400 for %s and calls nothing', async (_label, body) => {
    await post().send(body).expect(400);
    expect(send).not.toHaveBeenCalled();
  });

  it.each(['TKT-1', 'a/b/c', 'PRJ/team a'])(
    'answers 400 for the invalid budget header %s and calls nothing',
    async (value) => {
      await post().set('X-DIAL-BUDGET', value).send(BODY).expect(400);
      expect(send).not.toHaveBeenCalled();
    },
  );

  it('answers 502 and caches nothing when the reply is unusable', async () => {
    send.mockResolvedValue({
      response: new Response(null, { status: 200 }),
      data: {
        choices: [{ finish_reason: 'stop', message: { content: 'no' } }],
      },
    });
    const res = await post().send(BODY).expect(502);
    expect(res.headers['cache-control']).not.toMatch(/max-age|public/);
  });
});
