## ADDED Requirements

### Requirement: One shared Storybook app serves every UI library

The workspace SHALL contain exactly one Storybook, the Nx app `apps/storybook` (package `@epam/ai-dial-chat-storybook`,
tag `type:fixture`, port 6010, React/Vite framework). No project under `libs/*` SHALL contain a
`.storybook` folder or a `tsconfig.storybook.json`. Its `main.ts` SHALL discover stories from
`libs/*/src/**/*.stories.@(ts|tsx)` by generating one `stories` entry per library folder, each with a
`titlePrefix` derived from the folder name, so stories are grouped by library and a library gains stories
without editing the Storybook configuration. The app SHALL NOT set `viteConfigPath`, SHALL NOT borrow or
patch any library's `vite.config.*`, and SHALL NOT alias an `@epam/*` workspace package by path.

#### Scenario: Stories from every library appear, grouped

- **WHEN** `npm exec nx storybook @epam/ai-dial-chat-storybook` is run on a checkout where a library has a `*.stories.tsx` under `src`
- **THEN** the sidebar lists that story under the library's title prefix, with no edit to `apps/storybook/.storybook`

#### Scenario: No library keeps its own Storybook

- **WHEN** the repository is searched for `.storybook` directories and `tsconfig.storybook.json` files under `libs/`
- **THEN** there are none

### Requirement: Workspace packages resolve from source without a build

The shared Storybook SHALL resolve every `@epam/*` workspace import (including sub-entries such as
`@epam/ai-dial-chat-shared/file-manager`) from library source through the `@epam/source` export condition,
by listing it first in Vite's `resolve.conditions`. `storybook` and `build-storybook` SHALL NOT depend on any
library's `build` target, so a clean checkout with no `dist` folders starts and builds Storybook.

#### Scenario: Clean checkout

- **WHEN** all `dist` folders are absent and `npm exec nx build-storybook @epam/ai-dial-chat-storybook` runs
- **THEN** it succeeds and no library `build` task runs

#### Scenario: A new cross-library import

- **WHEN** a story imports another workspace library that no earlier story imported
- **THEN** it resolves from that library's `src` with no Storybook configuration change

### Requirement: The preview renders like a host application

The preview SHALL import `@epam/ai-dial-ui-kit/styles.css` before the Storybook stylesheet, and the
Storybook stylesheet SHALL be a Tailwind v4 CSS entry that imports `tools/tailwind/theme.css`, Tailwind's
preflight and `tools/tailwind/preflight-v3.css`, sets document colours and the font stack as
`apps/chat/src/styles/base.css` does, and scans `libs/*/src` including `*.stories.*` but excluding specs,
tests and `tests/` folders. No `tailwind.config.*` file SHALL be added.

#### Scenario: A utility used only in a story is generated

- **WHEN** a story passes `className="ms-4 desktop:flex"` to a component
- **THEN** the served CSS contains both rules

#### Scenario: Utilities win over the kit

- **WHEN** a story passes a utility that conflicts with a kit `dial-*` class
- **THEN** the utility applies, because the Storybook stylesheet loads after the kit stylesheet

### Requirement: Theme, direction and viewport are toolbar controls

Every story SHALL be viewable in light and dark themes, in LTR and RTL, and at `mobile` and `desktop`
sizes without any story code:

- A `theme` global (`light`, `dark`) SHALL be applied by a global decorator to the preview document's root
  element: `dark` writes the dark theme's tokens as CSS custom properties with `applyThemeColors` from
  `@epam/ai-dial-chat-hooks/utils` and sets `color-scheme: dark`; `light` removes them and relies on the fallbacks in `tools/tailwind/theme.css`.
  Applying it to the root element keeps portal content (popups, tooltips, menus) themed.
- A `direction` global (`ltr`, `rtl`) SHALL set `dir` (and `lang`) on the preview document's root element.
- The viewport tool SHALL offer a `mobile` preset (390 x 844) and a `desktop` preset (1440 x 900), which lie
  inside the `mobile` (`max-width: 1279px`) and `desktop` (`min-width: 1280px`) breakpoints.

The dark tokens SHALL be fetched once per session from `import.meta.env.VITE_THEME_COLORS_API_URL` (a bare
array or `{ themes }`; the theme whose `id` or `displayName` is `dark`, case-insensitive; its `colors` map). The
Storybook SHALL NOT bundle a dark palette and SHALL NOT import `apps/chat`. When the variable is unset, the
request fails or no `dark` theme is returned, `dark` SHALL leave the light tokens in place, set only
`color-scheme: dark`, and log a single warning naming the variable; `storybook` and `build-storybook` SHALL
not require the variable.

#### Scenario: Dark theme reaches a popup

- **WHEN** the themes service returns a `dark` theme, the theme is `dark` and a story opens a kit popup rendered in a portal
- **THEN** the popup uses the dark token values

#### Scenario: RTL mirrors logical styles

- **WHEN** direction is `rtl` and a story renders a component styled with `ms-*` / `ps-*`
- **THEN** the preview root has `dir="rtl"` and the spacing is on the right side

#### Scenario: The themes service is not configured

- **WHEN** `VITE_THEME_COLORS_API_URL` is unset and the theme is `dark`
- **THEN** stories render with the light tokens, one warning names the variable, and no request is made

#### Scenario: Building needs no variable

- **WHEN** `build-storybook` runs in CI without `VITE_THEME_COLORS_API_URL`
- **THEN** it succeeds

### Requirement: Stories are co-located, isolated and never shipped

A story SHALL live next to the component it documents as `libs/<lib>/src/**/<Name>.stories.tsx`; code used
only by stories SHALL live in `*.stories.*` files or under `src/stories/`. A story SHALL receive data,
callbacks and providers as props or local mocks and SHALL NOT import `apps/chat`, an app context,
`@epam/ai-dial-chat-api-client`, or perform requests to application endpoints. Each component with the
corresponding behaviour SHALL show these states: default, empty, loading, error, disabled and long content.
Every `libs/*/tsconfig.lib.json` SHALL exclude `**/*.stories.{ts,tsx,js,jsx}` and `src/stories/**`, so
no story or story helper appears in a library's `dist` or type declarations.

#### Scenario: A lib's tsconfig does not exclude stories

- **WHEN** a `libs/*/tsconfig.lib.json` lacks the story exclusions
- **THEN** `node --test tools/lib-stories-excluded.spec.mjs` fails and names the file

#### Scenario: A built library contains no story

- **WHEN** a library that has stories is built
- **THEN** its `dist` contains no `*.stories.*` file and no declaration for one

#### Scenario: A story imports host code

- **WHEN** a story in a `type:ui` library imports from `apps/chat` or the generated API client
- **THEN** `npm exec nx lint` reports a module-boundary error

### Requirement: Stories are type-checked and linted with the workspace

`apps/storybook/tsconfig.storybook.json` SHALL include `.storybook/**` and every library's story files and
`src/stories/**`, so `npm exec nx run @epam/ai-dial-chat-storybook:typecheck` (part of `nx run-many -t typecheck --all`)
fails on a type error in any story. Stories SHALL be linted by their library's ESLint configuration under
the library's `type:*` boundary constraints. No boundary constraint SHALL be widened for Storybook.

#### Scenario: A story has a type error

- **WHEN** a story passes a prop that its component does not declare
- **THEN** the PR `typecheck` job fails

### Requirement: The PR workflow builds the shared Storybook

`.github/workflows/pr.yml` SHALL run `npm exec nx run @epam/ai-dial-chat-storybook:build-storybook` in a
`build_storybook` job on pull requests that change code, so a story with a syntax, import, resolution or
CSS error fails before merge. The built output SHALL NOT be deployed or published. `build-storybook`
SHALL declare its Nx inputs so that a change to any library's source, stories, `tools/tailwind/**` or the
kit version re-runs it, and the project SHALL list the UI libraries as implicit dependencies so
`nx affected` selects it when a library changes.

#### Scenario: A broken story fails the PR

- **WHEN** a pull request adds a story that imports a missing module
- **THEN** `build_storybook` fails

#### Scenario: A lib change reruns the build

- **WHEN** a library's component source changes
- **THEN** `nx affected -t build-storybook` includes `@epam/ai-dial-chat-storybook`

### Requirement: Every exported component has a story, enforced by a shrink-only baseline

`npm run validate:stories` SHALL, for each library that ships components, list the React components
exported from its entry points (`src/index.ts` and each `exports` sub-entry) and fail when one has no
story that imports it or names it as `component`, unless it is listed in
`apps/storybook/story-coverage.baseline.json`. It SHALL also fail when a baseline entry is covered, so the
baseline only shrinks. A baseline entry that is an exemption SHALL carry a `reason`. Hooks, types, enums,
constants and utilities are not components. Libraries without UI (`chat-api-client`, `chat-hooks`,
`chat-overlay`, `visualizer-connector`) are out of scope. The check SHALL run in the PR workflow's
`validate_agent_docs` job.

The libraries in scope are: attachment-canvas, attachment-input, builder-form, catalog, celebrations,
chat-shared, conversation-input, conversation-messages, conversation-panel, conversation-stages, mcp-apps,
navigation-panel, onboarding-tour, projects, prompt-editor, prompts, publish-panel, quotations,
scheduled-tasks, settings-panel, share, sidebar, skill-editor, skills, source-panel, starter-buttons,
toolset-editor and usage-dashboard.

#### Scenario: A new exported component without a story

- **WHEN** a component is exported from a library entry point with no story and no baseline entry
- **THEN** `npm run validate:stories` fails and names the library and component

#### Scenario: A story lands for a baselined component

- **WHEN** a story is added for a component still listed in the baseline
- **THEN** `npm run validate:stories` fails until the entry is removed

#### Scenario: Final state

- **WHEN** the last per-library slice has landed
- **THEN** the baseline contains only entries with a `reason`, and each in-scope library has at least one story file

### Requirement: The Storybook has an authored README

`apps/storybook/README.md` SHALL document commands, the port, the toolbar, the story location and title
convention (omit `title`, let the path and the library prefix derive it), the required states, the isolation
rule, and the coverage check. `docs/architecture.md` and the root `README.md` SHALL describe the shared
Storybook and no longer describe a library-local one.

#### Scenario: Docs validate

- **WHEN** `npm run validate:docs` runs
- **THEN** it passes with `apps/storybook` present
