import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { INestApplication } from '@nestjs/common';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DialClientService } from '../../dial/dial-client.service';
import { McpAppController } from '../mcp-app.controller';
import { McpAppService } from '../mcp-app.service';

const TOOLSET = encodeURIComponent('toolsets/bucket/my-toolset');

const rpcOk = (result: unknown) => ({
  data: JSON.stringify({ jsonrpc: '2.0', id: 1, result }),
  response: {
    status: 200,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'content-type' ? 'application/json' : null,
    },
  },
});

describe('MCP App routes — X-DIAL-BUDGET (integration)', () => {
  let app: INestApplication;
  const postToolSetMcp = vi.fn();
  const getApplicationMcpResources = vi.fn();

  beforeEach(async () => {
    postToolSetMcp.mockReset().mockImplementation(async (_id, init) => {
      const { method } = init.body as { method: string };
      return method === 'tools/call'
        ? rpcOk({ content: [] })
        : rpcOk({ tools: [{ name: 'search' }] });
    });
    getApplicationMcpResources.mockReset().mockResolvedValue({
      data: '<html></html>',
      response: { status: 200, headers: { get: () => null } },
    });
    const module = await Test.createTestingModule({
      controllers: [McpAppController],
      providers: [
        McpAppService,
        {
          provide: DialClientService,
          useValue: {
            client: {
              postToolSetMcp,
              postApplicationMcp: vi.fn(),
              getApplicationMcpResources,
            },
          },
        },
        {
          provide: CACHE_MANAGER,
          useValue: { get: vi.fn(), set: vi.fn(), del: vi.fn() },
        },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI });
    app.use((req: Request, _res: Response, next: NextFunction) => {
      req.user = { at: 'test-token' } as unknown as Request['user'];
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

  const routes = [
    [
      'tool call',
      (budget?: string) => {
        const call = request(app.getHttpServer())
          .post(`/api/v1/toolsets/${TOOLSET}/mcp-app-tool-call`)
          .send({ toolName: 'search', arguments: {}, kind: 'toolset' });
        return budget ? call.set('X-DIAL-BUDGET', budget) : call;
      },
      [201],
    ],
    [
      'app tools listing',
      (budget?: string) => {
        const call = request(app.getHttpServer()).get(
          `/api/v1/toolsets/mcp-apps/tools?deploymentId=toolsets/bucket/my-toolset&kind=toolset`,
        );
        return budget ? call.set('X-DIAL-BUDGET', budget) : call;
      },
      [200],
    ],
    [
      'tool names listing',
      (budget?: string) => {
        const call = request(app.getHttpServer()).get(
          `/api/v1/toolsets/mcp-apps/tool-names?deploymentId=toolsets/bucket/my-toolset&kind=toolset`,
        );
        return budget ? call.set('X-DIAL-BUDGET', budget) : call;
      },
      [200],
    ],
  ] as const;

  describe.each(routes)('%s', (_name, send, [status]) => {
    it('forwards a valid budget on every MCP proxy call', async () => {
      await send('PRJ/team-a').expect(status);

      expect(postToolSetMcp).toHaveBeenCalled();
      for (const [, init] of postToolSetMcp.mock.calls) {
        expect(init.headers['X-DIAL-BUDGET']).toBe('PRJ/team-a');
      }
    });

    it('sends no budget header without one', async () => {
      await send().expect(status);

      for (const [, init] of postToolSetMcp.mock.calls) {
        expect(init.headers).not.toHaveProperty('X-DIAL-BUDGET');
      }
    });

    it('returns 400 without calling DIAL Core for a malformed budget', async () => {
      await send('a/b/c').expect(400);

      expect(postToolSetMcp).not.toHaveBeenCalled();
    });
  });

  it('keeps the MCP App resource read free of the budget header', async () => {
    await request(app.getHttpServer())
      .get(
        `/api/v1/toolsets/${TOOLSET}/mcp-app-resource?resourceUri=ui://widget/1`,
      )
      .set('X-DIAL-BUDGET', 'PRJ/team-a')
      .expect(200);

    const [, init] = getApplicationMcpResources.mock.calls[0];
    expect(init.headers).not.toHaveProperty('X-DIAL-BUDGET');
  });
});
