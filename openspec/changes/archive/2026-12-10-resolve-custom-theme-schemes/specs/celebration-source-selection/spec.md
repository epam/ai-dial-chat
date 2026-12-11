## MODIFIED Requirements

### Requirement: Pack resolution in the app adapter (S2 scope)

Pack resolution SHALL live in an app-owned hook `useCelebrationPacks` in `apps/chat/src/hooks/celebration/`, used only by `CelebrationHost` in `apps/chat/src/context/CelebrationHost.tsx`. No new React context is added. The hook SHALL do the following:

- Fetch through `apps/chat/src/server-api/celebrations.api.ts` only, inside `useEffect` with an `AbortController` and a cancelled flag (following `useFavicon` in `apps/chat/src/hooks/favicon/useFavicon.ts`).
- Resolve the pack for an event from the resolved theme's `celebrationPacks[eventId]` (S5 part 2) when the celebration index lists that `packId@version` with the same `eventId`, otherwise from the index `defaults[eventId]` (`GET /api/v1/celebrations`). A binding whose pack then fails to load also falls through to the index default. The embedding override (S6) stays unimplemented.
- Negotiate capabilities against `SUPPORTED_CELEBRATION_CAPABILITIES` from `@epam/ai-dial-celebrations`.
- For a known event, require that the descriptor has no `event` block and that the replaced scene ID exists in the bundled event and is allowlisted.
- For an external-only event, require that the event ID is admitted, that the descriptor has an `event` block, and that every click scene is supported.
- Localize pack labels for new label IDs and for external-only events: exact locale, then base language, then `en`. The resolved strings are passed through the existing `labels` prop. Pack labels SHALL NOT override a label ID the bundled event defines.
- Build `CelebrationAssetLoaders`. `loadAnimationData` calls `getCelebrationAssetRaw` with the abort signal and parses the JSON. `resolveImageUrl` returns an app-built `/api/v1/celebrations/assets/{assetId}` URL, but only for an `assetId` the resolved manifest declares as an image.
- Cache manifests and parsed animation data in memory for the page lifetime, keyed by `packId@version` and `assetId`. These resources are immutable, so there is no invalidation. The index is not cached in the app beyond the browser HTTP cache.

Host inputs to the cancellation identity and to variant selection SHALL be:

- The theme ID is `useTheme().currentTheme`.
- The color scheme is `useTheme().colorScheme`, the resolved theme's scheme defined by `theme-selection`, mapped to `CelebrationColorScheme`. `CelebrationHost` derives no scheme from the ID.
- The theme bindings are the resolved theme's `celebrationPacks` from `useTheme().themes`, passed to `useCelebrationPacks` as primitive `packId@version` keys for the active event only.
- The direction is `i18n.dir()` of the resolved language.
- The layout is `useIsMobile()`.
- The selection revision is the constant `none`, because `CelebrationHost` passes no `selection`.

The composed `events` registry, the labels object and the loaders SHALL be memoised on these primitive inputs plus the resolved pack keys. The request key SHALL include the active event's binding, so a theme switch that changes the binding re-resolves the pack, and one that does not change it makes no request.

#### Scenario: Catalog unavailable
- **WHEN** `GET /api/v1/celebrations` fails while `snowman-delivery` is allowlisted
- **THEN** the New Year event is the bundled one, and no error is shown

#### Scenario: Capability missing in this client
- **WHEN** the resolved `snowman-delivery` descriptor requires `composer-anchor-v1`, which this library version does not support
- **THEN** the bundled `snowman-delivery` is used and no player is started for the external one

#### Scenario: Theme switched to dark
- **WHEN** the user switches from `light` to `dark` while nothing plays
- **THEN** the cancellation identity changes, and the next activation picks a variant whose `colorScheme` is `dark` when one exists

#### Scenario: Custom dark theme picks dark variants
- **WHEN** the resolved theme is `acme-night` with `colorScheme: "dark"` and an external scene declares `light` and `dark` variants
- **THEN** the activation plays the `dark` variant

#### Scenario: Scheme flip under system
- **WHEN** the selection is `system`, nothing plays, and the OS switches from light to dark
- **THEN** `resetKey` changes, and the next activation picks a `dark` variant

## ADDED Requirements

### Requirement: Theme pack bindings choose among published packs only

A theme binding SHALL be used only after the eligibility gates and the delivery policy have admitted a pack request for the event. It SHALL be used only when `GET /api/v1/celebrations` lists the bound `packId@version` with an `eventId` equal to the binding key. Otherwise the index default SHALL apply. A binding SHALL never enable an event, re-enable a scene or widen a pool.

#### Scenario: Registered binding wins over the default
- **WHEN** `prefer-external` allowlists `new-year/snowman-delivery`, the index default for `new-year` is `new-year-default@1.5.1`, and the resolved theme binds `new-year-default@1.4.0`, which the index lists
- **THEN** the app fetches `new-year-default@1.4.0` and composes it

#### Scenario: Unknown pack
- **WHEN** the resolved theme binds `acme-new-year@1.0.0`, which the index does not list
- **THEN** the app uses the index default, and no request names `acme-new-year`

#### Scenario: Unavailable version
- **WHEN** the index lists the bound version but `GET /api/v1/celebrations/packs/{packId}/{version}` answers `502`
- **THEN** the app uses the index default, or the bundled event when that also fails

#### Scenario: Binding for another event
- **WHEN** the binding key is `new-year` but the listed pack's `eventId` is `halloween`
- **THEN** the binding is ignored

#### Scenario: Celebrations switched off
- **WHEN** `UI_EVENT=none` and the resolved theme binds a New Year pack
- **THEN** no celebration request is made

#### Scenario: Bundled policy
- **WHEN** `UI_EVENT=new-year`, `celebrationDelivery.mode` is `bundled`, and the theme binds a New Year pack
- **THEN** no `/api/v1/celebrations*` request is made and the bundled event plays

#### Scenario: Binding for an event the deployment does not run
- **WHEN** the resolved theme binds a `halloween` pack and `UI_EVENT=new-year`
- **THEN** the `halloween` binding causes no request

#### Scenario: Switching to a theme with another binding
- **WHEN** the user switches from `light` (no binding) to `acme-night` (binding listed in the index) while nothing plays
- **THEN** `resetKey` changes, the bound pack is fetched, and the next activation uses it
