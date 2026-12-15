# @epam/ai-dial-chat-storybook

The one Storybook for every UI library under `libs/`. Stories live next to the
components they document (`libs/<lib>/src/**/*.stories.tsx`); this app only
holds the configuration: how stories are found, how they are styled, and the
toolbar (theme, direction, viewport). It is private, not published and not
deployed.

## Run it

From the repository root, after `npm ci`:

```sh
npm exec nx storybook @epam/ai-dial-chat-storybook
```

Open <http://localhost:6010>. The first start pre-bundles dependencies and
takes a while; later starts reuse the cache. No library needs to be built
first: workspace packages resolve to their `src` through the `@epam/source`
export condition each library declares.

| Task                                                 | Command                                                              |
| ---------------------------------------------------- | -------------------------------------------------------------------- |
| Develop with hot reload (port 6010)                  | `npm exec nx storybook @epam/ai-dial-chat-storybook`                 |
| Static build into `apps/storybook/storybook-static`  | `npm exec nx build-storybook @epam/ai-dial-chat-storybook`           |
| Serve the static build                               | `npm exec nx static-storybook @epam/ai-dial-chat-storybook`          |
| Type-check configuration and every library's stories | `npm exec nx typecheck @epam/ai-dial-chat-storybook`                 |
| Lint configuration                                   | `npm exec nx lint @epam/ai-dial-chat-storybook`                      |
| Unit tests of the configuration                      | `npm run test:file -- apps/storybook/.storybook/tests/theme.spec.ts` |

Pass Storybook flags after `--`, for example `npm exec nx storybook @epam/ai-dial-chat-storybook -- --ci`
to start without opening a browser.

## What you see

The sidebar groups stories by library: `libs/chat-shared` appears as **Chat
Shared**, `libs/celebrations` as **Celebrations**, and so on. A library shows
up as soon as one `*.stories.ts(x)` file exists under its `src`; the first
story of a library needs a Storybook restart to be picked up.

The preview is styled the way a host application is: Tailwind v4 with
preflight, the kit's `styles.css`, the Inter font and the theme tokens of
`tools/tailwind/theme.css`.

### Toolbar

| Control   | What it does                                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Theme     | `Light` uses the fallbacks in `tools/tailwind/theme.css`. `Dark` applies a palette fetched from a themes service (see below).        |
| Direction | `LTR` / `RTL` set `dir` (and a matching `lang`) on the preview's `<html>`, as `apps/chat` does. Components flip through logical CSS. |
| Viewport  | `Mobile` is 390x844 and `Desktop` is 1440x900. Both sit inside the `mobile` (max 1279px) and `desktop` (min 1280px) breakpoints.     |

Theme and direction are written to the preview's `<html>`, so popups, menus and
tooltips rendered into portals are themed and mirrored too.

### Dark theme

The repository ships light fallbacks only, so the dark palette is fetched at
runtime, the same way the UI kit's own Storybook does it:

```sh
cp apps/storybook/.env.template apps/storybook/.env.local
```

Set `VITE_THEME_COLORS_API_URL` in `.env.local` to the themes catalog of a
themes service: the **`config.json`** file, for example
`https://<themes-host>/config.json`, not the host root (that serves a listing
of icon files). The catalog returns either an array of themes or
`{ "themes": [...] }`. Each theme has an
`id` or `displayName` and a `colors` map (token name to CSS value). The theme
named `dark` is applied as `--<token>` custom properties on `<html>` through
`applyThemeColors` from `@epam/ai-dial-chat-hooks/utils`, the function the
chat's `ThemeProvider` uses. Restart Storybook after changing `.env.local`:
Vite reads it at startup.

Without the variable, with an unreachable service or without a `dark` theme,
selecting **Dark** keeps the light tokens and logs one `console.warn` that
names the cause. The
build never needs the variable, so CI needs no secret. The service must allow
cross-origin requests from the Storybook origin.

## Writing stories

The conventions (location, titles and IDs, layout and viewport, states,
fixtures, isolation, verification) live in one place, the
[`storybook-stories` skill](../../.claude/skills/storybook-stories/SKILL.md).
In short:

- A story sits next to its component as
  `libs/<lib>/src/**/<Component>.stories.tsx`; story-only helpers and
  fixtures go in `src/stories/`.
- Leave `title` out: the path under the library's `src` gives the title, and
  the library prefix (`Chat Shared`, ...) is added for you.
- A story passes data and callbacks as props or local mocks and is linted
  under its library's boundary tag, like the library's own code.
- **Stories are not shipped only if the library excludes them.** Today only
  `libs/attachment-canvas` and `libs/celebrations` do. The first story in any
  other library adds `src/stories/**` and `**/*.stories.*` to that library's
  `tsconfig.lib.json` `exclude` and to the `ignoredFiles` of its
  `@nx/dependency-checks` lint rule.

### Type-checking a new library's stories

`tsconfig.storybook.json` lists each library's `tsconfig.lib.json` under
`references`, so a story can import a library's source without that file
being re-checked here. When a story imports a library that is not listed,
`tsc` reports `TS6307`; add the library's `tsconfig.lib.json` to
`references` (and to `nx.implicitDependencies` in this app's `package.json`
so `nx affected` rebuilds Storybook when the library changes).

## How it is wired

| File                       | Role                                                                                                 |
| -------------------------- | ---------------------------------------------------------------------------------------------------- |
| `.storybook/main.ts`       | Story globs, `@epam/source` resolution, React and Tailwind Vite plugins, two PDF-viewer CSS aliases. |
| `.storybook/stories.mjs`   | Builds one `{ directory, files, titlePrefix }` entry per library that has stories.                   |
| `.storybook/preview.ts`    | Imports the Inter font, the kit styles and `preview.css`; declares the toolbar and decorators.       |
| `.storybook/preview.css`   | Tailwind entry, modelled on `apps/chat/src/tailwind.css`, scanning every `libs/*/src` incl. stories. |
| `.storybook/base.css`      | `html`/`body` colours and font, as `apps/chat/src/styles/base.css` without its fixed sizing.         |
| `.storybook/theme/`        | Dark palette loader (`load-dark-theme.ts`) and `apply-theme.ts`.                                     |
| `.storybook/decorators.ts` | Theme and direction decorators and the loader that fetches the dark palette.                         |
