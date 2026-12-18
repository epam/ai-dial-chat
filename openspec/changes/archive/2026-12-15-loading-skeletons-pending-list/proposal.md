## Why

The `loading-skeletons` spec says the surfaces still waiting for a skeleton are tracked in issue #9927, and that a change adding one ticks it there. That issue was closed on 2026-12-14, so the rule points at nowhere and a change that follows it has no place to record its progress. The `loading-skeleton` skill and `.claude/rules/loading-skeleton.md` already say to take the surface off the spec's pending list instead.

## What Changes

- "Each surface is checked against these rules": the pending list becomes the only record of what is still pending, and the "A new skeleton is added" scenario takes the surface off that list instead of ticking it in #9927.
- The list of compliant, exempt and pending surfaces is unchanged.
- No code, API or behaviour change. The Purpose section keeps #9927 as the origin of the rules.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `loading-skeletons`: pending surfaces are tracked in the spec itself, not in issue #9927.

## Impact

Spec text only: `openspec/specs/loading-skeletons/spec.md`. Agents that follow the rule (`loading-skeleton` skill, `.claude/rules/loading-skeleton.md`) already match it.
