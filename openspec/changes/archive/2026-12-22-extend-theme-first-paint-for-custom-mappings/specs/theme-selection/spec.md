# Spec Delta: theme-selection

## ADDED Requirements

### Requirement: The first-paint cache records how every served theme resolves

After each successful catalog load, `ThemeContext` SHALL replace `localStorage` `themeColors` (`StorageKey.ThemeColors`) with `{ version: 2, fallbackThemeId, systemThemeIds, themes }`, computed from that catalog by the post-load rules (`apps/chat/src/utils/theme-resolution.ts`): the theme an unserved value resolves to, the system pair or `null`, and per served theme its `colorScheme` and complete palette `colors`. A failed load SHALL NOT write it.

#### Scenario: Cache ownership and lifetime

- **WHEN** the cache is written
- **THEN** only `ThemeContext` writes it, with no new context; it is per device with no TTL and is
  replaced whole by the next successful catalog load; no UI, string, i18n key, RTL behaviour,
  accessibility change or feature flag is added

#### Scenario: Custom default and system pair are cached

- **WHEN** the catalog serves `acme-day` (`colorScheme: "light"`) and `acme-night`
  (`colorScheme: "dark"`) with `defaultThemeId: "acme-night"` and
  `systemThemeIds: { "light": "acme-day", "dark": "acme-night" }`
- **THEN** `themeColors` holds
  `{ "version": 2, "fallbackThemeId": "acme-night", "systemThemeIds": { "light": "acme-day", "dark": "acme-night" }, "themes": { "acme-day": { "colorScheme": "light", "colors": { … } }, "acme-night": { "colorScheme": "dark", "colors": { … } } } }`,
  where each `colors` is that theme's complete composed palette

#### Scenario: A legacy catalog is cached with the built-in rules

- **WHEN** the catalog serves only `light` and `dark` with no `defaultThemeId`, `systemThemeIds` or
  `colorScheme`
- **THEN** `fallbackThemeId` is `light`, `systemThemeIds` is `{ "light": "light", "dark": "dark" }`,
  and the cached `colorScheme` is `light` for `light` and `dark` for `dark`

#### Scenario: A catalog without a system pair

- **WHEN** the catalog serves `light` and `contoso-night` only
- **THEN** `systemThemeIds` is `null`

#### Scenario: Palette values are cached unchanged

- **WHEN** a theme's composed palette holds `bg-accent-primary: "color-mix(in oklch, #2D6CDF 80%, white)"`
- **THEN** the cache stores that value byte for byte, and first paint writes it unchanged

#### Scenario: A failed catalog load keeps the cache

- **WHEN** a version-2 cache exists and `GET /api/v1/themes` fails
- **THEN** `themeColors` is not written

### Requirement: The stored theme is painted before the bundle loads

Before the bundle runs, `apps/chat/public/theme-init.js` SHALL resolve the stored `StorageKey.Theme` value against a version-2 cache in the post-load order: `system` with a cached pair → the member for `prefers-color-scheme`; a cached theme ID → itself; anything else, nothing stored included → `fallbackThemeId`. It SHALL write that theme's `colors` as `--<key>` on `<html>` and set its `color-scheme`.

#### Scenario: A stored custom theme

- **WHEN** `acme-night` is stored and the version-2 cache records it with `colorScheme: "dark"`
- **THEN** its cached colours are written on `<html>` before the bundle loads and `color-scheme` is
  `dark`

#### Scenario: Nothing stored on a deployment with a custom default

- **WHEN** nothing is stored and the cache has `fallbackThemeId: "acme-night"`
- **THEN** `acme-night` is painted, not `light`

#### Scenario: A custom system pair follows the OS

- **WHEN** `system` is stored, the cache has
  `systemThemeIds: { "light": "acme-day", "dark": "acme-night" }`, and `prefers-color-scheme` is dark
- **THEN** `acme-night` is painted with `color-scheme: dark`; with the same cache and the OS flipped
  to light, the next load paints `acme-day` with `color-scheme: light`

#### Scenario: `system` without a cached pair

- **WHEN** `system` is stored and the cache has `systemThemeIds: null` and `fallbackThemeId: "light"`
- **THEN** `light` is painted

#### Scenario: A stored theme the cached catalog does not serve

- **WHEN** `contoso-night` is stored and the cache has no entry for it
- **THEN** the `fallbackThemeId` theme is painted

#### Scenario: The fallback theme is not cached

- **WHEN** nothing is stored, `fallbackThemeId` is `light`, and the cache has no `light` entry
- **THEN** no custom property is written and the built-in palette stays

#### Scenario: First paint agrees with post-load resolution

- **WHEN** a cache is written from a catalog, and the next load runs with any stored value
  (nothing, `system`, a served ID, an unserved ID) under either OS scheme
- **THEN** the palette and `color-scheme` the script paints equal those `ThemeContext` applies once
  the same catalog loads

### Requirement: First paint stays a static script allowed by hash

The first-paint script SHALL stay a static classic script in `apps/chat/public`, inlined into the built `index.html` head and allowed by the SHA-256 hash chat-api computes from that file (`collectInlineScriptHashes` in `apps/chat-api/src/app/static-assets.ts`). No part of it SHALL be built from runtime values, and `'unsafe-inline'` SHALL NOT be added.

#### Scenario: The built page runs the script under the CSP

- **WHEN** `chat` is built and chat-api serves the built `index.html`
- **THEN** the head holds the script inline, and the `script-src` of the served policy lists the
  SHA-256 of exactly that inline body

### Requirement: First paint ignores cache data of any other format

The first-paint script SHALL paint nothing when the cache is missing, is not valid JSON, has no `version` or a `version` other than 2 (including the unversioned map earlier builds wrote), or when storage is blocked, and SHALL never throw. The next successful catalog load SHALL replace such data with version 2.

#### Scenario: An unversioned cache from an earlier build

- **WHEN** `dark` is stored and `themeColors` holds `{ "light": { … }, "dark": { … } }`
- **THEN** no custom property and no preload marker is written, and once the catalog loads the
  cache holds version 2

#### Scenario: An unknown version

- **WHEN** `themeColors` holds `{ "version": 3, … }`
- **THEN** nothing is painted, and the next successful catalog load writes version 2

#### Scenario: Malformed cache or blocked storage

- **WHEN** `themeColors` is not valid JSON, or reading `localStorage` throws
- **THEN** nothing is painted and no error escapes the script

### Requirement: The preloaded theme is reconciled when the catalog arrives

The script SHALL record on `<html>` the properties it wrote, the resolved theme ID and its scheme. Until the catalog arrives, and while `setTheme` has not been called, `ThemeContext` SHALL report that ID and scheme. Before applying the fetched palette it SHALL remove every recorded property and marker, so no cached override outlives post-load resolution.

#### Scenario: Before the catalog, a custom system mapping

- **WHEN** `system` is stored, the script painted `acme-night` from a custom pair, and the catalog
  has not answered
- **THEN** `currentTheme` is `acme-night`, `selectedTheme` is `system`, and `colorScheme` is `dark`

#### Scenario: A catalog refresh removes the cached theme

- **WHEN** `acme-night` is stored and painted from the cache, and the catalog now serves only
  `light` and `dark` with no `defaultThemeId`
- **THEN** `light` is applied, no property the script wrote remains on `<html>`, the rewritten
  cache has no `acme-night` entry and `fallbackThemeId: "light"`, and `StorageKey.Theme` still holds
  `acme-night`

#### Scenario: A catalog refresh changes the default

- **WHEN** nothing is stored, the cache's `fallbackThemeId` `acme-night` was painted, and the
  catalog now has `defaultThemeId: "acme-day"`
- **THEN** `acme-day` is applied with no leftover `acme-night` property, and the next cache has
  `fallbackThemeId: "acme-day"`

#### Scenario: A selection before the catalog drops the preloaded theme

- **WHEN** the script painted `acme-night` and an embedding host calls `setTheme('light')` before
  the catalog answers
- **THEN** `currentTheme` is `light` from then on

#### Scenario: Nothing was preloaded

- **WHEN** the script painted nothing (no cache, another format, or the dev server without a cache)
- **THEN** `ThemeContext` reports the stored ID with `system` resolved to `light` or `dark` against
  the OS, and `colorScheme` follows the ID rule, as before this change

## MODIFIED Requirements

### Requirement: The stored theme preference is restored on load

`ThemeProvider` (`apps/chat/src/context/ThemeContext.tsx`) SHALL own the theme preference state and
SHALL restore it from `localStorage` under `StorageKey.Theme` once the canonical theme catalog from
`GET /api/v1/themes` (`themes-catalog-api`), loaded only through `getThemeCatalog` in
`apps/chat/src/server-api/themes.api.ts`, has resolved. The provider SHALL NOT call the legacy
`GET /api/themes`.

The **system pair** is the catalog's `systemThemeIds` when present; otherwise `{ light: 'light',
dark: 'dark' }` when the catalog serves both of those IDs; otherwise there is none.

Resolution order for the selected theme id:

1. the stored value, when it names a theme present in the catalog, or when it is `system` **and a
   system pair exists**;
2. otherwise the catalog's `defaultThemeId`, when present;
3. otherwise `ThemeId.Light`.

`ThemeId.Light` is the default for a user who has never chosen on a catalog without
`defaultThemeId`, regardless of the order the themes host lists its themes in. Configuration order
is not a statement about which theme a first-time visitor should get. A deployment that serves no
`light` theme and no `defaultThemeId` therefore renders in the built-in Tailwind light palette until
the user picks something — unchanged from today's behaviour.

The resolved theme id is the system pair member for the OS preference when the selection is
`system`, and the selected id otherwise.

The stored value SHALL NOT be used merely as a presence gate. A stored id that the configuration no
longer contains SHALL be discarded silently for this load and SHALL NOT be written back over the
user's stored value, so that a theme temporarily missing from the configuration does not permanently
erase the preference. Neither `defaultThemeId` nor the fallback SHALL ever be written to storage.

The provider SHALL NOT fall back to `config.themes[0].id`.

A selection made through `setTheme` before the catalog resolves SHALL be stored and SHALL win over
`defaultThemeId` once the catalog arrives. After the catalog has resolved, `setTheme` SHALL store the
raw value and resolve the selection through the same order, so `system` without a system pair, or an
ID the catalog does not serve, selects the default instead of reaching consumers as `currentTheme`.
Only the most recent catalog request SHALL apply its result.

**State ownership**: `ThemeContext` — no new context is introduced.
**Memoisation**: the context value stays wrapped in `useMemo`; `setTheme` stays wrapped in
`useCallback`.
**i18n**: none (no new strings).
**RTL**: none (no UI).

#### Scenario: A stored non-default theme survives a reload

- **WHEN** a user has previously selected the theme `dark`, the configuration contains `light` and
  `dark`, and the user reloads the page
- **THEN** `selectedTheme` is `dark`, the `dark` colors are applied to `<html>`, and the
  Preferences picker shows `Dark`

#### Scenario: A stored custom theme id is restored

- **WHEN** the stored value is `contoso-night`, and `config.themes` contains a theme with
  `id: 'contoso-night'`
- **THEN** that theme's colors are applied and `selectedTheme` is `contoso-night`

#### Scenario: A stored id the configuration no longer contains

- **WHEN** the stored value is `contoso-night` and `config.themes` contains only `light` and `dark`
- **THEN** the `light` theme is applied, and the value stored under `StorageKey.Theme` is left as
  `contoso-night`

#### Scenario: A temporarily missing theme comes back

- **WHEN** the stored value is `contoso-night`, one page load's catalog omits it, and a later load's
  catalog serves it again
- **THEN** the first load applies the fallback and leaves storage unchanged, and the later load
  restores `contoso-night`

#### Scenario: Nothing stored yet, on a configuration that lists dark first

- **WHEN** no value is stored, `config.themes` is `[dark, light]` and there is no `defaultThemeId`
- **THEN** the `light` theme is applied, not the first entry

#### Scenario: The catalog names a default

- **WHEN** no value is stored and the catalog has `defaultThemeId: "acme-night"`
- **THEN** `selectedTheme` and `currentTheme` are `acme-night`, and nothing is written to
  `StorageKey.Theme`

#### Scenario: A stored theme wins over the default

- **WHEN** the stored value is `light` and the catalog has `defaultThemeId: "acme-night"`
- **THEN** `light` is applied

#### Scenario: `system` is restored and tracks the OS

- **WHEN** the stored value is `system`, both `light` and `dark` are configured, and the OS
  preference is dark
- **THEN** the `dark` colors are applied, `selectedTheme` is `system`, `currentTheme` is `dark`, and
  a later change of the OS preference to light re-resolves to the `light` colors without a reload

#### Scenario: `system` with a custom system pair

- **WHEN** the stored value is `system`, the catalog has
  `systemThemeIds: { "light": "acme-day", "dark": "acme-night" }` and serves no `light` or `dark`,
  and the OS preference is dark
- **THEN** `currentTheme` is `acme-night`, and an OS change to light resolves to `acme-day`

#### Scenario: `system` is stored but the configuration cannot honour it

- **WHEN** the stored value is `system`, the configuration contains `light` and a custom theme but
  no `dark` and no `systemThemeIds`, and the OS preference is dark
- **THEN** the `light` theme is applied rather than an id the configuration does not contain, and
  the provider does not subscribe to OS colour-scheme changes

#### Scenario: No theme configuration is available

- **WHEN** no theme is stored and `GET /api/v1/themes` fails (`404`, `502`, `503` or a network
  error) or returns no themes
- **THEN** no custom properties are written, the built-in Tailwind light palette remains in effect,
  `colorScheme` is `light`, `isLoading` becomes `false`, and the application renders without an
  error

#### Scenario: The catalog fails with a stored theme

- **WHEN** `dark` is stored, `public/theme-init.js` painted `dark` from the cache, and
  `GET /api/v1/themes` fails
- **THEN** `ThemeContext` writes no custom properties, so the preloaded palette stays;
  `currentTheme` stays `dark`, `colorScheme` is the cached scheme (`dark`), the `themeColors` cache
  is left as it was, and `isLoading` becomes `false`

#### Scenario: The catalog fails with a stored custom dark theme

- **WHEN** `acme-night` is stored, the cache records it with `colorScheme: "dark"`, the script
  painted it, and `GET /api/v1/themes` fails
- **THEN** `currentTheme` stays `acme-night` and `colorScheme` stays `dark`

#### Scenario: The catalog fails with nothing preloaded

- **WHEN** `dark` is stored, the cache is missing or of another format, and `GET /api/v1/themes`
  fails
- **THEN** no custom properties are written, `currentTheme` is `dark`, and `colorScheme` follows the
  ID rule (`dark`)

#### Scenario: Catalog request goes through the wrapper

- **WHEN** `ThemeProvider` mounts
- **THEN** it calls `getThemeCatalog` from `apps/chat/src/server-api/themes.api.ts` exactly once,
  and makes no request to `GET /api/themes`

#### Scenario: A late catalog response after unmount

- **WHEN** `ThemeProvider` unmounts before the catalog request settles
- **THEN** the late result updates no state and applies no colors

#### Scenario: A selection made while the catalog loads

- **WHEN** an embedding host calls `setTheme('dark')` before the catalog resolves, and the catalog
  then arrives with `defaultThemeId: "acme-night"`
- **THEN** `dark` is applied once the catalog arrives, and `StorageKey.Theme` holds `dark`

#### Scenario: A selection the loaded catalog cannot serve

- **WHEN** the catalog serves only `light`, and an embedding host then calls `setTheme('system')` or
  `setTheme('ghost')`
- **THEN** `currentTheme` and `selectedTheme` are `light`, and `StorageKey.Theme` holds the raw value

#### Scenario: Removing the metadata rolls back

- **WHEN** a catalog that had `defaultThemeId`, `systemThemeIds` and `colorScheme` is republished
  without them, and the stored value is `acme-night`
- **THEN** `acme-night` is still restored, its scheme falls back to the ID rule, and `system`
  is offered only when `light` and `dark` are both served

### Requirement: The resolved theme has one colour scheme

`ThemeContext` SHALL expose `colorScheme` (`ColorScheme.Light` | `ColorScheme.Dark`) for the resolved theme. It is the theme's `colorScheme` when the catalog declares one. Otherwise it is `dark` when the resolved ID is `dark` or is the system pair's dark member, and `light` in every other case. Before the catalog loads, it is the cached scheme of the theme first paint painted, else the same ID rule. No other module SHALL derive a scheme from a theme ID.

#### Scenario: Arbitrary dark ID
- **WHEN** the resolved theme is `acme-night` with `colorScheme: "dark"`
- **THEN** `colorScheme` is `dark`

#### Scenario: Custom system dark member without a declared scheme
- **WHEN** `systemThemeIds.dark` is `acme-night`, which declares no `colorScheme`, and it is resolved
- **THEN** `colorScheme` is `dark`

#### Scenario: Declared scheme overrides the ID
- **WHEN** a theme with ID `dark` declares `colorScheme: "light"`
- **THEN** `colorScheme` is `light`

#### Scenario: OS flip under system
- **WHEN** the selection is `system` with the pair `light`/`dark` and the OS switches to dark
- **THEN** `currentTheme` becomes `dark` and `colorScheme` becomes `dark` in the same render

### Requirement: A custom theme is applied over its scheme's base palette

The colours applied to `<html>` SHALL be the validated colours of the base theme with the resolved theme's validated colours on top. The base theme is the system pair member for the resolved scheme; without a system pair, the served `light` or `dark` theme matching the scheme. When the resolved theme is the base, or no base is served, only its own colours apply. `<html>` SHALL get the CSS `color-scheme` of the resolved scheme. The first-paint cache (`themeColors`, written by `cacheThemePreload` in `apps/chat/src/utils/theme-preload.ts`) SHALL store this composed palette as the `colors` of every served theme (`resolveThemePalette` in `apps/chat/src/utils/theme-resolution.ts`), not the raw catalog colours, so the next load's first paint matches the palette this load applied.

#### Scenario: Sparse dark theme
- **WHEN** `acme-night` (`colorScheme: "dark"`) declares only `bg-accent-primary`, and `dark` declares `bg-layer-0` and `text-primary`
- **THEN** `--bg-layer-0` and `--text-primary` come from `dark`, `--bg-accent-primary` from `acme-night`, and `color-scheme` on `<html>` is `dark`

#### Scenario: Sparse theme in the first-paint cache
- **WHEN** the catalog with that `acme-night` loads
- **THEN** `themes["acme-night"].colors` in the `themeColors` cache holds `bg-layer-0` and `text-primary` from `dark` and `bg-accent-primary` from `acme-night`, without the tokens the browser validator drops, and `themes["acme-night"].colorScheme` is `dark`

#### Scenario: Switching to a theme without a token
- **WHEN** `acme-night` wrote `--bg-accent-primary`, and the user switches to `light`, which does not declare it
- **THEN** `--bg-accent-primary` is removed from `<html>`, and the stylesheet value applies

#### Scenario: No base theme served
- **WHEN** the catalog serves only `acme-night` (`colorScheme: "dark"`)
- **THEN** only `acme-night`'s colours are written, and omitted tokens use the stylesheet values
