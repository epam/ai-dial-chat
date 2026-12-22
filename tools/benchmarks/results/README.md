# Benchmark results

## Prototype decision (section 1 of `migrate-chat-api-to-fastify`): STOP

**Result: fail.** The isolated native-Fastify prototype did not meet either target against the
unchanged Express build. Production stays on Express. Nothing from this change is to be synced to
`openspec/specs/`, and sections 2 to 7 of the change do not proceed unless the decision is
reopened with a fresh comparison.

- Raw samples: [`prototype-raw.json`](prototype-raw.json) (three alternating pairs, baseline first in
  pairs 1 and 3, candidate first in pair 2).
- Decision output: [`prototype-decision.json`](prototype-decision.json), reproducible with
  `npm run bench:chat-api -- decide tools/benchmarks/results/prototype-raw.json`
  (`chat-api-http.spec.mjs` checks that it still does).
- Configuration: `BENCH_CONFIG` in [`../chat-api-http.mjs`](../chat-api-http.mjs); every pair
  carries its fingerprint.

### Medians of three pairs, fixed load

| Workload | CPU per 1,000 successes (baseline / prototype) | Max sustained rps | p99 (ms) | Peak RSS |
| --- | --- | --- | --- | --- |
| warm listing | 2,562 / 3,692 ms (44% worse) | 484 / 484 | 28.3 / 29.6 (+4.9%) | +16.0% |
| cold listing | 3,326 / 2,743 ms (17.5% better) | 309 / 387 (+25%) | 42.1 / 43.0 (+1.9%) | +0.8% |
| completions (SSE) | 9,610 / 10,913 ms (13.6% worse) | 100 / 157 | 73.5 / 73.4 | +28.1% |
| mixed (decides) | 3,750 / 3,932 ms (4.9% worse) | 247 / 247 (0%) | 58.5 / 59.0 (+0.9%) | +20.0% |

Mixed workload, the one the targets apply to: CPU -4.9% against a 15% target, throughput 0% against
a 20% target. No errors on either side. Added time to first token stayed under the 100 ms limit
(largest sample 57 ms on the stream workload). The guardrail that failed is peak RSS: warm +16%, SSE
+28%, mixed +20% against a 10% limit.

The provider-list diagnostic (`GET /api/v1/auth/providers`, fixed registry) was valid in all six runs
(exact list, zero outbound Core or identity-provider calls) at about 500 rps with p99 of 3 to 14 ms,
and the health check returned 200 throughout. Neither is part of the decision. Assets were not
checked: the prototype ran BFF-only because no frontend build was present.

### Reading the result

- Cache ratios matched the plan exactly in every measured window (observed lookups equal planned
  misses), so the listing workloads compare like with like.
- The prototype's RSS growth is partly structural: it still loads Express and multer through the
  unported upload modules, plus the Fastify packages, so some of the growth would shrink in a
  finished migration. It cannot explain the CPU result, which is on the code path both builds share.
- Run-to-run noise on a single machine is large (the warm ramp reached 309 rps in one run and 605 in
  another in the smoke tests), and the load generator, both stubs and the server share one machine.
  A different environment could change the numbers; changing any target requires re-running both
  adapters (the configuration fingerprint blocks mixing).

### Migration findings from the prototype

- Nest's Fastify adapter rejects `@All(':id/*path')` in
  `src/deployment-route/deployment-route.controller.ts` ("Wildcard must be the last character");
  the prototype changed it to `':id/*'`, which changes how the wildcard parameter is read.
- `@fastify/static` and `@fastify/multipart` are peers of `@nestjs/platform-fastify@12.7.4` and
  needed `--legacy-peer-deps` to install next to the workspace's Nest 12.7.3.
- The application's shared cache keeps 100 entries (`src/app/cache.config.ts`); the benchmark's
  primed set is sized to stay inside it.

### Setup (for reproducing)

Baseline: `npm exec nx build chat-api` on the unchanged tree. Candidate: the same revision with
`src/bootstrap.ts` and `src/http/` swapped to `@nestjs/platform-fastify` (cookie, helmet, compress,
cors), built the same way, in a throwaway worktree with the Fastify packages installed outside the
workspace manifests. Then
`npm run bench:chat-api -- pairs --baseline <dist> --candidate <dist> --count 3 --out <file>`.
Node 24.16.0, Windows 11. The prototype branch was discarded after the run; no manifest or lockfile
in this repository changed.
