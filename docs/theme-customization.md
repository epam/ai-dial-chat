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

Each entry in `colors` is applied verbatim as a CSS custom property on the
`<html>` element: key `bg-layer-base` becomes `--bg-layer-base`. Do not write
the `--` prefix in the file.

Keys are not validated. An unrecognized key is set as a CSS variable that
nothing reads — the theme still loads, and the misspelled color silently has no
effect. A recognized key that a theme omits falls back to the built-in light
value. This is the single most common way a theme "half applies".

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
configuration**, whatever ids they use. `light` and `dark` always come first, in
that order, wherever the file lists them; any other theme follows in the order
the file lists it:

| Configured themes                | Picker shows                           |
| -------------------------------- | -------------------------------------- |
| `light` and `dark` (any order)   | Light, Dark, System                    |
| `light`, `dark`, `contoso-night` | Light, Dark, Contoso Night, System     |
| `light` and `contoso-night`      | Light, Contoso Night (no System entry) |
| one theme only                   | no picker at all                       |
| none                             | no picker at all                       |

The row is hidden entirely below two options: a select whose only action is to
reselect the current value is noise, not a choice.

`System` is not a theme in the file — it is a synthetic entry that follows
`prefers-color-scheme`, so it is offered only when **both** `light` and `dark`
are configured, and it re-resolves when the OS setting changes. A stored
`system` preference is likewise honoured only while both still exist; if one is
removed from the configuration the user falls back to `light` rather than to a
theme that is not there.

Labels come from the application's translations for `light`, `dark`, and
`system`. Any other id is labelled with its own `displayName` from the
configuration file (falling back to the raw id when `displayName` is empty) —
those labels are **not** translatable, which is the trade-off for supporting
arbitrary ids.

The selection is stored in the browser's local storage, so it is per user and
per device, and it survives a reload. A user who has never chosen gets `light`,
regardless of which theme the file lists first. A deployment that configures no
`light` theme therefore renders in the built-in Tailwind light palette until the
user picks something.

### First paint on reload

The configuration arrives only after the bundle has loaded and `/api/v1/themes`
has answered, so painting from it alone flashed the built-in light palette on
every reload for a user on a dark theme. To avoid that, the app keeps the
colours of every configured theme in local storage (`themeColors`, written each
time the configuration loads), and `apps/chat/public/theme-init.js` — a
synchronous classic script in the `index.html` head — writes the stored theme's
colours onto `<html>` before the bundle runs, resolving `system` against
`prefers-color-scheme` itself. It lists the properties it wrote in
`data-theme-preload`; `ThemeContext` removes them before applying the fetched
configuration, so a key the cached theme had and the current one lacks does not
linger. A production build inlines it into the head
(`tools/vite/inline-public-script.mjs`), so first paint never waits on a
request for it. The app-shell CSP still allows no inline scripts in general:
chat-api hashes every inline script of the built `index.html` once at startup
(`collectInlineScriptHashes` in `apps/chat-api/src/app/static-assets.ts`) and
adds exactly those `'sha256-…'` sources to `script-src`. The dev server loads
the script from `public/`.

The cache is per device. On the very first visit, or after the storage is
cleared, there is nothing to paint and the page starts in the built-in palette
as before. A theme whose colours changed on the themes host shows its previous
colours until `/api/v1/themes` answers.

### Logos and icons

The application reads exactly four image fields. Authors write the
`config.json` name; the chat reads the camelCase name from `/api/v1/themes`:

| `config.json` field        | Catalog field            | Used for                                                                                                                                 |
| -------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `images.chat-logo-light`   | `images.chatLogoLight`   | Header logo while the resolved theme is not `dark`                                                                                       |
| `images.chat-logo-dark`    | `images.chatLogoDark`    | Header logo while the resolved theme is `dark`                                                                                           |
| `images.chat-welcome-icon` | `images.chatWelcomeIcon` | Optional icon above the greeting on the empty-chat screen; rendered only when the `show-welcome-icon` overlay feature is on (SVG or PNG) |
| `images.chat-favicon`      | `images.chatFavicon`     | Browser tab favicon, brand icon on the Sign In page, and the navigation icon slot (SVG, or PNG 32×32 recommended)                        |

Every image is served through `/api/themes/icon`, which derives the
`Content-Type` from the file extension. The favicon `<link>` gets a matching
`type` (`image/svg+xml` for `.svg`), so an SVG favicon works in browsers that
support SVG favicons; older Safari releases do not render an SVG favicon — use
a PNG if they matter. SVG responses carry their own sandboxed
`Content-Security-Policy` (`default-src 'none'; sandbox`), so scripts inside an
SVG never run, even when the file is opened directly.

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

### Fonts are not themeable

`--theme-font` exists, but `apps/chat/src/styles/base.css` declares it on `html`,
`body`, and `#root`. A value supplied through a theme's `colors` map lands on
`<html>` only and is shadowed for everything inside `#root`, so it has no
practical effect. Changing the application font currently requires editing that
stylesheet.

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
neither `tools/tailwind/theme.css` nor the chains in `libs/*` (see
[Styling libraries](#styling-libraries)) carry them as a fallback, so a theme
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
`stroke-focus-black`; the kit now reads `--stroke-focus` first and keeps
`--stroke-focus-black` only as its own fallback. `tools/tailwind/theme.css` and the
`libs/*` chains read `--stroke-focus` alone, so a theme still setting
`stroke-focus-black` recolors only the kit's focus rings. Rename it. The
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
