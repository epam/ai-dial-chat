# Spec Delta

## MODIFIED Requirements

### Requirement: The stored theme preference is restored on load

`ThemeProvider` (`apps/chat/src/context/ThemeContext.tsx`) SHALL own the theme preference state and
SHALL restore it from `localStorage` under `StorageKey.Theme` once the canonical theme catalog from
`GET /api/v1/themes` (`themes-catalog-api`), loaded only through `getThemeCatalog` in
`apps/chat/src/server-api/themes.api.ts`, has resolved. The provider SHALL NOT call the legacy
`GET /api/themes`.

Resolution order for the initially selected theme id:

1. the stored value, when it names a theme present in `config.themes`, or when it is `system` **and
   the configuration contains both `light` and `dark`**;
2. otherwise `ThemeId.Light`.

`ThemeId.Light` is the default for a user who has never chosen, regardless of the order the themes
host lists its themes in. Configuration order is not a statement about which theme a first-time
visitor should get, and making it one would silently flip every such user on a deployment whose
`config.json` happens to list `dark` first. A deployment that serves no `light` theme therefore
renders in the built-in Tailwind light palette until the user picks something — unchanged from
today's behaviour.

The stored value SHALL NOT be used merely as a presence gate. A stored id that the configuration no
longer contains SHALL be discarded silently and SHALL NOT be written back over the user's stored
value, so that a theme temporarily missing from the configuration does not permanently erase the
preference.

The provider SHALL NOT fall back to `config.themes[0].id`; the only fallback is `ThemeId.Light`.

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

#### Scenario: Nothing stored yet, on a configuration that lists dark first

- **WHEN** no value is stored and `config.themes` is `[dark, light]`
- **THEN** the `light` theme is applied, not the first entry

#### Scenario: `system` is restored and tracks the OS

- **WHEN** the stored value is `system`, both `light` and `dark` are configured, and the OS
  preference is dark
- **THEN** the `dark` colors are applied, `selectedTheme` is `system`, `currentTheme` is `dark`, and
  a later change of the OS preference to light re-resolves to the `light` colors without a reload

#### Scenario: `system` is stored but the configuration cannot honour it

- **WHEN** the stored value is `system`, the configuration contains `light` and a custom theme but
  no `dark`, and the OS preference is dark
- **THEN** the `light` theme is applied rather than an id the configuration does not contain, and
  the provider does not subscribe to OS colour-scheme changes

#### Scenario: No theme configuration is available

- **WHEN** `GET /api/v1/themes` fails (`404`, `502`, `503` or a network error) or returns no themes
- **THEN** no custom properties are written, the built-in Tailwind light palette remains in effect,
  `isLoading` becomes `false`, and the application renders without an error

#### Scenario: Catalog request goes through the wrapper

- **WHEN** `ThemeProvider` mounts
- **THEN** it calls `getThemeCatalog` from `apps/chat/src/server-api/themes.api.ts` exactly once,
  and makes no request to `GET /api/themes`

#### Scenario: A late catalog response after unmount

- **WHEN** `ThemeProvider` unmounts before the catalog request settles
- **THEN** the late result updates no state and applies no colors

## ADDED Requirements

### Requirement: Logo and favicon come from the canonical catalog images

`ThemeProvider` SHALL take `currentThemeLogo` from `images.chatLogoDark` for a resolved `dark`
theme and from `images.chatLogoLight` otherwise, and take `currentThemeFavicon` and the document
favicon from `images.chatFavicon`. It SHALL expose `themes` as the catalog's `ThemeCatalogThemeDto`
list and SHALL read no kebab-case key. Its context fields and its selection behaviour SHALL stay
unchanged.

#### Scenario: Context ownership and memoisation unchanged

- **WHEN** the provider is migrated
- **THEN** `ThemeContext` still owns the state with no new context, the context value stays in
  `useMemo`, `setTheme` and `applyResolvedTheme` stay in `useCallback`, and no UI, string, i18n key,
  RTL behaviour or feature gate is added

#### Scenario: Dark logo selected from camelCase field

- **WHEN** the catalog has `images.chatLogoDark: "chat-logo-dark.svg"` and the resolved theme is
  `dark`
- **THEN** `currentThemeLogo` is `"chat-logo-dark.svg"`

#### Scenario: Custom theme uses the light logo

- **WHEN** the resolved theme is `contoso-night`
- **THEN** `currentThemeLogo` is `images.chatLogoLight`, as before the migration

#### Scenario: Favicon applied from the catalog

- **WHEN** the catalog has `images.chatFavicon: "chat-favicon.png"`
- **THEN** `currentThemeFavicon` is `"chat-favicon.png"` and the document favicon is set from it

#### Scenario: Catalog without a favicon

- **WHEN** the catalog `images` has no `chatFavicon`
- **THEN** `currentThemeFavicon` is `undefined` and the document favicon is left unchanged

#### Scenario: Picker options unchanged

- **WHEN** the catalog serves `light`, `dark` and `contoso-night`
- **THEN** `useThemeOptions` offers the same options in the same order as it did for the legacy
  configuration with the same themes


