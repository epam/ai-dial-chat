# Chat API HTTP benchmark

Tooling for the measured decision in
[`migrate-chat-api-to-fastify`](../../openspec/changes/migrate-chat-api-to-fastify/design.md) D1:
is native Fastify worth migrating to, compared with the unchanged Express build, on real
controller paths.

## Files

| File | Purpose |
| --- | --- |
| `stub-dial-core.mjs` | Deterministic DIAL Core stub. Counts calls by class (deployment lookup, enrichment, generation, persistence) and per user and filter; answers anything else with 501 and records it. |
| `chat-api-http.mjs` | Frozen configuration, seeded request plan, cache-ratio check, provider-list diagnostic check and the pass / fail / inconclusive decision. |
| `*.spec.mjs` | `node --test tools/benchmarks/*.spec.mjs` |

## Frozen configuration

Targets, user distribution, filter mix, cache hit ratio, load and budgets live in `BENCH_CONFIG`
in `chat-api-http.mjs`. `npm run bench:chat-api -- config` prints them with a fingerprint that is
stored with every result. `decide()` refuses pairs recorded under a different fingerprint, so
moving a target requires a fresh comparison of both adapters.

Targets: at least 15% lower CPU per 1,000 successes **or** 20% higher sustained throughput on the
mixed workload (medians of at least three alternating pairs). Guardrails: no new errors, at most
5% p99 regression per workload, at most 10% peak RSS growth and at most 100 ms added time to
first token.

## Workloads

`warm` (listing served from cache), `cold` (every request a miss), `sse` (completions alone) and
`mixed`. `GET /api/v1/auth/providers`, assets and health are diagnostics only: reported, never
part of the mix, the targets or the guardrails.

## Commands

```sh
node --test tools/benchmarks/*.spec.mjs
npm run bench:chat-api -- config
npm run bench:chat-api -- decide <results.json>
```

`decide` exits 0 on pass, 1 on fail and 2 on inconclusive.
