## Why

Creating a scheduled task on dev fails with `422` from DIAL Scheduler: `body.properties.dial.create_conversation` is `extra_forbidden`. The chat API wrote `properties.dial = { budget, create_conversation: true }` (#10411) on the plan, in #10305 and #10306, that `create_conversation` would move into `dial`. DIAL Scheduler shipped `dial` (PR #35 of `epam/ai-dial-scheduler`) with `budget` only and `extra="forbid"`, and kept `create_conversation` as the top-level field of `properties`; no Scheduler branch reads `dial.create_conversation`.

## What Changes

- The upstream Scheduler body (create, update and the per-task budget write) carries `properties.dial = { budget }` and keeps `properties.create_conversation: true` at the top level.
- No change to the chat API contract with the chat app, the feature flag, the header snapshot or how a stored budget is read.

## Capabilities

### Modified Capabilities

- `scheduled-tasks-api`: the upstream `properties.dial` holds only `budget`.

## Impact

Unblocks task creation, update and per-task budget saving on any Scheduler that has `properties.dial`. A Scheduler that ignores `dial` is unaffected. If the Scheduler later reads `dial.create_conversation`, this is revisited with its own change.
