## Context

The create and edit pages use the same project form. A valid draft can produce a longer rewrite or exhaust the model's output tokens, causing the API to reject the result with HTTP 502.

## Goals / Non-Goals

Keep the default of 32000 Unicode code points and allow deployments to configure a common limit for saving and refining project instructions. Other fields, authorization and storage formats stay unchanged.

## Decisions

- Validate `PROJECT_INSTRUCTIONS_MAX_LENGTH` at startup as an integer from 1 through 100000. DTOs enforce the absolute ceiling. The project write services and refinement service enforce the configured limit.
- Publish `config.projectInstructionsMaxLength` through the generated client. Both pages pass the resolved value as `instructionsMaxLength` to `ProjectCreateForm`. The library defaults to 32000 when older servers omit the field. The existing translated error receives the effective limit.
- At 80% of the limit, ask for a shorter rewrite. When the model exceeds the limit or stops for length, retry once from the original draft with a target of 90% of the configured limit. If a nonblank partial response is shorter than that limit, target 90% of its code point count instead. Keep the same credentials, budget, cancellation signal and overall 120-second deadline. Reject incomplete or oversized final output without truncation.

## Risks / Trade-offs

A second call can consume additional quota. Model token limits may still prevent a complete rewrite. Upgrade clients before raising the limit so older forms do not block valid saves. Lowering the limit can require shortening existing instructions on the next save.
