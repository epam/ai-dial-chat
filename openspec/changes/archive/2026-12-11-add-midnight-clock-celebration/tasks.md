## 1. Representative interaction

- [x] 1.1 Author and render the bear's brace, the raven's peck and the released handle at desktop and mobile scale through the existing Lottie player. Check the grip and impact ordering before expanding the timeline.

## 2. Full scene and pack

- [x] 2.1 Complete the two authored variants, drawn handle fallback and static poster. Prepare an immutable standard New Year pack in Themes with the existing scene inventory and updated catalog. Run the Themes pack validator and its tests.
- [x] 2.2 Verify the authored assets through a local Chat Storybook preview using real composer anchors. Cover both layouts, RTL, missing targets, the reduced-motion poster, restoration and interruption. Profile full desktop and mobile browser playback and capture the primary poses.

## 3. Workspace verification

- [x] 3.1 Run the existing `libs/celebrations/src/utils/tests/button-props-adapter.spec.ts`, changed-slice verification and full workspace verification. Document the version, admission key and rollback for an operator.

## Verification results

- Themes validates `new-year-default@1.6.1` with no warnings and all 306 checker tests passing. The maintained artwork, packaged assets and Chat fixtures match byte for byte.
- The production Storybook player passed desktop, 360 px mobile, RTL, missing-anchor, reduced-motion and interruption checks. The browser test interrupts while the copy is visible and the original button is hidden. In local Chromium, the revised full-playback captures had p95 frame intervals of 16.8 ms on desktop and 16.7 ms on the 360 px viewport, with no long tasks.
- The button-props adapter test, the celebrations test suite and the Chat pack-selection tests passed. The affected Chat run failed on one expectation in `NegativeFeedbackModal.spec.tsx`, which also failed in a targeted rerun. Workspace typecheck and lint passed. The full verification command stopped at formatting findings in 21 existing Markdown files, outside this change.

## 4. Character and motion revision

- [x] 4.1 Restage the grip, failed push, ice strike and bow using the original polar bear and raven artwork.
- [x] 4.2 Render and check both layouts, the static poster and single-scene Chat playback with the revised assets.

The revised variants use 25 layers, 55 path shapes, 646 authored vertices and at most 1,192 keyframes. Chromium rendered 248 SVG elements per layout in isolation. The separate single-scene Chat preview served revision 2 and its new asset digest, completed the first gift click, and released the second on Escape. Desktop and mobile pose captures and the mobile recording are available in the local preview workspace.
