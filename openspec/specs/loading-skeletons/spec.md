# loading-skeletons Specification

## Purpose

The rules every loading placeholder in the app follows, so loading feels the same everywhere: what a skeleton replaces, how it looks, when it appears, and how it is announced. The rules come from issue #9927 and the design's "Lazy loader behaviour" and "Animation behaviour" pages, and are built into `@epam/ai-dial-ui-kit` through `Skeleton`, `SkeletonShimmer`, `useSkeletonTiming` and the `SKELETON_*` constants. Surface-specific behaviour stays in that surface's own spec (`conversation-history-panel`, `catalog-model-selector`, `conversation-panel-icon-loading-state`).

## Requirements

### Requirement: A skeleton replaces only server data

A skeleton SHALL stand in for data loaded from the server (images, avatars, icons, names, descriptions, list items). The surface's own chrome — the page or dialog title, navigation, tabs, labels, input fields, buttons and the footer — SHALL stay real and usable. Cancel and close SHALL keep working while loading. A button MAY be disabled when its action needs the loaded data. Full-page and route loading are out of scope.

#### Scenario: Chrome stays usable while data loads

- **WHEN** a dialog's list is loading
- **THEN** the dialog title, its Cancel button and its footer are rendered normally and only the list is a skeleton

---

### Requirement: Skeletons are built from the kit, never hand-rolled

A skeleton SHALL be composed from `Skeleton`, `SkeletonShimmer`, `SkeletonTone`, `useSkeletonTiming` and the `SKELETON_*` constants of `@epam/ai-dial-ui-kit`. An app or lib SHALL NOT write its own skeleton animation, timing or sizes, and SHALL NOT expose a colour prop for a skeleton (the tone is `SkeletonTone`). Libraries SHALL receive every user-visible loading string through a `*Labels` prop, and the app fills it with `t()`.

#### Scenario: A lib skeleton has no colour prop

- **WHEN** a lib renders a loading skeleton
- **THEN** its colours come from `SkeletonTone` and its public props carry no skeleton colour field

---

### Requirement: Anatomy and content patterns

One `SkeletonShimmer` SHALL wrap each loading region, in the same slot as the real content, so a region has one motion source and not one per row. Two parts of one screen that load separately each get their own shimmer. Only the loading region animates: the header, inputs and footer around it stay static and interactive, so the surface never looks frozen. Inside the region:

- a circle stands for an image, avatar or icon: `SKELETON_CIRCLE_SIZE_LIST` (24 px) in lists, `SKELETON_CIRCLE_SIZE_CARD` (48 px) in cards;
- a bar stands for text: `SKELETON_BAR_HEIGHT` (20 px) high with `SKELETON_BAR_CLASS_NAME`;
- a list item with an icon is a circle plus a bar, with a shorter bar under it when the real item has a subtitle; a list item without an icon is bars only;
- a title is a long bar, and a subtitle or description under it is a shorter, lighter bar in `SkeletonTone.Base`;
- long text that stands on its own (a name, a description) is a full-width bar, and a description gets two lines;
- a paragraph is two bars 8 px apart, the second about 75–80% as wide as the first;
- short text (a version, a tag) is a bar of `SKELETON_SHORT_BAR_WIDTH`, inside the design's 100–150 px.

Bar widths SHALL vary from row to row and SHALL be fixed, not random: they cycle through `SKELETON_BAR_WIDTHS` by row index. Consecutive rows SHALL alternate dark (`SkeletonTone.Sunken`) and light (`SkeletonTone.Base`) bars, so the result reads like real text; `SkeletonListRows` does both. Within one item the title or name uses `SkeletonTone.Sunken` and its subtitle or description uses `SkeletonTone.Base`.

`SKELETON_BAR_WIDTHS` is the design's rhythm of 40% / 70% / 100% (from `@epam/ai-dial-ui-kit` 0.17.5). A surface cycles it or reads only an index it has, and never hardcodes the design widths.

#### Scenario: Rows cycle widths deterministically

- **WHEN** a list skeleton renders more rows than there are entries in `SKELETON_BAR_WIDTHS`
- **THEN** row `n` uses `SKELETON_BAR_WIDTHS[n % SKELETON_BAR_WIDTHS.length]`, and two renders give the same widths

#### Scenario: Rows alternate dark and light

- **WHEN** a list skeleton renders two consecutive rows
- **THEN** one row's text bar is `SkeletonTone.Sunken` and the other's is `SkeletonTone.Base`

#### Scenario: Only the loading region moves

- **WHEN** a popup's list is loading
- **THEN** only the list shimmers, and the popup's header, input and footer are static and respond to input

---

### Requirement: A skeleton has the size of the real content

A skeleton SHALL have the same structure and size as the content it replaces, so the container height stays fixed and nothing moves when the content appears. That height SHALL come from the skeleton's rows in normal flow, or from a slot that already has a size (a popup with a set height); the skeleton SHALL NOT add a pixel height of its own to its container, so a content-sized popup or dropdown keeps its height at every viewport width. When the number of real items is unknown, the skeleton SHALL render enough rows to fill the surface's usual height.

#### Scenario: A dropdown keeps its height during the delay

- **WHEN** a content-sized dropdown opens while its data is loading and the show delay has not passed
- **THEN** the skeleton rows are mounted but invisible and the dropdown is not zero-height

#### Scenario: The height does not change when the content arrives

- **GIVEN** a popup's list skeleton is drawn
- **WHEN** the list content replaces it
- **THEN** the popup keeps the same height

---

### Requirement: One primary loading indicator

A load SHALL have one primary indicator. A spinner and a shimmer SHALL NOT both run at full strength for the same load: when both are shown, one is the main indicator and the other stays quiet or static, such as a small spinner in the input beside a "Scanning…" caption while the list below shimmers. A full-size spinner SHALL NOT sit over a skeleton or replace part of it.

#### Scenario: A secondary spinner stays quiet

- **WHEN** a popup checks a URL and its list shows a skeleton
- **THEN** the list shimmer is the main indicator, and any spinner is a small one in the input beside its caption, not a full-size spinner over the list

---

### Requirement: Timing follows `useSkeletonTiming`

Every skeleton SHALL take its timing from `useSkeletonTiming` with the kit defaults and SHALL NOT override them. The one exception is the fallback of a `Suspense` boundary inside an already-open popup, dropdown or overlay, which SHALL pass `{ delay: 0 }` as the kit guide requires, because a blank open surface for `SKELETON_DELAY_MS` reads as broken. The component that takes over from such a fallback MAY pass `{ delay: 0 }` too, but only when that fallback actually drew its skeleton on this open (the catalog pickers' `isFallbackSkeletonDrawn`, see `catalog-loading-state`), so the two read as one skeleton; when no fallback was drawn it keeps the kit delay:

- the skeleton is drawn only when loading outlasts `SKELETON_DELAY_MS`, inside the design's 300–500 ms; during the delay the area keeps its space and draws nothing (`placeholderClassName` is `invisible`);
- once drawn it stays at least `SKELETON_MIN_DURATION_MS`, the design's 500 ms floor;
- when the content is ready the shimmer stops and the content fades in through `contentClassName`, within the design's 150–200 ms, whether the content is a list, an empty state or a no-results state. The design asks for a crossfade: with the `crossfade` option of `useSkeletonTiming` the skeleton fades out over the content during the same reveal, and the element that holds both is `relative` with no padding of its own. Every compliant surface below whose skeleton and content share one slot passes it. `Suspense` fallbacks, the model selector's dropdown items, trigger icon and chip name, its bottom sheet, and the kit `Grid` table skeleton (the Usage page's model limits), whose timing the kit owns, do not; on them the skeleton is removed at once and only the content fades in. No surface adds a fade-out of its own;
- the empty, no-results and error states wait until the skeleton is gone, because content that has not loaded is unknown, not empty. A failed load replaces the skeleton with the surface's error state, with the same fade-in;
- with `prefers-reduced-motion: reduce` the shimmer does not run and the fade-in is off.

The skeleton markup SHALL be mounted for the whole load (`showPlaceholder`) and hidden with `placeholderClassName`, not mounted only once drawn (`showSkeleton`), when its container is sized by its content. A fade-in class SHALL be applied to a wrapper that stays mounted, or be dropped once it has played (after the kit's `SKELETON_REVEAL_DURATION_MS`), so that remounting rows (a menu that reopens, a search filter) does not replay it.

A skeleton used as a `Suspense` fallback unmounts as soon as the chunk resolves, so `SKELETON_MIN_DURATION_MS` cannot apply; the component that renders it states that trade-off in a comment (`apps/chat/src/components/DeploymentSelector/DeploymentSelectorSkeleton.tsx`).

#### Scenario: A fast load never shows a skeleton

- **WHEN** loading ends before `SKELETON_DELAY_MS` has passed
- **THEN** no skeleton is drawn, nothing is announced, and the content appears without a fade

#### Scenario: A drawn skeleton does not blink away

- **GIVEN** the skeleton has been drawn
- **WHEN** loading ends before `SKELETON_MIN_DURATION_MS` has passed
- **THEN** the skeleton stays until that time has passed and the content then fades in

#### Scenario: Reopening does not replay the fade

- **GIVEN** a dropdown's rows have faded in once after loading
- **WHEN** the menu is closed and opened again, or its rows are filtered
- **THEN** the rows carry no reveal class

---

### Requirement: Loading is exposed and announced to assistive technology

The loading container SHALL be `aria-busy="true"` and the attribute SHALL be removed when loading ends. Skeleton blocks SHALL be `aria-hidden` and not focusable. The start of loading SHALL be announced through a `role="status"` region that is outside the busy container and mounted before its text arrives (the kit `LiveRegion`; a `SkeletonShimmer` `label` is its own region). The announcement SHALL name what is loading ("Loading conversations", "Loading models"), come from a translated `*Labels` entry, and be set only when the skeleton is drawn (`showSkeleton`), so a fast load announces nothing. When loading ends the announcement is cleared, and an empty or error result is announced as usual.

#### Scenario: The announcement is made once, by a region that was already mounted

- **WHEN** a skeleton is drawn after the show delay
- **THEN** the loading text appears in a status region that existed before the text and is empty again once loading ends

---

### Requirement: Each surface is checked against these rules

A surface SHALL count as covered only when it meets every requirement above; having some skeleton is not enough. Compliant surfaces:

- the model selector: dropdown, trigger icon and chip name (`libs/conversation-input/src/hooks/useModelSelector.tsx`, `libs/conversation-input/src/components/Input/ModelSelectorControl.tsx`), bottom sheet (`libs/conversation-input/src/components/ModelSelectorBottomSheet/ModelSelectorBottomSheet.tsx`), chunk-loading fallback (`apps/chat/src/components/DeploymentSelector/DeploymentSelectorSkeleton.tsx`) and the deployment selector panel (`libs/catalog/src/components/DeploymentSelectorPanel/DeploymentSelectorPanel.tsx`);
- the sidebar conversation list, including the first load of pinned project trees (`libs/conversation-panel/src/components/ConversationList/ConversationList.tsx`);
- the catalog: the Browse grid and Favorites (`libs/catalog/src/components/Catalog/Catalog.tsx`), the details tabs and content preview (`libs/catalog/src/components/Details/DetailsTabs.tsx`), application credentials (`libs/catalog/src/components/ApplicationCredentials/ApplicationCredentials.tsx`), and the model and prompt catalog dialogs (`apps/chat/src/components/CatalogView/CatalogViewSkeleton.tsx`);
- the prompt selector (`libs/prompts/src/components/FavoritePromptsPanel/FavoritePromptsPanel.tsx`);
- Settings → Extensions (`libs/settings-panel/src/components/ExtensionsSection/ExtensionsSection.tsx`);
- the file manager dialogs: the grid, tree and metadata skeletons of the file manager package, with translated announcements (`libs/chat-shared/src/file-manager/DialFileManagerShell/DialFileManagerShell.tsx`);
- the share dialog (`libs/share/src/components/SharePopover/SharePopover.tsx`);
- publish-panel version history and existing access rules (`libs/publish-panel/src/components/VersionHistorySection/VersionHistorySection.tsx`, `libs/publish-panel/src/components/PublishAccessRules/PublishAccessRules.tsx`);
- image attachments (`libs/attachment-input/src/components/AttachmentCard/Attachments/Image.tsx`);
- the attachment canvas while its content loads, PDF included (`libs/attachment-canvas/src/components/CanvasLoadingSkeleton/CanvasLoadingSkeleton.tsx`);
- opening a conversation, in a project too (`apps/chat/src/components/ConversationView/ConversationViewSkeleton.tsx`);
- the project page's Outputs cards and Chats list (`libs/projects/src/components/ProjectOutputs/ProjectOutputs.tsx` and `libs/projects/src/components/ProjectConversationList/ProjectConversationList.tsx`);
- the prompt, skill, application and toolset editors, through the `EntityEditor` loading skeleton (`libs/builder-form/src/components/EntityEditor/EntityEditor.tsx`);
- scheduled tasks: the task list (`libs/scheduled-tasks/src/components/ScheduledTasks/ScheduledTasks.tsx`), the detail view with its title, details and configuration values (`libs/scheduled-tasks/src/components/ScheduledTaskDetailView/ScheduledTaskDetailView.tsx`) and the run history (`libs/scheduled-tasks/src/components/ScheduledTaskRunHistoryList/ScheduledTaskRunHistoryList.tsx`). The list's load-more placeholder cards fill the last row of the loaded grid and stay static, because a shimmer over them would also sweep the loaded cards;
- the Usage page: cost limit cards (`libs/usage-dashboard/src/components/UsageLimitCardGroup/UsageLimitCardGroup.tsx`), spending budgets (`libs/usage-dashboard/src/components/SpendingBudgetsSection/SpendingBudgetsSection.tsx`) and the model limits table, through the kit `Grid` skeleton (`libs/usage-dashboard/src/components/ModelLimitsSection/ModelLimitsSection.tsx`).

These need no skeleton, because nothing on them loads from the server or their only wait is an action in progress: sidebar navigation, the conversation and pinned project action dialogs, and the message editor. The new-conversation starters have none by decision: many deployments have no starters, so a placeholder would show and collapse.

Still pending, and tracked only in this list: the scheduled-task conversation banner; the agent description and the usage gauge in the new-conversation input area; HTML, OOXML and MCP App content in the attachment canvas and its code and MCP chunk fallbacks, which still show a spinner; and the PDF viewer's own loader inside the PDF highlighter package.

#### Scenario: A new skeleton is added

- **WHEN** a skeleton is added to a surface from the pending list
- **THEN** the change meets every requirement in this spec, updates that surface's own spec, and takes the surface off the pending list
