# Lib Styling Guide

Reference implementation: `libs/conversation-input`

## Core principle

Libs must work in any project — with or without this app's theme. The styling split is:

| What                           | Where                                           |
| ------------------------------ | ----------------------------------------------- |
| Layout, spacing, border-radius | Tailwind classes in JSX                         |
| Colors (themed)                | CSS custom properties in `.module.scss`         |
| Typography                     | Kit `dial-*-text` class from a `*ClassName` prop / `fontClassName` default |
| User overrides                 | `colors` props → inline CSS vars; typography → a class prop |
| Dynamic computed values        | Inline `style` prop (only when no Tailwind class exists for the value) |

---

## CSS Variables pattern

### Three-tier fallback

Every themeable value uses a three-tier fallback chain defined **once** in the SCSS module:

```scss
// 1. User override via prop  → --ci-bg (set inline by component)
// 2. App theme variable      → --bg-layer-sunken
// 3. Hard fallback hex       → #EEF1F7
background: var(--ci-bg, var(--bg-layer-sunken, #EEF1F7));
```

Hex fallbacks live **only** in `.module.scss`. Never duplicate them in TypeScript.

### Variable naming convention

Prefix all lib-scoped CSS variables with `--<lib-prefix>-`:

```
conversation-input → --ci-*
conversation-messages → --cm-*
```

---

## SCSS module rules

`.module.scss` contains **only** CSS custom property references — no layout, no spacing, no border-radius.

Allowed in SCSS:

- Color via `var()` (typography vars only for the caller-driven channel, see *SCSS wiring for typography CSS vars*)
- Pseudo-elements: `::placeholder`, `::selection`
- State selectors that change colors: `&:focus-within`, `&:disabled`

Not allowed in SCSS (use Tailwind instead):

- `display`, `flex`, `gap`, `padding`, `margin`
- `border-radius`, `width`, `height`
- `cursor`, `opacity`, `resize`, `outline`

### Example

```scss
// ✅ correct — only CSS vars
.wrapper {
  background: var(--ci-bg, var(--bg-layer-sunken, #EEF1F7));
  border-color: var(--ci-border, var(--stroke-primary, #57647A));

  &:focus-within {
    border-color: var(--ci-border-focus, var(--stroke-focus, #161B2D));
  }
}

.textarea {
  color: var(--ci-text, var(--text-primary, #161B2D));

  &::placeholder {
    color: var(--ci-placeholder, var(--text-secondary, #57647A));
  }
}

// ❌ wrong — layout in SCSS
.wrapper {
  display: flex;
  gap: 8px;
  padding: 8px 12px;
  border-radius: 4px;
}
```

---

## Props API

Every lib component exposes a single optional `styles` prop that groups colors and typography:

```ts
export interface <Name>Colors {
  /** Root background. Sets `--ci-bg`; the SCSS fallback is the kit surface token. */
  background?: string;
  /** Primary text color. Sets `--ci-text`; the SCSS fallback is the kit primary text token. */
  text?: string;
  /** Root border color. Sets `--ci-border`; the SCSS fallback is the kit primary border token. */
  border?: string;
  // ... only what the component actually uses, each with its own JSDoc
}

export interface <Name>Typography {
  /** Kit `dial-*-text` class applied to the text. Defaults to `'dial-body-text'`. */
  fontClassName?: string;
}

export interface <Name>Styles {
  colors?: <Name>Colors;
  typography?: <Name>Typography;
  /**
   * Extra class name(s) merged onto a named inner element (e.g. the scrollable
   * body `<div>`). Add one `<element>ClassName` field per inner element that
   * consumers may need to style independently.
   */
  bodyClassName?: string;
  /**
   * Arbitrary CSS custom properties applied inline to the component's root
   * element. Use as a last-resort escape hatch when the typed `colors` /
   * `typography` fields do not expose a needed variable. Values are merged
   * after the `buildCssVars` output, so they can override typed fields.
   */
  cssVars?: CSSProperties;
}
```

Raw `fontFamily` / `fontSize` / `fontWeight` / `lineHeight` / `letterSpacing` fields are not part of the default shape. They are the caller-driven CSS-var channel that `.claude/rules/libs.md` ("The default must be a real class from the kit's type scale") allows only for a surface that cannot take a class — a third-party viewer's inline style API, a canvas, an iframe — and always alongside `fontClassName`.

### Shared interfaces live in `src/models/`

The `*Colors` / `*Typography` / `*Styles` interfaces and any props interface another module imports go in `src/models/`. A props interface used only by its own component may stay in the component file (`.claude/rules/all-ts.md`); its naming and the `FC<…>` syntax are in `.claude/rules/libs.md` "Component syntax".

```
src/
  models/
    Input.ts              ← InputProps, InputColors, InputTypography, InputStyles
    ConversationInput.ts  ← ConversationInputProps, ...Colors, ...Typography, ...Styles
  components/
    Input/
      Input.tsx
      Input.module.scss
```

### Component applies props as inline CSS vars

In the component, use `buildCssVars` from `@epam/ai-dial-chat-shared` to convert the props to a `CSSProperties` object. It omits entries whose value is `undefined` or `''`, so pass `undefined` explicitly when a var should be skipped. No hex values in TypeScript:

```tsx
import { buildCssVars, mergeClasses } from '@epam/ai-dial-chat-shared';

const cssVars = buildCssVars({
  '--ci-bg': colors?.background,
  '--ci-text': colors?.text,
  '--ci-border': colors?.border,
});

return <div style={cssVars} className={mergeClasses(styles.wrapper, 'flex w-full ...', className)}>
```

### When `fontClassName` is provided

Apply it alongside the SCSS class, falling back to the default its JSDoc states. The SCSS class handles color; the font class handles typography:

```tsx
<h1 className={mergeClasses(styles.welcome, 'text-center', typography?.fontClassName ?? 'dial-body-text')}>
```

### SCSS wiring for typography CSS vars

Only for the caller-driven channel above. Wire the typography vars in `.module.scss` on the element(s) where font styles apply. Omit fallbacks — an unset var on an inherited property resolves to `inherit`, so the font class on the parent still applies:

```scss
// ✅ correct — no fallback needed; unset var inherits from parent
.content {
  color: var(--ci-text, var(--text-primary, #161B2D));
  font-size: var(--ci-font-size);
  font-weight: var(--ci-font-weight);
  line-height: var(--ci-line-height);
  letter-spacing: var(--ci-letter-spacing);
  font-family: var(--ci-font-family);
}
```

Typography var naming follows the same `--<lib-prefix>-` convention as color vars:

```
conversation-input   → --ci-font-size, --ci-font-weight, …
conversation-stages  → --cs-font-size, --cs-font-weight, …
```

---

## Dead-style checks

Every one of these fails silently — the build passes, types pass, lint passes, and the styling simply does nothing. Check all four whenever you add or edit a `.module.scss` or a `buildCssVars` call.

### 1. Each var must be wired at both ends

A `buildCssVars` entry needs a stylesheet that reads it, and every `var(--<prefix>-*)` in the SCSS needs an entry. Grep the var name across the lib before you finish: two hits (one TS, one SCSS) is correct, one hit means the prop does nothing.

```tsx
// Wrong — nothing reads --ci-fill-bg, so `colors.fillBackground` is inert
const cssVars = buildCssVars({ '--ci-fill-bg': colors?.fillBackground });
```

When the var is missing because the *style* was never written (a documented `borderHover` with no `:hover` rule), prefer adding the rule with a fallback to the base value — the prop starts working and nothing changes visually by default:

```scss
// Correct — resolves to the base border until a host overrides it
&:hover {
  border-color: var(--ci-border-hover, var(--ci-border, var(--stroke-secondary, #D1DBEA)));
}
```

### 2. Each class must be applied

A class declared in a `.module.scss` that no TSX references via `styles.<name>` is dead. Deleting it is correct only when the element it targeted is gone; if the element exists and simply lost its class, apply the class instead — that is the case whenever the class is the sole consumer of a themeable var.

Exception: `:global(...)` selectors targeting third-party class names (e.g. `.pdf-container` from the PDF viewer) are referenced by the vendor's markup, not by `styles.*`.

### 3. Never apply a module class as a raw string

CSS-module class names are hashed at build time, so a string literal can never match. This is the worst of the four failure modes: it looks correct in review and in the DOM the class is simply absent from the stylesheet.

```tsx
// Wrong — `.hovered` in the module is hashed; the literal never matches it
className={mergeClasses(styles.tile, isPasted && 'hovered')}

// Correct
className={mergeClasses(styles.tile, isPasted && styles.hovered)}
```

Raw strings are only for Tailwind utilities and app-global classes that no `.module.scss` in the lib declares.

### 4. One prop, one var

Do not bind two var names to the same prop, and do not set a var both directly and through a nested component's `styles` prop — the duplicate is dead weight that reads as intentional.

```tsx
// Wrong — one prop, two vars
buildCssVars({
  '--sb-resize-handler': colors?.resizeHandler,
  '--sb-bg-resize-handler': colors?.resizeHandler,
});

// Wrong — `--sb-border` is already forwarded via <SidebarPanel styles={{ colors }} />
buildCssVars({ '--sb-border': colors?.border });
```

### Typography fields are subject to all four

A raw typography field is never a template to copy. A declared `fontFamily` / `fontSize` / `fontWeight` / `lineHeight` / `letterSpacing` must be wired as a CSS var on the element where font styles apply (see *SCSS wiring for typography CSS vars*). If the component only ever applies `fontClassName`, declare only `fontClassName`.

---

## Class merging

Compose classes with `mergeClasses` from `@epam/ai-dial-chat-shared` — the rule (and why never at module scope) is in `.claude/rules/all-tsx.md` "Conditional class composition".

---

## Public class names

CSS-module locals are hashed at build time, Tailwind utilities change whenever the
layout changes, and DOM order is not a contract. A host embedding these libs therefore
has nothing stable to target — so selected elements additionally carry a **public class
name** that exists purely as a styling hook.

### Grammar

```
dial-<lib-prefix>-<element>[-<state>]
```

- `<lib-prefix>` is the lib's **directory name** under `libs/`, except for the five
  libs listed as legacy below. Directory names are unique by construction, so a prefix
  can never be claimed twice and a new lib needs no decision — and a host reading
  `.dial-scheduled-tasks-row` in its own stylesheet can tell which package to install.

  The first version of this section derived the prefix from the lib's CSS-custom-property
  prefix, so that the class contract and the theming contract would read the same. That
  does not generalise past the five libs it was written for, for two reasons measured
  when this rule was adopted (the counts have only grown since):

  - **Five var prefixes are claimed by two libs each** — `--ai-` (`attachment-input`,
    `catalog`), `--cm-` (`conversation-messages`, `chat-shared`), `--cc-`
    (`quotations`, `attachment-canvas`), `--pp-` (`prompts`, `publish-panel`) and
    `--sp-` (`settings-panel`, `source-panel`). Two of those collide with a contract
    that is already written down: `attachment-input` ships `dial-ai-*`, and the
    `dial-cm-code-block` that issue #8707 asks for belongs to `MarkdownCodeBlock`,
    which lives in `chat-shared` rather than in `conversation-messages`.
  - **Eleven of the then twenty-two libs with stylesheets used more than one own prefix** —
    `publish-panel` alone uses seven (`--pare-`, `--par-`, `--pft-`, `--phl-`, `--pf-`,
    `--pp-`, `--spp-`). Their prefixes are per component, not per lib, so "the lib's var
    prefix" names nothing.

  The five short prefixes stay as they are: issue #8707 proposed them by name, and they
  are documented in five lib READMEs. They are a **closed list** — nothing new joins it.

  | Lib                     | Class prefix                | Source         |
  | ----------------------- | --------------------------- | -------------- |
  | `sidebar`               | `dial-sb-`                  | legacy (#8707) |
  | `conversation-panel`    | `dial-cp-`                  | legacy (#8707) |
  | `conversation-messages` | `dial-cm-`                  | legacy (#8707) |
  | `conversation-input`    | `dial-ci-`                  | legacy (#8707) |
  | `attachment-input`      | `dial-ai-`                  | legacy (#8707) |
  | `attachment-canvas`     | `dial-attachment-canvas-`   | directory name |
  | `builder-form`          | `dial-builder-form-`        | directory name |
  | `catalog`               | `dial-catalog-`             | directory name |
  | `celebrations`          | `dial-celebrations-`        | directory name |
  | `chat-shared`           | `dial-chat-shared-`         | directory name |
  | `conversation-stages`   | `dial-conversation-stages-` | directory name |
  | `mcp-apps`              | `dial-mcp-apps-`            | directory name |
  | `navigation-panel`      | `dial-navigation-panel-`    | directory name |
  | `onboarding-tour`       | `dial-onboarding-tour-`     | directory name (see below) |
  | `projects`              | `dial-projects-`            | directory name (no classes yet) |
  | `prompt-editor`         | `dial-prompt-editor-`       | directory name |
  | `prompts`               | `dial-prompts-`             | directory name |
  | `publish-panel`         | `dial-publish-panel-`       | directory name |
  | `quotations`            | `dial-quotations-`          | directory name |
  | `scheduled-tasks`       | `dial-scheduled-tasks-`     | directory name |
  | `settings-panel`        | `dial-settings-panel-`      | directory name |
  | `share`                 | `dial-share-`               | directory name |
  | `skill-editor`          | `dial-skill-editor-`        | directory name |
  | `skills`                | `dial-skills-`              | directory name |
  | `source-panel`          | `dial-source-panel-`        | directory name |
  | `starter-buttons`       | `dial-starter-buttons-`     | directory name |
  | `toolset-editor`        | `dial-toolset-editor-`      | directory name |
  | `usage-dashboard`       | `dial-usage-dashboard-`     | directory name |

  One deviation is already published: `onboarding-tour` names the classes of its
  second component, `OnboardingAnchorMap`, `dial-onboarding-anchor-map-*`
  (`ONBOARDING_ANCHOR_MAP_CLASS`) instead of `dial-onboarding-tour-anchor-map-*`.
  Renaming them would be a breaking change (see *Stability promise*), so they stay; it
  is not a precedent — a new component in any lib takes the lib's directory prefix.

  `projects` renders UI but does not ship a `public-class-names.ts` yet; its prefix is
  fixed by the rule above, so its first public class starts with `dial-projects-`.

  Libs with no UI of their own — `chat-hooks`, `chat-api-client`, `chat-overlay`,
  `visualizer-connector` — have no entry and need none: they render no element.

- `<element>` and `<state>` are lower-case kebab-case. **No BEM** — no `__`, no `--`.
- A state is an **additive** class applied alongside the base class, never a replacement:

  ```
  dial-ai-attachment-tile                    ← always
  dial-ai-attachment-tile dial-ai-attachment-tile-selected   ← when selected
  ```

Flat kebab-case matches `@epam/ai-dial-ui-kit`, whose public classes already spell state
as a suffix (`dial-kit-input`, `dial-kit-input-error`, `dial-kit-input-small`,
`dial-kit-grid-selection-visible`). A `--` segment also reads as a CSS custom property
at a glance, and these libs are dense with real ones.

### The names live in one constants file per lib

```ts
// libs/attachment-input/src/constants/public-class-names.ts
/*
 * Public, host-addressable class names — part of this package's public API.
 * Read the Public class names section of openspec/lib-styling-guide.md before
 * renaming one or moving it to a different element.
 */
export const ATTACHMENT_INPUT_CLASS = {
  tray: 'dial-ai-attachment-tray',
  tile: 'dial-ai-attachment-tile',
  tileSelected: 'dial-ai-attachment-tile-selected',
} as const;
```

Re-export the record from the lib's `src/index.ts` so a host can import the names
instead of hardcoding them.

Use `as const`, not an enum. `AGENTS.md` asks for string enums for finite sets of
statuses, modes, variants, or lifecycle states — this is none of those. It is a keyed
lookup table that is never compared, never switched on, and never held in a variable,
and a host needs the literal type to interpolate into a selector.

Every component reads the name from the record. A public class name **must not** appear
as a string literal in a component file — that is the same silent failure as
[§3 Never apply a module class as a raw string](#3-never-apply-a-module-class-as-a-raw-string),
where a typo looks correct in review and in the DOM.

### Rules

1. **Emitted unconditionally, and always last.** No prop, flag, context value, or host
   configuration enables a public class. Append it as the **final argument** of the
   element's existing `mergeClasses` call — after the CSS-module class, the Tailwind
   utilities, and any caller `className` pass-through:

   ```tsx
   className={mergeClasses(
     styles.tile,
     ATTACHMENT_TILE_BASE_CLASS,
     className,
     ATTACHMENT_INPUT_CLASS.tile,
     isSelected && ATTACHMENT_INPUT_CLASS.tileSelected,
   )}
   ```

   The position is free to be fixed because a `dial-*` name is not a Tailwind utility:
   `mergeClasses` is `twMerge(classNames(...))`, and `tailwind-merge` only resolves
   conflicts between utilities it recognises, so it never drops a public class wherever
   it sits. Keeping it last therefore costs nothing and buys one predictable place to
   look for the host contract in every component — the alternative, threading it between
   the module class and the caller's `className`, reads differently in every call and is
   what let the class drift in the first place.

2. **No declarations, ever.** Never write a rule for a `dial-<prefix>-*` class in a
   `.module.scss`. The published `styles.css` must contain no `.dial-*` selector — the
   class changes nothing by itself, which is what makes adding it safe. Specificity and
   `!important` are the host's problem, exactly as they already are for `dial-kit-*`.

3. **ARIA attributes are not styling hooks.** Never ask a host to select by `role` or
   `aria-label`, and never freeze label text so a host's selector keeps working. Labels
   are localisable — `AttachmentTray`'s `aria-label` defaults to `'Attached files'` but
   is overridable through `labels.ariaLabel`, so a host that selects by it breaks its
   own styling the moment the app translates. Where a host previously had only an ARIA
   selector, put a public class on that same element.

4. **Direction-agnostic.** No class name encodes a physical direction — no `-left`, no
   `-right` — and the emitted set is identical under `dir="ltr"` and `dir="rtl"`. The
   host is responsible for using CSS logical properties in its own overrides.

### Stability promise

Once published, a `dial-*` class is public API of its package:

- Renaming it, removing it, or **moving it to a different element** is a breaking
  change — a host's selector targets the element, not just the name.
- Announce any such change through the package's release notes and record it in the
  lib's `README.md` with its replacement, in the same change.
- Adding a class is non-breaking.

The element itself stays free: its Tailwind utilities, its CSS-module class, and its
position in the DOM can all change. That is the entire point.

Note on enforcement: every `libs/*/package.json` is pinned at `0.0.1` with
`private: true`, and the published version is stamped by the `epam/ai-dial-ci` release
pipeline, so no in-repo version bump can carry this promise. It rests on the guard tests
and the README instead.

### Guard tests are mandatory

A lost public class fails exactly like the four failure modes in
[Dead-style checks](#dead-style-checks): the build passes, types pass, lint passes, and
a host's stylesheet silently stops applying. So every public class needs at least one
co-located test in the lib's `tests/` folder.

Two rules for those tests:

- **Locate by role, label, or text — then assert the class.** Querying *by* the public
  class would pass even if the class landed on the wrong element.
- **Resolve the expected value from the exported record**, never from a duplicated
  literal, so the test cannot drift from the component.

```tsx
// ✅ correct — find the element by what it is, then assert the hook
expect(screen.getByRole('list', { name: 'Attached files' })).toHaveClass(
  ATTACHMENT_INPUT_CLASS.tray,
);

// ❌ wrong — passes even if the class is on the wrong node
expect(document.querySelector('.dial-ai-attachment-tray')).toBeInTheDocument();
```

Cover the non-happy states too, which is where a naive implementation breaks: error and
loading tiles, an empty list that renders nothing at all, and skeleton or
empty/error menu rows.

---

## Consuming in another project

### With this app's theme (CSS vars already defined)

```tsx
import { ConversationInput } from '@epam/ai-dial-conversation-input';
import '@epam/ai-dial-conversation-input/styles.css';

// Theme CSS vars resolve automatically — no extra config needed
<ConversationInput onSend={handleSend} />;
```

### Without this app's theme (external project)

```tsx
// Hex fallbacks in styles.css kick in automatically
// Optionally override via props — the composer's own colors and typography
// sit under `input`, the welcome heading's at the top level:
<ConversationInput
  styles={{
    colors: {
      welcomeText: '#000',
      input: { background: '#fff', text: '#000', border: '#ccc' },
    },
    typography: {
      welcomeClassName: 'dial-h1-text',
      input: { fontClassName: 'dial-body-text' },
    },
  }}
  onSend={handleSend}
/>
```

### The published stylesheet carries the layout too

Each lib's Vite build runs `tools/vite-lib-tailwind-utilities.mjs`, which
compiles the utility classes that lib's own `src/**` uses against the shared
`tools/tailwind/theme.css` and appends them to `dist/index.css` — which is what
`./styles.css` points at. A host that imports the stylesheet gets the layout,
not only the colors. The utilities are unlayered and carry no preflight.
Measured on `attachment-input`: `.size-\[100px\]`, `.p-0\.5`, `.end-1`,
`.top-1` and `.group-hover\/attachment-tile\:opacity-100` are all in the
published file.

This is worth stating because the opposite was believed and written down —
issue [#8707](https://github.com/epam/ai-dial-chat/issues/8707) reports a host
hand-polyfilling those exact utilities, and the reverted
`lib-host-tailwind-contract` spec asserted that `styles.css` "carries no utility
layer". Both were wrong: the utilities the reporter could not find were missing
from `@epam/ai-dial-ui-kit`'s stylesheet, not from ours. **Import each lib's own
`styles.css`** rather than expecting the kit's to cover them.

Two caveats:

- **Preflight is not included.** `box-sizing: border-box` and the
  `border-style: solid` reset are not in the published file, and several
  utilities assume them — `size-*` sizes the content box without the first, and
  `border` sets a width against an initial `border-style: none` without the
  second. Either run Tailwind's preflight in the host, or declare the two in the
  module, as `Attachment.module.scss` does for the attachment tile.
- **The design-token theme is not published.** Utilities named after our tokens
  (`text-secondary`, `bg-layer-raised`, …) are emitted with their resolved
  `var(--token, #hex)` values, so they render, but a host cannot generate new
  ones — `@epam/ai-dial-chat-shared/tailwind-preset` was built and then reverted
  (`f5c6ce8ea4`).
