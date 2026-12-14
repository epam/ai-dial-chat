# Design

## Context

The local Chat checkout dispatches `interaction-button-props-v1` through the same production Lottie player used by Snow Circus. The Themes catalog selects `new-year-default@1.5.1` locally. Its assets provide the baseline for a new immutable version.

## Goals

- Show a bear's failed shove, the raven breaking the ice, the midnight reveal and a comic bow in a 17-second story.
- Bind an inert copy of an eligible small button to an authored handle track. Return it before the exit.
- Preserve the acting on phones and provide a poster for reduced motion.

## Non-Goals

A new event, live control movement, a new runtime adapter, changes to other scenes, secret phrases or deployment.

## Decisions

Author the scene and poster in Themes; keep the Chat verification fixture byte-identical. Use `composer-anchor-v1` with `interaction-button-props-v1`. Use a single prop with entry and restore at its reference, one weight track for stage translation and a separate drawn fallback. The prop and bear paw share the authored contact coordinates when gripping. Use compact mobile staging and a conservative explicit artwork envelope. When the measured displacement would clip the cast or a button is ineligible, the drawn handle plays the full story. Without a composer, the synthetic anchor puts the cast above its reference edge when it fits. The static poster shows the raven's bow and uses no copies.

A full composer copy would recreate a mechanic already used by the bears and would impose larger snapshot and mobile clearance requirements. A button can visibly leave the page to become part of the clock while keeping the story tight. The existing external-addition path appends an admitted scene to the normal gift pool. Chat owns playback and cancellation through `CelebrationProvider`; Themes owns poses, tracks, poster, message and catalog. Use local verification fixtures to exercise this delivery path without deploying.

## Character revision

Use the cranberry-scarf character from Polar Bears and the feather, eye and beak contours from Halloween Ravens. Let the bear lead its pickup with its gaze, hop down to the button, climb back up, plant both feet for the shove and fall back onto its haunches on release. The raven folds its wing on the clock, drives its beak into the ice, recovers in flight and bows with its toes on the moving perch. Use the same artwork in both layouts and the reduced-motion poster.

## Risks and verification

Keep the handle stationary through the strongest pose until the raven makes contact. Verify hand and handle together at normal speed and at the release frame. Check real composer and small-screen bounds, RTL without mirrored button content, a filled draft, interruption and replay. Capture browser rendering and frame intervals on desktop and phone.

Budgets per variant are 17 seconds, two characters, one player, one snapshot of at most 40 DOM nodes, 350 generated SVG elements, 32 layers, 120 paths, 900 vertices, 1200 keyframes and 220 KiB JSON. The poster is bounded at 30 KiB. Geometry is prepared once. On cancellation the layer, original appearance and draft follow the existing restoration contract.
