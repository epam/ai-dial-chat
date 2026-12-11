# Midnight Clock celebration

## Why

Add a New Year scene in which a polar bear and a raven use a chat button to free a jammed midnight clock. The humor comes from the bear's failed shove and the raven accidentally becoming the cuckoo.

## What Changes

- Author a desktop and compact mobile composition, plus a reduced-motion poster, in Themes.
- Add the scene to the standard New Year gift-click rotation through existing external scene delivery.
- Borrow at most one eligible small composer button as the clock handle and return it at the end. Use an illustrated handle when the button is unavailable.

## Capabilities

### New Capabilities

- `new-year-midnight-clock`: Character action, composer interaction, layout variants and interruption behavior for the midnight clock scene.

### Modified Capabilities

None.

## Impact

Themes owns the new composition and an immutable addition to its New Year catalog. Chat reuses the mechanism in `libs/celebrations/src/utils/button-props-adapter.ts` at the `prepareButtonPropsScene` entry point. Production adapters, endpoint contracts, secret-phrase routing and dependencies are outside scope. The external scene has an English pack notification under the established pack label contract. Removing its admission or selecting the previous pack revision rolls back the addition.

## Acceptance criteria

The failed push, released handle, midnight reveal, raven bow and return read at normal speed on desktop and phone. A copied button returns or is restored immediately when playback is interrupted. Reduced motion has a finite poster. Published delivery remains an operator decision.
