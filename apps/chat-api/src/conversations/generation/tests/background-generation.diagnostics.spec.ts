import { describe, expect, it, vi } from 'vitest';
import type { DialClientService } from '../../../dial/dial-client.service';
import { BackgroundGenerationService } from '../background-generation.service';
import { ConversationGenerationService } from '../conversation-generation.service';
import {
  BackgroundGenerationOutcome,
  backgroundGenerationOutcomesTotal,
} from '../generation-metrics';
import { ResponsesAdapter } from '../responses.adapter';
import {
  GEN,
  makeStore,
  sse,
  created,
  delta,
  completed,
  makeCore,
  makeService,
  params,
  drain,
} from './background-generation.fixtures';

describe('background generation memory', () => {
  it('keeps no answer text in the registry for long, concurrent generations', async () => {
    const registry = new ConversationGenerationService({
      get: () => undefined,
    } as never);
    const run = async (owner: string) => {
      const store = makeStore();
      const events = [
        created,
        ...Array.from({ length: 5_000 }, (_, i) => delta(`token-${i} `)),
        completed,
      ];
      const dialClient = {
        client: {
          createResponse: vi.fn(async () => ({
            response: new Response(sse(events), { status: 200 }),
          })),
        },
      } as unknown as DialClientService;
      const service = new BackgroundGenerationService(
        store.persistence,
        new ResponsesAdapter(dialClient),
        makeCore(),
        registry,
      );
      const lease = registry.register(owner, 'conv', GEN);
      const generator = service.startAndRelay(params({ lease }) as never);
      let next = await generator.next();
      let relayed = 0;
      while (!next.done) {
        relayed++;
        if (relayed === 2_500) {
          expect(
            JSON.stringify(registry.getAssembledMessage(lease) ?? {}),
          ).not.toContain('token-');
        }
        next = await generator.next();
      }
      return relayed;
    };

    const [first, second] = await Promise.all([run('owner-a'), run('owner-b')]);

    expect(first).toBeGreaterThan(5_000);
    expect(second).toBeGreaterThan(5_000);
  });
});

describe('background generation telemetry', () => {
  it('records the outcome reason only, never ids or content', async () => {
    const addSpy = vi.spyOn(backgroundGenerationOutcomesTotal, 'add');
    const store = makeStore();
    const { service } = makeService({ store });

    await drain(service.startAndRelay(params() as never));

    expect(addSpy).toHaveBeenCalledWith(1, {
      outcome: BackgroundGenerationOutcome.FinalizedOrigin,
    });
    for (const [, attributes] of addSpy.mock.calls) {
      expect(Object.keys(attributes ?? {})).toEqual(['outcome']);
    }
    addSpy.mockRestore();
  });

  it('declares every outcome reason named by the spec', () => {
    expect(Object.values(BackgroundGenerationOutcome).sort()).toEqual(
      [
        'delete_failed',
        'detached_max_duration',
        'detached_shutdown',
        'expired',
        'finalized_origin',
        'finalized_recovery',
        'interrupted_start',
        'placeholder_fallback',
        'save_failed',
        'stopped',
        'cancel_unsupported',
      ].sort(),
    );
  });
});
