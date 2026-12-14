## Why

[Issue #9091](https://github.com/epam/ai-dial-chat/issues/9091) (technical debt, P3). Storybook exists for
one library only. `libs/celebrations/.storybook/main.ts` borrows the library's own `vite.config.mts`
and patches it by hand: it turns library mode off, strips the `vite:dts` and `lib-tailwind-utilities`
plugins, and aliases four workspace packages (`chat-shared`, `conversation-input`, `attachment-input`,
`starter-buttons`) to `src/index.ts`. Copying that into the other 27 UI libraries would multiply the
hand-written aliases and a stripping list that must track every lib's build plugins. There is also no
single place to browse, review or visually check the components the libraries ship, in light and dark
themes and in RTL.

The libraries already make one shared setup cheap:

- Every lib's `vite.config.mts` imports only `vite`, `@vitejs/plugin-react` and `vite-plugin-dts`;
  none needs a special plugin, worker or `define`, so one Vite config covers all of them.
- All 31 lib `package.json` files expose an `@epam/source` export condition and `tsconfig.base.json`
  sets it as a `customCondition`, so one `resolve.conditions` entry resolves every `@epam/*`
  package from source on a clean checkout.
- Tailwind is v4 and CSS-first: one theme (`tools/tailwind/theme.css`), no `tailwind.config.js`, and
  the celebrations preview already shows the pattern for compiling utilities in Storybook.

## What Changes

- **New app `apps/storybook`** (Nx project, tag `type:fixture`, port 6010): one Storybook 10
  (`@storybook/react-vite`) whose `main.ts` discovers `libs/*/src/**/*.stories.@(ts|tsx)` and groups
  stories by library through a per-lib `titlePrefix`. No `viteConfigPath`, no borrowed lib config, no
  per-lib alias: `resolve.conditions: ['@epam/source', ...]` plus `@tailwindcss/vite`.
- **Preview**: the kit's `styles.css`, a `preview.css` that behaves like a host (Tailwind preflight,
  the shared theme, scanning every lib's `src` including stories), and toolbar globals for **theme**
  (light/dark), **direction** (`ltr`/`rtl` on `<html>`) and **viewport** presets matching the
  `mobile`/`desktop` breakpoints. The dark palette is fetched at runtime from the URL in
  `VITE_THEME_COLORS_API_URL` and applied with the app's own `applyThemeColors`, as the kit's Storybook
  does, because no dark palette exists in this repo or in the kit package. Without the variable, dark falls
  back to the light tokens with one console warning.
- **Stories never ship**: only `libs/celebrations/tsconfig.lib.json` excludes stories today, so every
  other lib's `tsconfig.lib.json` gains the same exclusions, guarded by a tooling spec.
- **Stories are type-checked and linted** through `apps/storybook/tsconfig.json` (one project that
  includes every lib's stories) and each lib's existing ESLint config, with no per-lib
  `tsconfig.storybook.json`.
- **Migrate celebrations**: move its Storybook to the shared app; delete
  `libs/celebrations/.storybook`, `tsconfig.storybook.json` and its `tsconfig.json` reference; point the
  `build-storybook` dependency of the seven browser-test targets, `storybook-harness.mjs`, the two
  port-6010 specs and every hard-coded story ID (new `celebrations-` prefix) at the shared build.
- **CI**: a `build_storybook` job in the PR workflow runs `nx build-storybook storybook`, replacing the
  disabled celebrations-only job and the rule that no PR job builds Storybook.
- **Story coverage**: a check (`npm run validate:stories`) that every component a lib exports from
  `src/index.ts` has a story, with a shrink-only baseline so the 27 libraries can land in separate PRs
  and no new component can ship without a story.
- **Story coverage for every UI library** (follow-up slices, one PR per lib or small group): default
  story plus key states in each of the 27 other libraries.
- **Docs**: `apps/storybook/README.md` with a "Writing stories" section, `docs/architecture.md`, the
  root `README.md`, `libs/celebrations/README.md`, and the two celebration specs.

No **BREAKING** change for consumers: no published package changes. Story IDs of celebrations change
(prefix `celebrations-`), which affects only the repo's own browser specs, updated in the same change.

## Review of the issue

The proposal is sound: one app, co-located stories, no composition. The review below corrects the parts
of the issue that no longer match the repository, so the change does not reproduce them.

| Issue says | Repository today | Handled as |
| --- | --- | --- |
| `apps/storybook/tailwind.config.js` with `presets`; "22 of 24 lib `tailwind.config.*` files are identical" | No `tailwind.config.*` exists anywhere; Tailwind v4 is CSS-first and `tailwind-css-first-config` forbids config files | Tailwind via `@tailwindcss/vite` and a CSS entry importing `tools/tailwind/theme.css` (design D3) |
| `nxViteTsPaths()` / `vite-tsconfig-paths` resolves every lib from source | `tsconfig.base.json` has one bare `@epam/*` path; the rest are `…/*` wildcards, so bare package names do not resolve through it | `resolve.conditions: ['@epam/source']`, which all 31 libs already expose (D2) |
| Theme "light/dark via the existing theme tokens" | Tokens are CSS variables set at runtime by `ThemeProvider` from the themes catalog; neither the repo nor the kit contains a dark palette (the repo has light fallbacks and a test fixture with 11 dark tokens) | Dark tokens fetched from `VITE_THEME_COLORS_API_URL` like the kit's Storybook, applied with `applyThemeColors` from `@epam/ai-dial-chat-hooks/utils` (D4) |
| Its "own Vite config (react + tsconfig paths)" | Storybook's React framework already adds the React plugin; no lib needs any other plugin | No `vite.config.*` in the app; `viteFinal` only (D2) |
| Run `build-storybook` in the PR workflow | The `celebrations-library` spec says no PR job SHALL run it (the job was disabled as noise for one lib) | That requirement is modified; the shared build is cheaper to justify and gets a path/cache strategy (D9) |
| Make every `tsconfig.lib.json` exclude stories | Only celebrations does; 31 others do not | Task plus a guard spec (D8) |
| Add the app to `docs/architecture.md` and root `README.md` | Both mention only the celebrations Storybook (architecture "Tooling" row, library table, Styling section) | Docs slice rewrites those mentions (D11) |
| Coverage list of 26 libs with component counts | `onboarding-tour` (5 `.tsx`) and `projects` (10) ship UI and are missing; counts are lower than actual `.tsx` files (catalog 81, chat-shared 40 vs 48, 25); `ai-dial-kit`, `deployment-creation-form` and `editor-builder` are not tracked projects | 28 libraries in scope; coverage measured by exports, not file counts (D10) |
| `test-storybook` "if adopted" | Neither `@storybook/test-runner` nor `@storybook/addon-vitest` is installed | Not adopted here; a non-goal with a follow-up path (D7) |
| Port | Celebrations README, three browser specs and the `celebrations-library` spec assume port 6010 | Keep 6010 (D1) |

## Capabilities

### New Capabilities

- `shared-storybook`: the shared Storybook app: structure, source resolution, preview styling, theme /
  direction / viewport toolbar, library title grouping, the rule that stories
  never ship or import host code, type-checking and linting of stories, the PR build, and the
  story-coverage check.

### Modified Capabilities

- `celebrations-library`: the Storybook requirement now describes the stories living in the shared
  app and the CI build; the "CI does not build Storybook" rule is removed.
- `celebration-migration-baseline`: browser baselines run against the shared static Storybook build and
  its prefixed story IDs.

## Impact

- **New:** `apps/storybook/` (`package.json`, `project.json` overrides in `package.json` `nx`,
  `.storybook/{main,preview}.ts`, `.storybook/preview.css`, theme maps, `tsconfig*.json`, `README.md`),
  `scripts/validate-story-coverage.mjs` (+ spec, baseline file), a `tools/` spec for story exclusion.
- **Libs:** every `libs/*/tsconfig.lib.json` (exclude stories); `libs/celebrations` loses
  `.storybook`, `tsconfig.storybook.json`, its `tsconfig.json` reference and `eslint.config.mjs` ignore
  lines; its `package.json` targets and `browser-tests/*` change; later slices add `*.stories.tsx` to
  each UI lib. No lib source, props or exports change.
- **Root:** `package.json` (scripts), `package-lock.json`,
  `nx.json` (`production` input exclusion for `apps/storybook` stays valid; `build-storybook` inputs),
  `knip.ts` (already ignores stories and `.storybook`), `.github/workflows/pr.yml`.
- **Module boundaries:** `apps/storybook` is `type:fixture` (may import shared, ui, hooks). Stories
  inherit their lib's tag, so a story in `libs/chat-shared` (`type:shared`) may import only other
  shared libs, and a story in a `type:ui` lib may not import `apps/chat` or the API client. No
  constraint is widened.
- **Library isolation:** stories receive data and callbacks as props or mocks; nothing in a lib changes
  to serve Storybook, and the app imports no app context, `server-api` or generated client.
- **Docs:** `docs/architecture.md`, root `README.md`, `libs/celebrations/README.md`, new
  `apps/storybook/README.md`, `.claude/skills/*` mentions of "the celebrations Storybook" if any are
  literal paths. `npm run validate:docs` and `npm run validate:specs` must pass.
- **Bundle / runtime:** none; Storybook is not part of any shipped artifact or Docker image.
- **i18n / RTL:** the app has no product strings (story labels stay English, as lib defaults
  are); RTL becomes *reviewable* here, which is the point.

## Non-goals

- Deploying or publishing the built Storybook.
- Visual-regression or interaction testing (`test-storybook`, `@storybook/addon-vitest`, Chromatic).
- Storybook composition (`refs`); it stays an option for a lib with an incompatible build.
- Stories for libs without UI (`chat-api-client`, `chat-hooks`, `chat-overlay`, `visualizer-connector`)
  or for `apps/chat` components.
- Changing any lib's runtime code, props, exports or styles to suit Storybook.
- Accessibility tooling (`@storybook/addon-a11y`, axe rules, a blocking ruleset): a separate task and
  OpenSpec change (design D7).

## Alternatives considered

1. **One Storybook per lib (copy celebrations).** 28 configs, each with its own alias and plugin
   stripping. Rejected: it is the problem statement.
2. **Storybook composition (`refs`).** One manifest and build per lib plus a host that stitches them;
   needs every lib to run standalone and multiplies CI builds. Rejected as the default; remains a
   per-lib escape hatch.
3. **Stories inside `apps/storybook`.** One tree, trivial config, but stories drift away from the
   component they document and from `README`/`dial-*` class contracts. Rejected for the issue's
   co-location.
4. **`nxViteTsPaths()` for resolution** (the issue's proposal). Resolves only the wildcard `…/*` paths
   in `tsconfig.base.json`, not bare package names. Rejected for the `@epam/source` condition.

## Acceptance criteria

- `npm exec nx storybook storybook` serves one Storybook on port 6010 that lists stories from every
  UI library, grouped by library, on a clean checkout with no `dist` built.
- The theme toolbar switches light/dark (dark when `VITE_THEME_COLORS_API_URL` is set) and the direction toolbar switches LTR/RTL for every story; the
  viewport toolbar offers `mobile` and `desktop`.
- No `.storybook` folder or `tsconfig.storybook.json` remains under `libs/*`, and no
  `*.stories.*` file is in any lib's `dist` or type declarations.
- `npm exec nx build-storybook storybook` succeeds and runs in the PR workflow; a story with a syntax,
  import or CSS error fails the PR.
- The celebrations browser targets (`test-baseline-browser`, `test-cat-borrow-browser`, ...) pass
  against the shared build.
- `npm run validate:stories` passes, and fails for a newly exported component without a story.
- Every UI library listed in the design has stories for its exported components (final slice).
- `npm run validate:docs`, `npm run validate:specs`, lint, typecheck and `node --test
  tools/module-boundaries.spec.mjs` pass.

## Rollback

Slice 1 is additive apart from the celebrations move; reverting it restores
`libs/celebrations/.storybook` from git. Later slices only add `*.stories.tsx` and shrink the coverage
baseline, so any one of them can be reverted alone.
