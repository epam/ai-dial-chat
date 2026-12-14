## MODIFIED Requirements

### Requirement: Deterministic browser scenarios

Browser baselines SHALL run against the static build of the workspace's shared Storybook (`apps/storybook`, capability `shared-storybook`), which holds the `@epam/ai-dial-celebrations` stories under the `Celebrations` title prefix. Their `StoryHostPage` fixture provides every `CelebrationAnchors` hook (`libs/celebrations/src/stories/StoryHostPage.tsx`).

The runner is the committed Node test `libs/celebrations/browser-tests/celebrations-baseline.browser.spec.mjs`, using Playwright Chromium. It is exposed as Nx target `@epam/ai-dial-celebrations:test-baseline-browser`, which depends on `@epam/ai-dial-chat-storybook:build-storybook`, so S1–S4 and the S7 batches can repeat the same matrix at their own revision. The harness (`libs/celebrations/browser-tests/storybook-harness.mjs`) SHALL read the build from `apps/storybook/storybook-static`, and specs that attach to a running Storybook SHALL default to port 6010.

The matrix SHALL cover three scenes:

- Scenes: `penguin-star` (`celebrations-new-year-scenes--penguin-star`), `gift-wrapping` (`celebrations-new-year-scenes--gift-wrapping`), `cat` (`celebrations-halloween-scenes--cat`). The S0 capture at `1cfb11468` used `sleigh` (`new-year-scenes--sleigh`, an ID from before the shared Storybook) in the first slot. That scene was removed in #9631, so its S0 results stay historical and are not re-captured.
- Viewports: desktop 1440 × 900 at DPR 1; mobile 390 × 844 at DPR 3 with touch; narrow mobile 360 × 780.
- Direction: `dir="ltr"` and `dir="rtl"` on `<html>`.
- Motion: `reducedMotion: 'no-preference'` and `'reduce'`.
- Missing anchors: composer removed before activation, for every scene that reads anchors (`penguin-star`, `gift-wrapping` and `cat`).
- Cancellation: a `pointerdown` during the load/prepare phase, and another 50 % into playback.
- Replay: 20 consecutive activate→complete and activate→cancel cycles per scene.

A cell SHALL be recorded as not applicable only with its reason. For example, the former `sleigh` read no anchors, so the S0 capture has no missing-anchor cell for it.

#### Scenario: Cancelling GiftWrapping while the player loads
- **WHEN** `pointerdown` fires after activation and before the `lottie_light` chunk resolves
- **THEN** no SVG renderer node is inserted afterwards, and the scene layer is empty when the provider deadline passes

#### Scenario: PenguinStar fills the removed slot
- **WHEN** the matrix runs at a revision after #9631
- **THEN** it captures `penguin-star` with missing-composer cells, and it never requests the removed `new-year-scenes--sleigh` story

#### Scenario: The baseline runs against the shared build
- **WHEN** `npm exec nx run @epam/ai-dial-celebrations:test-baseline-browser` runs on a clean checkout
- **THEN** it builds `@epam/ai-dial-chat-storybook`, serves `apps/storybook/storybook-static`, and requests only `celebrations-`-prefixed story IDs
