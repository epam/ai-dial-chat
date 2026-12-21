## MODIFIED Requirements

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

