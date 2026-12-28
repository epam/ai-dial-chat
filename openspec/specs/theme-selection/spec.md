# Theme Selection

## Purpose

The user-facing theme preference: which options the Settings picker offers for an arbitrary set of
themes served by the configured themes host, how their labels are resolved, how a stored selection
is restored on load, and how CSS custom properties are swapped without leaking the previous theme's
keys.

## Overview

A DIAL deployment is rebranded by pointing `THEMES_CONFIG_URL` at a themes host; `chat-api`
normalizes its `config.json` into the canonical camelCase catalog at `GET /api/v1/themes`
(`themes-catalog-api`), which `ThemeProvider` loads through `getThemeCatalog` in
`apps/chat/src/server-api/themes.api.ts`; the unchanged file stays available at the legacy
`GET /api/themes`, which the app no longer calls. `ThemeProvider` applies the chosen theme's `colors` as CSS
custom properties on the `<html>` element, over the light-theme hex fallbacks in
`tools/tailwind/theme.css`. Every theme the host serves is selectable, not only `light` and `dark`.

**State ownership**: `ThemeContext` (`apps/chat/src/context/ThemeContext.tsx`) owns the preference;
`useThemeOptions` derives the picker's option list from it. No new context is introduced.

**Backend**: `GET /api/v1/themes`, consumed through the generated `ThemesApi.getThemeCatalog`
(defined in `themes-catalog-api`). No environment variable is added.

**i18n keys**: `settings.theme`, `settings.themeLight`, `settings.themeDark`, `settings.themeSystem`
— declared as `SettingsI18nKeys.Theme`, `ThemeLight`, `ThemeDark`, `ThemeSystem` and used by
`useThemeOptions` and `PreferencesTab`.

**Feature gating**: none. The row's visibility depends only on how many themes the configuration
offers and on the overlay's `HideUserSettings` feature.

**RTL / direction impact**: none. The row uses the Preferences tab's existing flex column and the
ui-kit `Select`, which inherits direction from the document; no physical-direction classes are
introduced and no icon is mirrored.

---
## Requirements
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

The script SHALL record on `<html>` the properties it wrote, the resolved theme ID and its scheme. Until the catalog arrives, and while `setTheme` has not changed the selection from the value stored at load, `ThemeContext` SHALL report that ID and scheme. Before applying the fetched palette it SHALL remove every recorded property and marker, so no cached override outlives post-load resolution.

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

#### Scenario: Re-sending the stored selection keeps the preloaded theme

- **WHEN** `system` is stored, the script painted `acme-night` from a custom pair, and an overlay
  host's handshake calls `setTheme('system')` before the catalog answers
- **THEN** `currentTheme` stays `acme-night` and `colorScheme` stays `dark`

#### Scenario: Nothing was preloaded

- **WHEN** the script painted nothing (no cache, another format, or the dev server without a cache)
- **THEN** `ThemeContext` reports the stored ID with `system` resolved to `light` or `dark` against
  the OS, and `colorScheme` follows the ID rule, as before this change

### Requirement: Applying a theme clears the previously applied custom properties

`applyThemeColors` (`libs/chat-hooks/src/shared/theme-colors.ts`, exported from `@epam/ai-dial-chat-hooks` and its `./utils` subpath; `ThemeProvider` passes it the resolved theme's `colors`) SHALL remove every CSS custom property it previously set on the target element before writing the next theme's properties, using `element.style.removeProperty`. The set of previously written property names SHALL be tracked per target element.

Calling `applyThemeColors` with no colors SHALL clear the previously applied properties and write
nothing, returning the element to the stylesheet's own values.

#### Scenario: Keys from the previous theme do not leak

- **WHEN** theme A declaring `{ "bg-layer-base": "#fff", "text-accent-primary": "#00f" }` is applied
  and then theme B declaring only `{ "bg-layer-base": "#000" }` is applied to the same element
- **THEN** `--bg-layer-base` is `#000` and `--text-accent-primary` is no longer set on the element

#### Scenario: Clearing restores the stylesheet defaults

- **WHEN** a theme has been applied and `applyThemeColors` is then called with no colors
- **THEN** every property that theme wrote is removed from the element's inline style

#### Scenario: A theme with an unrecognised key still applies

- **WHEN** a theme declares `{ "bg-layer-base": "#000", "not-a-real-token": "#123" }`
- **THEN** both are written as custom properties, `--not-a-real-token` has no visual effect, and no
  error is raised — matching the documented behaviour in `docs/theme-customization.md`

---

### Requirement: The theme picker offers every configured theme

`useThemeOptions` (`apps/chat/src/hooks/theme/useThemeOptions.ts`) SHALL return
`{ options, selectedTheme, setTheme }`, where `options` is an ordered list of
`{ value: string; label: string }`:

- one entry per theme in `config.themes`, with the system pair's light member first and its dark
  member second when a system pair exists, otherwise `light` first and `dark` second whenever they
  are configured — regardless of where the configuration lists them — and every other theme after
  them in configuration order;
- followed by a synthetic `{ value: 'system' }` entry **only when** a system pair exists, as defined
  in "The stored theme preference is restored on load".

Labels SHALL resolve as: `settings.themeLight` for id `light`, `settings.themeDark` for id `dark`,
`settings.themeSystem` for the synthetic `system` entry, and the theme's own `displayName` for any
other id. A theme with no `displayName` SHALL fall back to its `id`.

`options` SHALL be memoised on `config.themes`, the system pair and the translation function.

#### Scenario: Only light and dark are configured

- **WHEN** the configuration contains themes `light` and `dark`, in either order
- **THEN** `options` is `[Light, Dark, System]` in that order

#### Scenario: Light and Dark lead regardless of configuration order

- **WHEN** the configuration lists `contoso-night`, `dark`, `contoso-day`, `light` in that order
- **THEN** `options` is `[Light, Dark, Contoso Night, Contoso Day, System]`

#### Scenario: Custom themes are offered under their display names

- **WHEN** the configuration contains `light`, `dark`, and `contoso-night` with
  `displayName: "Contoso Night"`
- **THEN** `options` is `[Light, Dark, Contoso Night, System]`, where only the first two labels and
  `System` come from i18n

#### Scenario: System is withheld when only one of light/dark exists

- **WHEN** the configuration contains `light` and `contoso-night` but no `dark` and no
  `systemThemeIds`
- **THEN** `options` is `[Light, Contoso Night]` with no `System` entry

#### Scenario: A custom system pair leads and enables System

- **WHEN** the configuration lists `light`, `acme-night`, `acme-day` and has
  `systemThemeIds: { "light": "acme-day", "dark": "acme-night" }`
- **THEN** `options` is `[Acme Day, Acme Night, Light, System]`

#### Scenario: Selecting an option persists and applies it

- **WHEN** `setTheme('contoso-night')` is called
- **THEN** `contoso-night` is written to `StorageKey.Theme`, its colors are applied to `<html>`, and
  `selectedTheme` becomes `contoso-night`

### Requirement: The Preferences tab renders the theme picker

`apps/chat/src/pages/SettingsPage/PreferencesTab/PreferencesTab.tsx` SHALL render a ui-kit `Select`
for the theme as the first row of the Preferences tab, before the Language, Keyboard and
Default-agent rows.

The row SHALL be rendered when `!isUserSettingsHidden` (the existing
`OverlayFeature.HideUserSettings` rule) **and** `options.length > 1`, and SHALL be hidden otherwise.
It SHALL participate in the tab's existing `isResolvingRows` gate and in `hasAnyRow`, so a
deployment whose only visible row is the theme row does not show the empty state.

**i18n keys** (in `apps/chat/src/i18n/locales/en.json`, referenced through `SettingsI18nKeys`):
`settings.theme` ("Theme"), `settings.themeLight` ("Light"), `settings.themeDark` ("Dark"),
`settings.themeSystem` ("System").

**Accessibility**: the `Select` is labelled through `labelProps.label` with `t(SettingsI18nKeys.Theme)`,
matching the Language and Keyboard rows; it is reachable and operable by keyboard through the ui-kit
component's own semantics. No `aria-label` is added on top of the visible label.

**RTL**: none specific — the row uses the tab's existing flex column and the ui-kit `Select`, which
inherits direction from the document. No physical-direction classes are introduced.

#### Scenario: Two or more themes are configured

- **WHEN** a user opens Settings → Preferences on a deployment whose configuration has `light` and
  `dark`
- **THEN** a `Theme` select is the first row, showing the currently selected theme

#### Scenario: A single theme is configured

- **WHEN** the configuration contains only `light`
- **THEN** no theme row is rendered, and the tab renders its other rows unchanged

#### Scenario: Changing the theme repaints immediately

- **WHEN** the user picks `Dark` in the theme select
- **THEN** the page repaints in the dark palette without a reload, and the choice survives a reload

#### Scenario: User settings are hidden by the overlay host

- **WHEN** `OverlayFeature.HideUserSettings` is active
- **THEN** the theme row is not rendered regardless of how many themes are configured

### Requirement: Logo and favicon come from the canonical catalog images

`ThemeProvider` SHALL resolve each branding image for the resolved theme and expose it as a ready
URL: `currentThemeLogoUrl`, `currentThemeFaviconUrl` (with `currentThemeFaviconType`) and
`currentThemeWelcomeIconUrl`. Each SHALL come from the resolved theme's `branding` asset when it has
one, otherwise from the catalog `images` entry, otherwise be `undefined`. The logo entry is
`images.chatLogoDark` for a dark resolved scheme and `images.chatLogoLight` for a light one, with
no cross-scheme fallback. The favicon entry is `images.chatFavicon` and the welcome icon entry
`images.chatWelcomeIcon`. A branding asset URL SHALL come from `getThemeAssetUrl` and its type
from the asset's `mediaType`; an `images` URL SHALL come from `getIconPath` and its type from the
file extension. Consumers SHALL use these URLs and build no icon path themselves. The provider SHALL
expose `themes` as the catalog's `ThemeCatalogThemeDto` list and SHALL read no kebab-case key.

#### Scenario: Context ownership and memoisation unchanged

- **WHEN** the provider is migrated
- **THEN** `ThemeContext` still owns the state with no new context, the context value stays in
  `useMemo`, `setTheme` and `applyResolvedTheme` stay in `useCallback`, and no UI, string, i18n key,
  RTL behaviour or feature gate is added

#### Scenario: Dark logo selected from camelCase field

- **WHEN** the catalog has `images.chatLogoDark: "chat-logo-dark.svg"` and the resolved theme is
  `dark`
- **THEN** `currentThemeLogoUrl` is the `getIconPath` URL of `"chat-logo-dark.svg"`

#### Scenario: Custom dark theme uses the dark logo

- **WHEN** the resolved theme is `acme-night` with `colorScheme: "dark"` and no `branding`
- **THEN** `currentThemeLogoUrl` is the URL of `images.chatLogoDark`

#### Scenario: Custom theme uses the light logo

- **WHEN** the resolved theme is `contoso-night`, which has no `colorScheme` and is not the system
  pair's dark member
- **THEN** `currentThemeLogoUrl` is the URL of `images.chatLogoLight`, as before this change

#### Scenario: Theme branding wins over global images

- **WHEN** the resolved theme `acme-night` has `branding.logoAssetId: "acme-logo-3f9a1c2b7d4e5f60"`
  and the catalog has `images.chatLogoDark`
- **THEN** `currentThemeLogoUrl` is `getThemeAssetUrl("acme-logo-3f9a1c2b7d4e5f60")`

#### Scenario: Missing dark logo

- **WHEN** the resolved scheme is dark, the theme has no `branding.logoAssetId`, and the catalog has
  `images.chatLogoLight` but no `images.chatLogoDark`
- **THEN** `currentThemeLogoUrl` is `undefined`, and the header shows the favicon slot only, as it
  does today for a missing logo

#### Scenario: Favicon applied from the catalog

- **WHEN** the catalog has `images.chatFavicon: "chat-favicon.png"` and the theme has no
  `branding.faviconAssetId`
- **THEN** `currentThemeFaviconUrl` is the `getIconPath` URL of `"chat-favicon.png"`, its type is
  `image/png`, and the document favicon is set from it

#### Scenario: Catalog without a favicon

- **WHEN** the catalog `images` has no `chatFavicon` and the theme has no `branding.faviconAssetId`
- **THEN** `currentThemeFaviconUrl` is `undefined` and the document favicon is left unchanged

#### Scenario: Welcome icon from branding

- **WHEN** the resolved theme has `branding.welcomeIconAssetId` and the catalog has
  `images.chatWelcomeIcon`
- **THEN** `currentThemeWelcomeIconUrl` is the asset URL

#### Scenario: A branding image fails to load

- **WHEN** the welcome icon or favicon URL answers with an error
- **THEN** no broken-image glyph is shown, the document favicon keeps its previous value, and the
  rest of the page renders normally

#### Scenario: Picker options unchanged

- **WHEN** the catalog serves `light`, `dark` and `contoso-night`
- **THEN** `useThemeOptions` offers the same options in the same order as it did for the legacy
  configuration with the same themes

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

### Requirement: Scheme-dependent UI reads the resolved scheme

Code-block themes, code and prompt editors, and the skill file preview SHALL choose their light or dark variant from `useTheme().colorScheme`. This covers `apps/chat/src/app/app.tsx`, `ConversationMessageItem`, `SkillFilePreview`, `PromptEditor`, `SkillEditor`, `ScheduledTaskCreatePage`, `ScheduledTaskEditPage`, `ProjectCreatePage` and `ProjectEditPage`.

#### Scenario: Light custom theme
- **WHEN** the resolved theme is `acme-day` with `colorScheme: "light"`
- **THEN** message code blocks use `CodeBlockTheme.Light` and editors use `EditorThemes.light`

#### Scenario: Dark custom theme
- **WHEN** the resolved theme is `acme-night` with `colorScheme: "dark"`
- **THEN** message code blocks use `CodeBlockTheme.Dark`, editors use `EditorThemes.dark`, and the skill file preview uses its dark variant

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

### Requirement: Theme token values are validated in the browser

Before any colour is written, the app SHALL drop a token whose name does not match `^[a-z][a-z0-9-]{0,63}$`, whose value falls outside the server's colour-value character allowlist, uses `var()`, `env()`, `attr()` or `url()`, or is not accepted by the browser as a CSS colour. The allowlist and the function blocklist SHALL apply whatever `CSS.supports` answers, because the browser accepts any value containing `var()`. The validator SHALL be app-owned and reusable for host-supplied overrides. A dropped token SHALL be reported with `console.warn` naming the theme and token, not the value.

#### Scenario: Invalid value
- **WHEN** `acme-night` declares `text-primary: "not-a-colour"` and `bg-layer-0: "#0C101D"`
- **THEN** `--bg-layer-0` is written, `--text-primary` keeps the base theme's value, and one warning names `acme-night` and `text-primary`

#### Scenario: Invalid name
- **WHEN** a theme declares the key `--bg-layer-0`
- **THEN** the key is dropped

#### Scenario: Token that refers to another token
- **WHEN** a theme declares `bg-layer-0: "var(--text-primary)"` and the browser's `CSS.supports` accepts it
- **THEN** the token is dropped and one warning names the theme and `bg-layer-0`

### Requirement: Text colour pairs are checked against the AAA target

The app SHALL keep a list of the text and background token pairs the UI renders, and a test SHALL compute their contrast for the published `light` and `dark` palettes. Normal text pairs SHALL reach 7:1 and large-text pairs 4.5:1. A pair below the target SHALL be listed with the measured ratio and a reason, and reported to the Themes repository; Chat SHALL NOT reject a theme at runtime for contrast.

#### Scenario: Published palettes
- **WHEN** the contrast test runs against the published light and dark fixtures
- **THEN** every listed pair meets its target or appears in the recorded exception list
