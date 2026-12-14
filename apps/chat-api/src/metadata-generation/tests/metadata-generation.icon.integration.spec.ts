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

const URL = '/api/v1/metadata-generation/icon';
const BODY = {
  entityType: 'toolset',
  name: 'GitHub Tools',
  description: 'Search repositories.',
  topics: ['git'],
};
const ORIGIN = 'https://chat.example.com';
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512"/></svg>';
const reply = (content: string) => ({
  response: new Response(null, { status: 200 }),
  data: { choices: [{ finish_reason: 'stop', message: { content } }] },
});

describe('POST /metadata-generation/icon (integration)', () => {
  let app: INestApplication;
  let configValues: Record<string, unknown>;
  const send = vi.fn();
  const uploadFile = vi.fn();

  beforeEach(async () => {
    configValues = {
      UTILITY_MODEL: 'utility',
      ICON_GENERATION_MODEL: 'image',
      CORS_ORIGIN: ORIGIN,
    };
    send.mockReset().mockResolvedValue(reply(SVG));
    uploadFile.mockReset().mockResolvedValue({ response: new Response() });
    const cookieStrategy = {
      source: AuthSource.Cookie,
      supports: (req: Request) => req.headers['x-test-session'] === 'on',
      authenticate: async () => ({
        at: 'caller-token',
        sub: 'author',
        csrf: 'csrf-token',
        bucket: 'Bucket1',
      }),
    };
    const module = await Test.createTestingModule({
      controllers: [MetadataGenerationController],
      providers: [
        MetadataGenerationService,
        { provide: BucketService, useValue: { getUserBucket: vi.fn() } },
        {
          provide: ConfigService,
          useValue: { get: (key: string) => configValues[key] },
        },
        {
          provide: DialClientService,
          useValue: {
            client: { sendChatCompletionRequest: send, uploadFile },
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

  it('answers 200 with the file reference and no-store caching, and writes one file', async () => {
    const res = await post().send(BODY).expect(200);

    expect(res.body.iconUrl).toMatch(
      /^files\/Bucket1\/uploads\/generated-icons\/[0-9a-f-]{36}\/icon\.svg$/,
    );
    expect(Object.keys(res.body)).toEqual(['iconUrl']);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(uploadFile).toHaveBeenCalledOnce();
  });

  it('forwards a valid budget header to the model call', async () => {
    await post().set('X-DIAL-BUDGET', 'PRJ/team-a').send(BODY).expect(200);
    expect(send.mock.calls[0][1].headers).toEqual({
      Authorization: 'Bearer caller-token',
      'X-DIAL-BUDGET': 'PRJ/team-a',
    });
  });

  it('answers 401 without a session and writes nothing', async () => {
    await request(app.getHttpServer()).post(URL).send(BODY).expect(401);
    expect(send).not.toHaveBeenCalled();
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('answers 403 for a wrong CSRF token and writes nothing', async () => {
    await post().set('X-CSRF-Token', 'wrong').send(BODY).expect(403);
    expect(send).not.toHaveBeenCalled();
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it.each([
    ['a prompt', { ...BODY, entityType: 'prompt' }],
    ['a skill', { ...BODY, entityType: 'skill' }],
    ['an unknown entity type', { ...BODY, entityType: 'project' }],
    ['a blank name', { ...BODY, name: '   ' }],
    [
      'a description over 2000 characters',
      { ...BODY, description: 'a'.repeat(2001) },
    ],
    ['21 tags', { ...BODY, topics: Array(21).fill('t') }],
    ['an unknown key', { ...BODY, extra: true }],
  ])('answers 400 for %s and calls nothing', async (_label, body) => {
    await post().send(body).expect(400);
    expect(send).not.toHaveBeenCalled();
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it.each(['TKT-1', 'a/b/c', 'PRJ/team a'])(
    'answers 400 for the invalid budget header %s and calls nothing',
    async (value) => {
      await post().set('X-DIAL-BUDGET', value).send(BODY).expect(400);
      expect(send).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, ''])(
    'answers 503 and writes nothing when ICON_GENERATION_MODEL is %j, even with UTILITY_MODEL set',
    async (value) => {
      configValues.ICON_GENERATION_MODEL = value;
      await post().send(BODY).expect(503);
      expect(send).not.toHaveBeenCalled();
      expect(uploadFile).not.toHaveBeenCalled();
    },
  );

  it('works with only the icon model configured and calls only that model', async () => {
    configValues = { ICON_GENERATION_MODEL: 'image', CORS_ORIGIN: ORIGIN };
    await post().send(BODY).expect(200);
    expect(send.mock.calls.map(([model]) => model)).toEqual(['image']);
  });

  it('answers 502, writes nothing and calls the model once when the reply is unusable', async () => {
    send.mockResolvedValue(reply('no image today'));
    const res = await post().send(BODY).expect(502);
    expect(send).toHaveBeenCalledOnce();
    expect(res.headers['cache-control']).not.toMatch(/max-age|public/);
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('answers 502 when the file write is rejected', async () => {
    uploadFile.mockResolvedValue({
      error: { message: 'rejected' },
      response: new Response(null, { status: 403 }),
    });
    await post().send(BODY).expect(502);
  });
});
