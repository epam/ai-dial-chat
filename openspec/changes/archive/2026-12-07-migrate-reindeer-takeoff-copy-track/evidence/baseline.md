# Baseline (tasks 1.1–1.2)

## 1.1 `verify:full` on the base revision

**Revision.** Chat `ab9290279ee5f15b9bf637b84f3ba9ea2dc8bffa` (2026-12-04). The working tree was clean apart from this untracked change directory. Run on 2026-12-07.

The three `verify:full` steps ran one by one, so a failing step did not hide the next.

| Step | Result |
| --- | --- |
| `npm run typecheck:full:quiet` | **pass.** The first attempt exited 1 only because the Nx daemon "threw an error while calculating the project graph" after 59/60 tasks had succeeded (1 skipped). A second run with `NX_DAEMON=false` passed |
| `npm run lint:check:quiet` | **lint passes** (74/74 tasks). The step exits 1 on its `format:check` part: Prettier reports 22 files, all of them untracked local files outside this change. None is tracked, and none was reformatted |
| `npm run test:full:quiet` (`NX_DAEMON=false`) | **1 of 90 tasks fails: `@epam/chat-api:test`.** 13 of 478 files fail, 213 of 10,657 tests, all in `apps/chat-api/src/app-config/tests/**` and `apps/chat-api/src/config/tests/explicit-environment.spec.ts`. The first attempt with the daemon ended on the same graph error (79 succeeded, 11 skipped) |

**Failing `chat-api` files.**

- `app-config.controller.spec.ts`
- `app-config.service.catalog-permissions.spec.ts`
- `app-config.service.client-config-caching.spec.ts`
- `app-config.service.client-config.spec.ts`
- `app-config.service.flags.spec.ts`
- `app-config.service.managed.spec.ts`
- `app-config.service.served-applications.spec.ts`
- `config-registry/composite-config.provider.spec.ts`
- `feature-flags/feature-guard-module.spec.ts`
- `managed-runtime/managed-debug-logs.spec.ts`
- `managed-runtime/managed-runtime.service.spec.ts`
- `managed-runtime/shadow-comparison.spec.ts`
- `src/config/tests/explicit-environment.spec.ts`

**Against the known failures.**

- **Still failing:** the `chat-api` `app-config`/`config` suites. They are order-dependent: 213 failures here, 211 on `fffdb71fa`.
- **No longer failing in this run:** `catalog` `CreateMenuSheet.spec.tsx` and `chat` `NegativeFeedbackModal.spec.tsx`. Their projects' test tasks passed, which fits the clean-ups in #10062 and #10069.
- **`attachment-canvas-consumer-fixture:pack-lib`:** no task failed besides `chat-api:test`.

`celebrations:test` and `celebrations:lint` pass at this revision.

## 1.2 `release-1.4` against `development`

```sh
git diff origin/release-1.4 origin/development -- libs/celebrations apps/chat-api/src/celebrations \
  apps/chat/src/context/CelebrationHost.tsx apps/chat/src/utils/celebration-pack.ts apps/chat/src/hooks/celebration
```

Empty output, at `origin/release-1.4` `4f95a9762` and `origin/development` `37cb4cfd5`, fetched on 2026-12-07. The released copy-track adapter is the same on both branches.
