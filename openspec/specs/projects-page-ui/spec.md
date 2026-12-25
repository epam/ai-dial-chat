# projects-page-ui Specification

## Purpose

The flag-gated `/projects` page and the host-agnostic `@epam/ai-dial-projects` lib: data ownership in the app, search with highlight, client-side sort, content states, i18n, and the mobile-first, RTL and WCAG 2.1 AAA requirements.
## Requirements
### Requirement: Projects page renders behind the projectsEnabled flag

The application SHALL register `ROUTES.Projects` (`/projects`) in `apps/chat/src/app/app.tsx` as a lazy-loaded `ProjectsPage` (`apps/chat/src/pages/ProjectsPage/ProjectsPage.tsx`), using the `RouteErrorBoundary` + `Suspense` + `RouteFallback` wrapper. The route is registered unconditionally. The page SHALL read `useFeatureFlag('projectsEnabled')` and render `NotFoundPage` (`apps/chat/src/pages/NotFound/NotFound.tsx`) when the flag is not `true`. This is the same guard `ScheduledTasksPage` applies (`apps/chat/src/pages/ScheduledTasksPage/ScheduledTasksPage.tsx`).

**Feature flag:** `projectsEnabled` (registry key `features.projectsEnabled`, default `false`, role restriction via `PROJECTS_ENABLED_ROLES`). **RTL impact:** see the RTL requirement. **i18n impact:** see the i18n requirement.

#### Scenario: Flag on renders the page

- **WHEN** `projectsEnabled` is `true` and the user navigates to `/projects`
- **THEN** the lazy-loaded `ProjectsPage` mounts and renders the `Projects` lib component

#### Scenario: Flag off renders NotFound without requesting projects

- **WHEN** `projectsEnabled` is not `true` and the user navigates directly to `/projects`
- **THEN** the page renders the `NotFound` content, and `ProjectsApi.listProjects` is not called

#### Scenario: Page is lazy-loaded

- **WHEN** the JS bundle is evaluated without navigating to `/projects`
- **THEN** neither `ProjectsPage` nor `@epam/ai-dial-projects` is in the initial bundle

### Requirement: The app owns project data through useProjects

Data state SHALL be owned by the shared `useProjects(client, enabled: boolean)` hook (`libs/chat-hooks/src/project/use-projects.ts`), which the page calls with the app's `projectsClient` (`apps/chat/src/hooks/projects/projects-client.ts`). No new React context is introduced, because only the page consumes the data.

The hook calls `listProjects({ signal })` from `apps/chat/src/server-api/projects.api.ts`. That wrapper calls `projectsApi.listProjects(...)` on the `ProjectsApi` instance exported from `apps/chat/src/server-api/api-client.ts`; no `fetch` and no `base.ts` helper is used. The hook maps each `ProjectDto` through `mapProjectDtoToItem` (`libs/chat-hooks/src/project/project-mapping.ts`), which maps `ProjectSource` onto the lib's `ProjectSource`.

The hook returns `{ projects, incompleteSources, isLoading, hasError, retry }`:

- It fetches inside `useEffect` with an `AbortController`, and aborts on unmount or when `enabled` turns false. A cancelled request never sets state.
- `isLoading` is derived, not stored: it is `true` whenever `enabled` is `true` and no result answers the current reload token. An enabled page is therefore loading from its first enabled render, including the render where the app config first becomes ready, and never momentarily shows the empty state.
- `retry` is a stable `useCallback` that re-runs the fetch.
- While `enabled` is `false`, the hook sends no request.

**Live updates.** When the client provides `watchProjects` and a load succeeded with at least one project, the hook SHALL open `watchProjects(ids, signal)`. `ids` are the first `PROJECTS_WATCH_MAX_IDS` (1000) listed ids in list order. The hook SHALL apply every decoded `ProjectWatchEvent` through the pure reducer `applyProjectEvent` (`libs/chat-hooks/src/project/project-events.ts`):

- `UPDATE` or `CREATE` for a listed id sets that item's `updatedAt` to the larger of its current value and the event `timestamp`;
- `DELETE` for a listed id removes the item;
- an event for an unlisted id changes nothing;
- when nothing changes, the reducer returns the same `projects` reference.

**Subscription key.** The watch is keyed on the sorted, joined id set. It is reopened only when that set changes through a load, a retry or a silent refresh. A `DELETE` does not reopen it. Unmount, `enabled` turning `false`, or a key change aborts the open stream.

**Failures:**

- If opening the watch fails (rejected promise or non-2xx), live updates stay off for the rest of the visit. There is no retry, no error state and no user-visible message.
- If an open stream ends or errors, the hook reconnects after 1, 2, 4, 8 and 16 seconds. After the last failed attempt, live updates stay off.
- After a successful reconnect, the hook reloads the list silently. `isLoading` stays `false`, the current `projects` stay visible until the new result replaces them, and a failed silent reload keeps the current list without entering the error state.

#### Scenario: Successful load populates the list

- **WHEN** the page mounts with the flag on and `listProjects` resolves with three items
- **THEN** `isLoading` goes from `true` to `false`, `projects` has three mapped items, and `hasError` is `false`

#### Scenario: The first enabled render is already loading

- **WHEN** the hook first renders with `enabled: false` (app config not ready) and then with `enabled: true`
- **THEN** every render with `enabled: true` reports `isLoading: true` until the response arrives

#### Scenario: Unmount aborts the request

- **WHEN** the page unmounts while `listProjects` is pending
- **THEN** the request's `AbortSignal` is aborted, and no state update happens after unmount

#### Scenario: Retry refetches after an error

- **WHEN** `listProjects` rejects and the user activates the retry action
- **THEN** `listProjects` is called again, and a successful second response replaces the error state with the list

#### Scenario: A live update moves a project forward

- **WHEN** the list holds `projects/public/handbook` with `updatedAt: 1000`, and the watch emits `{ id: 'projects/public/handbook', action: 'UPDATE', timestamp: 5000 }`
- **THEN** that item's `updatedAt` becomes `5000`, and `watchProjects` is not called again

#### Scenario: An older event does not move the date back

- **WHEN** an item has `updatedAt: 5000`, and an `UPDATE` with `timestamp: 4000` arrives
- **THEN** the item keeps `updatedAt: 5000`, and `projects` keeps its reference

#### Scenario: A deleted project disappears

- **WHEN** the watch emits `{ id: 'projects/public/handbook', action: 'DELETE', timestamp: 6000 }`
- **THEN** `projects` no longer contains that item, and no new watch is opened

#### Scenario: Unsupported Core leaves the page as it was

- **WHEN** `watchProjects` rejects on open
- **THEN** `projects`, `isLoading` and `hasError` are unchanged, and `watchProjects` is not called again during the visit

#### Scenario: A dropped stream reconnects and refreshes silently

- **WHEN** an open watch stream ends, and the reconnect after 1 second succeeds
- **THEN** `listProjects` is called again while `isLoading` stays `false` and the current cards stay rendered, and the new result replaces them

#### Scenario: Unmount closes the watch

- **WHEN** the page unmounts with an open watch
- **THEN** the `AbortSignal` passed to `watchProjects` is aborted

### Requirement: @epam/ai-dial-projects is a host-agnostic presentational lib

A new lib `libs/projects`, published as `@epam/ai-dial-projects`, SHALL export:

- a `Projects` component, together with the `ProjectItem`, `ProjectsLabels`, `ProjectsProps` and `ProjectsStyles` types and the `ProjectSource` and `ProjectsSortKey` string enums;
- the `ProjectCreateForm` component and its types, enums and helpers, which are specified in `project-create-ui`;
- the `ProjectView` component and its types, which are specified in `project-view-ui`.

The manifest and README follow `.claude/rules/libs-manifest.md`. The lib SHALL NOT import:

- `@epam/ai-dial-chat-api-client`, or any REST path;
- feature flags, i18n, routing or app contexts.

Every host-owned decision arrives as a prop:

| Prop | Type |
| --- | --- |
| `projects` | `ProjectItem[]` |
| `isLoading` | optional `boolean`, default `false` |
| `hasError` | optional `boolean`, default `false` |
| `incompleteSources` | optional `ProjectSource[]`, default `[]` |
| `onRetry` | `() => void` |
| `onCreateProject` | optional `() => void`; when omitted, no New project button renders |
| `onOpenProject` | optional `(id: string) => void`; when omitted, cards are not interactive |
| `getProjectHref` | optional `(id: string) => string`; required whenever `onOpenProject` is supplied |
| `searchQuery` | `string` |
| `onSearchQueryChange` | `(query: string) => void` |
| `sortKey` | `ProjectsSortKey` |
| `onSortKeyChange` | `(key: ProjectsSortKey) => void` |
| `labels` | `ProjectsLabels` (adds optional `createProjectLabel`, required whenever `onCreateProject` is supplied, and `pinnedLabel`) |
| `locale` | optional `string` |
| `styles` | optional `ProjectsStyles`, applied via `buildCssVars` |

`ProjectItem` is `{ id: string; name: string; source: ProjectSource; parentPath?: string; updatedAt?: number; isPinned?: boolean }`.

- The app mapper copies `parentPath` from `ProjectDto.parentPath`, and sets `updatedAt` from `updatedAt ?? createdAt`. `updatedAt` drives the date sort orders and is shown on the card as a relative time.
- `ProjectsPage` sets `isPinned` in a `useMemo`, from the `pinnedProjectIds` of `useUserConfig()`.
- `ProjectsPage` passes `onOpenProject={(id) => navigate(getProjectViewRoute(id))}` and `getProjectHref={getProjectViewRoute}`, both memoised.

Every declared prop SHALL be read. Search and sort state is controlled by the app page, so `ProjectsPage` holds `searchQuery` and `sortKey` in `useState`, with `ProjectsSortKey.Newest` as the initial value. Neither is persisted.

#### Scenario: Lib receives resolved strings, not translation keys

- **WHEN** `ProjectsPage` renders `<Projects />`
- **THEN** every `labels` value is a string already resolved by `useTranslation().t()`, and the lib source contains no `react-i18next` import

#### Scenario: Lib has no host integration knowledge

- **WHEN** `libs/projects/src` is searched for `/api/`, `@epam/ai-dial-chat-api-client`, `useFeatureFlag` and `react-router`
- **THEN** none of them occurs

#### Scenario: Pinned flag comes from the user config

- **WHEN** `pinnedProjectIds` contains `projects/a1b2c3/q4` and the listing returns that project
- **THEN** the `ProjectItem` passed to `Projects` has `isPinned: true`

### Requirement: Search filters by project name and highlights the match

The lib SHALL filter `projects` client-side to those whose `name` contains the trimmed `searchQuery`, case-insensitively. Each card SHALL render the name with `Highlight` from `@epam/ai-dial-ui-kit`, passing `query={trimmedQuery}` and `maxLines={2}`. The search input SHALL be the kit `Search` component, inside a `<div role="search">`, with `labels.searchAriaLabel` as its accessible name and `labels.clearSearchLabel` on its clear action.

#### Scenario: Typing filters and highlights

- **WHEN** projects `Q4 Launch`, `Handbook` and `Launch retro` are listed and the user types `launch`
- **THEN** only `Q4 Launch` and `Launch retro` are rendered, and the `Launch` substring of each name is rendered through `Highlight`

#### Scenario: Whitespace-only query does not filter

- **WHEN** the search query is `"   "`
- **THEN** every project is rendered, and nothing is highlighted

### Requirement: Sort defaults to Newest and offers Oldest and Name A–Z

The lib SHALL expose `ProjectsSortKey` (`Newest = 'newest'`, `Oldest = 'oldest'`, `NameAsc = 'name-asc'`) through the icon-only `SortMenuButton` from `@epam/ai-dial-chat-shared`:

- The trigger is an icon button with the `IconArrowsSort` glyph and no visible text.
- The trigger's accessible name and tooltip are `labels.sortLabel`, whichever option is applied.
- The trigger is not wrapped in a named `role="group"`.
- `labels.sortOptions` lists the options, and the applied option is marked with `MenuItemMark.Check`.

Sorting applies after filtering. Pinned projects (`isPinned: true`) come before unpinned ones in every order. Within each group:

- **Newest**: by `updatedAt`, descending.
- **Oldest**: by `updatedAt`, ascending.
- **Undated projects**: in both date orders, items without `updatedAt` come last. The order ignores `source`: a shared project with `updatedAt` (sent by a DIAL Core that includes epam/ai-dial-core#2210) sorts by date together with personal and organization ones, and only a shared project from an older Core, which has no date, goes last.
- **Name A–Z**: by `name`, using `Intl.Collator(locale, { sensitivity: 'base', numeric: true })`.
- **Ties**: in date orders, ties are broken by name with the same collator.

#### Scenario: Default order is Newest

- **WHEN** the page first renders unpinned projects updated at t=1, t=3 and t=2
- **THEN** the cards render in the order t=3, t=2, t=1, and the opened sort menu marks Newest as checked

#### Scenario: Sort trigger is icon-only

- **WHEN** the page renders with `labels.sortLabel` "Sort" and Newest applied
- **THEN** the toolbar has one button named "Sort" with no visible text, and no element is named "Newest" until the menu opens

#### Scenario: Oldest reverses the date order and keeps undated last

- **WHEN** the user selects Oldest for unpinned projects updated at t=2, undated, and t=1
- **THEN** the order is t=1, t=2, then the undated project

#### Scenario: Name A–Z orders by collator

- **WHEN** the user selects Name A–Z for unpinned `beta`, `Alpha` and `alpha 10`
- **THEN** the order is `Alpha`, `alpha 10`, `beta`

#### Scenario: Pinned projects sort first

- **WHEN** projects `a` (t=3), `b` (t=1, pinned) and `c` (t=2, pinned) are listed under Newest
- **THEN** the order is `c`, `b`, `a`

### Requirement: Each project card shows its name and folder path

The lib SHALL render the visible projects as a list (`<ul>` with one `<li>` per project), keyed by `id`. Each card is the kit `CardShell` (an `<article>` with the design's radius, padding and shadow), named by the project name through `aria-label`. It shows, top to bottom with an 8px gap:

- when `updatedAt` is set, the last-updated time relative to the reference time, in a `<time>` element whose `dateTime` is the ISO timestamp, formatted with `Intl.RelativeTimeFormat(locale)` in the largest whole unit (e.g. `49 minutes ago`, `1 week ago`; under a minute reads `now`);
- the name, through `Highlight` with `maxLines={1}`;
- in the card's top inline-end corner, inside the card padding (the first row keeps clear of it), after the name in reading order: when the host passes `onTogglePin(id, isPinned)`, a kit `GhostIconButton` (`ElementSize.Small`) named by `labels.pinLabel` (default `'Pin'`) with `aria-pressed={isPinned}`, showing `IconPinFilled` when pinned and `IconPin` otherwise. It is painted above the stretched link, so its click never opens the project. An unpinned card's toggle is shown on card hover or keyboard focus within the card (`:focus-visible`, so focus a mouse click leaves on the toggle does not keep it shown), and always where the pointer cannot hover. Without `onTogglePin`, a pinned card shows an `IconPinFilled` marker (`aria-hidden`) followed by visually hidden `labels.pinnedLabel` text;
- the kit `FolderPath`, with no divider above it, named by `labels.folderPathLabel`, whose segments are `labels.sourceLabels[source]` followed by the `/`-separated `parentPath` folders.

The reference time SHALL be taken from `Date.now()` again whenever the `projects` prop reference changes, and kept otherwise (`Projects` in `libs/projects/src/components/Projects/Projects.tsx`). A project updated while the page is open therefore reads `now` rather than a time relative to when the page was mounted. With an unchanged `projects` reference, the times stay a snapshot and do not tick.

No description or source badge is rendered: the listing carries no description, and the design shows the source only in the folder path.

The card has no action menu: the pin toggle is its only control. Edit, Publish, Share, Revoke access, Delete and Remove from My List are offered on the project view page and in a pinned project's sidebar menu (see `project-view-ui` and `sidebar-pinned-project-chats`). The listing (`ProjectDto`) carries no `canEdit` or `canManage`, so the card could not gate them anyway.

**Interactive cards.** When `onOpenProject` and `getProjectHref` are supplied, the name SHALL be an `<a href={getProjectHref(id)}>`. Its `::after` is stretched over the card, so the whole card is the click target, while the link remains the single tab stop. A primary click without modifier keys calls `event.preventDefault()` and then `onOpenProject(id)`. A modified or middle click follows the `href`, so the project opens in a new tab. Hover and `:focus-visible` apply the same card highlight: the kit `CardShell` lift with `shadow-lg` (none under `prefers-reduced-motion`), plus a focus outline in `--stroke-focus` on `:focus-visible`. The card background does not change.

Without those props, cards are not interactive: no link, button or `tabIndex`.

The **New project** buttons are specified separately, in "Projects page offers New project in the header and the empty state".

**RTL impact:** the pin marker or toggle sits in the top inline-end corner through logical properties (`inset-e-*`, `pe-*`), so it moves to the left in RTL, and the icon is not mirrored. **i18n impact:** `projects.card.pinned` ("Pinned"); `ProjectsPage` fills `labels.pinLabel` from `ButtonsI18nKeys.Pin` and reports a failed pin with `projects.actions.pinError` and a failed unpin with `projects.actions.unpinError`.

#### Scenario: Card content

- **WHEN** a project `{ name: 'Handbook', source: ProjectSource.Organization, updatedAt: 1789000000000 }` is rendered
- **THEN** its card is an `<article>` named `Handbook` that shows a `<time>` element with the relative last-updated time, the name, and a folder path containing only the organization source label

#### Scenario: Undated card has no time

- **WHEN** a project has no `updatedAt`
- **THEN** its card renders no `<time>` element

#### Scenario: Root project shows only its source

- **WHEN** a project has `source: ProjectSource.Personal` and no `parentPath`
- **THEN** its folder path reads only Personal

#### Scenario: Project in a folder shows its folders

- **WHEN** a project written to its bucket outside Chat has `source: ProjectSource.Organization` and `parentPath: 'marketing/2026'`
- **THEN** its folder path reads Organization, then `marketing`, then `2026`

#### Scenario: Unpinned toggle hides after a mouse unpin

- **WHEN** the user unpins a card with the mouse and moves the pointer off the card
- **THEN** the card's pin toggle is hidden again, although it still holds focus

#### Scenario: Clicking a card opens the project

- **WHEN** the user clicks the `Handbook` card on the Projects page
- **THEN** `onOpenProject('projects/public/handbook')` is called, and the router is at `/projects/view/public/handbook`

#### Scenario: Card link supports a new tab

- **WHEN** the user Ctrl+clicks or middle-clicks the card
- **THEN** `onOpenProject` is not called, and the link's `href` is `/projects/view/public/handbook`

#### Scenario: Pinned card is marked

- **WHEN** a project has `isPinned: true` and no `onTogglePin` is passed
- **THEN** its card contains the text "Pinned", available to assistive technology

#### Scenario: Pinning from the list

- **WHEN** the Projects page passes `onTogglePin`, and the user activates the pin toggle of an unpinned card
- **THEN** `onTogglePin(id, true)` is called, the project does not open, and the app pins it through `UserConfigContext` `setPinnedProject`; a failure rolls the pin back and shows the `projects.actions.pinError` notification (`projects.actions.unpinError` when unpinning); after a successful pin or unpin it raises the project pin success notification of `entity-operation-notifications` ("Pinned to chat panel" / "Unpinned from chat panel" naming the project)

#### Scenario: A live update reads as now

- **WHEN** the page was mounted ten minutes ago, and the host passes a new `projects` array in which one item's `updatedAt` is the current time
- **THEN** that card's `<time>` reads `now`

### Requirement: Projects page has explicit loading, error, empty and no-results states

The lib SHALL render exactly one content state at a time:

- **Loading** (`isLoading`): the kit `Spinner`.
- **Error** (`hasError && !isLoading`): `labels.errorLabel` with a retry button labelled `labels.retryLabel` that calls `onRetry`.
- **Incomplete and empty** (`incompleteSources` non-empty and no projects): `labels.incompleteLabel` with the same retry button, instead of the empty state, so a degraded answer never claims there are no projects.
- **Empty** (no projects, every source complete): `PanelEmptyState` from `@epam/ai-dial-chat-shared` with `labels.emptyStateLabel` ("No projects yet") and `labels.emptyStateDescription` ("Your projects will appear here once created."), at the top of the content area.
- **No results** (projects exist but the search matches none): a separate `PanelEmptyState` with `labels.noResultsLabel`, at the top of the content area.
- **List**: otherwise.

The title, the subtitle (when `labels.subtitle` is set) and the toolbar (search + sort) stay rendered in every state. Loading, error and incomplete-and-empty states are centred in the content area. When `incompleteSources` is non-empty and projects are listed, a notice with `labels.incompleteLabel` and the retry button renders above the list or the no-results state.

#### Scenario: Loading state

- **WHEN** `isLoading` is `true`
- **THEN** a `Spinner` is rendered, and no card, empty state or error is rendered

#### Scenario: Error state with retry

- **WHEN** `hasError` is `true` and `isLoading` is `false`
- **THEN** the error label and a retry button are rendered, and activating the button calls `onRetry` once

#### Scenario: Empty state

- **WHEN** `projects` is empty and there is no error
- **THEN** `PanelEmptyState` shows "No projects yet" with "Your projects will appear here once created."

#### Scenario: Incomplete sources never show the empty state

- **WHEN** `projects` is empty and `incompleteSources` is `[ProjectSource.Personal]`
- **THEN** the incomplete label and a retry button are rendered, and neither "No projects yet" nor its description is rendered

#### Scenario: Incomplete sources add a notice above the list

- **WHEN** projects are listed and `incompleteSources` is non-empty
- **THEN** the cards render, and a notice with the incomplete label and a retry button renders above them

#### Scenario: No-results state is distinct from empty

- **WHEN** projects exist but none matches the query
- **THEN** the no-results state is rendered, and the empty state is not

### Requirement: Projects UI strings flow through react-i18next

Every user-visible string SHALL be resolved in `ProjectsPage` with `useTranslation().t()` and passed to the lib as a plain string. The keys live in a new `projects` namespace in `apps/chat/src/i18n/locales/en.json` and are referenced through a `ProjectsI18nKeys` enum in `apps/chat/src/constants/translation-keys.ts`:

- `projects.page.title` ("Projects")
- `projects.toolbar.searchPlaceholder`
- `projects.toolbar.searchAriaLabel`
- `projects.toolbar.sortNewest`
- `projects.toolbar.sortOldest`
- `projects.toolbar.sortNameAsc`
- `projects.emptyState.label`
- `projects.emptyState.description`
- `projects.noResults.label`
- `projects.error.label`
- `projects.incomplete.label`
- `projects.status.resultCount` (with `{{count}}` plural forms)
- `projects.source.personal`
- `projects.source.shared`
- `projects.source.organization`
- `projects.card.folderPath` ("Project location", the folder path's accessible name)

The sort control label reuses `ButtonsI18nKeys.Sort`, the retry label reuses `ButtonsI18nKeys.Retry`, and the clear-search label reuses `BasicI18nKeys.ClearSearch`, instead of new `projects.*` keys. The nav label key `navigation.projects` is specified in `navigation-routing`. The former `projects.card.updatedAt` key stays removed: the card's relative time comes from `Intl.RelativeTimeFormat`, not a translation. The former `projects.page.subtitle` key is removed; the design shows no page description, so `ProjectsPage` passes no `labels.subtitle`.

#### Scenario: Keys exist in en.json

- **WHEN** the change is applied
- **THEN** every `projects.*` key listed above exists in `en.json` and in `ProjectsI18nKeys`
- **AND** the keys `projects.page.subtitle`, `projects.toolbar.sortLabel`, `projects.toolbar.clearSearchLabel`, `projects.error.retry` and `projects.card.updatedAt` SHALL NOT exist

#### Scenario: The page title matches its navigation entry

- **WHEN** `ProjectsPage` renders in English
- **THEN** its `<h1>` reads "Projects", the same text as the `navigation.projects` entry that opens the page

### Requirement: Projects page is mobile-first, RTL-safe and meets WCAG 2.1 AAA

The Projects lib and page SHALL meet the layout, RTL, accessibility and memoisation rules below.

**Layout:**

- The lib layout SHALL be mobile-first. The heading, the toolbar and the cards SHALL share one centred column at most 1600px wide, as on the catalog page. The card grid SHALL fit as many columns of at least 372px as the column holds (`repeat(auto-fill, minmax(min(100%, 372px), 1fr))`), with a 16px gap by default and a 20px gap under the `desktop:` variant from `tools/tailwind/theme.css`; below 372px one column takes the whole width. At a 1920px viewport that is three columns.
- Under `desktop:`, the header, the toolbar and the content area have 32px inline padding; the header has 16px padding above and none below (the toolbar supplies the gap), the toolbar 16px above and 20px below, and the content area 24px above. On mobile, the header has 16px inline padding and 16px above, the toolbar has 16px padding on every side, the content area 16px inline padding and none above, and 80px below so the floating **New project** button never covers the last card.
- On mobile, the toolbar keeps the search and the sort button on one row with an 8px gap: the search at `ElementSize.Standard` and the sort button at its default size and icon size, the same as Scheduled tasks. Under `desktop:`, the gap is 12px, the search is `ElementSize.Large`, and the sort button keeps the same default size and icon. The sort glyph's colour is `ProjectsColors.sortButtonText`, passed to `SortMenuButton` as `colors.icon` (fallback `--text-secondary`). The component branches with `useIsMobile` from `@epam/ai-dial-chat-shared`.
- No `sm:`/`md:`/`lg:`/`xl:` prefixes are used.
- Long names truncate to one line with a tooltip, and the folder path collapses or truncates inside the card, so the page never scrolls horizontally at a 320 px viewport.

**RTL:**

- Only logical properties are used (`ms-*`/`me-*`, `ps-*`/`pe-*`, `inset-s-*`/`inset-e-*`, `text-start`, `border-s-*`).
- The folder path's separators come from the kit `FolderPath`; the page adds no directional icon of its own (`IconArrowsSort` and `IconPlus` are symmetric).
- Direction is inherited from `<html dir>`. The lib does not read the language.

**Accessibility:**

- The title is the page's `<h1>`, styled `dial-h1-text` by default. It stays visible on mobile, as on Scheduled tasks; the subtitle shows with it.
- The search is inside `role="search"`.
- Each card is an `<article>` named by its project, and its folder path is a `<nav>` named by `labels.folderPathLabel`.
- A visually hidden `<span role="status" aria-live="polite">` announces each of these states:
  - the result count (`projects.status.resultCount`);
  - the no-results label;
  - the empty-state label;
  - the error label;
  - the incomplete label, which takes precedence over the result count.
  It announces nothing while loading.
- Every Tabler outline icon passes `stroke={DIAL_KIT_ICON_STROKE}`. Decorative icons, including icons inside labelled controls, carry `aria-hidden`.
- The sort button, the pin toggles and the retry button are reachable and operable by keyboard. The sort button is named by `labels.sortLabel`.
- Text colors use theme tokens whose fallbacks meet a 7:1 contrast ratio.

**Memoisation:**

- The lib computes the filtered and sorted list in `useMemo`, keyed on `projects`, `searchQuery`, `sortKey` and `locale`.
- `ProjectsPage` memoises `labels` with `useMemo` and its handlers with `useCallback`.

#### Scenario: Status region announces result count

- **WHEN** a search leaves 2 of 5 projects visible
- **THEN** the `aria-live` status region text is the localized "2 projects"

#### Scenario: Status region announces no results

- **WHEN** a search matches no project
- **THEN** the status region text equals `labels.noResultsLabel`

#### Scenario: Narrow viewport has no horizontal scroll

- **WHEN** the page renders at a 320 px wide viewport with a 120-character project name
- **THEN** the document's `scrollWidth` does not exceed its `clientWidth`

#### Scenario: RTL mirrors the layout

- **WHEN** `<html dir="rtl">` is set
- **THEN** the toolbar and card content align to the inline start in RTL order, and no physical left/right class is present in the lib's source

#### Scenario: Mobile keeps the title visible

- **WHEN** the page renders on mobile with a subtitle label
- **THEN** the `<h1>` is visible (not `sr-only`), and the subtitle is rendered under it

### Requirement: Projects page offers New project in the header and the empty state

When `onCreateProject` is supplied, the `Projects` lib component SHALL render two **New project** buttons, both labelled `labels.createProjectLabel` and both calling `onCreateProject`:

- **Header button:** under `desktop:`, a primary kit `Button` without an icon, on the inline end of the title row. On mobile, where the title row holds no button, it is a round 40px primary kit `Button` showing only an `IconPlus`, named by `labels.createProjectLabel` through `aria-label`, floating 16px from the bottom inline-end corner of the page. The page root is `size-full min-h-0 flex-1` (like the catalog root), so it never grows past the space its parent gives it: a long list scrolls inside the page and the floating button stays inside the viewport. Either form is rendered in every content state.
- **Empty-state button:** a secondary kit `Button` without an icon, passed as the `action` of the empty-state `PanelEmptyState`, so it renders only in the Empty state. It does not render in the no-results, error or incomplete states.

When `onCreateProject` is omitted, neither button renders.

`ProjectsPage` passes `onCreateProject={() => navigate(ROUTES.ProjectCreate)}` (memoised with `useCallback`), and resolves `labels.createProjectLabel` from `projects.page.newProject` ("New project"). Under `desktop:`, the title wraps before the header button is pushed out, and the page never scrolls horizontally at 320 px.

**Feature flag:** inherits `projectsEnabled` from the page. **RTL impact:** the buttons sit at the inline end through logical properties (`inset-e-4` for the floating one). **i18n impact:** `projects.page.newProject`.

#### Scenario: Header button navigates to the create page

- **WHEN** projects are listed and the user activates the header **New project** button
- **THEN** `onCreateProject` is called once, and the router navigates to `/projects/new`

#### Scenario: Empty state has its own New project button

- **WHEN** there are no projects and every source is complete
- **THEN** the empty state shows "No projects yet", its description, and a **New project** button, and the header button is also present

#### Scenario: Mobile floats one New project button

- **WHEN** projects are listed on mobile
- **THEN** exactly one button is named "New project", and activating it calls `onCreateProject` once

#### Scenario: No buttons without the callback

- **WHEN** `Projects` renders without `onCreateProject`
- **THEN** no button named "New project" is rendered
