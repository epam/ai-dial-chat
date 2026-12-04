import type { INestApplication } from '@nestjs/common';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeatureFlagsService } from '../../app-config/feature-flags/feature-flags.service';
import { UserRolesService } from '../../auth/user-roles.service';
import { DialClientService } from '../../dial/dial-client.service';
import { TextRefinementPurpose } from '../dto/refine-text.dto';
import { TextRefinementController } from '../text-refinement.controller';
import { TextRefinementService } from '../text-refinement.service';

const BODY = { purpose: TextRefinementPurpose.SkillDescription, text: 'Draft' };

describe('POST /text-refinement — X-DIAL-BUDGET (integration)', () => {
  let app: INestApplication;
  const send = vi.fn();

  beforeEach(async () => {
    send.mockReset().mockResolvedValue({
      response: new Response(),
      data: {
        choices: [{ finish_reason: 'stop', message: { content: 'Refined' } }],
      },
    });
    const module = await Test.createTestingModule({
      controllers: [TextRefinementController],
      providers: [
        TextRefinementService,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) =>
              key === 'UTILITY_MODEL' ? 'refiner' : undefined,
          },
        },
        {
          provide: DialClientService,
          useValue: {
            client: { sendChatCompletionRequest: send },
            dialApiVersion: '2024-10-21',
          },
        },
        {
          provide: FeatureFlagsService,
          useValue: { isEnabled: vi.fn().mockResolvedValue(true) },
        },
        { provide: UserRolesService, useValue: { getRoles: () => [] } },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI });
    app.use((req: Request, _res: Response, next: NextFunction) => {
      req.user = {
        at: 'caller-token',
        sub: 'author',
      } as unknown as Request['user'];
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

  it('sends a valid budget to the utility model call', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/text-refinement')
      .set('X-DIAL-BUDGET', 'IMF/key:imf-app')
      .send(BODY)
      .expect(200);

    expect(send.mock.calls[0][1].headers).toEqual({
      Authorization: 'Bearer caller-token',
      'X-DIAL-BUDGET': 'IMF/key:imf-app',
    });
  });

  it('sends no budget header without one', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/text-refinement')
      .send(BODY)
      .expect(200);

    expect(send.mock.calls[0][1].headers).toEqual({
      Authorization: 'Bearer caller-token',
    });
  });

  it.each(['TKT-1', 'a/b/c', 'PRJ/team%20a', 'PRJ/team a'])(
    'returns 400 without calling DIAL Core for X-DIAL-BUDGET %s',
    async (value) => {
      await request(app.getHttpServer())
        .post('/api/v1/text-refinement')
        .set('X-DIAL-BUDGET', value)
        .send(BODY)
        .expect(400);

      expect(send).not.toHaveBeenCalled();
    },
  );
});
