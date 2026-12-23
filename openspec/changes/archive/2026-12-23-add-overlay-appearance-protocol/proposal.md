# Proposal: add an `appearance` channel to the chat overlay protocol

Issue #9225, step S6.1 (library and SDK side; the embedded app's handling is S6.2).

## Why

An embedding host can choose the overlay's theme only by id, through the legacy `theme?: string` option, and the iframe stores that choice as the user's persistent preference (`setTheme(payload.theme)` in `apps/chat/src/context/overlay/OverlayContext.tsx`, inside `handleSetOverlayOptions`). A host that needs its own brand colours, or a celebration pack bound to its brand, has to ask the operator for a new catalog theme. S5.2 (`resolve-custom-theme-schemes`) gave the app a resolved theme model, the browser-side token validator `validateThemeColors` (`apps/chat/src/utils/theme-tokens.ts`) and registered pack bindings (`selectCelebrationPackRef` in `apps/chat/src/utils/celebration-pack.ts`). This change defines the wire contract that lets a host send those overrides, so S6.2 can apply them.

The SDK cannot carry such a field safely today:

- `ChatOverlay.setOverlayOptions` (`libs/chat-overlay/src/lib/ChatOverlay.ts`) merges `theme`, `modelId`, `overlayConversationId` and `enabledFeatures` with `??`, so it cannot tell an omitted field from `null`. Only `auth` uses `Object.hasOwn`.
- An older iframe ignores unknown `SET_OVERLAY_OPTIONS` fields (`hasSetOverlayOptionsPayload` in `apps/chat/src/context/overlay/handlers/payload-guards.ts` checks only the fields it knows) and still answers `{ applied: true }`. A host cannot tell that its overrides were dropped.
- `OverlayRequestError` carries only `code` and `message`, so a rejection cannot say which entry failed.

## What Changes

- **`appearance` field.** New optional `appearance?: OverlayAppearance | null` on `ChatOverlayOptions` and `SetOverlayOptionsPayload`, next to the legacy `theme` string. Both fields can be sent together. Omitted means no change, `null` clears the overrides, and an object replaces them all at once. The object carries only two things:
  - `tokens`: colour-token overrides limited to the `bg-`, `text-` and `stroke-` families;
  - `celebrationPacks`: references `{ packId, version }` to celebration packs, keyed by event id.

  It never carries a URL, code or a free-form CSS value. Unknown keys are rejected.
- **Validation before any effect.** A new pure `validateOverlayAppearance(value)` in the protocol checks shape, families, sizes and the pack-reference grammar. Limits: at most 256 tokens, values of at most 128 characters, at most 16 pack references, at most 32 KiB serialized. `ChatOverlay` runs it before storing or sending anything, so an invalid constructor value throws and an invalid `setOverlayOptions` call rejects. Either way nothing is stored or sent. The function is the shape gate the iframe runs first in S6.2. Colour values are still checked by the app's existing `validateThemeColors`, and no second colour validator is added.
- **Structured rejection.** `OverlayRequestError` gains an optional `issues: OverlayPayloadIssue[]` (`{ path, reason }`, where `reason` is the string enum `OverlayPayloadIssueReason`). An issue never repeats the rejected value. The rejection uses the existing `INVALID_PAYLOAD` code, so an older SDK still parses it. `ChatOverlayRequestError` exposes `issues`. An app that advertises the capability (below) SHALL reject the whole update (theme, model, conversation, features and appearance together) when any part of it is invalid.
- **Capabilities and fallback.** `SetOverlayOptionsResponse` gains an optional `capabilities: OverlayCapabilities` (`{ appearance?: 1 }`). `ChatOverlay.getCapabilities()` and `ChatOverlayManager.getCapabilities(id)` return the capabilities from the latest response. They return `undefined` before any response and `{}` from an older iframe. An older iframe ignores `appearance` and still applies the legacy `theme`. An older SDK never sends `appearance` and ignores `capabilities`. The design defines the compatibility matrix.
- **The `ChatOverlay` handshake survives a rejected appearance.** If the iframe rejects the update that `READY` triggers, the SDK resends it once without `appearance` and reports the rejection through a new optional `onAppearanceRejected` callback. A rejected `setOverlayOptions` call restores the stored options taken before that call, so a later resend does not repeat the rejected values.
- **Security is unchanged.** The parent-window identity check, the origin allowlist, origin pinning, the `hostDomain` check and the payload-free `INIT_READY` and `READY` events all stay as they are. Capabilities travel only in the response to the pinned host, never in a `'*'` bootstrap event.
- **Docs.** Update `libs/chat-overlay/README.md`, `docs/chat-overlay-migration-guide.md`, `docs/architecture.md` (overlay protocol) and the embedding-host section of `docs/theme-customization.md`. They gain examples of setting, clearing and rejecting an appearance and of the capability handshake. They also keep this channel apart from the host-page `--dial-overlay-panel-*` custom properties (#10072).

Nothing is **BREAKING**. Every field is optional, and an older iframe or SDK keeps working.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `chat-overlay-protocol`: the protocol module gains the appearance types, the validator, `OverlayPayloadIssue`, the capability types and an appearance size-limit constant. `SET_OVERLAY_OPTIONS` gains `appearance` with its own omitted/`null`/object semantics. The response gains `capabilities`, and `OverlayRequestError` gains `issues`. The capability contract and the compatibility matrix are added.
- `chat-overlay-library`: `ChatOverlay` accepts, pre-validates, stores and serializes `appearance`. `setOverlayOptions` tells an omitted `appearance` from `null` and restores its stored options after a rejection. The SDK gains `getCapabilities()`, `onAppearanceRejected`, the handshake retry and `ChatOverlayRequestError.issues`. `ChatOverlayManager` forwards `getCapabilities`, and the README documents all of this.

`chat-overlay-security-config` and `overlay-request-routing` keep their requirements unchanged. No check moves, and `SET_OVERLAY_OPTIONS` keeps its `HostOptions` route. `chat-overlay-app-mode` and `theme-selection` change in S6.2, when the app applies the field.

## Problem, Solution, Non-goals

- **Problem:** a host has no validated, non-persistent way to restyle or rebrand the embedded chat, and it cannot detect whether an iframe supports such a way.
- **Solution:** a versioned, fully validated `appearance` field, a capability flag in the options response, and structured rejection issues. All three live in the pure protocol module and the SDK, which stays free of app knowledge.
- **Non-goals:**
  - the iframe applying overrides, composing them over the palette, building its strict colour check on `validateThemeColors`, or selecting a pack (all S6.2);
  - first paint and the theme cache (S5.3, already merged; untouched);
  - fonts, images, logos, shadows or any non-colour token;
  - `null`-clears semantics for `theme`, `modelId`, `overlayConversationId` or `enabledFeatures`, which stay `??`-merged;
  - a new event type or a payload on `INIT_READY` or `READY`;
  - the overlay sandbox app (S6.2 adds its case);
  - the `--dial-overlay-panel-*` host-page chrome.

## Alternatives considered

1. **Baseline: no new field, keep catalog-only themes.** Hosts still cannot brand the chat without the operator. Rejected because it is the issue itself.
2. **Grow the `theme` string into `string | object`.** Older iframes would treat an object as malformed (`hasOptionalStringField` fails) and drop the whole handshake. The type also mixes a persistent selection with transient overrides. Rejected.
3. **A separate request type (`SET_APPEARANCE`).** This route is atomic per message, but a host that changes the theme and the overrides together needs two requests, and the pair cannot be all-or-nothing. A new request type also needs a new route, a handler table entry and a new trusted path. Rejected: the requirement is one atomic update next to the legacy field.
4. **Advertise capabilities in the `READY` event (chosen against).** The SDK would know them before the first send, but `READY` is posted to `'*'` before any host is known, and the origin-validation requirement keeps it payload-free. The options response reaches only the pinned host. An older iframe already ignores the unknown field, so the first send costs nothing extra. **Pick: capabilities in `SET_OVERLAY_OPTIONS/RESPONSE`.**
5. **A new `INVALID_APPEARANCE` error code (chosen against).** An SDK that predates the code would drop the response as malformed (`isOverlayMessageResponse` checks `code` against its enum) and time out. **Pick: `INVALID_PAYLOAD` plus `issues`.**

## Acceptance criteria

- `overlay-protocol` suite: the validator accepts valid objects and `null`. It rejects unknown keys, keys outside the three families, a value that is not a string or is too long, too many tokens, too many pack references, a malformed pack reference and an oversized object. It reports every issue in one pass, issues never contain values, and the issue list is capped. `isOverlayMessageResponse` accepts an error that carries `issues`.
- `ChatOverlay` suite:
  - an omitted `appearance` keeps the stored value, `null` sends `null`, and an object replaces the stored value;
  - an invalid multi-field update (for example `theme` plus a bad token) neither stores nor posts anything, and its promise rejects with `issues`;
  - an iframe rejection with `issues` restores the stored options taken before the call;
  - a forged capability or rejection response from another window is ignored;
  - `getCapabilities()` is `{}` after a response without `capabilities`, and `{ appearance: 1 }` with it;
  - the handshake retry runs once without `appearance` and calls `onAppearanceRejected`;
  - the legacy `theme` is still sent in every case.
- The `ChatOverlayManager` suite covers `getCapabilities` forwarding and the unknown-id error.
- `npm exec nx test chat-overlay`, `npm exec nx lint chat-overlay` and `npm exec nx build chat-overlay` pass. `npm run validate:docs` passes once at the end.
- The README, the migration guide and `docs/architecture.md` describe the field, the semantics, the limits, the rejection shape and the compatibility matrix, with set, clear, rejection and capability-handshake examples.

## Impact

- **Code (lib only):**
  - `libs/chat-overlay/src/protocol/overlay-protocol.ts` (the appearance, issue and capability types, and `OverlayRequestError.issues`; still import-free);
  - a new `libs/chat-overlay/src/protocol/overlay-appearance.ts` (limits and the validator; it imports only from `./overlay-protocol`), re-exported through `libs/chat-overlay/src/protocol.ts`;
  - `libs/chat-overlay/src/lib/ChatOverlay.ts` and `libs/chat-overlay/src/lib/ChatOverlayManager.ts`;
  - the protocol, `ChatOverlay` and `ChatOverlayManager` suites.

  No change to `apps/*`, `apps/chat-api` or any other lib.
- **Lib isolation:** `chat-overlay` gains only transport-neutral data types, size limits, a shape grammar and pure validation. Colour validity (`CSS.supports`), palette composition, persistence, the celebration catalog lookup and the decision to apply all stay in `apps/chat` (S6.2), behind `OverlayContext`. The lib does not import `apps/chat/src/utils/theme-tokens.ts` and does not copy it. The pack-reference grammar matches the BFF's `THEME_PACK_ID_PATTERN` and `THEME_PACK_VERSION_PATTERN` (`apps/chat-api/src/themes/types/theme-catalog.ts`). Being the wire contract for that field, it is written once in the protocol. The design records the drift risk.
- **Public API:** additive. The new exports are `OverlayAppearance`, `OverlayAppearanceTokenFamily`, `OVERLAY_APPEARANCE_LIMITS`, `validateOverlayAppearance`, `OverlayPayloadIssue`, `OverlayPayloadIssueReason`, `OverlayCapabilities`, `OVERLAY_APPEARANCE_CAPABILITY_VERSION`, `ChatOverlay.getCapabilities`, `ChatOverlayManager.getCapabilities`, `ChatOverlayRequestError.issues` and `ChatOverlayOptions.onAppearanceRejected`. Publishing this needs a minor version.
- **i18n:** none. Issue reasons are machine codes, and the SDK has no UI. **RTL:** none. **Loading skeleton:** none; no UI renders server data.
- **Shared libs and global providers:** this touches one publishable lib only, and no app provider changes in this step.
- **Rollback:** revert the change. A host that started sending `appearance` falls back exactly as with an older iframe: `appearance` is ignored and `theme` is applied.
