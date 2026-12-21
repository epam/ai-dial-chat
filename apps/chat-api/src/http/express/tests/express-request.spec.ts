import express, { type Request } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { HttpRequest } from '../../http-request';
import {
  getRequestBody,
  getNodeRequest,
  getRequestBodyStream,
  getRequestPath,
  getRequestQuery,
  getRouteParams,
  isJsonRequest,
} from '../express-request';

/** Captures what each accessor returns for a real Express request. */
const capture = async (
  send: (agent: request.Agent) => request.Test,
  route = '/probe',
) => {
  const seen: Record<string, unknown> = {};
  const app = express();
  app.use(express.json());
  app.all(route, async (req: Request, res) => {
    const httpRequest: HttpRequest = req;
    seen.path = getRequestPath(httpRequest);
    seen.body = getRequestBody(httpRequest);
    seen.isJson = isJsonRequest(httpRequest);
    seen.query = getRequestQuery(httpRequest);
    seen.params = getRouteParams(httpRequest);
    seen.sameStream = getRequestBodyStream(httpRequest) === (req as never);
    seen.sameNodeRequest = getNodeRequest(httpRequest) === (req as never);
    res.end();
  });
  await send(request.agent(app));
  return seen;
};

describe('express-request accessors', () => {
  it('returns the path without the query string', async () => {
    const seen = await capture((agent) => agent.get('/probe?a=1&b=2'));

    expect(seen.path).toBe('/probe');
  });

  it('returns the parsed body', async () => {
    const seen = await capture((agent) =>
      agent.post('/probe').send({ name: 'x' }),
    );

    expect(seen.body).toEqual({ name: 'x' });
  });

  it.each([
    ['application/json; charset=utf-8', true],
    ['application/vnd.x+json', false],
    ['text/plain', false],
  ])('isJsonRequest(%s) matches req.is for a body', async (type, expected) => {
    const seen = await capture((agent) =>
      agent.post('/probe').set('Content-Type', type).send('{"a":1}'),
    );

    expect(seen.isJson).toBe(expected);
  });

  it('matches req.is(application/json) for +json types', async () => {
    const seen: Record<string, unknown> = {};
    const app = express();
    app.post('/probe', (req, res) => {
      seen.native = Boolean(req.is('application/json'));
      seen.accessor = isJsonRequest(req);
      res.end();
    });

    await request(app)
      .post('/probe')
      .set('Content-Type', 'application/vnd.x+json')
      .send('{}');

    expect(seen.accessor).toBe(seen.native);
  });

  it('returns array query values as arrays', async () => {
    const seen = await capture((agent) =>
      agent.get('/probe?tag=a&tag=b&single=c'),
    );

    expect(seen.query).toEqual({ tag: ['a', 'b'], single: 'c' });
  });

  it('returns named params and a *path wildcard as an array of segments', async () => {
    const seen = await capture(
      (agent) => agent.get('/dep/model-1/chat/completions'),
      '/dep/:id/*path',
    );

    expect(seen.params).toEqual({
      id: 'model-1',
      path: ['chat', 'completions'],
    });
  });

  it('exposes the request itself as the raw body stream and the Node request', async () => {
    const seen = await capture((agent) =>
      agent
        .post('/probe')
        .set('Content-Type', 'application/octet-stream')
        .send(Buffer.from('raw')),
    );

    expect(seen.sameStream).toBe(true);
    expect(seen.sameNodeRequest).toBe(true);
  });
});
