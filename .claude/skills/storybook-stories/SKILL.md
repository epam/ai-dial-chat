---
name: storybook-stories
description: Create, extend or fix Storybook stories for a lib component in the shared Storybook (`apps/storybook`). Use when asked to add a story, document or check a component in isolation, cover a lib with stories, or when `build-storybook` or a story's typecheck or lint fails.
---

# Storybook stories

Stories sit **next to the component** in `libs/<lib>/src/**`; `apps/storybook`
only holds configuration. What a story must cover is the rule
`.claude/rules/storybook-stories.md`; running the app, the toolbar and how it
is wired are in `apps/storybook/README.md`. This skill is the recipes. Look up
kit components with the `@epam/ai-dial-ui-kit` MCP tools before using one.

Reference stories: `libs/attachment-canvas/src/components/**/*.stories.tsx`
(fixtures, providers, viewport, loading, error); `libs/celebrations` (heavy
scenes driven by browser tests).

## 1. Before writing

Read the component's props and its `*Labels`, `*Colors`, `*ClassName` /
`*Styles` types, and look at the lib's existing stories. Copy realistic data
from its tests into the story or `src/stories/`; never import from `tests/`.

## 2. Write the story

- **Location:** `<Name>/<Name>.stories.tsx`, one file per component. Shared
  helpers and fixtures go in `src/stories/`, not `src/test-utils/`.
- **Title:** omit it. The path under the lib's `src` gives it and the app adds
  the lib prefix (`libs/chat-shared` -> `Chat Shared`).
- **Shape:** CSF3, `satisfies Meta<typeof Component>`, `component`, shared
  `args` for required props, one named `StoryObj` per state with a one-line
  JSDoc. Callbacks are `fn()` from `storybook/test`; types come from
  `@storybook/react-vite`. Import the component by relative path. Do not add
  `tags: ['autodocs']`: the Docs addon is not installed.

```tsx
import type { Meta, StoryObj } from '@storybook/react-vite';
import { AttachmentContentType } from '../../types/attachment-canvas';
import { LONG_CODE, SAMPLE_TYPESCRIPT } from '../../stories/fixtures';
import { CodeContent } from './CodeContent';

const meta = {
  component: CodeContent,
  args: {
    content: {
      type: AttachmentContentType.Code,
      text: SAMPLE_TYPESCRIPT,
      language: 'typescript',
    },
  },
} satisfies Meta<typeof CodeContent>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Highlighted TypeScript on the light code theme. */
export const Default: Story = {};

/** A long file: lines stay unwrapped and scroll. */
export const LongContent: Story = {
  args: {
    content: {
      type: AttachmentContentType.Code,
      text: LONG_CODE,
      language: 'typescript',
    },
  },
};
```

- **Layout:** `padded` by default. Use `parameters: { layout: 'fullscreen' }`
  for panels, pages and overlays, inside a bounded parent from a decorator
  (`<div className="relative flex h-[640px] overflow-hidden bg-layer-base">`).
- **Viewport:** a component whose layout changes at 1280px pins the desktop
  viewport on the meta, `globals: { viewport: { value: 'desktop', isRotated: false } }`,
  and adds a `Mobile` story with `value: 'mobile'`.
- **Loading and error:** follow `.claude/rules/loading-skeleton.md`. Drive the
  component's own `isLoading`; for a loader callback pass a promise that never
  settles (loading) or one that rejects (error), see `HtmlInlinePreview.stories.tsx`.
- **Toolbar, not stories:** light/dark and LTR/RTL come from the toolbar; never
  write `Dark`/`Rtl` stories or read `window.innerWidth`.
- **Labels, colors, typography:** pass required `*Labels` in English in the meta
  `args`; leave optional ones at their defaults in `Default`, and give each
  surface its own story (`CustomColors`, `CustomTypography`, `LongLabels`).
- **Decorator markup:** theme-token Tailwind classes and logical classes
  (`ms-*`, `ps-*`, `text-start`); Tabler icons take `stroke={DIAL_KIT_ICON_STROKE}`.
- **Binary content, PDF, story IDs:** `references/fixtures.md`.

## 3. Isolation

A story is lib code under the library isolation rule in `AGENTS.md`: props and
local mocks only, no `/api`, storage or hardware, and the app's providers are
off limits. If a component cannot render without host code, report it; do not
patch the lib.

A lib's first story may also need, in the same change: the `@nx/dependency-checks`
`ignoredFiles` for story-only packages (as `libs/celebrations/eslint.config.mjs`),
and, when a story imports a lib `apps/storybook/tsconfig.storybook.json` does not
reference (`TS6307`), that lib's `tsconfig.lib.json` in `references` plus its
project name in `nx.implicitDependencies` of `apps/storybook/package.json`
(`npm run lib:stories-excluded:test` fails naming a lib missing from either).
Restart Storybook: a lib's first story is found only at startup.

## 4. Check and verify

- To prove a render, follow `references/visual-check.md`.
- `npm exec nx build-storybook @epam/ai-dial-chat-storybook` and
  `npx prettier --check <story files>` (no verify script runs either), then the
  `lean-verification` tiers.
- A story that celebrations browser tests address: update the IDs in
  `libs/celebrations/browser-tests/` and run its `test-*-browser` target.
- If the lib README lists how to try components, add one line pointing at the
  shared Storybook, then `npm run validate:docs`.
