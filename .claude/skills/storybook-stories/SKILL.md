---
name: storybook-stories
description: Create, extend or fix Storybook stories for a lib component or feature in the shared Storybook (`apps/storybook`, `@epam/ai-dial-chat-storybook`). Covers where a `*.stories.tsx` goes, keeping it out of the lib's build and lint, title/ID and layout conventions, the states to cover (default, empty, loading, error, disabled, long content), isolation from the host app, props-only mocks for data, callbacks and binary content, running and visually checking it in light/dark, LTR/RTL and mobile/desktop, and the verification commands. Use when asked to add a story, document a component in Storybook, cover a library with stories, check how a component renders in isolation, or when `build-storybook` or a story's typecheck/lint fails.
---

# Storybook stories

One Storybook serves every UI lib. Stories sit **next to the component** in
`libs/<lib>/src/**`; `apps/storybook` only holds configuration. This skill is
the authoring guide; `apps/storybook/README.md` covers running the app, the
toolbar, the dark-theme variable and how the app is wired. Run
`getEntityDetails` / `searchEntity` from the `@epam/ai-dial-ui-kit` MCP tools
before using a kit component in a story.

Reference stories: `libs/attachment-canvas/src/components/**/*.stories.tsx`
for component stories (fixtures, providers, viewport, loading and error),
`libs/celebrations` for heavy scene stories driven by browser tests.

## 1. Find the target

1. Name the lib (`libs/<lib>`), its Nx project name (`name` in its
   `package.json`, e.g. `@epam/ai-dial-attachment-canvas`; `libs/usage-dashboard`
   is `usage-dashboard`) and the components to cover: everything exported from
   `src/index.ts` and its sub-entries, plus internal components worth seeing in
   isolation. Hooks, types, enums and utilities do not get stories.
2. Read each component's props interface and its `*Labels`, `*Colors`,
   `*ClassName` / `*Styles` types: the story's `args` must satisfy them. Read
   the component's tests for realistic data, then **copy** the data into the
   story or `src/stories/`. Never import from `tests/`: the Storybook
   typecheck excludes it.
3. Check whether the lib already has stories (`libs/<lib>/src/**/*.stories.tsx`)
   and follow their style.

## 2. First story in a lib: keep stories out of the lib

Only `libs/attachment-canvas` and `libs/celebrations` are set up today. For any
other lib, in the same change:

1. `libs/<lib>/tsconfig.lib.json`: append to `exclude`
   `"src/stories/**"`, `"**/*.stories.ts"`, `"**/*.stories.js"`,
   `"**/*.stories.jsx"`, `"**/*.stories.tsx"` (copy from
   `libs/attachment-canvas/tsconfig.lib.json`). Without it the lib's
   `typecheck` and declaration build pick up the stories, and helpers using
   Vite-only imports (`?url`) fail under the lib's `types: ["node"]`.
2. `libs/<lib>/eslint.config.mjs`, if it has an `@nx/dependency-checks` rule:
   add `'{projectRoot}/src/**/*.stories.{ts,tsx}'` and
   `'{projectRoot}/src/stories/**'` to its `ignoredFiles` (as
   `libs/celebrations/eslint.config.mjs` does), so a story-only package does
   not become a "missing dependency" of the lib.
3. If a story imports a lib that `apps/storybook/tsconfig.storybook.json` does
   not reference, add that lib's `tsconfig.lib.json` to `references` and its
   Nx project name to `nx.implicitDependencies` in
   `apps/storybook/package.json` (otherwise `TS6307`).
4. Restart Storybook: a lib's first story is only discovered at startup.

These config edits are expected. Do not change the lib's runtime code, props
or exports to make a story easier (see section 4).

## 3. Write the story

- **Location:** `libs/<lib>/src/components/<Name>/<Name>.stories.tsx`, one file
  per component. Shared story helpers and fixtures go in `src/stories/`
  (excluded above), not `src/test-utils/`, which most libs ship.
- **Title and ID:** omit `title`. Storybook derives it from the path under the
  lib's `src` and the app adds the lib prefix (`libs/chat-shared` ->
  `Chat Shared`). An explicit `title` is only for grouping and still gets the
  prefix. IDs keep every folder segment, lowercase PascalCase without hyphens
  and kebab-case the export name
  (`attachment-canvas-components-attachmentcanvas--load-error`,
  `celebrations-halloween-scenes--cat`). Read exact IDs from
  `http://localhost:6010/index.json`; never hard-code one without the prefix.
- **Shape:** CSF3 with `satisfies Meta<typeof Component>`, `component`,
  `tags: ['autodocs']`, shared `args` for required props, then one named
  `StoryObj` per state with a one-line JSDoc. Callbacks are `fn()` from
  `storybook/test`; types come from `@storybook/react-vite`. Import the
  component by relative path from its own file.

```tsx
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';

import { StarterButtons } from './StarterButtons';

const meta = {
  component: StarterButtons,
  tags: ['autodocs'],
  args: {
    starters: [],
    onSelect: fn(),
    labels: { list: 'Starter prompts', overflow: 'More starters' },
  },
} satisfies Meta<typeof StarterButtons>;

export default meta;

type Story = StoryObj<typeof meta>;

/** No starters configured: the row renders nothing. */
export const Empty: Story = {};
```

- **Layout:** the default is `padded`. Set `parameters: { layout: 'fullscreen' }`
  on the meta for panels, pages, drawers and overlays that size to the viewport
  or measure the page. Give a fullscreen panel a bounded parent in a decorator
  (`<div className="relative flex h-[640px] overflow-hidden bg-layer-base">`),
  so absolute overlays and `h-full` have something to fill.
- **Viewport:** the preview sets no initial viewport and the manager's iframe
  is usually narrower than 1280px, i.e. the CSS `mobile` breakpoint. A
  component whose layout changes at 1280px (`SidebarPanel` and panels built on
  it) pins the desktop viewport on the meta and adds a `Mobile` story:
  `globals: { viewport: { value: 'desktop', isRotated: false } }` /
  `{ value: 'mobile', isRotated: false }`. A pinned global wins over the URL
  and toolbar, so the `Mobile` story is how to see the other layout.
- **States to cover** when the component has them: default, empty, loading,
  error, disabled/read-only, long content or overflow (long titles, many rows,
  a long Arabic string), selected/active.
- **Loading and error:** follow `.claude/rules/loading-skeleton.md`. Drive the
  component's own `isLoading` when it has one. When it loads through a
  callback, pass a promise that never settles for loading and a rejected one
  for the error (`loadHtml: () => new Promise<string | null>(() => undefined)`,
  `() => Promise.reject<string | null>(new Error('Network error'))`, see
  `HtmlInlinePreview.stories.tsx`). Do not fake a spinner.
- **Light/dark and LTR/RTL** come from the toolbar: do not write `Dark`/`Rtl`
  variants, and never read `window.innerWidth`. A story for a prop that changes
  rendering (`isMobile`, `codeBlockTheme`) is fine.
- **Labels, colors, typography:** pass required `*Labels` fields in English in
  the meta `args`; leave optional ones, `*Colors` and `*ClassName` props at
  their defaults except in a story that shows them (`CustomColors`).
- **Decorator markup:** wrappers may use theme-token Tailwind classes
  (`bg-layer-base`, `dial-small-text`; `preview.css` scans story files) and
  must use logical classes (`ms-*`, `ps-*`, `inset-s-*`, `text-start`). Tabler
  icons take `stroke={DIAL_KIT_ICON_STROKE}`.
- **Binary and remote content:** build it in memory, never fetch a real URL.
  See `libs/attachment-canvas/src/stories/fixtures.ts`: data URLs for images,
  generated WAV/CSV/PDF/DOCX blobs, `URL.createObjectURL` for files, and a
  blob bootstrap page for iframes that answers the component's `postMessage`
  protocol. Sandboxed iframes with no local equivalent (MCP Apps, visualizers)
  point at `about:blank` and show only their pending state.
- **PDF:** pass `configurePdfWorker` from a story helper that sets the
  `pdfjs-dist` worker from a `?url` import (`src/stories/pdf-worker.ts`). The
  third-party stylesheet aliases the PDF viewer needs are already in
  `apps/storybook/.storybook/main.ts`; do not add aliases.

## 4. Isolation: what a story may not do

Stories are linted under their lib's `type:*` tag and the library isolation
rule in `AGENTS.md`:

- No import from `apps/chat`, an app context, a `server-api` wrapper,
  `@epam/ai-dial-chat-api-client`, router, analytics, or a storage key.
- No `@epam/ai-dial-chat-hooks` import, not even types: lint bans it in every
  feature lib except `toolset-editor` (only `/oauth` and `/utils`). A
  `type:shared` lib (`chat-shared`) imports only shared libs and the kit.
- No `fetch` to `/api`, no real file, microphone or camera access. Data and
  behavior arrive as props or local mocks (plain objects, in-memory arrays,
  `fn()` callbacks).
- A component that needs a provider gets a decorator in the story file. The
  lib's own exported provider with a locally built value is fine; the app's
  provider is not.
- If a component cannot render without host code, say so and stop: that is a
  finding, not something to patch in the lib.

Lib code conventions apply to story files: extensionless relative imports,
string enums over literal unions, `/* */` for multi-line comments, JSDoc on
exported helpers, boolean names with `is`/`has`/`can`.

## 5. Check it in the real Storybook

1. `npm exec nx storybook @epam/ai-dial-chat-storybook -- --ci` (port 6010).
2. Open `http://localhost:6010/?path=/story/<id>`, or the bare story at
   `http://localhost:6010/iframe.html?id=<id>&viewMode=story`.
3. Flip the toolbar with URL globals, for example
   `&globals=theme:dark;direction:rtl` and `&globals=viewport.value:mobile`
   (ignored by stories that pin a viewport). Dark needs
   `VITE_THEME_COLORS_API_URL` (see the app README); without it dark logs one
   warning and stays light.
4. Use the Playwright MCP (`browser_navigate`, `browser_take_screenshot`,
   `browser_console_messages`) when asked to prove it renders: expect no
   console errors, correct mirroring in RTL, no clipped content on mobile,
   and a themed portal (open a menu or tooltip in dark).
5. Stop the dev server you started when finished, by its process id.

## 6. Verify

Use the `lean-verification` skill's tiers; for stories that means:

```sh
npm run verify:changed        # typecheck + lint + tests of affected projects, Storybook included via implicitDependencies
npm exec nx build-storybook @epam/ai-dial-chat-storybook   # no verify script runs it
npx prettier --check <changed story files>                  # lint does not run Prettier; CI's format check does
```

To check only the lib and Storybook:
`npm exec -- nx run-many -t typecheck lint -p <lib Nx project name> @epam/ai-dial-chat-storybook`
(without `--`, npm takes `-t` as its own flag).

If you added or renamed a story that browser tests address (celebrations), update
the story IDs in `libs/celebrations/browser-tests/` and run its `test-*-browser`
target.

When the lib's README lists how to try its components, add one line pointing at
the shared Storybook, then `npm run validate:docs`.

## Checklist

- [ ] First story in the lib: `tsconfig.lib.json` exclude, `dependency-checks`
      `ignoredFiles`, Storybook references, restart
- [ ] One story file per component, next to it, no explicit `title`
- [ ] `component`, `tags: ['autodocs']`, `fn()` for callbacks, required labels
      in `args`
- [ ] Default plus every state the component has (empty, loading, error,
      disabled, long content); viewport pinned where layout changes at 1280px
- [ ] No host imports, no `chat-hooks`, no network, no storage; mocks are local
- [ ] Looked at in light/dark, LTR/RTL, mobile/desktop with no console errors
- [ ] `verify:changed`, `build-storybook` and Prettier pass
