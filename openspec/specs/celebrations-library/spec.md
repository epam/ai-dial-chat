# celebrations-library Specification

## Purpose

The publishable `@epam/ai-dial-celebrations` package: its entry points, the provider contract through which hosts supply every external input, per-event scene and decoration selection, labels, DOM anchors, host isolation, Storybook coverage, and how DIAL Chat integrates it through an app-level adapter.

## Requirements

### Requirement: Celebrations ship as a publishable npm library

The celebration runtime, the Halloween and New Year events, every scene, every decor and their styles SHALL live in `libs/celebrations`, published as `@epam/ai-dial-celebrations`. The manifest SHALL follow the workspace library rules: `description` and `license: "Apache-2.0"` after `name`/`version`, `type: "module"`, the Nx tag `publishable` with the shared `publish` target, third-party packages in `dependencies`, and only `react`, `react-dom`, `@epam/ai-dial-chat-shared` and `@epam/ai-dial-ui-kit` as peers at the workspace-wide ranges.

The package SHALL expose exactly these entry points: `.` (runtime), `./halloween`, `./new-year`, `./styles.css` and `./package.json`. `CELEBRATIONS_CLASS` SHALL list the public `dial-celebrations-*` classes the library emits on its own decor root, trigger and scene layer. `./halloween` and `./new-year` SHALL build to separate files so a host that lazy-loads an event only downloads that event. Every export target SHALL be a file the build emits. The README SHALL follow the library README shape (Overview, Installation with the stylesheet import, Peer Dependencies, one subsection per export) and its public class table SHALL match `CELEBRATIONS_CLASS`.

#### Scenario: The package builds every entry point

- **WHEN** the library is built
- **THEN** `dist` contains the runtime, `halloween` and `new-year` modules with type declarations and a single `index.css`, and every `exports` target resolves to an emitted file

#### Scenario: The package is published with the other libraries

- **WHEN** the publish pipeline runs for projects tagged `publishable`
- **THEN** `@epam/ai-dial-celebrations` is published with the release version and its manifest passes `npm run validate:docs`

### Requirement: The provider owns celebration state and hosts supply every external input

`CelebrationProvider` SHALL own the loaded event, the active scene, its deadline and the previous click selection; `useCelebration()` SHALL expose `{ event, isEnabled, activate, celebrate, consumeSecretPhrase }` and SHALL return an inert value outside the provider. The provider SHALL receive every host concern as a prop:

- `events`: a map from event id to an async loader returning a `CelebrationEvent` (hosts pass `() => import('@epam/ai-dial-celebrations/halloween')` etc.);
- `activeEventId`: the event to show, or `null`; the host decides route and readiness gating;
- `resetKey`: any value whose change cancels the active scene and reloads the event (hosts pass their navigation key);
- `labels`: per-event label overrides (see the labels requirement);
- `onNotify({ title, message })`: called once per played scene;
- `isMobile`: the host's layout breakpoint result, forwarded to scenes;
- `anchors`: host DOM class names (see the anchors requirement);
- `selection`: per-event scene and decor selection (see the selection requirement);
- `portalContainer`: where scenes render, defaulting to `document.body`.

The context value, resolved labels and the enabled scene pools SHALL be memoized so unrelated host re-renders neither restart a scene nor re-roll its layout. A loader rejection, unknown id or stale load (the id or reset key changed first) SHALL leave the host with no celebration and no error.

#### Scenario: The host changes route mid-scene

- **WHEN** a scene is playing and the host passes a new `resetKey`
- **THEN** the scene unmounts at once and no timer from it fires later

#### Scenario: The host is not ready

- **WHEN** `activeEventId` is `null`
- **THEN** no loader runs, `isEnabled` is `false`, `CelebrationDecor` renders nothing and `consumeSecretPhrase` returns `false`

### Requirement: Hosts choose which scenes and decor behaviours are shown

**Selection.** `selection` SHALL accept, per event id:

- `enabledScenes`: when set, only these scenes may play;
- `disabledScenes`: never play;
- `disabledDecorBehaviors`;
- `isSecretEnabled`: defaults to `true`.

Defaults SHALL enable everything, reproducing today's behaviour.

**Halloween entry exports:**

- `HalloweenScene` (16 members);
- `HalloweenDecorBehavior` (`SpiderFlee`, `SpiderDrop`, `SpiderDrum`, `PumpkinWrap`);
- `halloweenEvent` (its default export), `createHalloweenEvent` and `HalloweenEventOptions` (an optional `trainSoundtrackUrl`; the train scene is silent without it).

**New Year entry exports:**

- `NewYearScene` (3 members: `PenguinStar`, `GiftWrapping`, `SnowmanDelivery`);
- `newYearEvent` as its default export.

**Pools and triggers.**

- Disabled scenes SHALL be removed from both the click pool and the secret pool before random selection, and `celebrate(id)` SHALL ignore a disabled id.
- A click with an empty click pool SHALL do nothing.
- A secret phrase SHALL be consumed only when `isSecretEnabled` is true and at least one of its scenes is enabled; otherwise the text SHALL be sent normally.
- A disabled decor behaviour SHALL never start (its timers and listeners are not installed), while the rest of the decor keeps working.
- Unknown ids in a selection SHALL be ignored.

#### Scenario: A host switches off one scene

- **WHEN** the host disables `HalloweenScene.Cat` and the user clicks the pumpkin repeatedly
- **THEN** every other click scene can play and the cat never does

#### Scenario: A host keeps only one scene

- **WHEN** `enabledScenes` for Halloween is `[HalloweenScene.Ghost]`
- **THEN** every pumpkin click plays the ghosts and the secret phrase is sent as a normal message, because none of its scenes is enabled

#### Scenario: A host disables the pumpkin wrap

- **WHEN** `disabledDecorBehaviors` contains `HalloweenDecorBehavior.PumpkinWrap` and the page stays idle past the wrap delay
- **THEN** the corner spider keeps fidgeting and dropping on its thread but never climbs down to the pumpkin

#### Scenario: A host disables the secret phrase

- **WHEN** `isSecretEnabled` is `false` and the user sends `trick or treat`
- **THEN** `consumeSecretPhrase` returns `false` and the message is sent normally

#### Scenario: A host disables the snowman

- **WHEN** `disabledScenes` for New Year contains `NewYearScene.SnowmanDelivery` and the user clicks the gift repeatedly
- **THEN** every click plays PenguinStar and the snowman never appears

### Requirement: Visible text comes from labels with English defaults

The library SHALL NOT import i18n. Each event SHALL export its label type and English defaults (`HALLOWEEN_LABELS`, `NEW_YEAR_LABELS`) covering the notification title, one notification message per scene, and each trigger's accessible name (pumpkin, gift). The provider SHALL merge `labels[eventId]` over the defaults and SHALL interpolate `{{phrase}}` in messages with the event's secret hint phrase when the secret is enabled and with an empty hint otherwise. English defaults SHALL equal the current DIAL Chat `en.json` text.

#### Scenario: A host translates one message

- **WHEN** the host passes `labels.halloween.ghostToastMessage` and the ghosts play
- **THEN** `onNotify` receives the host's message with `{{phrase}}` replaced, and every other scene still uses its default

#### Scenario: The trigger keeps an accessible name

- **WHEN** the Halloween decor renders with no label overrides
- **THEN** the pumpkin button's accessible name is the English default

### Requirement: Host DOM anchors are injected, never discovered from other libraries

The library SHALL NOT import other workspace libraries' class constants and SHALL NOT know host routes. `anchors` SHALL provide class names for `composer`, `composerAddCluster`, `composerModelSelector` and `starterList`; `historyContainer` (a class name) with `historyRowLink` (a selector for a conversation link inside it, whose enclosing list item is the row); and `welcomeRegion` (a selector for the start-page region around the composer, defaulting to the composer's closest `[role="region"]`). Scenes SHALL measure anchors once at start. When an anchor is missing or not found, each scene SHALL use its existing decorative fallback instead of failing.

#### Scenario: A host without a composer anchor

- **WHEN** `anchors.composer` is omitted and the cat scene plays
- **THEN** the decorative crossing cat plays and no interface element is borrowed

#### Scenario: A host without history anchors

- **WHEN** `anchors.historyContainer` is omitted and the portal scene plays
- **THEN** it uses its no-history fallback and borrows no conversation row

### Requirement: The library stays isolated from its host

No file in `libs/celebrations/src` SHALL import `react-i18next`, a router, an `apps/*` module, an environment variable, a storage API, a network API or another workspace library except the declared peers. Everything the library draws SHALL stay decorative: artwork and scene layers `aria-hidden` and pointer-transparent, triggers labelled and keyboard-operable (Enter/Space), and every animation suppressed under `prefers-reduced-motion: reduce` with static visible positions. Layout SHALL use logical properties so decor follows `dir`, while measured scene geometry stays physical, preserving today's RTL behaviour. The library SHALL add no feature flag, telemetry, persistence or cache; hosts gate it by passing or withholding `activeEventId`.

#### Scenario: The isolation check

- **WHEN** lint and dependency checks run on the library
- **THEN** they report no import of i18n, router, app modules or undeclared workspace libraries

### Requirement: Storybook covers every scene and decor behaviour

The library's stories were formerly owned by `libs/celebrations/.storybook`; the workspace's shared Storybook (`apps/storybook`) now renders them under the `Celebrations` title prefix, and the library SHALL NOT own a Storybook configuration or `storybook`/`build-storybook` targets of its own. There SHALL be one story per `HalloweenScene` and `NewYearScene` member, a story per event decor, a story per `HalloweenDecorBehavior`, and a provider playground whose controls toggle scenes, decor behaviours and the secret phrase. Scene stories SHALL render inside a fixture host page that carries every anchor (composer, starter list, a history container with conversation links, a welcome region) and passes them through `anchors`, so interface-borrowing scenes show their full story; stories SHALL offer a reduced-motion variant. A unit test (`libs/celebrations/src/stories/tests/story-coverage.spec.ts`) SHALL fail when any scene or decor behaviour member lacks a story. The PR workflow SHALL NOT run `build-storybook`: its former `build_celebrations_storybook` job in `.github/workflows/pr.yml` is commented out, because the `typecheck` job already type-checks and lints every story (`apps/storybook/tsconfig.storybook.json` references each library's `tsconfig.lib.json`); maintainers run `npm exec nx build-storybook @epam/ai-dial-chat-storybook` locally, and the lib's `test-*-browser` targets depend on it. The built Storybook SHALL NOT be deployed.

#### Scenario: A new scene without a story

- **WHEN** a member is added to `HalloweenScene` and no story references it
- **THEN** the story-coverage test fails

#### Scenario: CI type-checks stories without building Storybook

- **WHEN** a pull request changes the library
- **THEN** the PR workflow's `typecheck` job type-checks and lints every story, and no PR job runs `build-storybook`

### Requirement: DIAL Chat integrates through an app-level adapter

`apps/chat` SHALL contain no celebration scenes, scene utilities, constants or scene styles. A `CelebrationHost` component in the app SHALL render `CelebrationProvider` and resolve: `activeEventId` as `config.activeEventId` only when the user config is ready and the route is `/`; `resetKey` as the composite cancellation identity defined by `celebration-source-selection` (route key, event, delivery policy, catalog revision, resolved pack or `bundled`, theme and color scheme, direction, layout, selection revision); `events` as the compiled loaders, where a known event with allowlisted external scenes is wrapped by `replaceCelebrationScenes` and an admitted external-only event resolves to `createCelebrationEventFromDescriptor`, with no import path derived from an event ID; labels from `t()` using the existing `halloween.*` and `newYear.*` keys; `onNotify` via `showSuccessNotification`; `isMobile` via `useIsMobile`; anchors from `CONVERSATION_INPUT_CLASS`, `STARTER_BUTTONS_CLASS`, the app's own history-panel class with a link selector built from `ROUTES.Conversations`, and the welcome region; and all scenes enabled. The composer, header logo and navigation favicon SHALL consume `useCelebration` and `CelebrationDecor` from the library; the conversation panel keeps an app-owned class that only the adapter passes on. `UI_EVENT` handling SHALL be unchanged. Under the default `bundled` policy the adapter SHALL behave exactly as before this change.

#### Scenario: DIAL Chat behaves as before

- **WHEN** `UI_EVENT=halloween` and the user clicks the pumpkin on `/`
- **THEN** the same scenes, notifications, secret phrase and decor behaviours occur as before the extraction

### Requirement: Pack descriptors and capabilities are public API

`@epam/ai-dial-celebrations` SHALL export from `libs/celebrations/src/index.ts` the C3 shapes named in `celebration-pack-contracts` ("Library descriptors and asset-loader callbacks"):

- `CelebrationCapability`, plus `SUPPORTED_CELEBRATION_CAPABILITIES`: the read-only set this release implements, `lottie-light-svg-v1`, `viewport-stage-v1`, `composer-anchor-v1`, `interaction-composer-outline-v1`, `interaction-cat-borrow-v1`, `interaction-copy-track-v1`, `static-poster-v1` and `static-trigger-v1`. `composer-anchor-v1` and `interaction-composer-outline-v1` were added by S3 (#9222). `interaction-cat-borrow-v1` (`CelebrationCapability.InteractionCatBorrowV1`) was added by S4 (#9223). `interaction-copy-track-v1` (`CelebrationCapability.InteractionCopyTrackV1`) was added by S7 batch 1 (#9226).
- `CelebrationSceneDescriptor`, `CelebrationSceneVariantDescriptor`, `CelebrationPlacementDescriptor` (the union of `CelebrationViewportStagePlacement` and `CelebrationComposerAnchorPlacement`), `CelebrationPackDescriptor`, `CelebrationExternalEventDescriptor` and `CelebrationAssetLoaders`.
- The string enums `CelebrationDirectionMode` (`none`, `mirror`, `variant`), `CelebrationLayout` (`mobile`, `desktop`), `CelebrationColorScheme` (`light`, `dark`), `CelebrationPlacementTemplate`, `CelebrationStageFit`/`CelebrationStageAlign`, and `CelebrationAnchor`/`CelebrationAnchorEdge`/`CelebrationAnchorFallback`.
- `CelebrationVariantContext`: `{ direction: 'ltr' | 'rtl'; colorScheme: CelebrationColorScheme }`. Layout comes from the provider's `isMobile`.

Every type reachable from these exports SHALL be exported. The adapters' marker parser, retargeting, stretching, span solver, time-remap, step-cycle and copy-track helpers are internal and SHALL NOT be exported. `libs/celebrations/README.md` SHALL document each export with a compiling example.

#### Scenario: A host checks support
- **WHEN** a host intersects a scene's `requiredCapabilities` with `SUPPORTED_CELEBRATION_CAPABILITIES`
- **THEN** `composer-anchor-v1`, `interaction-composer-outline-v1`, `interaction-cat-borrow-v1` and `interaction-copy-track-v1` are reported as supported, and any other `interaction-*` ID as unsupported

### Requirement: Generic Lottie scene renders one descriptor

The library SHALL provide a generic `LottieScene`, built on `useLottieSceneSession` (`libs/celebrations/src/hooks/useLottieSceneSession.ts`), that plays one `CelebrationSceneDescriptor`. It SHALL behave as follows:

- It picks the variant that matches the most of layout, direction and color scheme, with ties going to declaration order. No match means the scene is unsupported and renders its poster.
- It renders the `viewport-stage-v1` placement inside the provider's existing scene layer, with `fit` and `align`. `start`/`end` resolve against the supplied direction. `direction: mirror` flips the stage horizontally in RTL. The stage is `inert`.
- It uses the chosen variant's `placement` when present, else the scene's. A variant placement with a different template makes the scene unsupported, so it renders its poster.
- It renders the `composer-anchor-v1` placement as defined by `celebration-composer-anchoring`. It reads the composer class from `CelebrationEnvironment` `anchors.composer`, measures once after loading, applies the bounded uniform mapping and the fallback, and cancels on layout change or user interaction. When the scene requires `interaction-composer-outline-v1`, it fits that adapter's slots on a private copy of the data.
- When the scene requires `interaction-cat-borrow-v1`, it runs that adapter as defined by `celebration-ui-borrowing`, after the anchor mapping and on the same private copy:
  - It reads `anchors.composer`, `anchors.starterList` and `anchors.welcomeRegion` from `CelebrationEnvironment`. A change to any of them ends the scene.
  - It prepares the borrowed copies before readiness, starts them from `onPlaybackStarted` on the reported `timelineZeroMs`, and watches every borrowed target as well as the composer.
- When the scene requires `interaction-copy-track-v1`, it runs that adapter as defined by `celebration-copy-track`, after the anchor mapping and on the same private copy:
  - It reads `anchors.composer`, `anchors.starterList` and `anchors.welcomeRegion` from `CelebrationEnvironment`, and the supplied direction. A change to any of them ends the scene.
  - It prepares the copies before readiness, starts them from `onPlaybackStarted` on the reported `timelineZeroMs`, and watches every copied or measured target as well as the composer.
- It treats a scene as unsupported, and renders its poster, when any of these holds:
  - its renderer is not `lottie-light-svg-v1`
  - a required capability is missing from `SUPPORTED_CELEBRATION_CAPABILITIES`
  - its placement template is unknown
  - it requires `interaction-composer-outline-v1`, `interaction-cat-borrow-v1` or `interaction-copy-track-v1` without `composer-anchor-v1` placement
  - it requires `interaction-cat-borrow-v1` or `interaction-copy-track-v1` with a `direction` other than `none`
  - it requires more than one `interaction-*` adapter
- A `composer-anchor-v1` scene renders its poster, and loads neither the player nor the data, in a browser without `ResizeObserver` or `MutationObserver`. A cat-borrow or copy-track scene does the same in a browser without `Element.prototype.animate`.
- It requests animation data only after the scene mounts, through `loadAnimationData(assetId, signal)`. It aborts the signal on cancellation and ignores a late resolution.
- It clones the data before the player gets it (`LottieDataOwnership.Shared`). For a `composer-anchor-v1` scene, the mapped and fitted copy is made per preparation and handed over once (`LottieDataOwnership.Transferred`).
- It uses the descriptor's `loadTimeoutMs`, `readyTimeoutMs` and `playbackDurationMs`. The provider lifetime is `maxLifetimeMs`. A cat-borrow or copy-track scene whose selected section is shorter than `playbackDurationMs` completes at that section's end.
- It rejects at runtime a generated SVG with more than 800 elements, treated as a failure before playback.
- Under `prefers-reduced-motion: reduce`, it renders only the poster, through `<img alt="" src={resolveImageUrl(posterAssetId)}>`, for `posterDurationMs`. It loads neither the player nor the animation data, reads no composer geometry and borrows no control.
- On a failure before playback starts, it renders the poster for `posterDurationMs`, or nothing when `resolveImageUrl` returns `undefined`. Malformed adapter markers or slots and a failed snapshot are failures before playback.
- On a failure after the first rendered frame, it releases the player, observers, listeners and borrowed copies exactly once, restores every original, and renders nothing.
- It never calls `fetch`, `import()`s a URL, or injects markup through `innerHTML`.

The scene is direction-aware only through the supplied direction and logical alignment. A cat-borrow scene is direction-aware only through physical geometry. A copy-track scene is direction-aware through physical geometry and the supplied direction's preferred travel side. It reads no language. Its state lives in the component and its `useLottieSceneSession` session. No new context or provider state is added. The playback object stays memoised on the descriptor's timing, its placement and the selected adapter.

#### Scenario: Reduced motion
- **WHEN** reduced motion matches at activation of an external scene
- **THEN** only the poster `<img>` renders, and neither `loadAnimationData` nor the player import is called

#### Scenario: Cancellation during load
- **WHEN** the scene unmounts while `loadAnimationData` is pending
- **THEN** the signal is aborted, a later resolution starts no player, and no state update happens after cleanup

#### Scenario: Failure after playback started
- **WHEN** the player emits `data_failed` after the first frame
- **THEN** the scene is torn down once and renders nothing, with no poster

#### Scenario: RTL mirror
- **WHEN** `direction` is `mirror`, the supplied direction is `rtl`, and `align` is `bottom-start`
- **THEN** the stage is flipped horizontally and anchored to the inline-start (right) bottom corner

#### Scenario: Anchored scene on an eligible composer
- **WHEN** a `composer-anchor-v1` scene plays and the composer is eligible
- **THEN** the stage element is positioned once from the measured composer, and is not repositioned during playback

#### Scenario: Missing observer APIs
- **WHEN** `ResizeObserver` is undefined and a `composer-anchor-v1` scene activates
- **THEN** the poster renders, and the player is not imported

#### Scenario: Mobile variant placement on a tablet
- **WHEN** a mobile-layout host plays an anchored scene whose mobile variant declares `anchorRect 300 × 56` and `scale.max 1`, and the composer is 736 px wide
- **THEN** the mobile variant loads, the stage maps at scale 1 around the variant's anchor, and the characters keep their authored size

#### Scenario: Cat-borrow scene starts its copies on the Lottie clock
- **WHEN** a cat-borrow scene reaches its first rendered frame with two borrowed buttons
- **THEN** both copies and both originals' opacity animations start with the reported `timelineZeroMs` as their start time, and no other component re-renders the scene

#### Scenario: Starter anchor changes mid-scene
- **WHEN** `anchors.starterList` changes while a cat-borrow scene plays
- **THEN** the scene ends, every original is restored, and nothing renders

#### Scenario: Copy-track scene starts its copy on the Lottie clock
- **WHEN** a copy-track scene reaches its first rendered frame with a `starter-card` copy
- **THEN** the copy and the original's opacity animation start with the reported `timelineZeroMs` as their start time, and no other component re-renders the scene

#### Scenario: Copy-track scene with a second adapter
- **WHEN** a scene requires `interaction-copy-track-v1` and `interaction-composer-outline-v1`
- **THEN** it is unsupported and renders its poster

### Requirement: Descriptor factory and scene replacement

The library SHALL export the following pure functions from a new lazy entry point `@epam/ai-dial-celebrations/packs` (`libs/celebrations/src/packs/index.ts`, beside the existing `halloween` and `new-year` entries), so `LottieScene` and the static trigger never enter the main chunk. The host imports that entry by a fixed specifier only after a pack has resolved:

- `createCelebrationSceneFromDescriptor(descriptor, loaders, context): CelebrationScene`. It returns `{ id, labelId, durationMs: timing.maxLifetimeMs, Component }`, where `Component` renders `LottieScene`.
- `replaceCelebrationScenes(event, scenes): CelebrationEvent`. It returns a new event with the same `id`, `iconUrl`, `Decoration`, `clickSceneIds`, `secretTrigger`, `decorBehaviors`, `labels` and `titleLabelId`. Only the scenes whose IDs already exist are replaced, and each replacement keeps the bundled `labelId`. Unknown IDs are ignored.
- `addCelebrationScenes(event, scenes, labels?): CelebrationEvent`. It returns a new event with every scene whose ID `event` does not define appended to `scenes` and to `clickSceneIds`, and `labels` merged under the event's own labels, so a bundled label ID always wins. Existing scenes, the secret trigger, decor behaviors and the title stay unchanged. It performs no I/O and returns `event` itself when nothing is added.
- `createCelebrationEventFromDescriptor(descriptor, loaders, context): CelebrationEvent`, for a descriptor with an `event` block. The resulting event has the descriptor's scenes, its `clickSceneIds` filtered to declared scenes, `titleLabelId`, labels taken from the pack's `en` defaults, an `iconUrl` from `resolveImageUrl(iconAssetId)`, the `static-trigger-v1` decoration, no `secretTrigger` and no `decorBehaviors`. It SHALL throw for a descriptor without an `event` block.

None of them derives an import path, reads config or performs I/O.

#### Scenario: Replacement keeps pools
- **WHEN** `replaceCelebrationScenes(newYearEvent, [snowman])` is called with an external `snowman-delivery` scene
- **THEN** the result has the same three scene IDs, the same `clickSceneIds` and the same `secretTrigger`, and only `snowman-delivery` has a new `Component` and `durationMs`

#### Scenario: Company anniversary
- **WHEN** `createCelebrationEventFromDescriptor` receives the `company-anniversary` descriptor
- **THEN** the event's decoration is the static trigger, its click pool is `confetti`, and it has no secret phrase

### Requirement: Static trigger decoration

The `static-trigger-v1` decoration SHALL be a native `<button type="button">`. Its accessible name is the resolved label named by `decoration.labelId`; when that label is empty, the English default `Play celebration` from the event's labels is used. It renders the decoration poster through `<img alt="" aria-hidden="true">` and calls `onActivate` on click, Enter and Space. It SHALL have a visible `focus-visible` indicator, and use logical CSS properties only. It SHALL declare no color of its own: the focus outline uses `currentColor` and the background is transparent, so the library adds no `*Colors` prop. It SHALL NOT read i18n.

#### Scenario: Keyboard activation
- **WHEN** a keyboard user focuses the trigger and presses Enter
- **THEN** a click scene plays, and the notification goes through the host's `onNotify`
