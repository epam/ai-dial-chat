## Why

A valid project draft near 32000 code points can produce a longer rewrite or hit the model's output limit. Either result currently fails with HTTP 502 on both create and edit.

## What Changes

- Allow deployments to configure the project Instructions limit for creation, editing and refinement through `PROJECT_INSTRUCTIONS_MAX_LENGTH` (1 to 100000, default 32000).
- Ask for a shorter rewrite near the limit and allow one more model call if the result exceeds the available space.
- Share a two-minute deadline across both calls and retain the current output validation.

## Capabilities

### Modified Capabilities

- `project-create-api`, `project-create-ui` and `project-edit-ui` share the configured limit.
- `ai-text-refinement` permits a bounded retry for project instructions.

## Impact

The chat API may charge the caller's budget for one additional completion. Client config exposes the optional projectInstructionsMaxLength value. Existing deployments retain the 32000-code-point default.
