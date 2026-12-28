# Design

## Context

See proposal.md for motivation. The relevant existing machinery, found by reading the code rather
than assuming it:

- **Schema → behavior extraction is already a pattern.** `deployment-configuration`'s "Frontend
  consumption of deployment configuration schema" requirement already turns specific
  `selectedDeploymentConfiguration.properties` entries into UI: `starter`/`button`'s `oneOf` becomes
  starter buttons (`getStartersFromSchema`, `libs/chat-hooks/src/conversation/starter-option.ts`),
  and every boolean property becomes a tool toggle (`useToolsMenu`,
  `libs/chat-hooks/src/useToolsMenu/useToolsMenu.ts`). Neither is driven by a vendor marker; both
  key off a literal property name/shape. `orchestrator_model` (epam/ai-dial-quickapps-backend#822)
  fits the same slot: a third reserved property name, `oneOf` of `{const, title}` with a `default`.
- **Per-conversation persistence of a configuration value already exists**, built for tool toggles:
  `useToolsMenu` holds the live state; `custom_content.configuration_value` carries it on every
  message (`ConversationRoute.tsx`, `Conversation.tsx`); it is persisted on the user message by the
  backend unchanged; `useFormSchemaToolSync.ts` restores it once per loaded conversation id from
  `getLatestToolConfiguration(messages)`. This is the exact "sticks for the conversation" behavior
  UC-2 of the backend design asks for — no new persistence layer is needed, only a second key in
  the same object and a parallel restore helper.
- **The two selector surfaces render differently.** `useModelSelector`'s built-in menu
  (`libs/conversation-input/src/hooks/useModelSelector.tsx`) feeds a flat `DeploymentItem[]` into
  the kit `Dropdown`'s `items` prop as `DropdownItem[]` — which already supports a native submenu
  per item (`children` / `renderSubMenu` / `subMenuOpen` / `subMenuHoverOptions`), the same
  mechanism `AddAttachmentButton.tsx`'s "Tools" row already uses for a row whose click only ever
  opens the submenu. That mechanism turns out not to fit this feature, since it swallows the row's
  own `onClick` (see D3) — this change anchors the submenu to the chevron instead, on both surfaces.
  Production hosts (`ConversationView`, `ConversationRoute`, `NewConversationComposer`) instead pass
  `modelPickerOverlay`, rendered as `DeploymentSelectorPanel.tsx` — a hand-built `<ul><li><MenuItem
  /></li></ul>` tree, not fed through `Dropdown`'s `items` prop. `DropdownItem.renderSubMenu` is
  therefore unreachable there regardless; a per-row submenu has to be a separately-anchored kit
  `Dropdown` nested in `renderRow`.
- **`DeploymentSelectorPanel` renders `CatalogItem[]`, not `DeploymentItem[]`.** The favorites list
  the panel renders is mapped from deployments via `mapDeploymentToCatalogItem`
  (`libs/chat-hooks/src/catalog/map-deployment-to-catalog-item.ts`,
  `apps/chat/src/utils/map-deployment-to-catalog-item.ts`), consumed by
  `useDeploymentSelectorOverlay.tsx`. `CatalogItem` carries no per-item configuration schema today —
  only `DeploymentsContext.selectedDeploymentConfiguration` is fetched, and only for the one
  currently-selected deployment.

## Goals / Non-Goals

**Goals:**
- Reuse the existing tool-toggle persistence pattern for a second, independent configuration key
  (`orchestrator_model`) rather than inventing a new one.
- Reuse kit primitives (`Dropdown` submenu, `EntityIdentity`, `MenuItemMark`, `Tooltip`/
  `tooltipProps`) for every new piece of UI; no hand-rolled submenu, icon lookup, or tooltip.
- Keep a deployment with no `orchestrator_model` property byte-for-byte unaffected (pill, request
  payload, menu rows).

**Non-Goals:**
- Cross-conversation "remember the last picked model" persistence — epam/ai-dial-chat#10273.
- A generic `oneOf(const/title)` → form-field renderer for arbitrary `/configuration` properties.
  `orchestrator_model` stays a literal, reserved key, exactly like `starter`/`button`.
- Client-side recovery from a stale/invalid pick (auto-reset to default on a 4xx) — left for a
  later change; this one surfaces the existing error-notification path only.

## Decisions

### D1: Recognize `orchestrator_model` by literal key, not a generic schema-driven renderer

The backend design doc's own open question 1 floated a vendor marker (`"dial:role":
"model-picker"`) so Chat could treat the property as opaque; PR #822 shipped without one. Building
a generic `oneOf` → dropdown-field renderer "in case a marker arrives later" would be speculative
and contradicts "no half-finished implementations" — there is exactly one such property today.
**Decision:** recognize the literal key `orchestrator_model`, the same way `starter`/`button`
already is. If the backend later adds a marker, the extraction function
(`getOrchestratorModelOptions`) is the one place to widen, with no spec or UI change needed.
**Alternative considered:** build the generic renderer now. Rejected — no second consumer exists,
and it would still need a marker to distinguish "render as a picker" from "render as a form field",
which does not exist yet either.

### D2: One hook, modeled directly on `useToolsMenu`, not a `useToolsMenu` extension

**Decision:** a new, independent `useOrchestratorModelPicker` hook
(`libs/chat-hooks/src/useOrchestratorModelPicker/useOrchestratorModelPicker.ts`), mirroring
`useToolsMenu`'s shape (derive from schema → local state → reset on deployment change → restore
callback → memoized value for the request). **Alternative considered:** extend `useToolsMenu`
itself to also track a single string selection alongside its boolean toggles. Rejected — tool
toggles are a `Record<string, boolean>` keyed by arbitrary property names; an orchestrator model
pick is a single reserved key with a different shape (a chosen option, not a set of flags) and a
different restore source shape. Folding them would make `useToolsMenu`'s already-documented
contract ("every boolean property of the schema") do two unrelated jobs. A parallel hook with a
parallel restore helper (`getLatestOrchestratorModelSelection`, next to
`getLatestToolConfiguration`) keeps both contracts single-purpose, and callers wire up two small
hooks exactly where they already wire up `useToolsMenu` (`ConversationRoute.tsx`, `Conversation.tsx`,
`ProjectConversationsSection.tsx`) and already merge two configuration sources (tools + starter
config) into one object.

Conversation load restores a stored pick when it is valid for the resolved deployment; an absent
or invalid stored value clears any previous local pick so the deployment schema default applies.
New sends, regenerate and edit use the live pick for the selected deployment. If that deployment
has no current pick, a stored `orchestrator_model` value is removed rather than replayed from the
target user message; other stored configuration values continue to follow the
`chat-hooks-conversation-handlers` contract.

### D3: Both surfaces anchor the submenu to the chevron via a nested kit `Dropdown`, not `renderSubMenu`

`DropdownItem.renderSubMenu` is the kit's built-in submenu mechanism, but it makes the **whole row**
the submenu's open/close trigger (hover and click both bind to the row element returned by the
kit's `useSubMenuFloating`), so the row's own `onClick` never fires — it is wired only onto the
nested `children` rows, not the top-level item. That conflicts with the requirement that clicking
the row itself launches the agent with its current pick while only the chevron opens "Use with".
**Decision:** both surfaces anchor the submenu to the chevron specifically, as a separately-rooted
`<Dropdown trigger={[Hover, Click]}>` wrapping just the chevron button, passed through the row's
`rightControl` slot (`useModelSelector.tsx`) or rendered directly in `renderRow`
(`DeploymentSelectorPanel.tsx`). `MenuItem`'s `rightControl` renders as a DOM sibling of the row's
own `<button>` — not nested inside it — so the row keeps its own independent `onClick` while the
chevron's `Dropdown` opens and closes on its own. **Alternative considered:** rewrite
`DeploymentSelectorPanel` to build its rows through `Dropdown`'s `items` prop so one submenu
mechanism (`renderSubMenu`) covers both surfaces. Rejected as disproportionate — `DeploymentSelectorPanel`
owns substantial behavior that depends on rendering raw `<MenuItem>` rows directly (animated
favorite-toggle exit, section headings, scroll-to-selected, height-animated list, extra options)
that would all need re-deriving under `items`, and `renderSubMenu` would still have cost the
row its own click handler either way. Two small, surface-appropriate submenu implementations is the
smaller, more reviewable change; both use the same kit `Dropdown` primitive, the same
chevron-anchored nesting, and the same `EntityIdentity` row content, so they stay visually and
behaviorally identical from the user's side. Escape's exact unwind behavior (how far it closes when
the chevron's `Dropdown` is nested inside the row list's own `Dropdown`) is vendor floating-ui
behavior across two independently-rooted floating trees, not a contract this change owns beyond
"closes gracefully, never strands focus on `<body>`" (`useModelSelector.spec.tsx`).

### D4: Favorites-row options are fetched when the selector opens, reusing the existing cache

The panel must decide *before* any hover whether to draw a chevron at all, so the chevron can't be
the thing that triggers the fetch. **Decision:** when the model selector opens,
`useDeploymentSelectorOverlay` fetches `getDeploymentConfiguration` for every row in the
already-filtered favorites/pinned list the panel renders (not the full unfiltered favorites set,
and not every catalog item), reusing the same helper and its existing 60-second
`deployments:configuration:<userSub>:<deploymentName>` server-side cache — so a model already
selected, or hovered earlier in the same minute, costs nothing extra. **Alternatives considered:**
(a) fetch only for the currently selected row (cheapest, but then only the active agent could ever
show a chevron — contradicts the issue's own screenshot, which shows the affordance on a favorites
row); (b) ask the backend for a bulk "which of these deployments are multi-model" endpoint
(correct long-term shape, but a new backend contract is out of scope for this change and unblocked
by nothing it currently needs). **Risk accepted:** opening a favorites list fans out to one request
per visible row; repeat opens within 60 seconds reuse the existing cache. Closed selectors make no
requests for favorite-row options.

### D5: Selection styling matches each surface's existing convention

The built-in dropdown already marks a selected row with `MenuItemMark.Check`
(`useModelSelector.tsx`); `DeploymentSelectorPanel` already marks a selected row with
`MenuItemMark.Tint` (`mark={MenuItemMark.Tint}` in `renderRow`). **Decision:** the "Use with"
submenu's rows use the same mark convention as their own host surface, rather than introducing a
third, submenu-specific convention — a user who already knows the composer's selection style sees
exactly that style one level deeper.

### D6: The BFF reuses stored configuration only to continue the same pending user message

**Decision:** `conversation-streaming.service.ts` starts with the configuration supplied by the
current request. It falls back to the last stored configuration only when the request has no
`customContent` and uses `ContinueLastUser`, which resumes the same pending user message. New
messages, regenerate, and edit use only the configuration supplied by that request; regenerate
and edit replace the target user message's stored configuration with that value, or remove it when
none is supplied. This behavior applies to the entire `configuration_value` record (including
form, starter, tool, and orchestrator-model values), not only `orchestrator_model`, preventing
deployment-specific configuration from a previous request from leaking into a later one. The
existing upstream adapter continues to pass the selected configuration through unchanged.
**Alternative considered:** keep using the last stored configuration for every request with no
new value. Rejected because a deployment switch or a regenerate/edit can then replay configuration
that belongs to a different deployment.

## Risks / Trade-offs

- **[Risk] Per-row configuration fetch (D4) fans out N requests when the panel opens, for a
  favorites list of N conversational items.** → Mitigation: bounded by favorites list size (a
  user-curated, typically small set), served by the existing 60s cache on repeat opens within that
  window, and issued only for rows the panel is about to render (post-filter), not the whole
  catalog. If this proves costly in practice, the follow-up is a backend bulk-configuration
  endpoint — explicitly deferred, not solved here.
- **[Risk] Two independent submenu implementations (D3) could drift in appearance over time.** →
  Mitigation: both consume the same `EntityIdentity`-based row renderer and the same
  `OrchestratorModelOption[]` data shape from `useOrchestratorModelPicker`/`getOrchestratorModelOptions`,
  and both anchor a nested `Dropdown` to the chevron via `rightControl`/`renderRow`; only the
  surrounding row-list rendering (`Dropdown items=` vs. hand-built `<MenuItem>`) differs.
- **[Risk] A stale pick (model removed from the manifest) surfaces only as a generic error
  notification (D-non-goal), not a guided recovery.** → Mitigation: this matches how every other
  4xx from a completion request is already handled; the backend's own message names the offending
  value, so the user is not left guessing. A guided "falls back to default" UX is a reasonable
  follow-up once this ships.

## Migration Plan

No breaking change. A deployment whose manifest sets only `orchestrator.deployment` (or omits the
field entirely) has no `orchestrator_model` property, so every new code path short-circuits to "no
options" and every existing pill/menu/request is unaffected. No data migration, no feature flag:
visibility is schema-driven (`orchestrator-model-selection`'s "Visibility is schema-driven, not
feature-gated" requirement), so the feature activates per-deployment the moment an author adds a
second `orchestrator.deployments` entry — no rollout step on the Chat side. Rollback is a plain
revert; no persisted data format changes (the new `orchestrator_model` key is just one more
optional key inside the already-generic `configuration_value` object).

## Open Questions

- Exact wording/placement of the "Use with" section heading inside the stacked mobile view (a
  plain heading vs. reusing the bottom sheet's own title slot) — cosmetic, resolved during
  implementation against the existing Tools-bottom-sheet pattern without affecting the spec.
- ~~Whether `EntityIdentity`'s type-label/version display (`showType`, `showVersion`) should be
  suppressed for a "Use with" row~~ — **Resolved during 5.1's implementation:** both are set to
  `false`. An `OrchestratorModelOption` carries only `const`/`title`, no independent version string,
  and every row in this submenu is implicitly a model, so the type badge and version line would show
  nothing or a misleading default. This is an implementation detail; it does not change the
  requirement that the row shows an icon and a title.
