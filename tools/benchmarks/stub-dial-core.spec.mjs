import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import {
  CALL_CLASS,
  bucketFor,
  buildDeploymentFixtures,
  createStubDialCore,
  unsignedToken,
} from './stub-dial-core.mjs';

describe('stub-dial-core', () => {
  let stub;
  let base;

  before(async () => {
    stub = createStubDialCore({ tokenDelayMs: 1, lookupDelayMs: 0, callDelayMs: 0 });
    base = await stub.listen(0);
  });
  after(() => stub.close());
  beforeEach(() => stub.reset());

  const get = (path, sub) =>
    fetch(`${base}${path}`, { headers: { authorization: `Bearer ${unsignedToken(sub)}` } });

  it('builds the same deployment fixtures every time', () => {
    assert.deepEqual(buildDeploymentFixtures(8), buildDeploymentFixtures(8));
    assert.equal(buildDeploymentFixtures(8).length, 8);
  });

  it('counts deployment lookups per user and filter, apart from enrichment', async () => {
    await get('/v1/deployments?interface_type=chat', 'alice');
    await get('/v1/deployments?interface_type=chat', 'alice');
    await get('/v1/deployments?interface_type=chat,mcp', 'alice');
    await get('/v1/deployments', 'bob');
    await get('/v1/bucket', 'alice');
    await fetch(`${base}/v1/ops/resource/share/list`, {
      method: 'POST',
      headers: { authorization: `Bearer ${unsignedToken('alice')}` },
      body: '{}',
    });

    const snapshot = stub.snapshot();
    assert.equal(snapshot.totals[CALL_CLASS.DeploymentLookup], 4);
    assert.equal(snapshot.totals[CALL_CLASS.Enrichment], 2);
    assert.equal(stub.lookupsFor('alice', 'chat'), 2);
    assert.equal(stub.lookupsFor('alice', 'chat,mcp'), 1);
    assert.equal(stub.lookupsFor('bob'), 1);
    assert.equal(stub.lookupsFor('carol'), 0);
  });

  it('filters deployments by interface and keeps users independent', async () => {
    const chat = { data: await (await get('/v1/deployments?interface_type=mcp', 'alice')).json() };
    assert.ok(chat.data.length > 0);
    assert.ok(chat.data.every((item) => item.interfaces.includes('mcp')));
    const bucketA = await (await get('/v1/bucket', 'alice')).json();
    const bucketB = await (await get('/v1/bucket', 'bob')).json();
    assert.equal(bucketA.bucket, bucketFor('alice'));
    assert.notEqual(bucketA.bucket, bucketB.bucket);
  });

  it('serves identical installed ids and shared resources to every user', async () => {
    const configs = await Promise.all(
      ['alice', 'bob'].map(async (sub) =>
        (await get(`/v1/files/${bucketFor(sub)}/.client_data/.user-config.json`, sub)).json(),
      ),
    );
    assert.deepEqual(configs[0], configs[1]);
    assert.deepEqual(configs[0].deployments.installed, stub.options.installedDeploymentIds);
  });

  it('streams the scripted tokens and a terminal marker', async () => {
    const response = await fetch(`${base}/openai/deployments/model-0/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${unsignedToken('alice')}`, 'content-type': 'application/json' },
      body: '{}',
    });
    const text = await response.text();
    const contents = [...text.matchAll(/data: (\{.*\})\n/g)]
      .map((match) => JSON.parse(match[1]).choices[0].delta.content)
      .filter(Boolean);
    assert.deepEqual(contents, [...stub.options.tokens]);
    assert.ok(text.trimEnd().endsWith('data: [DONE]'));
    assert.equal(stub.snapshot().totals[CALL_CLASS.Generation], 1);
    assert.equal(stub.snapshot().firstTokenMs.length, 1);
  });

  it('persists and reads conversations by key', async () => {
    const missing = await get('/v1/conversations/bucket-alice/c1', 'alice');
    assert.equal(missing.status, 404);
    await fetch(`${base}/v1/conversations/bucket-alice/c1`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${unsignedToken('alice')}` },
      body: '{"id":"c1"}',
    });
    const found = await get('/v1/conversations/bucket-alice/c1', 'alice');
    assert.deepEqual(await found.json(), { id: 'c1' });
  });

  it('fails on an unexpected call and on a missing expected call class', async () => {
    const response = await get('/v1/prompts/bucket-alice/p', 'alice');
    assert.equal(response.status, 501);
    assert.throws(() => stub.assertClean(), /Unexpected DIAL Core calls: GET \/v1\/prompts/);

    stub.reset();
    assert.throws(
      () => stub.assertClean({ expected: [CALL_CLASS.Generation] }),
      /never happened: generation/,
    );
    await get('/v1/bucket', 'alice');
    assert.doesNotThrow(() => stub.assertClean({ expected: [CALL_CLASS.Enrichment] }));
  });
});
