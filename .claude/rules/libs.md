---
paths:
  - 'libs/**/*.ts'
  - 'libs/**/*.tsx'
applyTo: 'libs/**/*.ts,libs/**/*.tsx'
---

# Libs coding conventions

The manifest — `license` / `description`, `dependencies` vs `peerDependencies`, the `exports` / `./styles.css` contract — is in [`libs-manifest.md`](libs-manifest.md). Adding the first `.scss` / `.css` to a lib also changes its manifest and README there.

## Nx `type:*` tag

Every lib must carry exactly one `type:*` tag in `nx.tags`. New feature libs take `type:ui`, and the tag sits alongside `publishable`, which `scripts/validate-docs.mjs` reads. `@nx/enforce-module-boundaries` rejects any import from a lib with no matching constraint. The tag decides what the lib may import: a `type:ui` lib may not import `@epam/ai-dial-chat-api-client`, and `type:shared` libs import only each other. The full table is in `docs/architecture.md` "Module boundary rules". Never widen a constraint or add an `eslint-disable` to land an import; propose the boundary change instead. `libs/chat-hooks` holds non-rendering code only — hooks, functions, types and enums — and never a component. What else it may hold and who may import it is in `AGENTS.md` "Library isolation".

```json
{
  "nx": {
    "tags": ["publishable", "type:ui"]
  }
}
```

## Narrow isolation exceptions

`AGENTS.md` "Library isolation" carries the base rule and the `chat-api-client` / `chat-hooks` exceptions. Three narrower ones apply only to the libs named here:

- **Leaked third-party grid types.** `libs/chat-shared` and `libs/chat-hooks` may depend on a raw third-party UI/grid library's types (e.g. `ag-grid-community`) only when a declared peer's own component (`@epam/ai-dial-react-file-manager`) leaks that engine through its public props (e.g. `onGridApiChange` exposing a raw `GridApi`) without forwarding the callback a hook needs. `useGridEditingScroll` (`cellEditingStarted`/`rowDataUpdated` binding) is the reference case; it lives in `libs/chat-shared` next to `DialFileManagerShell`, and `libs/chat-hooks` re-exports it for backward compatibility. The dependency is limited to binding events/APIs the peer's types expose — never rendering, theming, or column/row-model construction — and the hook's public contract must not expose the third-party type. It does not license adopting AG Grid (or any other engine) as a general dependency, nor apply to another lib without its own justification in that change's design doc.
- **DIAL-Core response-to-display adapters in `chat-hooks`.** Allowed when the adaptation (a) is driven entirely by the generated response's own shape (a sentinel, a status threshold, a field-presence rule), not a product decision; (b) is characterized by an existing test suite proven behavior-preserving across a prior relocation; and (c) is consumed identically by every DIAL-Core-backed host, with every per-host variance (icon URLs, locale, date/time formatting, translated strings) arriving as a callback or parameter. `mapUsageDataToDashboard` and `mapUserUsageToModelLimits` (with `mapOverallCostLimitsToPeriodStatuses`) are the reference case; the scheduled-task display adapters in `libs/chat-hooks/src/scheduled-task/scheduled-task-display.ts` are a second, justified in the `extract-scheduled-task-display-mappers` change's design doc (D7). It does not license moving an app-specific rule, an uncharacterized transformation, or a per-host decision into `chat-hooks`, nor apply to another adapter without its own justification in that change's design doc.
- **The OAuth redirect-state key in `chat-hooks`.** `libs/chat-hooks/src/oauth/` owns the `sessionStorage` key `TOOLSET_REDIRECT_STATE_KEY` and the stored format of `ToolsetRedirectState`, because both ends of that handoff are inside the module:
  - `popup.ts` writes the state into the popup's own `sessionStorage` while the popup is still same-origin `about:blank`;
  - `useOAuthCallbackCompletion` reads and removes it on the host's callback route in that same popup;
  - in a bulk sign-in run, `batch-channel.ts` writes it into the run's own callback window, from a step command the initiating tab sends on the run's same-origin `BroadcastChannel` (`toolset-oauth-batch-<runId>`).

  The host never chooses, reads or writes the key; a host-supplied key or store could only make the two ends disagree. The state carries flow-correlation values only (resource id, credentials level, redirect URI, OAuth `state`, resource kind, offline-usage consent, and for a bulk sign-in step the `batch` run, window and step ids), never an access or refresh token, a client secret or an authorization code; the run's channel commands carry no more than that state and the provider URL. The `record-oauth-redirect-state-exception` change's design doc records the justification. It does not license any other storage key in any lib, including another one in `chat-hooks`.

## README.md requirements

Every lib under `libs/` must have a `README.md` at its root. Its shape (H1 = package name, Overview, Installation, Peer Dependencies, one subsection per major export), the rule that examples compile against the current API, and the ban on Nx scaffold text are in [`docs.md`](docs.md) "Every lib README has the same shape".

## No i18n inside libs

**Never** use `useTranslation` or `t()` from `react-i18next` in `libs/`. Every user-visible string — visible text, `aria-label`, `title`, `placeholder` and `alt` — comes from a field of the component's `*Labels` prop (`{ComponentName}Labels`), each field with an English default; never a loose string prop such as `ariaLabel`. i18n is the responsibility of the consuming app, which fills each field with `t()` (the `i18n-strings` skill audits both sides).

## Component syntax

Name the component props interface `{ComponentName}Props` (not bare `Props`), and use `FC<{ComponentName}Props>` syntax:

```tsx
export const MyComponent: FC<MyComponentProps> = ({ ... }) => { ... };
```

## Component folder structure

Folder naming and the `tests/` subfolder are in [`all-ts.md`](all-ts.md) "Component folder structure".

`libs/chat-hooks` is organised by domain rather than by kind: a domain folder (`src/oauth/`, `src/share-invitation/`, `src/signin-interrupt/`) keeps its interfaces in a `models.ts` and its enums in a `types.ts` next to the hooks and functions that use them, instead of separate `models/` and `types/` directories. Follow the folder you are adding to.

## JSDoc on all exported symbols

Every exported symbol (interfaces, enums, types, functions) must have a JSDoc comment. Each interface/type property must also have an inline `/** ... */` doc. Keep comments factual — describe what the value represents, not how it is used.

This applies to exported components too: every exported component (`export const MyComponent: FC<MyComponentProps> = ...`) must have a one-line summary JSDoc directly above its declaration, even when its props interface is already fully documented — a documented `Props` interface does not substitute for a doc on the component itself.

```tsx
// Correct
/** Row of starter-prompt buttons that collapses overflowing items into a dropdown menu. */
export const StarterButtons: FC<StarterButtonsProps> = ({ ... }) => { ... };

// Wrong — no doc on the component declaration
export const StarterButtons: FC<StarterButtonsProps> = ({ ... }) => { ... };
```

When a prop has a default value (via destructuring default or `defaultProps`), its doc comment must state the default **verbatim**, e.g. ``/** CSS class applied to the title. Defaults to `'dial-h1-text'`. */``. A doc that describes the prop's purpose but omits its default is incomplete, and one that names a different value than the code is worse than none: it is the string a caller copies into their own override, which is exactly how `dial-body-semi-bold-text` spread through `libs/conversation-input`.

**The doc must match what the code does.** Read the implementation before writing or editing a doc — a stated default, target element, or behaviour that the code does not implement is a defect, not a wording nit, because callers act on it. When you change behaviour, update the doc in the same edit.

```ts
// Wrong — the class is applied to the panel root, not the title, and has no default
/** CSS class applied to the title element. Defaults to `'dial-body-semi-bold-text'`. */
fontClassName?: string;

// Wrong — nothing in the lib sorts; the host sorts and passes `items` pre-ordered
/** Sort by `sortValues.nextRunAt` ascending — earliest next run first. */
FirstToRun = 'firstToRun',

// Wrong — the individual fields are ignored *always*, not only when `fontClassName` is set
/** A single class applied instead of individual typography fields. When set, those fields are ignored. */
fontClassName?: string;
```

### JSDoc brevity rules

**Use inline `/** ... */`, not multi-line blocks, for simple descriptions.** A multi-line `/** ... */` block is only warranted when the text genuinely needs multiple sentences.

```ts
// Correct — inline
/** Text color of each stage name. Defaults to `--text-secondary`. */
stageTextColor?: string;

// Wrong — multi-line for a one-liner
/**
 * Text color applied to each stage name row.
 */
stageTextColor?: string;
```

**No editorial or implementation commentary.** Phrases like "the one exception that keeps a saturated color", "Receives the count so callers can handle any plural rule", or algorithm internals ("Grouping is by cleaned name, not the raw backend string, so...") belong in code comments, not JSDoc. JSDoc describes _what_ — implementation details live in inline `//` comments inside the function body.

**Function docs describe the return value or net effect, not the algorithm.** One sentence is the target.

```ts
// Correct
/** Returns the last stage with `status: null` (the currently executing stage), or `undefined` if none exists. */
export const findLiveStage = (stages: Stage[]): Stage | undefined => ...

// Wrong — describes internal mechanics
/**
 * Finds the currently-executing stage while a run is streaming: the last
 * entry with `status: null`. Returns `undefined` once every stage has
 * settled (or the list is empty), even if the caller still reports
 * `isStreaming: true` — a transitional state between the last stage settling
 * and the stream closing.
 */
export const findLiveStage = (stages: Stage[]): Stage | undefined => ...
```

**Component docs: one-line summary only.** Full behavior is inferred from the props interface.

```tsx
// Correct
/** Wraps `StagesPanel` with a collapsible summary line that tracks run state. */
export const CollapsedGroup: FC<CollapsedGroupProps> = ...

// Wrong — narrates the entire lifecycle
/**
 * Wraps `StagesPanel` with a single summary line whose text and default
 * open/closed state track the run: expanded with a live progress line while
 * streaming, then collapsed to one line — finished or failed — the moment
 * it ends. A lone stage skips the summary line entirely...
 */
export const CollapsedGroup: FC<CollapsedGroupProps> = ...
```

## Every declared prop must be read

A prop, label, or model field that nothing reads is a silent lie in the public API: hosts populate it, translators translate it, and it changes nothing. Before adding a field — and before finishing a change that renames one — confirm something consumes it. When a parent passes labels down to a child, thread the field through every intermediate layer; a label declared on the parent's `*Labels` but never forwarded leaves the child on its hardcoded English default, defeating the no-i18n-in-libs rule.

```tsx
// Wrong — declared, hosts must populate it, nothing ever reads it
export interface ScheduledTaskItem {
  /** Values used to sort this item. */
  sortValues: ScheduledTaskSortValues; // the lib never sorts
}

// Wrong — `copiedLabel` exists on the child but the parent never forwards it,
// so the child always announces its hardcoded English default
<SourcesSection copyLabel={labels.copySourceLabel} />

// Correct — the parent's labels reach the child
<SourcesSection
  copyLabel={labels.copySourceLabel}
  copiedLabel={labels.sourceCopiedLabel}
/>
```

The same applies to a `*Colors` field whose CSS variable no stylesheet reads, and to a `*Typography` field the component never applies — see the dead-style checks in `openspec/lib-styling-guide.md`.

## Public API surface

**Every type reachable through a public prop must itself be exported from `index.ts`.** If `FooProps.labels` is typed `FooLabels`, a consumer building that object needs to name the type. Exporting the props interface but not its nested `*Labels` / `*Colors` / `*Typography` / `*Styles` types forces callers into `Parameters<>` gymnastics or untyped literals.

```ts
// Wrong — SidebarPanelProps.labels is required, but its type cannot be named
export type {
  SidebarPanelProps,
  SidebarPanelStyles,
} from './models/panel-props';

// Correct
export type {
  SidebarPanelProps,
  SidebarPanelStyles,
  SidebarPanelLabels,
} from './models/panel-props';
```

**Do not `export` a symbol used only inside its own file.** An `export` that no other module imports and `index.ts` does not re-export widens the apparent API for nothing and hides genuinely dead code from review.

```tsx
// Wrong — only used by the three call sites in this same file
export const ActionButton: FC<ActionProps> = ({ ... }) => { ... };

// Correct
const ActionButton: FC<ActionProps> = ({ ... }) => { ... };
```

## CSS custom property theming with `buildCssVars`

Lib components expose color overrides as CSS custom properties set via `buildCssVars` from `@epam/ai-dial-chat-shared`. The base pattern — a `*Colors` interface with one field per `--<prefix>-*` var, the three-tier `var(--prefix-x, var(--token, #hex))` fallback in `.module.scss`, the `buildCssVars` call, and the rule that every var is wired at both ends — is in `openspec/lib-styling-guide.md` ("CSS Variables pattern", "Props API", "Dead-style checks"). This section adds the cases the guide does not cover.

### Wrapper components forwarding inner colors

When a wrapper component renders an inner lib component, the wrapper's `*Styles` interface includes a typed field for the inner component's colors (not a flat merge). The wrapper sets its own CSS vars on its root element **and** forwards the inner colors to the inner component's `styles` prop — both are required so the single-element early-return paths (no outer wrapper) are also covered.

```ts
// model
export interface CollapsedGroupStyles {
  colors?: CollapsedGroupColors; // wrapper's own --cs-cg-* vars
  typography?: CollapsedGroupTypography;
  panel?: StagesPanelColors; // forwarded to inner <StagesPanel>
}
```

```tsx
// component
const { colors, panel: panelColors } = groupStyles ?? {};

const cssVars = buildCssVars({
  '--cs-cg-label': colors?.labelColor,   // wrapper's own vars
  '--cs-text':     panelColors?.text,    // inner panel vars (cascade via wrapper div)
  // …
});

// single-stage path — no outer wrapper div, must pass explicitly
return <StagesPanel styles={{ colors: panelColors, typography: groupStyles?.typography }} … />;

// multi-stage path — outer div carries cssVars AND StagesPanel gets colors directly
return (
  <div style={cssVars}>
    …
    <StagesPanel styles={{ colors: panelColors, typography: groupStyles?.typography }} … />
  </div>
);
```

### Portalled elements need the vars inside the portal

A kit `Popup`, `Menu`, `Dropdown` or `Tooltip` renders into a portal, so CSS vars set on the component's root never reach it. Set them on an element inside the portal: `Popup`'s `overlayStyle`, the portalled element's own `style`, or a wrapper inside the popup content. Never claim in a JSDoc that a portalled surface "cannot take a `colors` prop" — that was wrong for `ChatSettingsModal`.

### Beating a kit component's own color

When a lib class has to win over a utility the kit component applies to the same element (an `Accordion` hover tint, a `Menu` panel background), double the class selector rather than reaching for `!important`:

```scss
/* The doubled class keeps the panel's own custom properties ahead of the kit's single-class utility. */
.stageHeader.stageHeader:hover {
  background: var(--cs-row-hover, var(--bg-layer-sunken, #eef1f7));
}
```

## Typography and color utility classes as props

**Never hardcode typography or color utility classes** directly in lib component JSX. The consuming app decides which type scale step and color tokens to use. The two travel through different props:

- **Typography** — an optional `<element>ClassName` prop (e.g. `titleClassName`, `labelClassName`) whose default is a kit `dial-*-text` class. A `*ClassName` default carries typography only, never a color.
- **Color** — a `*Colors` field read as `var(--<prefix>-x, fallback)` in the component's `.module.scss` and set with `buildCssVars` (see the section above). Not a Tailwind color class (`text-secondary`, `bg-layer-*`, `border-tertiary`, `hover:bg-*`, `[#hex]`) in JSX or in a `*ClassName` default.

```tsx
// Correct — type step from a prop, color from a *Colors field through a CSS var
interface MyProps {
  /** CSS class applied to the title. Defaults to `'dial-body-semi-text'`. */
  titleClassName?: string;
  /** Color overrides, applied as CSS custom properties. */
  colors?: MyColors;
}
export const MyComponent: FC<MyProps> = ({
  titleClassName = 'dial-body-semi-text',
  colors,
}) => (
  <div style={buildCssVars({ '--my-placeholder-icon': colors?.placeholderIcon })}>
    <span className={mergeClasses(styles.title, titleClassName)}>…</span>
    <Icon className={styles.placeholderIcon} />
  </div>
);
// .placeholderIcon { color: var(--my-placeholder-icon, var(--text-secondary, #57647a)); }

// Wrong — hardcoded in JSX
<span className={mergeClasses(styles.title, 'dial-body-semi-text')}>…</span>
<Icon className="text-secondary" />

// Wrong — a color smuggled into a typography default
unavailableTextClassName = 'dial-body-text text-secondary',
```

The same applies one level down: a `*ClassName` value the lib passes to its own child (`labelClassName="dial-small-semi-text"`) and a module constant (`const TITLE_CLASS = 'dial-…'`) are hardcoded too — each becomes a prop on the public component, defaulted to that class and threaded down. A class map prop (`MarkdownRendererClassNames` and similar) defaults to the lib's map and merges a host's partial map over it key by key, so a host can change one heading without restating the rest.

Every default keeps today's rendering: the typography default is the exact class it replaces, and a color fallback copies the token and hex of the utility it replaces (`node_modules/@epam/ai-dial-ui-kit/dist/index.css`, `tools/tailwind/theme.css`).

`node scripts/validate-lib-theming.mjs` checks this for every lib and runs in `apps/chat` lint (`--check`); pass lib folder names to scan some, `--base origin/development` to scan the branch. `libs/celebrations` is exempt (decorative artwork). To fix a hit:

- **Color.** Add a field to the component's `*Colors` interface (or the wrapper's forwarded inner colors field) with a JSDoc naming the default token; reuse a field that already means the same thing. Map it in the nearest `buildCssVars` on an ancestor that wraps the element — inside the portal for a `Popup`/`Menu`/`Tooltip`. Read it in the `.module.scss` as `var(--<prefix>-<role>, var(--<token>, #hex))`, token and hex copied from the kit CSS so nothing changes on screen; hover and focus-visible states go in the class. A bare theme token (`var(--text-primary, #161b2d)`) gets the same outer lib var. A lib's first stylesheet also needs the `./styles.css` export (`.claude/rules/libs-manifest.md`).
- **Typography.** Add an `<element>ClassName` prop (or a `*Typography` field) defaulted to the class that was hardcoded, apply it with `mergeClasses`, and thread it to where the host renders the lib. A default that depends on a variant goes in a `getDefault<Element>ClassName` function used as `prop ?? getDefault…()`.
- Export every new type reachable from a public prop, and update the README where it lists `*Colors` fields or `*ClassName` defaults.
- **Not a finding:** a stylesheet's own alias (`--fade: var(--<prefix>-fade, …)`), which the scanner resolves through every rule that declares it. Two hits may stay, each with a `lib-theming-ignore: <why>` comment: a var a parent sets in another file through a computed key the scanner cannot read (`lib-theming-ignore: computed key set in <file>`), and a workaround for a kit bug. A trailing comment covers its own line; a comment on a line of its own covers the next line. An ignore with no reason, or one that hides nothing, fails the check.

Layout helpers (`truncate`, `min-w-0`, `flex-1`) and structural color-independent utilities that do not vary by theme may remain hardcoded.

### The default must be a real class from the kit's type scale

Every typography default — and every value an app passes in — is a `dial-*-text` class from `@epam/ai-dial-ui-kit`. Nothing else is a valid font size in a lib:

- **Never** a raw Tailwind size utility (`text-xs`, `text-sm`, `text-base`, `text-lg`, `text-[13px]`) or weight utility (`font-bold`, `font-semibold`) — those carry no line-height from the scale.
- **Never** a `font-size` / `line-height` / `font-weight` declaration in the lib's `.module.scss`. Only `em`-relative sizing that genuinely cannot be a static class is exempt, and it needs a comment saying why.
- **Never** a locally defined or re-declared `.dial-*-text` rule in lib CSS — that shadows the kit and drifts on the next upgrade. If a step you need does not exist in the scale, that is a gap to raise in the kit, not to patch locally.
- **Never** `!important` on a `line-height` (or any other typography property) in lib CSS. It silently overrides whatever scale class the app passed, leaving the typography prop half-effective.

Two narrow exceptions, both requiring a comment that states the reason:

- **Pseudo-element glyphs** (`::before` / `::after` content) take no class, so their sizing has to live in CSS. Keep it `em`-relative so it tracks the class on the host element.
- **A caller-driven CSS-var channel** — a lib may accept raw `fontFamily` / `fontSize` / `lineHeight` / `letterSpacing` values and forward them through `buildCssVars`, as `AttachmentCanvas` does, when it renders into a surface that cannot take a class (a third-party viewer's inline style API, a canvas, an iframe). Declare the vars **without fallbacks** so an unset var resolves to `inherit` and a `fontClassName` on the same element still wins, and document that precedence on the props. This is a second channel, not a replacement: the lib must still expose the `<element>ClassName` prop and default it to a scale class.

### Verify the class name before you write it

**Look the name up with the MCP server** — `getEntityDetails("typography")` returns the full scale and is the only source of truth. Do not write a `dial-*-text` name from memory.

This is not pedantry: a misspelled or removed class **compiles to nothing at all**. `typecheck` and `test` never see Tailwind class strings, so the build stays green and the text silently falls back to whatever size it inherits. `dial-body-semi-bold-text` does not exist and never did; `dial-caption-semi-text` was removed in kit 0.13.0. Both read as plausible and both render as unstyled text.

The same applies to renames and rescales in a kit upgrade — the heading scale shifted one step in 0.13.0 with no TypeScript signal. After bumping `@epam/ai-dial-ui-kit`, sweep `libs/*` for `dial-*-text` and check the classes still mean what the component intended (see "UI kit upgrades and breaking changes" in [`all-tsx.md`](all-tsx.md)).

### `*-lead-*` classes uppercase themselves

`dial-tiny-lead-text`, `dial-tiny-lead-semi-text`, and `dial-caption-lead-semi-text` apply `text-transform: uppercase` and their own `letter-spacing`. Pass them the sentence-case string and drop any `uppercase` utility, `tracking-[…]` utility, or `.toUpperCase()` call at the same spot — the CSS transform keeps the accessible name readable, while a pre-uppercased string makes screen readers spell short labels out letter by letter.

```tsx
// Correct
badgeClassName = 'dial-caption-lead-semi-text',

// Wrong — redundant tracking and a class the kit no longer ships
badgeClassName = 'dial-caption-semi-text uppercase tracking-[0.6px]',
```
