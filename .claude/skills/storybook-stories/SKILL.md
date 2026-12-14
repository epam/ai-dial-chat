---
name: storybook-stories
description: Create or extend Storybook stories for a lib component or feature in the shared Storybook (`apps/storybook`, `@epam/ai-dial-chat-storybook`). Covers where the story goes, title and layout conventions, the states to cover (default, empty, loading skeleton, error, disabled, long content), isolation from the host app, props-only mocks for data and callbacks, running and visually checking it in light/dark, LTR/RTL and mobile/desktop, and the verification commands. Use when asked to add a story, document a component in Storybook, cover a library with stories, or check how a component renders in isolation.
---

# Storybook stories

One Storybook serves every UI lib. Stories sit **next to the component** in
`libs/<lib>/src/**`; `apps/storybook` only holds configuration. Read
`apps/storybook/README.md` for the toolbar, the dark-theme variable and how the
app is wired. Run `getEntityDetails` / `searchEntity` from the
`@epam/ai-dial-ui-kit` MCP tools before using a kit component in a story.

## 1. Find the target

1. Name the lib (`libs/<lib>`) and the **exported** components in its
   `src/index.ts` (and sub-entries under `exports`). Hooks, types, enums and
   utilities do not get stories.
2. Read each component's props interface and its `*Labels`, `*Colors`,
   `*ClassName` / `*Styles` types: the story's `args` must satisfy them. Look
   at the component's tests (`tests/`) for realistic data; reuse test fixtures
   only if they are plain data, never a mock that imports app code.
3. Check whether the lib already has stories (`libs/<lib>/src/**/*.stories.tsx`)
   and follow their style. `libs/celebrations` is the reference for heavy
   stories; keep new stories smaller.

## 2. Write the story

- **Location:** `libs/<lib>/src/components/<Name>/<Name>.stories.tsx`, one file
  per exported component. Story-only helpers go in the `*.stories.tsx` file or
  `src/stories/`; plain data fixtures a story needs may live in
  `src/test-utils/`. Never put story code in a file a lib build ships.
- **Title:** omit `title`. Storybook derives it from the path and the app adds
  the library prefix (`libs/chat-shared` -> `Chat Shared`). An explicit `title`
  is allowed only for grouping, and still gets the prefix. Story IDs therefore
  start with the lib folder (`celebrations-halloween-scenes--cat`); never
  hard-code an ID without the prefix.
- **Shape:** CSF3 with `satisfies Meta<typeof Component>`, `component`,
  `tags: ['autodocs']`, shared `args` for required props, then one named
  `StoryObj` per state. Callbacks are `fn()` from `storybook/test`. Import the
  component from its own file or the lib package, types from
  `@storybook/react-vite`.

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
  or measure the page (the celebrations scenes need it).
- **States to cover** when the component has them: default, empty, loading,
  error, disabled/read-only, long content or overflow (long titles, many rows,
  a RTL-length string), selected/active. One story per state with a one-line
  JSDoc saying what it shows.
- **Loading:** follow `.claude/rules/loading-skeleton.md` and the
  `loading-skeleton` skill. Drive the component's own `isLoading` prop and let
  its kit skeleton timing run; do not fake a spinner in the story.
- **Light/dark, LTR/RTL, mobile/desktop** come from the toolbar. Do not write
  `Dark`/`Rtl`/`Mobile` story variants and do not read `window.innerWidth`. A
  story that exists because a component branches on `useIsMobile` may set the
  viewport with `globals: { viewport: { value: 'mobile' } }`.
- **Labels, colors, typography:** leave `*Labels`, `*Colors` and `*ClassName`
  props at their defaults except in a story whose purpose is to show them
  (a `CustomColors` or `CustomLabels` story). Strings in args are English.

## 3. Isolation: what a story may not do

Stories are linted under their lib's `type:*` tag and follow the library
isolation rule in `AGENTS.md`:

- No import from `apps/chat`, an app context, a `server-api` wrapper,
  `@epam/ai-dial-chat-api-client`, router, analytics, or a storage key.
- No `fetch` to `/api`, no real file, microphone or camera access. Data and
  behavior arrive as props or small local mocks (plain objects, in-memory
  arrays, `fn()` callbacks, a local provider wrapper in the story file).
- A `type:shared` lib (`chat-shared`) may import only shared libs and the kit.
  A `type:ui` lib may import other ui libs, shared, and hooks _types_, never
  the API client.
- A component that needs a provider gets a decorator in the story file that
  wraps it with a locally built value, never the app's provider.
- Do not change lib runtime code, props or exports to make a story easier. If a
  component cannot render without host code, say so and stop: that is a finding,
  not something to patch in the lib.

Lib code conventions still apply to story files: extensionless relative
imports, string enums over literal unions, `/* */` for multi-line comments,
JSDoc on exported helpers, boolean names with `is`/`has`/`can`.

## 4. Check it in the real Storybook

1. `npm exec nx storybook @epam/ai-dial-chat-storybook -- --ci` (port 6010).
   The first story of a library that had none needs a restart to be picked up.
2. Open `http://localhost:6010/?path=/story/<id>`, or the bare story at
   `http://localhost:6010/iframe.html?id=<id>&viewMode=story`. IDs are the
   sidebar path lowercased with `--` before the story name.
3. Flip the toolbar through the matrix with URL globals, for example
   `&globals=theme:dark;direction:rtl` and `&globals=viewport.value:mobile`.
   Dark needs `VITE_THEME_COLORS_API_URL` (see the app README); without it
   dark logs one warning and stays light.
4. Use the Playwright MCP (`browser_navigate`, `browser_take_screenshot`,
   `browser_console_messages`) when asked to prove it renders: expect no
   console errors, correct mirroring in RTL, no clipped content on mobile,
   and a themed portal (open a menu or tooltip in dark).
5. Stop the dev server you started when finished, by its process id.

## 5. Verify

Run through the `lean-verification` skill; the commands it wraps are:

```sh
npm exec nx run-many -t typecheck lint -p <lib> @epam/ai-dial-chat-storybook
npm exec nx build-storybook @epam/ai-dial-chat-storybook
```

A type error `TS6307` in the Storybook project means the story imports a lib
that `apps/storybook/tsconfig.storybook.json` does not reference yet: add
that lib's `tsconfig.lib.json` to `references` (and the lib's Nx project name
to `nx.implicitDependencies` in `apps/storybook/package.json`).

If you added or renamed a story that browser tests address (celebrations), update
the story IDs in `libs/celebrations/browser-tests/` and run its `test-*-browser`
target.

When the lib's README lists how to try its components, add one line pointing at
the shared Storybook, then `npm run validate:docs`.

## Checklist

- [ ] One story file per exported component, next to it, no explicit `title`
- [ ] `component`, `tags: ['autodocs']`, `fn()` for callbacks, typed `args`
- [ ] Default plus every state the component has (empty, loading, error,
      disabled, long content)
- [ ] No host imports, no network, no storage; mocks are local
- [ ] Looked at in light/dark, LTR/RTL, mobile/desktop with no console errors
- [ ] `typecheck`, `lint` and `build-storybook` pass
