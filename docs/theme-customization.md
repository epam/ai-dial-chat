# Theme Customization

The appearance of DIAL Chat is controlled by a **theme**: a set of colors,
logos, and icons served by an external themes service and applied at runtime as
CSS custom properties. Themes are deployment configuration, not a rebuild — the
same application image can be rebranded by pointing it at a different themes
service.

This document covers configuring a theme for a deployment, and migrating a
theme from the legacy DIAL Chat. Styling of the reusable components in `libs/*`
is a separate concern — see [Styling libraries](#styling-libraries).

## Configuration

### Point the deployment at a themes service

Themes are served by a standalone static host, as in the legacy chat — see
[DIAL Chat Themes](https://github.com/epam/ai-dial-chat-themes) for deploying
one. Configure `chat-api` with its base URL:

```dotenv
THEMES_CONFIG_URL=https://your-themes-host.example.com
THEMES_SERVICE_TIMEOUT_MS=5000
```

`THEMES_SERVICE_TIMEOUT_MS` is optional and defaults to `5000`.

The frontend never talks to the themes host directly. `chat-api` fetches
`<THEMES_CONFIG_URL>/config.json` once into a shared 5-minute cache and exposes
it twice:

- `GET /api/v1/themes` — the canonical catalog the chat reads. It renames the
  kebab-case keys to camelCase (`chat-logo-dark` → `chatLogoDark`,
  `app-logo` → `appLogo`), keeps `colors` token names as they are, drops keys
  Chat does not read (Model Garden and admin images, `topicColors`,
  `authColors`) and skips malformed themes or values instead of failing. It
  answers `502` only when the file's root is not an object or `themes` is not an
  array. The full mapping table is in the
  [`celebration-pack-contracts` spec](../openspec/specs/celebration-pack-contracts/spec.md).
- `GET /api/themes` — the legacy passthrough, returning the file unchanged for
  existing readers. The chat no longer calls it.

Image assets are proxied through `/api/themes/icon?iconName=<name>`, which
validates the name against path traversal. All three responses are cached for 5
minutes, so a change on the themes host takes up to 5 minutes (plus that host's
own cache) to appear.

When `THEMES_CONFIG_URL` is unset, the configuration request fails, the
application logs the failure and continues with its built-in palette: the
light-theme hex fallbacks in `tools/tailwind/theme.css`. The Preferences
tab then shows no theme row at all.

### Configuration file format

```json
{
  "themes": [
    {
      "id": "light",
      "displayName": "Light",
      "colors": {
        "bg-layer-base": "#F5F7FA",
        "text-primary": "#161B2D"
      },
      "app-logo": "logo-light.svg"
    },
    {
      "id": "dark",
      "displayName": "Dark",
      "colors": {
        "bg-layer-base": "#0C101D",
        "text-primary": "#F3F4F6"
      },
      "app-logo": "logo-dark.svg"
    }
  ],
  "images": {
    "chat-logo-light": "logo-light.svg",
    "chat-logo-dark": "logo-dark.svg",
    "chat-favicon": "favicon.png"
  }
}
```

Each entry in `colors` is applied as a CSS custom property on the `<html>`
element: key `bg-layer-base` becomes `--bg-layer-base`. Do not write the `--`
prefix in the file.

`chat-api` drops a colour value that is not a string, is longer than 128
characters, contains a character other than letters, digits, space and
`# , . % ( ) / + -`, or contains `url(`. This keeps a value from breaking out of
its CSS declaration; `#0C101D`, `rgba(22, 27, 45, 0.8)` and
`color-mix(in oklch, #2D6CDF 80%, white)` all pass. The one `url()` allowed is
a picture `chat-api` serves itself, `url(/api/themes/icon?iconName=<name>)` or
`url(/api/v1/themes/assets/<assetId>)`, unquoted or in matching quotes, so a
host that paints a non-colour token such as `page-background-image` can use
`linear-gradient(#E7E2DBCC, #E7E2DBCC), url(/api/themes/icon?iconName=page-background.webp)`.
Any other URL, a protocol-relative one included, still drops the value. Each drop is logged once per
fetched `config.json` by theme position, never with the value.

Token names are not checked against the list of tokens the application reads.
An unrecognized key is set as a CSS variable that nothing reads — the theme
still loads, and the misspelled color silently has no effect.

The browser checks each token again before writing it: a name that is not
lowercase kebab-case, a value outside the same character allowlist, a value
that uses `var()`, `env()`, `attr()` or `url()`, or a value the browser does
not accept as a CSS colour (`CSS.supports('color', value)`) is skipped with one
console warning naming the theme and the token. `var()` is refused because the
browser accepts any value that contains it, so a token cannot point at another
token. A skipped token falls back as if the theme omitted it.

#### Sparse themes paint over a base theme

A theme does not need to declare every token. The application paints the
theme's colours over the **base theme** of its scheme: the dark or light theme
of `systemThemeIds`, or the `dark`/`light` theme when there is no such pair.
So a custom dark theme that declares only its accent colours still gets every
other token from the dark base, instead of the built-in light values. A token
that neither the theme nor its base declares falls back to the built-in light
value. Switching themes removes every token the previous palette wrote, so
nothing from the old theme lingers. The page also gets the CSS `color-scheme`
of the resolved theme, so native scrollbars and form controls match it.

#### Optional catalog metadata

A `config.json` may also carry the following fields. All of them are optional:
a file without any of them keeps today's behaviour. `chat-api` validates each
one, drops an invalid value or reference with a logged warning, and serves the
rest of the catalog.

```json
{
  "schemaVersion": 1,
  "revision": "2026-12-10.1",
  "defaultThemeId": "light",
  "systemThemeIds": { "light": "light", "dark": "acme-night" },
  "themes": [
    {
      "id": "light",
      "displayName": "Light",
      "colors": {},
      "colorScheme": "light"
    },
    {
      "id": "acme-night",
      "displayName": "Acme Night",
      "colors": { "bg-layer-base": "#0C101D" },
      "colorScheme": "dark",
      "branding": { "logoAssetId": "acme-logo-3f9a1c2b7d4e5f60" },
      "celebrationPacks": {
        "new-year": { "packId": "new-year-default", "version": "1.5.1" }
      }
    }
  ],
  "assets": {
    "acme-logo-3f9a1c2b7d4e5f60": {
      "path": "brands/acme/1.0.0/logo.3f9a1c2b7d4e5f60.svg",
      "mediaType": "image/svg+xml",
      "bytes": 6287,
      "sha256": "3f9a1c2b7d4e5f60…(64 lowercase hex characters)"
    }
  }
}
```

| Field                       | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schemaVersion`             | `1`. Any other value drops every field in this table and serves the legacy `themes` and `images` only.                                                                                                                                                                                                                                                                                                                                       |
| `revision`                  | 1–64 characters of `A-Z a-z 0-9 . _ -`.                                                                                                                                                                                                                                                                                                                                                                                                      |
| `defaultThemeId`            | Must name a served theme. The theme a user who has never chosen gets.                                                                                                                                                                                                                                                                                                                                                                        |
| `systemThemeIds`            | `{ light, dark }`: two different served themes, neither declaring the opposite `colorScheme` of its slot. The pair the **System** option follows.                                                                                                                                                                                                                                                                                            |
| `themes[].colorScheme`      | `light` or `dark`. Tells the application whether the theme paints light or dark surfaces.                                                                                                                                                                                                                                                                                                                                                    |
| `assets`                    | Branding files keyed by asset ID. The ID matches `^[a-z0-9][a-z0-9-]{0,95}$` and ends with the first 16 characters of `sha256`. `mediaType` is `image/svg+xml` or `image/png`, `bytes` is the exact size (at most 102,400), `sha256` the lowercase hex hash, and `path` a relative path under the directory of `config.json` without `.` or `..` segments. The path is never sent to the browser. At most 16 assets are kept, in file order. |
| `themes[].branding`         | `logoAssetId`, `faviconAssetId`, `welcomeIconAssetId`; each must name an `assets` entry.                                                                                                                                                                                                                                                                                                                                                     |
| `themes[].celebrationPacks` | Up to 16 `eventId → { packId, version }` bindings, kebab-case IDs and strict `MAJOR.MINOR.PATCH`. Whether the pack is published is checked by the application against `celebrations/index.json`.                                                                                                                                                                                                                                             |

The legacy `GET /api/themes` keeps returning the file unchanged, including
asset paths and any field the catalog drops.

### Seasonal start-page branding

`UI_EVENT=halloween` or `UI_EVENT=new-year` selects a bundled celebration on the
start page. `UI_EVENT=none` or an omitted value disables it. Unknown event IDs
leave the normal interface intact. Each user can turn the event off or on with
**Seasonal celebrations** in Settings → Preferences. Until they do, the switch
follows `UI_EVENT_ENABLED_BY_DEFAULT` (on unless set to `false`, `0` or `no`). The former `HALLOWEEN_ENABLED` setting has
been removed; use `UI_EVENT=halloween` instead.

The selected event replaces the existing favicon slot in desktop navigation
and the mobile header. It adds no logo block to the welcome area and leaves
the theme wordmark and browser-tab favicon unchanged. Leaving the start page
restores the configured icon. If no favicon slot is configured, no new one is
introduced. Event artwork loads only when its module is selected on the start
page; it is independent of the light/dark theme choice.

### Theme ids and the theme picker

The picker lives on **Settings → Preferences** and offers **every theme in the
configuration**, whatever ids they use. The two themes the **System** option
follows lead the list, light one first, wherever the file lists them; any other
theme follows in the order the file lists it.

**System** is not a theme in the file — it is a synthetic entry that follows
`prefers-color-scheme` and re-resolves when the OS setting changes. It follows
the pair named by `systemThemeIds` when the catalog declares one, and otherwise
the themes with ids `light` and `dark`. Without either, there is no **System**
entry.

| Configured themes                                                                                  | Picker shows                           |
| -------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `light` and `dark` (any order)                                                                     | Light, Dark, System                    |
| `light`, `dark`, `contoso-night`                                                                   | Light, Dark, Contoso Night, System     |
| `light` and `contoso-night`                                                                        | Light, Contoso Night (no System entry) |
| `light`, `acme-night`, `acme-day` with `systemThemeIds: { light: "acme-day", dark: "acme-night" }` | Acme Day, Acme Night, Light, System    |
| one theme only                                                                                     | no picker at all                       |
| none                                                                                               | no picker at all                       |

The row is hidden entirely below two options: a select whose only action is to
reselect the current value is noise, not a choice.

Labels come from the application's translations for `light`, `dark`, and
`system`. Any other id is labelled with its own `displayName` from the
configuration file (falling back to the raw id when `displayName` is empty) —
those labels are **not** translatable, which is the trade-off for supporting
arbitrary ids.

#### Which theme a user gets

The selection is stored in the browser's local storage, so it is per user and
per device, and it survives a reload. Once the catalog loads, the application
resolves:

1. the stored id, when the catalog serves that theme — or `system`, when the
   catalog has a system pair;
2. otherwise the catalog's `defaultThemeId`;
3. otherwise `light`.

A user who has never chosen therefore gets `defaultThemeId`, or `light` when the
catalog names none, regardless of which theme the file lists first. A
deployment that configures neither a `light` theme nor `defaultThemeId` renders
in the built-in Tailwind light palette until the user picks something. Neither
the default nor the fallback is ever written to storage, and a stored id the
catalog does not currently serve is kept: when a later catalog serves the theme
again, the user gets it back.

#### Light or dark

Every resolved theme is either light or dark. The theme's `colorScheme` decides;
a theme without one is dark when its id is `dark` or it is the dark theme of
`systemThemeIds`, and light otherwise. Code blocks, editors, the skill file
preview, celebration variants and embedded applications follow this scheme, so
a custom dark theme such as `acme-night` needs `"colorScheme": "dark"` to look
dark everywhere, not only in its own colours.

Embedded applications get the scheme next to the theme id:

| Surface                                               | Receives                                                                 |
| ----------------------------------------------------- | ------------------------------------------------------------------------ |
| MCP Apps (host context `theme`)                       | `light` or `dark` only; the operator's `mcpAppTheme` still wins when set |
| Custom viewers (URL and `SEND_VISUALIZE_DATA` layout) | `theme`/`themeId` as before, plus `colorScheme`                          |
| Application and custom visualizers (`layout`)         | `themeId` as before, plus `colorScheme`                                  |
| The application editor iframe (URL)                   | `theme` as before, plus `colorScheme`                                    |

Before `/api/v1/themes` answers, `ThemeContext` reports the theme and scheme
[first paint](#first-paint-on-reload) painted from the cached record, so a
custom default or system pair is already right; when first paint painted
nothing, it falls back to the stored ID and guesses the scheme from that ID.
The custom viewer and application editor iframes, and the celebration pack
request, still wait for `/api/v1/themes`: the catalog can still correct a
cached value, and correcting it afterwards would load the iframe twice or fetch
a pack the theme's binding replaces.

### First paint on reload

The configuration arrives only after the bundle has loaded and `/api/v1/themes`
has answered, so painting from it alone flashed the built-in light palette on
every reload for a user on a dark theme. To avoid that, every successful catalog
load replaces a record of how that catalog resolves in local storage
(`themeColors`, `cacheThemePreload` in `apps/chat/src/utils/theme-preload.ts`). A
failed load leaves it as it was. The record is version 2:

```jsonc
{
  "version": 2,
  "fallbackThemeId": "acme-night",
  "systemThemeIds": { "light": "acme-day", "dark": "acme-night" },
  "themes": {
    "acme-day": {
      "colorScheme": "light",
      "colors": { "bg-layer-0": "#FFFFFF" },
    },
    "acme-night": {
      "colorScheme": "dark",
      "colors": { "bg-layer-0": "#090D13" },
    },
  },
}
```

Every field comes from the same rules the app applies after load
(`apps/chat/src/utils/theme-resolution.ts`):

| Field             | Value                                                                                                             |
| ----------------- | ----------------------------------------------------------------------------------------------------------------- |
| `fallbackThemeId` | What a missing or unserved stored ID resolves to: `defaultThemeId`, else `light`                                  |
| `systemThemeIds`  | The pair `system` follows (the catalog's own, else the served `light`/`dark` pair), or `null` when there is none  |
| `colorScheme`     | The theme's scheme as [Light or dark](#light-or-dark) decides it                                                  |
| `colors`          | The composed palette the app paints: the scheme's base theme with the theme's own valid colours on top, unchanged |

Then `apps/chat/public/theme-init.js`, a synchronous classic script in the
`index.html` head, resolves the stored preference against that record before
the bundle runs, in the order the app uses after load:

1. `system`, when the record has a pair: the pair member for
   `prefers-color-scheme`, so a custom pair follows an OS flip between loads;
2. a theme ID the record holds: that theme;
3. anything else, nothing stored included: `fallbackThemeId`, so a deployment
   with a custom default paints it, not `light`.

It writes that theme's colours onto `<html>`, sets its CSS `color-scheme`, and
records the theme ID and scheme in `data-theme-preload-theme` and
`data-theme-preload-scheme`. When the resolved theme is not in the record (the
fallback `light` on a deployment that serves no `light` theme), it writes
nothing. A test runs the script against those helpers for every combination of
fixture catalog, stored value and OS scheme, so the two orders cannot drift
apart.

Until the catalog answers, `ThemeContext` reports the theme and scheme those
markers name (`readPreloadedTheme`), not a guess from the stored ID. A
`setTheme` that changes the selection before then replaces them; an overlay
host re-sending the stored `theme` on its handshake keeps them. The script also
lists the properties it wrote in `data-theme-preload`. `ThemeContext` removes
them, and the two markers, before applying the fetched configuration, so a key
the cached theme had and the current one lacks does not linger, and a cached
theme the catalog no longer serves gives way to the catalog's default. The
stored preference itself is never rewritten. A production build inlines the
script into the head (`tools/vite/inline-public-script.mjs`), so first paint
never waits on a request for it. The app-shell CSP still allows no inline
scripts in general: chat-api hashes every inline script of the built
`index.html` once at startup (`collectInlineScriptHashes` in
`apps/chat-api/src/app/static-assets.ts`) and adds exactly those `'sha256-…'`
sources to `script-src`. The dev server loads the script from `public/`.

The script reads version 2 only. Anything else under `themeColors` (the
unversioned map of palettes earlier builds wrote, another version, malformed
JSON) or blocked storage paints nothing, and the next successful catalog load
replaces it. After an upgrade, each device therefore reloads once in the
built-in palette before the new record exists.

The cache is per device. On the very first visit, or after the storage is
cleared, there is nothing to paint and the page starts in the built-in palette
as before. A theme whose colours changed on the themes host shows its previous
colours until `/api/v1/themes` answers.

### Logos and icons

The application reads exactly four image fields. Authors write the
`config.json` name; the chat reads the camelCase name from `/api/v1/themes`:

| `config.json` field        | Catalog field            | Used for                                                                                                                                 |
| -------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `images.chat-logo-light`   | `images.chatLogoLight`   | Header logo while the resolved theme is light (see [Light or dark](#light-or-dark))                                                      |
| `images.chat-logo-dark`    | `images.chatLogoDark`    | Header logo while the resolved theme is dark                                                                                             |
| `images.chat-welcome-icon` | `images.chatWelcomeIcon` | Optional icon above the greeting on the empty-chat screen; rendered only when the `show-welcome-icon` overlay feature is on (SVG or PNG) |
| `images.chat-favicon`      | `images.chatFavicon`     | Browser tab favicon, brand icon on the Sign In page, and the navigation icon slot (SVG, or PNG 32×32 recommended)                        |

Every image is served through `/api/themes/icon`, which derives the
`Content-Type` from the file extension. The favicon `<link>` gets a matching
`type` (`image/svg+xml` for `.svg`), so an SVG favicon works in browsers that
support SVG favicons; older Safari releases do not render an SVG favicon — use
a PNG if they matter. SVG responses carry their own sandboxed
`Content-Security-Policy` (`default-src 'none'; style-src 'unsafe-inline'; sandbox`),
so scripts inside an SVG never run, even when the file is opened directly.

A theme's own `branding` asset replaces the matching global image for that
theme only. Each slot falls back in this order:

| Slot         | 1st                           | 2nd                                                              | 3rd                                             |
| ------------ | ----------------------------- | ---------------------------------------------------------------- | ----------------------------------------------- |
| Logo         | `branding.logoAssetId`        | `chatLogoDark` for a dark theme, `chatLogoLight` for a light one | no logo; the header shows the favicon slot only |
| Favicon      | `branding.faviconAssetId`     | `chatFavicon`                                                    | the page keeps its current favicon              |
| Welcome icon | `branding.welcomeIconAssetId` | `chatWelcomeIcon`                                                | no icon                                         |

A dark theme never falls back to the light logo, which may be invisible on a
dark header. An image that fails to load fails quietly: the favicon keeps its
previous value, the welcome icon is hidden instead of shown broken, and the
header logo slot stays empty.

The remaining fields carried by the configuration contract — `themes[].app-logo`,
`images.favicon`, `images.default-addon`, `images.default-model` — are passed
through the catalog (as `appLogo`, `favicon`, `defaultAddon`, `defaultModel`)
and ignored by the chat. Keep them in the file if the legacy chat is still served from the
same themes host; do not expect them to change anything here.

Values are file names relative to the themes host; they are fetched through the
`/api/themes/icon` proxy, so only characters allowed by its validation
(alphanumerics, dash, underscore, dot) are usable.

A deployment's `icon_url` in the DIAL config may name a theme icon either way:
relative (`gpt4.svg`) or as an absolute URL on the themes host
(`https://themes.example.com/gpt4.svg`). The chat loads both through
`/api/themes/icon?iconName=gpt4.svg`, using `config.themesBaseUrl` from
`GET /api/v1/client-config`, so a mixed config still fetches each icon once.
That value comes from `THEMES_PUBLIC_URL`, the themes host's public address as
the DIAL config spells it, not from `THEMES_CONFIG_URL`, which is often an
in-cluster address the browser never sees. Leave `THEMES_PUBLIC_URL` unset and
absolute icon URLs load as listed. Only a file directly under the public base
URL whose name passes the proxy's validation is rewritten; every other absolute
URL loads as listed.

#### Branding assets per theme

A theme can carry its own logo, favicon and welcome icon through `branding`,
which names entries of the top-level `assets` registry (see
[Optional catalog metadata](#optional-catalog-metadata)). An asset is uploaded
to the themes host under its `path`, with its exact size and SHA-256 declared
in `config.json`. The browser never sees the path: it loads the file from
`GET /api/v1/themes/assets/{assetId}`, which `chat-api` serves only for an ID
the current catalog registers, only after the bytes match the declared size and
hash, with the same sandboxed `Content-Security-Policy` as `/api/themes/icon`
and a one-year immutable cache (the ID carries the hash). Publish a changed
file under a new ID; never overwrite one.

#### Celebration packs per theme

A theme's `celebrationPacks` names the celebration pack version it prefers for
an event, for example
`"celebrationPacks": { "new-year": { "packId": "acme-new-year", "version": "1.0.0" } }`.
It only chooses visuals: the event still has to be enabled (`UI_EVENT`), the
delivery policy still has to admit external scenes
(`UI_EVENT_DELIVERY_MODE=prefer-external` and `UI_EVENT_EXTERNAL_SCENES`), and
the user still has to keep celebrations on. With `UI_EVENT=none`, the bundled
policy or an event the deployment does not run, a binding causes no request at
all.

The binding is used only when `celebrations/index.json` lists that exact
`packId@version` for the same event; otherwise the index default applies. A
bound version that fails to load falls back to the index default once, then to
the bundled scenes. A binding pins its version: rolling a pack back by changing
the index default does **not** affect a theme that binds another version, so
roll such a theme back by changing or removing its binding in `config.json` as
well.

### Setting the theme from an embedding host

An embedded overlay selects the theme by id, both at construction and at
runtime:

```ts
const overlay = new ChatOverlay('#chat-root', {
  domain: 'https://chat.example.com',
  theme: 'dark',
});

await overlay.setOverlayOptions({ theme: 'light' });
```

The id must exist in the deployment's configuration file. See the
[Chat Overlay Migration Guide](chat-overlay-migration-guide.md).

A host can also send `appearance` overrides next to the theme id:

```ts
await overlay.setOverlayOptions({
  theme: 'light',
  appearance: { tokens: { 'bg-layer-base': '#f7f9fc' } },
});
```

Overrides cover colour tokens in the `bg-`, `text-` and `stroke-` families and
celebration pack references, and are painted over the selected theme. They are
not stored as the user's preference: they last as long as the embedded page,
and `null` clears them. Only an app that advertises the `appearance` capability
in its `SET_OVERLAY_OPTIONS` response applies them. An app that does not
advertises nothing and applies `theme` alone. The library's
[Appearance overrides](../libs/chat-overlay/README.md#appearance-overrides)
section lists the limits and the rejection format.

### Fonts are not themeable

`--theme-font` exists, but `apps/chat/src/styles/base.css` declares it on `html`,
`body`, and `#root`. A value supplied through a theme's `colors` map lands on
`<html>` only and is shadowed for everything inside `#root`, so it has no
practical effect. Changing the application font currently requires editing that
stylesheet.

### Contrast

The application targets WCAG 2.1 AAA: 7:1 for normal text. A test in the chat
repository measures the text tokens (`text-primary`, `text-secondary`,
`text-tertiary` on `bg-layer-base`, `bg-layer-raised` and `bg-layer-sunken`, and
`text-accent`, `text-error`, `text-success`, `text-warning`, `text-info` on
`bg-layer-base`) in the published light and dark palettes. Several pairs are
below 7:1 today, mostly muted and status text; the measured list lives in
`apps/chat/src/utils/tests/theme-contrast.spec.ts`. The application never
rejects a theme for contrast — check your own palette against these pairs when
you publish it.

## Color tokens

These are the CSS custom properties the application reads. Anything else in
`colors` is inert.

**Surfaces**

```text
bg-layer-sunken   bg-layer-base     bg-layer-raised
bg-backdrop       bg-error          bg-warning
bg-info           bg-success        bg-entity-icon
```

`bg-entity-icon` is the plate behind a model's, agent's or other entity's icon
image. Many vendor logos are a monochrome dark glyph on a transparent
background, so a dark theme should set it to a light value — otherwise such a
logo disappears into the dark plate. Unset, it follows `bg-layer-sunken`.

**Controls**

```text
bg-control-accent               bg-control-accent-hover
bg-control-accent-alpha         bg-control-accent-alpha-hover
bg-control-accent-alpha-active
bg-control-neutral              bg-control-neutral-default
bg-control-neutral-hover-muted  bg-control-neutral-hover-strong
bg-control-neutral-active       bg-control-inverted
bg-control-error                bg-control-error-hover
bg-control-error-active         bg-control-error-alpha-hover
bg-control-error-alpha-active
bg-control-disable-primary      bg-control-disable-secondary
bg-gradient-1                   bg-gradient-1-hover
bg-gradient-1-active            bg-gradient-2
bg-gradient-2-hover             bg-gradient-2-active
```

The `bg-gradient-*` stops paint the accent gradient behind primary buttons and
the selected tab's underline.

**Decorative fills**

```text
bg-visual-blue      bg-visual-green-1   bg-visual-green-2
bg-visual-brown     bg-visual-red       bg-visual-violet-1
bg-visual-violet-2
```

**Text**

```text
text-primary       text-secondary       text-tertiary
text-accent
text-error         text-warning         text-warning-icon
text-info          text-success
text-control-permanent        text-control-inverted
text-control-accent-hover     text-control-accent-active
text-control-disable-primary  text-control-disable-secondary
text-visual-blue     text-visual-brown-1   text-visual-brown-2
text-visual-green-1  text-visual-green-2   text-visual-green-3
text-visual-red      text-visual-violet-1  text-visual-violet-2
```

**Strokes**

```text
stroke-primary      stroke-secondary     stroke-tertiary
stroke-error        stroke-error-alpha   stroke-warning
stroke-info         stroke-success       stroke-accent
stroke-accent-alpha stroke-default       stroke-focus
stroke-accent-focus stroke-gradient-1    stroke-gradient-2
stroke-control-disable-primary
```

These name the stroke _colour_. Stroke _width_ is not themable: the design
scale is four fixed widths, written as plain Tailwind utilities, because
`borderColor` already owns names like `warning` and `error` and a
`border-warning` utility would then set a width and a colour at once.

| Width | Written as                    | Used for                                    |
| ----- | ----------------------------- | ------------------------------------------- |
| 0.5px | `0.5px solid` in a stylesheet | Dividers inside a table                     |
| 1px   | `border`                      | Controls, standalone dividers, table frames |
| 1.5px | `DIAL_KIT_ICON_STROKE`        | Tabler icon `stroke` (its own default is 2) |
| 2px   | `border-2`                    | Active/selected highlighting                |

Tabler renders every outline icon at 2px unless told otherwise, so the icon
weight has to be passed explicitly on each icon:
`<IconPlus stroke={DIAL_KIT_ICON_STROKE} />`. Two departures are deliberate:
empty-state illustrations stay lighter (`stroke={1}`), since 1.5px reads as a
fence at 48px, and filled glyphs carry no icon stroke at all.

**Shadows**

```text
shadow-xs-1  shadow-xs-2  shadow-sm-1  shadow-sm-2  shadow-md-1  shadow-md-2  shadow-lg
```

The variables are named after the elevation that consumes them, not after their
hue. `shadow-xs` paints a single blue halo from `shadow-xs-1`; `shadow-xs-2`
(a tight grey) is only read by `shadow-chat-button`. `shadow-sm` and
`shadow-md` paint two blue layers, as the design's Shadow SM and Shadow MD: a
drop from `shadow-sm-2` /
`shadow-md-2` and a tight halo from `shadow-sm-1` / `shadow-md-1`. A theme that
still sets the old single `shadow-sm` / `shadow-md` colour keeps it on the drop
layer. `shadow-lg` is a single blue layer with one variable. Themes that set
the pre-spec `shadow-xs-sm-1` / `shadow-xs-sm-2` need to move to the
`shadow-xs-*` names; `shadow-sm` was retuned for the side panels and now has
its own variable.

Besides the four scale steps there is `shadow-chat-button`, the resting shadow
the chat button kept when `shadow-sm` was retuned. It is not a foundations
elevation and has no variable of its own — it paints `shadow-xs-1` and
`shadow-xs-2` as two offset layers.

There is no inset variant: a recessed seam between a panel and the content
beside it is painted by the panel's own `shadow-sm`, not by an inset shadow on
the content.

### Renamed in ui-kit 0.14

The control tokens were renamed for the role they fill instead of their opacity
or their literal hue. **The old variable names are not honored anywhere** —
neither `tools/tailwind/theme.css`, the chains in `libs/*` (see
[Styling libraries](#styling-libraries)) nor `@epam/ai-dial-ui-kit`'s own
stylesheet (since 0.15) carry them as a fallback, so a theme
still on the old names renders the built-in light hex for every renamed token.
Rename them.

| Pre-0.14 variable                                   | Use now                                       |
| --------------------------------------------------- | --------------------------------------------- |
| `bg-control-disable`                                | `bg-control-disable-primary`                  |
| `bg-control-neutral-hover`                          | `bg-control-neutral-hover-muted`              |
| `text-control-disable-alpha`                        | `text-control-disable-primary`                |
| `text-control-disable-beta`                         | `text-control-disable-secondary`              |
| `text-control-blue-hover` / `-active`               | `text-control-accent-hover` / `-active`       |
| `bg-control-accent-gradient-from` / `-to`           | `bg-gradient-1` / `bg-gradient-2`             |
| `bg-control-accent-gradient-hover-from`             | `bg-gradient-1-hover`                         |
| `bg-control-accent-gradient-active-to`              | `bg-gradient-2-active`                        |
| `stroke-control-accent-gradient-from` / `-to`       | `stroke-gradient-1` / `stroke-gradient-2`     |
| `stroke-control-accent-gradient-hover-from` / `-to` | `bg-gradient-1-hover` / `bg-gradient-2-hover` |

`stroke-hover-alpha` was removed rather than renamed — it held the same value
as `stroke-accent-alpha`. Move the value there.

The focus ring variable is `stroke-focus` again. ui-kit 0.13 renamed it to
`stroke-focus-black`. The kit, `tools/tailwind/theme.css` and the `libs/*`
chains all read `--stroke-focus` alone — the kit dropped its
`--stroke-focus-black` fallback in 0.15 — so a theme still setting
`stroke-focus-black` recolors no focus ring at all. Rename it. The
Tailwind class moved back with it (`outline-focus-black` → `outline-focus`).

### `stroke-focus-blue` → `stroke-accent-focus`

The accent focus ring variable is named for the role it fills instead of its
literal hue, matching the `border-accent-focus` / `outline-accent-focus`
classes that consume it. `tools/tailwind/theme.css`, the `libs/*` chains, and
`@epam/ai-dial-ui-kit`'s own stylesheet all read `--stroke-accent-focus` with
no fallback to the old name, so a theme setting only `stroke-focus-blue` gets
the built-in `#6785FB`. Rename it.

## Migrating a theme from the legacy chat

A legacy `config.json` loads without an error but produces mostly the built-in
palette: the environment variable, the token names, and the default color scheme
all changed.

### Deployment configuration

| Legacy                                            | New                                            |
| ------------------------------------------------- | ---------------------------------------------- |
| `THEMES_CONFIG_HOST`                              | `THEMES_CONFIG_URL`                            |
| —                                                 | `THEMES_SERVICE_TIMEOUT_MS` (optional, `5000`) |
| `/api/themes/listing`, `/api/themes/image/[name]` | `/api/themes`, `/api/themes/icon?iconName=`    |
| Default theme: dark                               | Default theme: light                           |
| 24-hour cache on the themes host                  | 5-minute cache in `chat-api`                   |

The flipped default matters even for a faithful port: any token the theme omits
now resolves to a **light** fallback, so a partially migrated dark theme renders
as light patches rather than as approximately-dark.

### Token mapping

The palette was redesigned, not renamed, so treat this as a starting point
rather than a mechanical substitution. Colors carried over unchanged (same name,
same role) are omitted: `bg-error`, `bg-warning`, `bg-info`, `bg-success`,
`stroke-primary`, `stroke-secondary`, `stroke-tertiary`, `stroke-error`,
`stroke-warning`, `stroke-info`, `stroke-success`, `text-primary`,
`text-secondary`, `text-error`, `text-warning`, `text-warning-icon`,
`text-info`, `text-success`.

| Legacy token                                                                                                                                      | Closest new token                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `bg-layer-0` … `bg-layer-4`                                                                                                                       | `bg-layer-sunken`, `bg-layer-base`, `bg-layer-raised` — five elevation steps collapsed into three  |
| `bg-blackout`                                                                                                                                     | `bg-backdrop`                                                                                      |
| `controls-bg-accent`, `bg-accent-primary`                                                                                                         | `bg-control-accent`                                                                                |
| `controls-bg-accent-hover`                                                                                                                        | No solid hover token; the new controls use `bg-control-accent-alpha-hover` / `-active`             |
| `controls-bg-disable`, `controls-bg-disable-accent`                                                                                               | `bg-control-disable-primary`                                                                       |
| `controls-text-permanent`                                                                                                                         | `text-control-permanent`                                                                           |
| `controls-text-disable`, `controls-text-primary-disable`, `controls-text-accent-disable`                                                          | `text-control-disable-primary`, `text-control-disable-secondary` — three states collapsed into two |
| `text-accent-primary`                                                                                                                             | `text-accent`                                                                                      |
| `stroke-hover`                                                                                                                                    | `stroke-accent-alpha`                                                                              |
| `stroke-accent-primary`                                                                                                                           | `stroke-accent`, plus `stroke-accent-focus` for accent focus rings                                 |
| `bg-accent-secondary`, `bg-accent-tertiary`, `stroke-accent-secondary`, `stroke-accent-tertiary`, `text-accent-secondary`, `text-accent-tertiary` | No equivalent — the three-accent scheme became a single accent                                     |
| `bg-auth-layer-0`, `bg-auth-layer-1`                                                                                                              | No equivalent — the login page uses the shared surface tokens                                      |
| `bg-model-icon`                                                                                                                                   | `bg-entity-icon` — the plate behind entity icons                                                   |
| `border-radius`                                                                                                                                   | No equivalent — radii are Tailwind classes, not a themeable variable                               |
| `codeblock-font`, `theme-font`                                                                                                                    | No equivalent in practice — see [Fonts are not themeable](#fonts-are-not-themeable)                |

New token groups with no legacy counterpart — `bg-visual-*`, `text-visual-*`,
`bg-control-neutral*`, `bg-control-error*`, `text-control-accent-*`,
`stroke-focus`, `stroke-error-alpha`, and `shadow-*` — start at their
built-in light values until the theme sets them. A dark theme that leaves them
alone will show light chips, focus rings, and shadows.

### Images

Replace `themes[].app-logo` with `images.chat-logo-light` and
`images.chat-logo-dark`, and `images.favicon` with `images.chat-favicon`. The
legacy fields are ignored rather than rejected, which is why a migrated theme
can render with no logo at all and no error.

### Features with no replacement

- **`additional_css` / `ADDITIONAL_CSS_DIR`.** The legacy chat injected
  arbitrary stylesheets from a mounted directory. 1.0 replaces that with two
  supported channels: deployment-wide colors through the theme tokens above, and
  anything a token does not cover through the libs' own styling props —
  `styles={{ colors, typography }}` at the call site, described in
  [Styling libraries](#styling-libraries). Both survive an upgrade; a stylesheet
  targeting generated class names does not.
- **The `custom-logo` UI feature flag.** The logo now always comes from the
  theme configuration; the flag no longer exists.

## Styling libraries

Components in `libs/*` are consumed both by this application and by external
projects, so they do not depend on this theme. Each themeable value resolves
through a three-tier chain — per-instance prop override, then the application
theme token described above, then a hard-coded hex fallback:

```scss
background: var(--ci-bg, var(--bg-layer-sunken, #eef1f7));
```

Inside this application the middle tier resolves, so libs pick up the deployment
theme automatically. In a project without these tokens the hex fallback applies,
and a host can still override individual values through each component's
`styles={{ colors, typography }}` prop.

For composed surfaces, import the library's documented stylesheet once rather
than a private dependency stylesheet. For example,
`@epam/ai-dial-scheduled-tasks/styles.css` includes the structural
builder-form CSS needed by its form while UI Kit base/theme CSS remains a
singleton host import. This preserves the same token cascade without coupling
an embedding app to the scheduler's private composition.

The chain is exactly three tiers. The middle tier names the current token only —
it carries no pre-0.14 alias (neither does `tools/tailwind/theme.css`),
because a lib is not supposed to know this application's rename history.

The full convention — variable naming, what belongs in `.module.scss` versus
Tailwind, the `buildCssVars` helper, and the checks that catch styles which
silently do nothing — is in
[`openspec/lib-styling-guide.md`](../openspec/lib-styling-guide.md).
