---
paths:
  - '**/*.tsx'
applyTo: '**/*.tsx'
---

# JSX / TSX conventions

## Tailwind over inline style

Always prefer Tailwind utility classes over inline `style` props. Use the `style` prop only for dynamic computed values (e.g., pixel values from JS measurements, CSS custom properties set by user overrides) that cannot be expressed as static Tailwind classes.

## Canonical Tailwind v4 classes

The workspace runs Tailwind v4. v3 spellings still compile, but
`tailwindcss/enforces-canonical-classname` is an `error`, so lint fails on
them. Write the v4 form from the start:

| v3 spelling (lint error)                                          | v4 canonical                                           |
| ----------------------------------------------------------------- | ------------------------------------------------------ |
| `flex-shrink-0` / `flex-grow`                                     | `shrink-0` / `grow`                                    |
| `break-words`                                                     | `wrap-break-word`                                      |
| `[overflow-wrap:anywhere]`                                        | `wrap-anywhere`                                        |
| `start-*` / `end-*` / `-end-*`                                    | `inset-s-*` / `inset-e-*` / `-inset-e-*`               |
| `!h-1` (leading `!`)                                              | `h-1!` (trailing `!`)                                  |
| `z-[70]`, `max-w-[22rem]`                                         | `z-70`, `max-w-88` (scale value)                       |
| `w-[var(--x)]`, `h-[var(--x,232px)]`                              | `w-(--x)`, `h-(--x,232px)`                             |
| `[&>*]:flex-1`                                                    | `*:flex-1`                                             |
| `group-has-[:focus-visible]/x:`                                   | `group-has-focus-visible/x:`                           |
| `-translate-y-[3px]`                                              | `translate-y-[-3px]`                                   |
| `[container-type:inline-size]`                                    | `@container`                                           |
| `[overflow:clip]`, `[text-wrap:pretty]`, `[field-sizing:content]` | `overflow-clip`, `text-pretty`, `field-sizing-content` |
| `[gap:0.04em]` (arbitrary property)                               | `gap-[0.04em]` (arbitrary value)                       |

The rule's message names the replacement for anything not listed, and
`npm exec nx lint <project> -- --fix` rewrites it.

## Conditional class composition

Compose conditional classes with `mergeClasses` — not template-literal concatenation, string interpolation, or array `.join(' ')`.

```tsx
// Wrong
className={[nameClassName, styles.nameText].join(' ')}

// Correct
className={mergeClasses(nameClassName, styles.nameText)}
```

Call `mergeClasses` during render, never at module scope. A module-level `const ROW_CLASS = mergeClasses(…)` runs on import, so every test file that mocks the package exporting it fails to load before a single assertion runs — three `apps/chat` suites broke this way. Keep module constants as plain strings and merge them in JSX.

## Component-First Development

**Always prefer UI kit components over raw HTML elements.** Before reaching for native `<button>`, `<input>`, `<select>`, or other HTML elements:

1. **Look for a UI kit component** — check if a suitable component exists for your use case using the `@epam/ai-dial-ui-kit` MCP tools (`searchEntity` / `getEntityDetails`). Use those tools for **every** kit lookup — never `grep`/`glob` the package, which misses type information and examples.
2. **Use raw elements only as last resort** — if and only if no UI kit component meets the requirements, use native HTML (and document why).

### Always use generation 2.0 kit components

`@epam/ai-dial-ui-kit` ships two component generations:

| Generation      | Naming                                  | Status                            |
| --------------- | --------------------------------------- | --------------------------------- |
| **2.0** (use)   | no prefix — `Button`, `Input`, `Select` | current design system             |
| **1.0** (avoid) | `Dial*` — `DialButton`, `DialInput`     | legacy, kept for back-compat only |

**Always import the 2.0 component.** Reach for a `Dial*` component only when the MCP lookup shows it has no 2.0 replacement (e.g. `DialPagination`, `DialFileManager`, `DialFileName`, `DialInputPopup` currently have none). `DialTooltip`, `DialEllipsisTooltip`, `DialCheckbox`, `DialRadioButton`, `DialRadioGroup` and `DialSegmentedControl` gained 2.0 counterparts in ui-kit 0.14 — use `Tooltip`, `EllipsisTooltip`, `Checkbox`, `Radio`, `RadioGroup`, `SegmentedControl`. `DialNoDataContent`, `DialSlider`, `DialGrid` and `DialConditionalResizableContainer` are likewise superseded — use `NoDataContent`, `Slider`, `Grid`, `ConditionalResizableContainer`. `DialFormPopup` is likewise superseded: `Popup` builds the Cancel/Submit footer from `mainButtons`/`additionalButtons`.

```tsx
// Correct — generation 2.0
import { Button, Input, Popup, Select, Tabs } from '@epam/ai-dial-ui-kit';

// Wrong — legacy 1.0 with a 2.0 replacement available
import {
  DialButton,
  DialInput,
  DialPopup,
  DialSelect,
  DialTabs,
} from '@epam/ai-dial-ui-kit';
```

`searchEntity` ranks 2.0 results first, and a 1.0 result carries an explicit "Use instead" pointer — follow it. When migrating an existing `Dial*` call site, confirm the 2.0 prop signature with `getEntityDetails("component", "<Name>")` first; props are not always identical between generations.

### `Dropdown` overlay roles

A `Dropdown` overlay is `role="menu"` by default, and the trigger gets `aria-haspopup="menu"`. That is right only for `items` or a `renderOverlay` made of menu items. Set `overlayRole` whenever `renderOverlay` holds anything else:

- a panel of free-form content, or menu rows plus a footer of buttons (Clear/Apply) — `overlayRole={DropdownOverlayRole.Dialog}` with `overlayAriaLabel` (or `overlayAriaLabelledBy`); keep `role="menu"` on a wrapper around the menu rows only;
- content that already carries its own role (a card with `role="dialog"`) — `overlayRole={DropdownOverlayRole.None}`.

Do not re-implement Escape or focus return in an overlay's `onKeyDown`: the kit closes on Escape and returns focus to the trigger (`returnFocus` defaults to `true`). A custom roving-tabindex handler takes `optionArrowNavigation={false}` so the kit's arrow keys do not fight it. The kit's arrow-key navigation is on only for the default menu role: a `Dialog` or `None` overlay whose content is a listbox or menu rows that rely on it needs an explicit `optionArrowNavigation`, or keyboard users silently lose it (`DeploymentSelectorField` is the reference). Do not hardcode `aria-haspopup` on the trigger; it follows `overlayRole`, and a value on the trigger overrides the kit's.

### `Spinner` inside a named element

`Spinner` is a status region named `'Loading'` (English) unless it gets `ariaLabel`. Inside an element that already names the state — a `role="progressbar"` with `aria-label`, a button with its own label, a `LiveRegion` carrying the localised text — wrap it in `<span aria-hidden>`; otherwise pass `ariaLabel` from a `*Labels` prop (an app passes `t()`, e.g. `t(BasicI18nKeys.Loading)`).

In a test against the real kit, the name sits on the spinner's inner `role="img"` element, not on its `role="status"` wrapper — query `getByRole('img', { name })`. A test that mocks `Spinner` must forward `ariaLabel`, or it cannot prove the name.

## Semantic HTML

Use semantic HTML elements (`button`, `nav`, `main`, `section`) before reaching for `div`/`span`.

## Prop passthrough with rest spread

When a wrapper component passes most of its props unchanged to an inner component, destructure only the props the wrapper itself uses and spread the rest:

```tsx
// Correct — wrapper-specific props destructured, the rest spread
const Outer: FC<OuterProps> = ({
  wrapperOnly,
  styles: stylesProp,
  defaultedProp = 'default value',
  ...innerProps
}) => (
  <Inner
    defaultedProp={defaultedProp}
    {...innerProps}
    derivedProp={derived(stylesProp)}
  />
);

// Wrong — every prop listed explicitly
const Outer: FC<OuterProps> = ({
  wrapperOnly,
  styles: stylesProp,
  foo,
  bar,
  baz,
}) => <Inner foo={foo} bar={bar} baz={baz} derivedProp={derived(stylesProp)} />;
```

Props with non-trivial defaults that are also needed locally must still be destructured with their defaults; pass them explicitly to the inner component before `{...innerProps}` so that caller-supplied values in the spread override the defaults correctly. Derived or locally-managed props (e.g. state, computed values) go after `{...innerProps}` so they always take precedence.

## Typography: the kit scale only

Every font size, weight, line height and letter spacing comes from a kit `dial-*-text` class, in `apps/*` and `libs/*` alike: in JSX, in a lib's `*ClassName` default, and in every value an app passes to a lib. Look the name up with the `@epam/ai-dial-ui-kit` MCP `getEntityDetails("typography")`; never write one from memory. A raw utility (`text-sm`, `font-semibold`, `leading-*`, `tracking-*`) carries no line height from the scale; `font-mono` → `dial-code-text`. `*-lead-*` classes uppercase and track themselves, so they take no `uppercase`, `tracking-*` or `.toUpperCase()`.

`scripts/validate-kit-typography.mjs` checks this in `apps/chat` lint (`npm run validate:kit-typography`). In a stylesheet it allows only a caller-driven var with no fallback (or an `inherit` one), plain `inherit`, and an `em` size; that var channel is allowed only when the lib also exposes a `*ClassName` prop defaulting to a scale class (`.claude/rules/libs.md`). The 404 numeral, the light welcome greeting in `NewConversationComposer` and `libs/celebrations` are exempt in the script. Any other deliberate exception takes `kit-typography-ignore: <why>` on the line or the line above; one with no reason, or one that hides nothing, fails the check.

## Tabler icon stroke

Tabler renders every outline icon at `stroke={2}`, and the 2.0 design scale
puts icons at 1.5, so the weight has to be passed on **every** icon — an
omitted prop is a visibly heavier glyph sitting next to its neighbours.
Pass the kit token, never the literal, so the scale has one owner.

```tsx
import { DIAL_ICON_SIZE, DIAL_KIT_ICON_STROKE } from '@epam/ai-dial-ui-kit';
import { IconPlus } from '@tabler/icons-react';

// Correct
<IconPlus size={DIAL_ICON_SIZE.MD} stroke={DIAL_KIT_ICON_STROKE} aria-hidden />;

// Wrong — falls back to Tabler's 2px default
<IconPlus size={DIAL_ICON_SIZE.MD} aria-hidden />;

// Wrong — restates the scale at the call site
<IconPlus size={DIAL_ICON_SIZE.MD} stroke={1.5} aria-hidden />;
```

When size, stroke and `aria-hidden` are all an icon needs, spread
`BASE_MD_ICON_PROPS` / `BASE_LG_ICON_PROPS` from `@epam/ai-dial-chat-shared`
— they already carry the token.

Two exceptions, and only these two:

- **Filled glyphs** (`Icon*Filled`) — Tabler drops the `stroke` prop for the
  filled set, so passing it is dead code. Leave it off.
- **Empty-state illustrations** — a 48px+ illustration above an empty-state
  message stays at `stroke={1}`; 1.5 reads as a fence at that size. Prefer
  not to pass one at all: the kit's `NoDataContent` (and `PanelEmptyState`,
  which wraps it) draws the shared Patterns 2.0 empty-state illustration by
  default, so every empty list looks the same.

The border half of the same scale is plain Tailwind: `border` (1px) for
controls, standalone dividers and table frames, `border-2` for active/selected
highlighting, and `0.5px solid` in a stylesheet for dividers **inside** a table.
A named `borderWidth` token cannot work — `borderColor` already owns `warning`,
`error` and friends, so `border-warning` would set a width and a colour at once.

## UI kit upgrades and breaking changes

When a kit upgrade breaks a build or a prop disappears:

1. Find the target release: the installed `@epam/ai-dial-ui-kit` version in `package.json`; a dev version (`x.y.z-dev.N`) maps to the next release (`0.11.0-dev.18` → `0.11.0`).
2. Read the `### Breaking Changes` entries between the previous and target release in `node_modules/@epam/ai-dial-ui-kit/dist/CHANGELOG.md`.
3. Follow the migration guides in `node_modules/@epam/ai-dial-ui-kit/dist/migration-guides/<version>/`.
4. Confirm the current prop signature with `getEntityDetails("component", "<Name>")` before applying the fix.

The MCP server (`node_modules/@epam/ai-dial-ui-kit/dist/mcp-server.cjs`) reads the kit manifest once, at startup. After bumping the kit in a running session, reconnect it (`/mcp` → `ai-dial-ui-kit`) before trusting a "not found" — a stale process still answers for the previous version.

## User-visible strings go through i18n

Every user-visible string — `aria-label`, `title`, `placeholder`, `alt` and visible text alike — is translated. In apps use `t()` with a key from `translation-keys.ts`; in libs take it from a field of the component's `*Labels` prop with an English default (see `libs.md` "No i18n inside libs"). A text-labelled kit button needs no `aria-label` field at all (`a11y.md`).

- A string with values in it is a formatter (`(count: number) => string`) or a template with named placeholders the lib fills (`'Version {version}'`) — never English assembled from fragments, because word order differs by language.
- `apps/chat` passes **every** `*Labels` field of a lib component it renders, built with `t()` (a `build*Labels(t)` helper or a `useMemo` next to the render); a field it leaves out shows the English default to every user.
- `npm run validate:i18n` (`scripts/validate-i18n.mjs`; it also runs before `nx lint` of `@epam/chat`, so CI lint fails on it) checks all of this: JSX and attribute literals, raw `t('…')` keys, i18next in a lib, lib label text an app site leaves to the English default (`label-not-filled`: `scripts/validate-i18n-labels.mjs` compares every `*Labels` or `*Texts` object the app builds or passes with the lib type, through the app's TypeScript program, and reports a lib component rendered without its `*labels`/`*texts` prop), and English text repeated under two `en.json` keys. A failure prints how to fix each finding. Add one to `scripts/i18n.allow.json` only with a `reason` it is not a defect; an entry approves one occurrence, so a second site with the same finding needs `"count": 2`. Remove an entry once its finding is fixed: a full run fails on an entry that matches fewer findings than its count. List candidates for a scope with `node scripts/validate-i18n.mjs <lib|chat>`, or only this branch with `--base origin/development`.
