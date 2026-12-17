## Context

Storybook 10 (`storybook` 10.6.5, `@storybook/react-vite`, `@nx/storybook` 24.1.0) is installed at the
root, and `nx.json` registers `@nx/storybook/plugin` with `storybook` / `build-storybook` target names.
Only `libs/celebrations` uses it:

- `libs/celebrations/.storybook/main.ts` sets `viteConfigPath: 'vite.config.mts'`, then in `viteFinal`
  sets `build.lib: false`, filters out the `vite:dts` and `lib-tailwind-utilities` plugins, adds
  `@epam/source` to `resolve.conditions`, and aliases `chat-shared`, `conversation-input`,
  `attachment-input` and `starter-buttons` to `src/index.ts`.
- `preview.css` imports `tailwindcss/theme.css`, `tools/tailwind/theme.css`, `utilities.css`, and scans
  `../src` plus three sibling libs and the kit's `dist/components`. `preview.ts` imports
  `@epam/ai-dial-ui-kit/styles.css`; there are no decorators and no globals.
- Seven Nx targets (`test-baseline-browser`, `test-cat-borrow-browser`, `test-snow-circus-browser`, ...)
  `dependsOn: build-storybook`; `browser-tests/storybook-harness.mjs` reads
  `libs/celebrations/storybook-static`; two specs default to `http://localhost:6010`; five specs and the
  harness hard-code story IDs such as `new-year-scenes--penguin-star`.
- The PR job `build_celebrations_storybook` is commented out in `.github/workflows/pr.yml`, and the
  `celebrations-library` spec says no PR job SHALL run `build-storybook`.

How the workspace is wired today, which shapes every decision below:

- **Resolution.** Each lib `package.json` has `exports["."]["@epam/source"] = "./src/index.ts"` (also for
  sub-entries such as `chat-shared/file-manager`), and `tsconfig.base.json` has
  `customConditions: ["@epam/source"]`. Workspace packages are linked under `node_modules/@epam/*`.
  `tsconfig.base.json` `paths` has a single bare `@epam/*` entry; the others are `"<pkg>/*"` wildcards.
- **Tailwind.** v4, CSS-first. `tools/tailwind/theme.css` is the one token source
  (`@theme inline reference`, colours are `var(--token, #light-fallback)`). `apps/chat/src/tailwind.css`
  imports `tailwindcss/preflight.css` and `tools/tailwind/preflight-v3.css`, scans `libs/*/src` minus
  specs/tests/stories, and loads *after* the kit's `styles.css`, whose own Tailwind is in `@layer ui`.
  `apps/chat/src/styles/base.css` sets `html, body, #root` background/text and the Inter font stack.
- **Theme at runtime.** `ThemeProvider` (`apps/chat/src/context/ThemeContext.tsx`) writes the active
  theme's tokens onto `document.documentElement.style` and sets `colorScheme`; palettes come from the
  themes catalog served by `apps/chat-api`. The repo ships light fallbacks only (inside `theme.css`);
  the only dark values in the tree are `apps/chat/src/utils/tests/fixtures/themes-palettes.json`, a test
  fixture with 11 text and background tokens. The kit ships none either: its Storybook fetches a theme from
  `VITE_THEME_COLORS_API_URL`.
- **Direction.** The app sets `document.documentElement.dir` from the language
  (`apps/chat/src/i18n/config.ts`); libs never read the language.
- **Breakpoints.** `mobile` is `max-width: 1279px`, `desktop` is `min-width: 1280px`
  (`tools/tailwind/theme.css`), and `useIsMobile` follows them.
- **Boundaries.** `eslint.config.mjs` gives every project one `type:*` tag. `type:fixture` (used by
  `apps/chat-overlay-sandbox`) may import shared, ui and hooks. The `@nx/enforce-module-boundaries`
  rule covers `**/src/**`, so stories in libs are checked under their lib's tag.
- **Build/CI.** `typecheck` and `lint` run on `--all` projects in the PR `typecheck` job.
  `typecheck:targets:test` guards against disabled typecheck targets. `nx.json` `production`
  already excludes `*.stories.*`, `.storybook/**` and `tsconfig.storybook.json` from production inputs.
- **Stories in lib builds.** `tools/vite-lib-tailwind-utilities.mjs` already excludes
  `*.stories.*` and `src/stories/**` from lib utilities. Only `libs/celebrations/tsconfig.lib.json`
  excludes stories from the TypeScript program (the 31 others do not), so `vite-plugin-dts` would emit
  declarations for any story added to them.

## Goals / Non-Goals

**Goals:**

- One Storybook, one config, no per-lib Storybook files, buildable from a clean checkout.
- Stories co-located with components, grouped by library, shown in light/dark, LTR/RTL, mobile/desktop.
- Stories type-checked, linted, built in CI, and never shipped in a published package.
- A mechanical way to prove "every exported UI component has a story" while the libs land one PR at a time.

**Non-Goals:** deployment, visual/interaction testing, composition, stories for `apps/chat`, changing lib
runtime code. See the proposal.

## Decisions

### D1. One app, `apps/storybook`, `type:fixture`, port 6010

```
apps/storybook/
  package.json          name "@epam/ai-dial-chat-storybook" (private), license, nx.tags ["type:fixture"], nx.implicitDependencies,
                        nx.targets overrides (port, outputs, inputs)
  .storybook/
    main.ts             story globs, framework, viteFinal
    preview.ts          kit styles, preview.css, globalTypes, decorators, viewport parameters
    preview.css         Tailwind entry (D3)
    theme/              load-dark-theme.ts (fetch + normalise, D4), apply-theme.ts (uses applyThemeColors)
    stories.mjs (+ .d.mts)  builds the `stories` array from the `libs/*` folders (D5); `.mjs` because Storybook loads
                        `main.ts` with native ESM, which needs an extension on relative imports
  tsconfig.json         references tsconfig.storybook.json
  tsconfig.storybook.json   includes .storybook/** and ../../libs/*/src/**/*.stories.{ts,tsx} (D8)
  README.md
```

`type:fixture` is the sandbox's tag: not shipped, allowed to import shared/ui/hooks, and it is covered by
`tools/module-boundaries.spec.mjs`'s rule that every project carries exactly one tag. The app has no `src`
of its own, so the module-boundary lint has nothing to check there; the stories are checked in their libs.

Port: celebrations docs and three browser specs already say 6010, so the shared app serves on **6010**
(explicit in the target options) rather than Storybook's default 6006. Output stays `storybook-static`
(already in `.gitignore`), now at `apps/storybook/storybook-static`.

`@nx/storybook/plugin` infers `storybook` and `build-storybook` for any project with a
`.storybook/main.*`. The package name, and so the Nx project name, is **`@epam/ai-dial-chat-storybook`**
(the issue's literal `nx storybook storybook` becomes `nx storybook @epam/ai-dial-chat-storybook`; the
directory stays `apps/storybook`). Task 1.1 confirms that Nx reports this name.

*Alternative:* tag `type:app`. Same permissions, but `type:fixture` signals "no product code" and matches
the only other non-product app. Either would pass; `type:fixture` chosen.

### D2. Resolution by export condition, no Vite config file, no aliases

`main.ts` passes no `viteConfigPath`, and the app contains no `vite.config.*`, so Storybook starts from
its own defaults (React plugin included) instead of a lib build config. `viteFinal` adds only:

```ts
resolve: { conditions: ['@epam/source', ...defaultClientConditions] },
plugins: [tailwindcss()],
```

`resolve.conditions` makes every `@epam/*` import land on `src` through the packages' own `exports`, which
is exactly what the libs' tests already do (`libs/celebrations/vite.config.mts` `mode === 'test'`). A new
cross-lib import needs no change. `nxViteTsPaths()` is *not* used: it maps the tsconfig `paths`, which are
wildcard sub-path entries, so it would not resolve bare names such as `@epam/ai-dial-chat-shared`.

Risk: celebrations also aliased `chat-shared`, with the comment that its published bundle imports `.scss`
modules that are not emitted to `dist`. With the condition active that import never reaches `dist`, so the
alias should be redundant; task 1.4 removes it and confirms, and records the cause if something still
needs it. Sub-entries (`@epam/ai-dial-chat-shared/file-manager`) resolve through the same condition.

**Third-party exception (task 6.3):** `attachment-canvas`'s PDF viewer imports two vendor stylesheets by subpaths the
packages do not list in `exports` (`@epam/ai-dial-react-pdf-highlighter/styles.css`,
`@epam/pdf-highlighter-kit/dist/pdf-highlight-viewer.css`). `main.ts` carries the same two aliases `apps/chat` and the lib
build carry; they point into `node_modules`, not at a workspace package.

**Confirmed (task 1.4):** with every `libs/*/dist` moved away, `nx build-storybook` ran as a single task (no lib
`build`) and bundled the celebrations stories with none of the four aliases, `chat-shared` included.

Dependencies that are not workspace packages (`sass` for `.module.scss`, the kit, `lottie-web`, the
OOXML/PDF engines in `attachment-canvas`) resolve from the root `node_modules` like in `apps/chat`.
Lib build plugins other than React/dts are absent (checked: every lib `vite.config.mts` imports only
`vite`, `@vitejs/plugin-react`, `vite-plugin-dts`, and `fs` in two), so nothing needs replicating. Task 1.4
re-checks this against the lib list at implementation time.

### D3. Tailwind as a host would build it

`preview.css` is a Tailwind v4 CSS entry, modelled on `apps/chat/src/tailwind.css` (not the celebrations
preview, which has no preflight because its scenes are overlays):

```css
@import 'tailwindcss/theme.css' theme(reference inline);
@import '../../../tools/tailwind/theme.css';
@import 'tailwindcss/preflight.css';
@import '../../../tools/tailwind/preflight-v3.css';
@import './base.css';                      /* html/body/#storybook-root colours + Inter, like apps/chat base.css */
@import 'tailwindcss/utilities.css' source(none);

@source '../../../libs/*/src/**/*.{ts,tsx}';                          /* includes stories */
@source '../../../node_modules/@epam/ai-dial-ui-kit/dist/components/**/*.js';
@source not '../../../libs/*/src/**/*.{spec,test}.{ts,tsx}';
@source not '../../../libs/*/src/**/tests/**';
```

Reasons: libs assume the host supplies preflight (their `dist/index.css` is utilities-only), so stories
rendered without it would not match `apps/chat`; the preview must load **after** the kit's `styles.css` so
utilities beat the kit's `@layer ui` rules, as in the app; and, unlike the app, it **must** scan stories
because stories use utilities directly. `libs/*/src` globbing replaces the per-lib `@source` list the
celebrations preview needed for its three sibling libs. `base.css` is a small Storybook-owned file because
`apps/chat/src/styles/base.css` sets `overflow-hidden` on `#root` and fixed app sizing that would clip
long-content stories; the font stack and colours are copied, with a comment naming the source.

One shared `preview.css` is also what `tailwind-css-first-config` already lists ("the Storybook preview
entries"), so the existing spec needs no change.

### D4. Theme: dark tokens fetched from a themes service, applied with the app's own function

The kit's own Storybook has no bundled dark palette either: its `ThemeColors` story fetches themes from the
URL in `VITE_THEME_COLORS_API_URL`. The shared Storybook does the same, with the same variable name.

- A `theme` toolbar global (`light` | `dark`). A global loader fetches `import.meta.env.VITE_THEME_COLORS_API_URL`
  once per session (the promise is cached), accepts either a bare array or `{ themes: [...] }`, and picks the
  theme whose `id` or `displayName` is `dark` (case-insensitive), reading its `colors` map (token name to
  value), as the kit's story does.
- A global decorator applies it to `document.documentElement` (the preview iframe's root, so portal content
  such as popups, tooltips and menus is themed too): for `dark` it calls `applyThemeColors(root, colors)` and
  sets `color-scheme: dark`; for `light` it calls `applyThemeColors(root)` (removes only what it wrote)
  and `color-scheme: light`. The light palette is the fallback inside `tools/tailwind/theme.css`, so `light`
  needs no data.
- `applyThemeColors` is the function `ThemeProvider` uses, exported from `@epam/ai-dial-chat-hooks/utils`
  (`libs/chat-hooks/src/shared/theme-colors.ts`). A `type:fixture` project may import hooks libs, so
  Storybook reuses it instead of re-implementing the `--<key>` mapping. It does not import `ThemeProvider` or
  anything in `apps/chat`.
- **When the URL is unset, the request fails, or the response has no `dark` theme**, selecting `dark` leaves the
  light tokens in place, sets `color-scheme: dark` only, and logs one `console.warn` naming the variable.
  Nothing else fails: `build-storybook` never needs the variable (the fetch is a runtime browser request, the
  URL is only inlined), so CI needs no secret, and every story still renders in light.
- `apps/storybook/.env.template` documents `VITE_THEME_COLORS_API_URL`; a developer copies it to the
  untracked `.env.local`. The README states that dark mode needs it.

*Trade-off accepted:* dark mode depends on a reachable service and a CORS-enabled response, so dark is not
reproducible offline or in a plain CI build and cannot be asserted by a browser test against the static build.
*Alternatives considered:* a committed snapshot of the dark palette (reproducible, but a second copy to keep in
sync with the themes service); a snapshot used as the fallback when the URL is unset (rejected as more code for
a convenience).

### D5. Grouping by library through generated `stories` entries

`stories.mjs` reads the `libs/*` directories whose `src` tree contains a `*.stories.ts(x)` file and returns
`{ directory: '../../../libs/<lib>/src', files: '**/*.stories.@(ts|tsx)', titlePrefix: '<Lib Name>' }`
for each, where `Lib Name` is the folder title-cased (`chat-shared` -> `Chat Shared`). A new lib with stories
appears without editing the Storybook config (its first story needs a Storybook restart); a lib without stories
adds nothing, which also avoids one "No story files found" warning per empty pattern.

Titles: a story file SHOULD omit `title` so Storybook derives it from the path under the lib's `src`
(prefix + folders + file). Celebrations' explicit titles (`Halloween/Scenes`, `New Year/Scenes`, `Packs/...`,
`Playground`) are kept as-is and get the prefix, so their IDs become `celebrations-halloween-scenes--cat`
etc. The README documents the convention (D11).

### D6. Toolbar: direction and viewport

- `globalTypes.direction` (`ltr` | `rtl`): a decorator sets `document.documentElement.dir` and `lang` on the
  preview iframe's `<html>`, as `apps/chat` does. Libs do not read the language, so `dir` is the only input.
  Components using logical Tailwind classes flip with no story code.
- Viewports use Storybook 10's built-in viewport tool (no addon): `mobile` 390x844 and `desktop` 1440x900
  (the sizes the celebrations baseline matrix already uses; both are inside the `mobile` / `desktop`
  breakpoint ranges 1279/1280, so media queries and `useIsMobile` follow the frame).
- `parameters.layout: 'fullscreen'` is *not* global (celebrations sets it per story); the default
  `centered` is wrong for panels and pages, so the default is `padded` and stories override it.

### D7. Accessibility tooling and test runner are out of scope

The issue's `@storybook/addon-a11y` item is **deferred to a separate task** (its own OpenSpec change):
no addon, no axe configuration and no `parameters.a11y` are added here. Nothing in this change prevents it:
the addon registers in `main.ts` and needs no story changes. Component accessibility stays covered by the
libraries' own tests and the `a11y` rules, and the stories are written to be usable with keyboard and screen
reader as the components already are.

`test-storybook` (the issue's optional item) is not adopted: neither `@storybook/test-runner` nor
`@storybook/addon-vitest` is installed, and the PR already needs a build gate more than a runtime gate.
The `build-storybook` target stays the gate. Follow-up option: `@storybook/addon-vitest` reusing the
workspace Vitest 4.

### D8. Stories are excluded from library builds; type-checked in one project

- **Exclusion.** Every `libs/*/tsconfig.lib.json` gets the same `exclude` entries celebrations has
  (`**/*.stories.{ts,tsx,js,jsx}` and `src/stories/**`). A node test in `tools/`
  (`tools/lib-stories-excluded.spec.mjs`, run by an npm script and the PR `packed_libs` job next to the
  other tool specs) fails for any `tsconfig.lib.json` that lacks them. `src/stories/**` is excluded
  because celebrations keeps story-only helpers there (`StoryHostPage.tsx`, `pack-story-loaders.ts`); the
  rule is "story-only code lives in `*.stories.tsx` or `src/stories/`".
- **Type-check.** Stories need `@storybook/react-vite` types and `moduleResolution: bundler` with the
  `@epam/source` condition. `apps/storybook/tsconfig.storybook.json` includes `.storybook/**`,
  `../../libs/*/src/**/*.stories.{ts,tsx}`, `../../libs/*/src/stories/**` and `../../libs/*/src/test-utils/**` (the same top-level folder the ship guard excludes, so a fixture is never story code to one config and lib source to the other), and lists each
  lib's `tsconfig.lib.json` under `references` (the project is composite, so a story importing a lib source file otherwise fails with
  TS6307; `tools/lib-stories-excluded.spec.mjs` fails for a lib with components that is missing from the references or from `nx.implicitDependencies`). The `@nx/js/typescript`
  plugin infers a `typecheck` target from `apps/storybook/tsconfig.json`; the PR's
  `run-many -t typecheck --all` then covers every story, and the "disabled typecheck targets" guard
  (`typecheck-targets.spec.mjs`) must still pass. It replaces
  `libs/celebrations/tsconfig.storybook.json`, so no lib needs a storybook tsconfig.
- **Lint.** Stories sit under each lib's `src`, so the lib's own ESLint config and the boundary rule apply.
  The celebrations ignore of `.storybook` / `storybook-static` in its `eslint.config.mjs` is deleted with
  the folder; `apps/storybook/eslint.config.mjs` lints `.storybook`.
- **Nx inputs.** `production` already excludes stories and `.storybook`, so a story edit does not
  invalidate a lib's `build`, `test` or publish. `build-storybook` (declared in `apps/storybook/package.json`
  `nx.targets`) uses `inputs`: `default`, `{workspaceRoot}/libs/*/src/**/*`, `{workspaceRoot}/tools/tailwind/**/*`,
  `{workspaceRoot}/libs/*/package.json` and `{ externalDependencies: ["storybook", "@epam/ai-dial-ui-kit"] }`,
  and **does not** `dependsOn: ^build`, which is what makes "no lib build needed" true. The project lists the
  UI libs (by Nx project name; `libs/usage-dashboard` is named `usage-dashboard`, not `@epam/ai-dial-usage-dashboard`) under `nx.implicitDependencies` so `nx affected` reruns it when a lib changes (the graph sees no
  import edge: the app has no source). The `^typecheck` default for `typecheck` follows the same list.

### D9. CI: one `build_storybook` job

`pr.yml` gets a `build_storybook` job (`needs: changes`, `if: !cancelled() && needs.changes.outputs.storybook != 'false'`,
same checkout/setup/`npm ci` steps as the `typecheck` job) running
`npm exec nx run @epam/ai-dial-chat-storybook:build-storybook`. This replaces the commented `build_celebrations_storybook`
block. The reason the old job was shelved was that it cost a runner and mostly failed on celebrations-only
causes; with 28 libs a lib change is far more likely to break a story than before, and the same build is the
only thing that catches Storybook-specific failures (bad import, CSS, Vite error) the TypeScript check cannot.
Nx caching keeps unchanged PRs cheap. No artifact upload and no deployment.

The `changes` job sets `storybook` when a changed file is under `libs/`, `apps/storybook/` or `tools/tailwind/`, is a root
`package.json` / `package-lock.json`, or is `pr.yml` itself (the `build-storybook` `inputs`); it fails open to `true`. Docs-only and
app-only PRs skip the job.

### D10. Coverage is measured by exports, enforced with a ratchet

The issue's per-lib counts are file counts and already differ from the tree. The contract is instead:
*every component a lib exports from its `src/index.ts` (and its `exports` sub-entries) has a story that
references it*. `scripts/validate-story-coverage.mjs` (`npm run validate:stories`, with a spec in
`scripts/`) does:

1. For each lib in scope, load its entry points with the TypeScript API and list exports whose type is a
   React component (function/class component, `forwardRef`, `memo`); hooks, types, enums, constants and
   utilities are ignored.
2. A component is covered when some `*.stories.{ts,tsx}` in that lib imports it or names it as `component:`.
3. Compare with `apps/storybook/story-coverage.baseline.json`, a per-lib list of components that are still
   uncovered or exempt (`{ "name", "reason" }` for exemptions such as provider-only components). The script
   fails when a component is uncovered and not in the baseline (a new component shipped without a story), and
   when a baseline entry has become covered (so the baseline can only shrink).

This is what lets "PRs per library" land safely: the first PR seeds the baseline with every uncovered
export, each lib PR deletes its entries, and the last PR leaves only reasoned exemptions. It also generalises
celebrations' `story-coverage.spec.ts`, which stays (it checks scenes and decor behaviours, not components).
`validate:stories` is added to the PR `validate_agent_docs` job next to `validate:specs`.

In-scope libs (28): attachment-canvas, attachment-input, builder-form, catalog, celebrations, chat-shared,
conversation-input, conversation-messages, conversation-panel, conversation-stages, mcp-apps,
navigation-panel, onboarding-tour, projects, prompt-editor, prompts, publish-panel, quotations,
scheduled-tasks, settings-panel, share, sidebar, skill-editor, skills, source-panel, starter-buttons,
toolset-editor, usage-dashboard. Out of scope (no components): chat-api-client, chat-hooks, chat-overlay,
visualizer-connector. `onboarding-tour` and `projects` are additions to the issue's list.

Stories follow the isolation rule: data, callbacks and providers are props or mocks; no `@epam/ai-dial-chat-api-client`,
no `apps/chat` import, no `fetch` to `/api`, no storage keys, no analytics. Required states per component, when
the component has them: default, empty, loading (kit `SkeletonShimmer`, driven by the lib's own `isLoading`,
following `.claude/rules/loading-skeleton.md`), error, disabled, long content / overflow, and one story per customization surface (`*Colors`,
`*ClassName`/`*Typography`, `*Styles`, `*Labels`, render-changing props), as `.claude/rules/storybook-stories.md`
requires. Light/dark and LTR/RTL come from the toolbar, not duplicated stories.

Type-level constraint inherited from the boundary rule: a story in a `type:shared` lib (`chat-shared`) may
import only shared libs, so its stories use kit components and local fixtures; stories in `type:ui` libs may
import other ui libs, shared and hooks types, but never the API client.

### D11. Docs

- `apps/storybook/README.md`: purpose, commands, ports, toolbar, "Writing stories" (location
  `libs/<lib>/src/**/<Component>.stories.tsx`, title convention D5, required states, isolation rule,
  no `title` collisions across libs because of prefixes, how to add a decorator, what to do when a story
  needs a provider).
- `docs/architecture.md`: replace the "Storybook 10 | Lib-local catalogue" tooling row, the celebrations
  library-table sentence ("covered by a lib-local Storybook"), the Styling bullet ("the celebrations
  Storybook"), add the app to the `apps/` tree and to the Module boundary section (`type:fixture` list).
- Root `README.md`: the commands/port table and the tech-stack list.
- `libs/celebrations/README.md`: the "Storybook" section and the port-6010 note.
- `scripts/validate-docs.mjs` requires every app to carry a `README.md` with an H1 equal to its package name.
- Specs: delta specs in this change; `openspec/config.yaml` "Libraries/Architecture" lists get one line each
  when the change is archived.

## Risks / Trade-offs

- [One bundle for 28 libs is slow to start/build] -> Storybook builds stories lazily per file in dev; Nx
  caching covers CI. If the cold build exceeds a budget (task 1.7 records the time), split stories by
  composition later, which this layout does not preclude.
- [Heavy libs break the bundle] (`attachment-canvas` OOXML/PDF/Monaco-style engines, workers) -> they are
  already dynamically imported in the app; per-lib slices add stories lazily, and a lib whose engine needs a
  Vite plugin the app has but Storybook lacks is handled in that lib's slice, adding the plugin once to
  `viteFinal`.
- [Dark mode needs a reachable themes service] -> light always works and the build needs no secret; the
  fallback is a single warning (D4). A committed snapshot remains an option if offline dark becomes a
  requirement.
- [Story IDs change for celebrations] -> only repo-internal consumers; all updated in the same slice and
  verified by running the browser targets.
- [A story imports host code] -> boundary lint blocks `apps/chat` and the API client imports for `type:ui`
  and `type:shared` libs; storage/`fetch` use is a review item, listed in the README and the PR checklist
  (`code-review-and-quality`).
- [`implicitDependencies` on 28 libs makes every lib change "affect" `@epam/ai-dial-chat-storybook`] -> intended: that is
  what triggers the build; the cost is one cached task.

## Migration Plan

1. Create the app and prove it on a throwaway story, then migrate celebrations (their stories exercise
   the hardest requirements: Lottie, anchors, composer fixtures from sibling libs).
2. Re-point browser targets and run them; delete the lib-local config in the same commit as the move so
   there is never a second Storybook.
3. Add CI, the stories-excluded spec and the coverage check with a seeded baseline.
4. Per-lib slices shrink the baseline. Each slice is independently mergeable.

Rollback: see the proposal.

## Open Questions

1. **CI trigger.** Run `build_storybook` on every code PR (simplest, cached) or only when `libs/**`,
   `apps/storybook/**`, `tools/tailwind/**` or lockfiles change (the `changes` job would grow a third output)?
   Default: every code PR, revisit if the job is slower than the `typecheck` job.
2. **Themes URL.** Which URL do contributors use for `VITE_THEME_COLORS_API_URL` (the themes service the kit's
   Storybook uses, or this repo's own `apps/chat-api` theme catalog)? It is not recorded in either repository.
   Default: document the variable only, no value, and confirm the response shape (`id`/`displayName` and
   `colors`) against the chosen service in task 1.5.
3. **Coverage granularity.** Is "every exported component has a story" enough, or should sub-components
   (non-exported) of the large libs (catalog 81 `.tsx`) also be covered? Default: exports only.
