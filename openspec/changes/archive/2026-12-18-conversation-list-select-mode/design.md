## Context

The app renders the conversation history through `ConversationListSection` (`libs/conversation-panel/src/components/ConversationListSection/ConversationListSection.tsx`), mounted by `ConversationPanelView` (`apps/chat/src/components/ConversationPanel/ConversationPanelView.tsx`) in the navigation sidebar. The section composes:

- `ConversationListHeader`: title/collapse, search toggle, filter menu and a host `actions` slot holding `ConversationPanelMenu`'s ⋮;
- `ConversationList`: a `react-window` virtual list of group headers, `ConversationRow`s (`Indicator` variant: 24px leading dot slot, 32px rows), pinned-project rows and Show more footers.

Today:

- Row actions come from the host through `getActions` (`apps/chat/src/hooks/conversation-panel/useConversationRowActions.tsx`).
- Delete all and Export all live in `ConversationPanelMenu`.
- `ConversationsContext` exposes `deleteConversation(id)` (optimistic, one id) and `deleteAllConversations()`.
- `useConversationExport` exposes `exportSingle` and `exportAll`.
- The backend's by-ids delete (`POST /api/v1/conversations/deletions`, ≤100 ids, typed partial result) has no frontend caller.

There is no Figma for this feature. The UI below is composed only from `@epam/ai-dial-ui-kit` 2.0 parts, checked through the kit MCP:

- `Checkbox` (tri-state, native input props, so `aria-label` passes through);
- `CheckboxBox` (the decorative box for rows whose whole surface is the control);
- `Button` (`ButtonVariant.Neutral`/`Danger` × `ButtonAppearance.Outlined` both exist in the kit's variant map);
- `GhostIconButton`, `Dropdown` (`DropdownItem.danger`), `LiveRegion`.

The bulk delete dialog in `apps/chat` uses `ConfirmationDialog` from `@epam/ai-dial-chat-shared`, the wrapper Delete all already uses, with the kit's `ConfirmationPopupVariant.Danger`.

The section already uses most of these in its search row and menus.

## Goals / Non-Goals

**Goals:**

- A reusable, host-agnostic select mode in `libs/conversation-panel`, where the list of actions is a prop.
- Bulk Delete and bulk Export in `apps/chat`, reusing the existing deletions endpoint and export pipeline.
- AAA accessibility, RTL through logical properties, mobile-first layout, no new loading surface.

**Non-Goals:** see proposal. In short: no `ConversationPanel` support, no ZIP bulk export, no extra actions, no range-select, no project selection (row-menu and long-press entry come with `conversation-select-mode-entry-points`), no backend change.

## Decisions

### D1: State ownership — host controls the mode, lib owns the selection

- `isSelectionMode` / `onSelectionModeChange` are controlled by the host. The entry point (⋮ → Select) lives in the host's menu, and only the host knows when an async action has finished: it ends the mode after a successful delete, not before.
- The selected `Set<string>` lives in a private `useConversationSelection` hook inside the section. Select all must respect the section's internal search text, filter, type filter and `hiddenSources`, which only the section knows. Pushing that to the host would mean exporting the filter predicate and the search state.
- No new React context is needed. App-side state sits in one new hook next to the other panel hooks (D6). `ConversationsContext` gains one method.

Rejected:

- **Fully controlled selection** (`selectedIds` + `onSelectedIdsChange`): more API, and every host would rebuild pruning and select-all.
- **Lib-owned mode with its own Select button**: a fourth 24px icon in an already dense header, and the lib would have to guess when to exit.

### D2: Actions are descriptors, not render props

```ts
interface ConversationSelectionAction {
  key: string;
  label: string;
  icon?: ReactNode;
  variant?: ConversationSelectionActionVariant; // Default | Danger
  isApplicable?: (item: ConversationItem) => boolean;
  onAction: (applicable: ConversationItem[], selected: ConversationItem[]) => void;
}
```

- **Why descriptors:** the lib keeps control of layout (equal-width buttons, overflow beyond two), states (disabled with a tooltip) and a11y (visible label = name, 44px targets). The host keeps control of meaning. Adding "Pin" or "Move to project" later is a host-only change.
- **Why `isApplicable`:** selections are often mixed (owned + shared). Filtering per action lets one selection drive actions with different eligibility. The action is disabled only when nothing applies, and the host can show "N will be kept" from the second `onAction` argument.
- **The list:** `useConversationBulkActions` builds Export and Delete inline, with Export left out when the host hides export. There is no key enum or configurable key list in the app: two fixed actions do not need one, and a third is one more descriptor in that array. The lib ships no default, since it cannot know what an action does.
- **Rejected — `renderActions(selected) => ReactNode`:** every host would re-implement the bar and its a11y, and the "list of actions as a prop, easily changed" requirement would turn into "re-write a component".
- **Rejected — reusing `DropdownItem[]`:** it has no applicability or variant semantics for buttons, and invites submenus that don't fit a bar.

### D3: UI design (no Figma — composed from kit 2.0 parts)

Normal header for reference, then select mode (panel width 324px, `Indicator` rows):

```
┌──────────────────────────────────────────┐
│ CHATS & TASKS ˅                (⌕)(⚲)(⋮) │  ← normal ConversationListHeader
├──────────────────────────────────────────┤

┌──────────────────────────────────────────┐
│ [■] 3 selected                 (⌕)(⚲)(✕) │  ← select mode header
├──────────────────────────────────────────┤
│ PINNED                                   │  group headers still collapse
│  ░ Project Apollo                        │  project rows: inert, opacity-50
│ ┌──────────────────────────────────────┐ │
│ │[✓] Trip plan to Lisbon               │ │  selected row: --cp-item-selected bg
│ └──────────────────────────────────────┘ │
│  [ ] Quarterly report draft (draft)      │  draft label kept
│ ┌──────────────────────────────────────┐ │
│ │[✓] **Weather summary**               │ │  unread = semibold title (dot hidden)
│ └──────────────────────────────────────┘ │
│ MY CHATS                                 │
│  [ ] Recipe ideas                        │
│ ┌──────────────────────────────────────┐ │
│ │[✓] Shared: Onboarding notes          │ │  selectable, but Delete won't apply
│ └──────────────────────────────────────┘ │
│              Show more                   │
├──────────────────────────────────────────┤  ← top border --cp-selection-bar-border
│ ┌─────────────────┐  ┌─────────────────┐ │
│ │ ⇢  Export       │  │ 🗑  Delete      │ │  Outlined Neutral | Outlined Danger
│ └─────────────────┘  └─────────────────┘ │  ElementSize.Standard (44px target)
└──────────────────────────────────────────┘
```

**Header.** The title button becomes:

- a kit `Checkbox` with no visible label (`aria-label` = "Select all"), checked, mixed or unchecked;
- then "N selected" in the header's own `dial-tiny-lead-semi-text` style, so the row height (24px) and typography don't change.

The search and filter icons stay, because users narrow the list before selecting. The host ⋮ is replaced by an Exit `GhostIconButton` with `IconX`, in the same 24px box as its neighbours. This keeps the header's three-icon rhythm, and the ⋮ menu (Export all, Delete all) can never be confused with bulk actions.

**Rows.**

- The 24px leading slot already holds the read/unread dot in `Indicator` rows. In select mode the same 24px slot holds the 20px `CheckboxBox` instead, so the slot, the row height and the inline padding do not change. The gap between the slot and the title is 8px (`gap-2`) in select mode, against 2px for the dot, so an `Indicator` row's title moves 6px toward the inline end when the mode turns on. That is deliberate: a 2px gap puts the checkbox against the title.
- The whole row is a `<button role="checkbox" aria-checked>`. This is the kit's documented pattern for rows that "only look like a checkbox", with the whole row as the pointer target.
- Unread stays visible through the semibold title, and stays audible through the existing visually hidden label.
- The selected background uses a distinct accent-alpha step, so it differs from hover (`--cp-item-hover`) and from the open chat. The open chat's active tint is suppressed in select mode; `aria-current` is kept.

**Action bar.**

- It sits at the bottom, outside the scroll area, like a mobile bottom action bar. It keeps the actions in thumb reach on phones (the panel is full-width on mobile) and leaves the header uncluttered on desktop.
- Equal-width Outlined buttons read as a pair of peers. Solid is avoided: a solid red "Delete" next to the list would shout before anything is selected. The danger variant still colours Delete.
- Up to two actions render inline. From three on, the first stays inline and the rest go into a ⋮ `Dropdown` opening upward (`top-end`), because the bar is at the bottom.

**Disabled actions.** A disabled action with a non-empty selection keeps a tooltip ("Not available for the selected chats") through the kit's `tooltipProps`, which renders it `aria-disabled` and still focusable. With nothing selected the buttons are plainly disabled: their meaning is obvious.

**Mobile.**

- Same markup; the panel is full-width, and the 44px Standard buttons meet the touch target.
- Under `useIsPhone` widths nothing changes in layout. The header keeps 24px icons, matching the existing header precedent.
- No hover-only affordance exists in select mode: the checkbox is always visible, unlike the ⋮ trigger, which appears on hover.

**Motion.**

- Entering or leaving the mode swaps content without animation, as the search row swap does.
- The action bar mounts and unmounts. A slide could be added later behind `prefers-reduced-motion`; it is out of scope.

**RTL.** Only logical utilities are used, and the icons involved (`IconX`, `IconDots`, `IconListCheck`, the check/dash glyphs) are symmetric, so nothing gets `rtl:scale-x-[-1]`.

### D4: Select-all scope and selection lifetime

- **Select all** covers every conversation matching the current search, origin, type and `hiddenSources`, regardless of collapsed groups and `groupLimits`. This matches what the user asked the list to show. A group cut by Show more hides rows only for vertical space.
- **Hidden picks survive filter changes.** "Search A, pick, search B, pick" is the main way to assemble a selection in a long list. The count always shows the full total, and the delete dialog repeats it before anything is destroyed.
- **Pruning on `conversations` change.** Ids that left the list (deleted elsewhere, refreshed away) drop from the selection, so a later action never receives ghosts. The same rule keeps only the failed rows selected after a partial delete, with no extra code.
- **Pinned projects and their nested chats are inert.** They are a different entity (project) or live in another scope, and bulk actions here target the history list. They stay in place, so the layout doesn't jump.

### D5: Bulk delete path

```
ConversationListSection ──onAction(applicable, selected)──▶ useConversationBulkActions
   (lib)                                                     │ opens ConfirmationDialog (danger)
                                                             ▼ confirm
                                                ConversationsContext.deleteConversations(ids)
                                                   │ dedup → chunks of 100 → sequential
                                                   ▼
                                      server-api conversations.api.ts deleteConversations(ids)
                                                   │ conversationsApi.deleteConversations(...)
                                                   ▼
                                      POST /api/v1/conversations/deletions (existing)
```

- **Non-optimistic**, unlike single delete. Bulk removal of rows that may come back on a partial failure would flicker many rows. Waiting behind the dialog's loading state mirrors Delete all, which users already know.
- **Sequential chunks**: selections above 100 are rare. Sequential requests keep upstream load bounded, and the merge stays simple. A thrown chunk counts its ids as `UNKNOWN` failures, so a single network blip turns into "partial failure" rather than "nothing happened".
- **Eligibility** mirrors the row menu exactly (`isReadonly || sharedWithMe || publishedWithMe` → no Delete, see `deriveConversationRowActionState`). The backend already returns `FORBIDDEN` for non-owned ids, so the frontend filter only makes the dialog honest.
- **Outcomes reuse the Delete all copy structure**:
  - total failure: an inline error, the dialog stays open;
  - partial failure: an error toast, the mode stays on, failed rows remain selected;
  - success: a toast, and the mode ends.

  In the partial and success cases the app navigates to `/` when the open chat was removed.

### D6: Bulk export path

- `exportSelected(refs)` joins `exportSingle` / `exportAll` in `useConversationExport`. The body of `runExportAll` after listing (fetch with 429 retry → strip attachments → envelope → download) moves into a private `runExportConversations(jobId, refs, fileName, kind, failurePolicy, signal)` used by both, so the two modes cannot drift.
- **Partial success, not all-or-nothing.** The user hand-picked these chats, so one unreadable chat (deleted elsewhere, access revoked, a transient 5xx) must not throw away the other 49. `exportSelected` uses `ExportFailurePolicy.SkipFailed`:
  - every per-conversation failure is skipped and its title recorded;
  - the file is built from what was fetched;
  - the job settles `Warning` with the new `ConversationTransferWarningCode.ConversationSkipped` and the skipped titles, through the queue's existing `warnJob`. This is the same "delivered, but incomplete" status the ZIP export uses for skipped attachments.

  Only failures that would hit every remaining request, or leave nothing to deliver, stop the job: 401, cancellation, a failed file build, and all conversations skipped. The skipped chats are reported once at the end (one warning toast plus the row tooltip), never as a toast per chat.
- **Export-all keeps `AbortOnError`.** Its spec mandates aborting on a non-404 error, and changing it is outside this change. Moving it to `SkipFailed` later is a one-argument change, but needs a `conversation-export` delta because that spec mandates the abort.
- **No own-conversation filter.** Each selected row's menu offers Export, read-only ones included, and attachment stripping already protects against cross-bucket references.
- **New enum members**, all string enums per `.claude/rules/all-ts.md`:
  - `ConversationTransferSubjectKind.Selected`, which changes `libs/chat-shared`;
  - `ConversationTransferKind.ExportSelected`;
  - `ExportFileNameKind.SelectedConversations`.
- **The success event gains an optional `count`**, so the app's existing `handleExportSuccess` can show "N conversations exported." without knowing the job kind.
- After starting the job, the hook ends select mode at once. The queue is the progress record, and keeping the mode would invite a double export.

### D7: Module placement

| Concern | Module |
|---|---|
| Selection state | `libs/conversation-panel/src/hooks/useConversationSelection.ts` (private) |
| Action descriptor types | `libs/conversation-panel/src/models/conversation-selection.ts` (public) |
| Action bar | `libs/conversation-panel/src/components/SelectionActionBar/SelectionActionBar.tsx` (private) |
| Selection header | `ConversationListHeader` (new branch next to the search branch) |
| Row checkbox | `ConversationRow` (select-mode branch replaces `RowLink`) |
| Threading `isSelectionMode`, `selectedIds`, `onToggleSelected` | `ConversationList` → `RowRenderer` → `ConversationRow`, through `RowRendererData` |
| Select mode + actions + bulk delete dialog state | `apps/chat/src/hooks/conversation-panel/useConversationBulkActions.tsx` |
| Bulk delete dialog render | `apps/chat/src/components/ConversationPanel/ConversationPanelOverlays.tsx` |
| Context method | `apps/chat/src/context/ConversationsContext.tsx` |
| Server-api wrapper | `apps/chat/src/server-api/conversations.api.ts` |
| Export | `libs/chat-hooks/src/conversation/useConversationExport/useConversationExport.ts` |

**Library isolation.**

- `libs/conversation-panel` receives only translated strings, icon nodes and callbacks. It never sees ids-to-path mapping, endpoints, dialogs, toasts, routing or feature flags.
- `libs/chat-hooks` keeps using the injected `conversationsApi` / `filesApi`, as its exception allows.
- No lib imports `@epam/ai-dial-chat-api-client` beyond what `chat-hooks` already does.

### D8: Memoisation

- `selectionActions` is a `useMemo` over stable callbacks (`exportSelected`, `openBulkDeleteDialog`, `toContextId`, `getRawItem`, `t`, `isConversationExportHidden`).
- `selectedIds` is a `ReadonlySet` whose identity changes only on selection changes.
- `RowRendererData` gains `isSelectionMode`, `selectedIds` and `onToggleSelected`. `ConversationRow` receives `isSelected: boolean` (not the set), so `memo(ConversationRow)` re-renders only the toggled row.
- `ConversationPanelView`'s `sectionLabels` adds the new labels inside its existing `useMemo`.
- `headerActions` stays memoized. Passing `onSelect` and `isSelectDisabled` into `ConversationPanelMenu` adds two deps.

### D9: Loading, empty and error states

| State | Behaviour |
|---|---|
| Loading (`isLoading`) | Existing list skeleton unchanged. Select menu item disabled. In mode: Select all and actions disabled, selection kept (no new skeleton — no new server data). |
| Empty list | Select menu item disabled. If the list empties while in mode, for example after deleting everything, the hook ends the mode on success anyway. |
| No search results in mode | The list shows its existing no-results state. Select all is disabled (nothing matches). Hidden picks keep the count and the actions. |
| Delete running | `ConfirmationDialog` `isLoading` with `BasicI18nKeys.DeletingStatus` announced. Cancel ignored. |
| Delete errors | See D5. |
| Export errors | Existing queue and toast handling, with the selected-mode copy. |

## Risks / Trade-offs

- **Hidden selected rows get deleted** → the count in the header and dialog always shows the total. The dialog title states the exact number. Mitigation accepted over pruning on filter change, which would break the search-and-pick workflow.
- **Header density on narrow screens** → the count text truncates (`min-w-0 truncate`) before any icon moves. The three-icon cluster is unchanged from today.
- **Scheduled-task rows represent a group of runs** → bulk delete and export act on the row's id only, matching the row menu. Deleting a task row can surface the previous run as the new row. That behaviour exists today for single delete; it is documented, not changed.
- **Long selections and export memory** → selected export uses the same in-memory envelope as export-all, whose existing `FileTooLarge` handling covers allocation failures.
- **Id format (verified, not a risk)** → `ConversationListItemDto.id` is documented in `apps/chat-api/src/conversations/dto/conversation-list.dto.ts` as the full DIAL Core resource URL (`conversations/{bucket}/…`), which is exactly what `POST /api/v1/conversations/deletions` validates. The context sends the ids unchanged, and task 5.3 pins this with a test.

## Migration Plan

Additive. Ship lib and app together, or the lib first: it stays dormant without `selectionActions`. No data migration. Rollback means reverting the app commit, after which the Select item disappears. The lib additions are inert.

## Open Questions

- Should a future "Export with attachments" become a second export action, or a submenu, once a multi-conversation `.dial` format exists? Not needed now; the descriptor list absorbs either.
- Should Delete all move into select mode (Select all → Delete), removing a menu item? Kept separate for now: Delete all also removes chats the current filter hides, a distinct intent.
