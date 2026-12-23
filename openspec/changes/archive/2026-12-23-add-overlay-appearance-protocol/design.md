# Design: overlay appearance protocol (S6.1)

## Context

See proposal.md (Why). The current state that shapes the approach:

- `SET_OVERLAY_OPTIONS` is the only host-options request. The app checks it with `hasSetOverlayOptionsPayload` (`apps/chat/src/context/overlay/handlers/payload-guards.ts`), which checks only the fields it knows, so an unknown `appearance` key passes and is ignored. `handleSetOverlayOptions` in `apps/chat/src/context/overlay/OverlayContext.tsx` runs these steps in order:
  1. checks the allowlist (`matchesAllowedOrigin`);
  2. checks the payload shape;
  3. checks that `hostDomain` matches the origin;
  4. checks the origin pin;
  5. pins the origin;
  6. applies the fields one by one with `setTheme`, `setModelId`, `navigate` and `applyOverlayOverride`;
  7. answers `{ applied: true }`.
- `ChatOverlay` (`libs/chat-overlay/src/lib/ChatOverlay.ts`) keeps one mutable `options` object. `setOverlayOptions` writes to it eagerly with `??` (only `auth` uses `Object.hasOwn`), and `sendCurrentOverlayOptions` serializes it. On `READY` the SDK sends the current options again, and that send is the handshake. A response with `error` rejects with `ChatOverlayRequestError`. A message from any window other than the iframe is dropped first, in `handleMessage`.
- `isOverlayMessageResponse` accepts `error` only when `code` is in the receiving SDK's `OverlayRequestErrorCode`. This is why a new error code would break older SDKs.
- The colour checks are app-owned: `validateThemeColors` in `apps/chat/src/utils/theme-tokens.ts` (S5.2 D5). S5.2 D5 also says that S6.1 composes host overrides through the same function. The pack-binding grammar is defined only in the BFF (`THEME_PACK_ID_PATTERN` and `THEME_PACK_VERSION_PATTERN` in `apps/chat-api/src/themes/types/theme-catalog.ts`). In the app, `selectCelebrationPackRef` (`apps/chat/src/utils/celebration-pack.ts`) falls back to the index default when a binding is not listed.
- `libs/chat-overlay` has no dependencies, and `overlay-protocol.ts` must stay import-free (spec `chat-overlay-protocol`).

User decisions (2026-12-23):

- **Token allowlist:** the `bg-`, `text-` and `stroke-` families only.
- **Limits:** 256 tokens, values of 128 characters, 16 pack references, 32 KiB.
- **Rejection:** `INVALID_PAYLOAD` plus `issues`.
- **Pack references:** the shape is checked now, and an unlisted reference falls back when used.

## Goals / Non-Goals

**Goals:** one wire contract that both sides read from the protocol module. The SDK rejects a bad shape before anything leaves the host page. The capability and the rejection shape let a host see what happened in every SDK and iframe pairing.

**Non-Goals (design level):**

- no change to the order of the app's origin checks (S6.2 adds validation after step 5 and before step 6, nothing earlier);
- no generic "options schema" framework for the other fields;
- no runtime colour parsing in the lib.

## Decisions

### D1. Types live in `overlay-protocol.ts`; limits and the validator get their own module

`OverlayAppearance`, `OverlayAppearancePackRef`, `OverlayAppearanceTokenFamily`, `OverlayPayloadIssue`, `OverlayPayloadIssueReason`, `OverlayCapabilities` and `OVERLAY_APPEARANCE_CAPABILITY_VERSION` go into `overlay-protocol.ts`. `ChatOverlayOptions`, `SetOverlayOptionsPayload`, `OverlayRequestError` and `SetOverlayOptionsResponse` reference them, so they must be in the import-free file. `OVERLAY_APPEARANCE_LIMITS` and `validateOverlayAppearance` go into a new `protocol/overlay-appearance.ts`, which imports only types and enums from `./overlay-protocol`. `src/protocol.ts` re-exports both files, and `export * from './protocol'` already carries them to the package root.

- *Why not everything in one file:* the protocol file is about 700 lines of declarations, and the spec keeps its function list short (the guards and `resolveOverlayFeature`). The validator has real branching and deserves its own unit and test file.
- *Not changed:* the existing `src/protocol.ts` next to `src/protocol/` breaks the rule against a file and a directory with the same name. Moving it is a drive-by refactor, so it is recorded as a follow-up only.

### D2. The SDK checks only the shape; colours are checked in the app

`validateOverlayAppearance` checks:

- that the value is a plain object (prototype is `Object.prototype` or `null`) with no unknown keys;
- the token-name grammar `^(?:bg|text|stroke)-[a-z0-9]+(?:-[a-z0-9]+)*$` with at most 64 characters;
- that each value is a string of 1–128 characters;
- the pack-reference grammar;
- the counts, and the UTF-8 size of `JSON.stringify(value)` measured with `TextEncoder`.

It does not check whether a value is a colour. `CSS.supports`, the character allowlist and the refusal of `var()`, `env()`, `attr()` and `url()` stay in `validateThemeColors`, which the app runs in S6.2. Copying them into the lib would give two validators that drift apart, and the user ruled that out. The family grammar is a subset of the app's `THEME_TOKEN_NAME_PATTERN` (`^[a-z][a-z0-9-]{0,63}$`), so a name the SDK accepts always passes the app's name check, and the app needs no `INVALID_TOKEN_NAME` reason. Of the shape checks, only the family rule is new; the rest only enforce shape and size.

- *Order and cost:* the size check runs first. Over 32 KiB, the validator returns `TOO_LARGE` alone without walking the entries. A section over its count limit returns `TOO_MANY_ENTRIES` without per-entry checks. After that every entry is checked, and the issues are cut to `maxIssues` (32). The walk is therefore bounded by 256 + 16 entries.
- *Paths:* a path is a dotted key path under `appearance` (`appearance.tokens.bg-layer-base`). A key that fails `^[A-Za-z0-9_-]{1,64}$` is written as its index (`appearance.tokens[2]`), so arbitrary host text never reaches logs or replies. Values never appear.
- *Pack-reference grammar:* `^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$` with at most 64 characters, for both the event id and `packId`, and strict semver `^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$` for `version`. A reference object must have exactly these two keys. These are the BFF's catalog-binding rules, written once for this wire field (see Risks).
- *Alternative:* a schema library such as zod. Rejected: the lib has zero dependencies by contract (spec `chat-overlay-library`, "Self-contained Vite library-mode build").

### D3. The rejection keeps `INVALID_PAYLOAD` and adds `issues`

`OverlayRequestError.issues?: OverlayPayloadIssue[]`. `isOverlayMessageResponse` does not inspect `issues`: a malformed `issues` must not turn a real rejection into a silent timeout. `ChatOverlayRequestError` copies only the well-formed entries, those with a string `path` and a known `reason`. The SDK builds the same error for its own pre-send rejection (`requestType: SET_OVERLAY_OPTIONS`), so a host has one `catch` path for both sides.

- *Alternatives:* a new `INVALID_APPEARANCE` code (proposal, Alternative 5: older SDKs would time out), or resolving `{ applied: false, issues }` (rejected before the change was created: a caller who does not check the flag misses the rejection, and `applied: false` stays reserved for its documented fallback meaning).

### D4. Capabilities travel in the options response; `READY` stays payload-free

An app that supports the contract adds `capabilities: { appearance: 1 }` to every successful options response. The SDK parses only a positive-integer `appearance` and stores `{}` when the field is missing, so `getCapabilities()` reads `undefined` (no response yet), `{}` (older iframe) or `{ appearance: n }`. The SDK always sends `appearance` when it has one stored. It does not strip the field for an older iframe, because that iframe already ignores it (the existing "older iframe ignores unknown field" scenario for `authProviderUiModes`). That avoids a second round trip, and the legacy `theme` in the same payload is the fallback.

Compatibility matrix (normative copy in spec `chat-overlay-protocol`):

| Host SDK | Iframe app | Appearance | Legacy `theme` | Host sees |
| --- | --- | --- | --- | --- |
| older | older | n/a | applied | unchanged |
| older | newer | not sent; overrides unchanged | applied | `applied: true` (extra `capabilities` ignored) |
| newer | older | sent, ignored | applied | `getCapabilities()` → `{}` |
| newer | newer | applied atomically or rejected | applied with it | `{ appearance: 1 }`, or `ChatOverlayRequestError` with `issues` |

### D5. The SDK keeps last-known options and restores them only after a structured rejection

`setOverlayOptions(update)`:

1. If `update` owns `appearance` and it is not `null`, the SDK validates it. Any issues → return `Promise.reject(new ChatOverlayRequestError(...))` before any write.
2. It takes a snapshot of the six mutable fields, then applies the update: `??` for the four legacy fields, which is unchanged; `Object.hasOwn` for `auth` and `appearance`; and `structuredClone` for an appearance object, so the stored copy is the validated one.
3. It sends. The SDK increments a per-instance generation counter for each call. On a rejection with `INVALID_PAYLOAD`, the SDK puts the snapshot back only if the generation still matches. A timeout or any other error leaves the stored options alone, which keeps today's behaviour where a pre-`READY` call is sent again on `READY`.

The snapshot covers all fields, not only `appearance`: a rejected update applied nothing in the iframe, so the SDK's last-known options must match that, or the next resend would apply the rejected `theme`.

- *Alternative:* commit only on success. Rejected: a call made before the iframe listens never gets a response and would be lost. Today the handshake resend recovers it.

### D6. Handshake retry and `onAppearanceRejected`

The `READY` handler calls an internal `sendHandshakeOptions()`. If the send is rejected with `INVALID_PAYLOAD` and every issue path starts with `appearance`, the SDK:

1. sets the stored `appearance` back to unset;
2. calls `options.onAppearanceRejected?.(error)`, passing the plain `OverlayRequestError` because the protocol types cannot reference the SDK class;
3. sends once more.

The SDK records `optionsGeneration` when it sends the handshake and does none of this if a `setOverlayOptions` call changed it since: that newer call carries the current options and settles on its own, and dropping its appearance or retrying would undo or override it. Without the retry, `READY_TO_INTERACT` would never come, because the app emits it only after accepting options, and `ready()` would hang. The retry happens once at most. The callback is a constructor option and is never serialized (`sendCurrentOverlayOptions` builds the payload field by field). A throw from the callback is caught and logged, so it cannot break the handshake.

- *Alternatives:*
  - reject `ready()`: the chat works fine with the legacy theme, so failing the whole embed is worse;
  - a new wire event: the spec forbids new event types in this change, and the information is local to the SDK.

### D7. Lib isolation

The lib knows the wire shape, the limits and the grammar, which are transport facts every DIAL Chat iframe shares. It does not know:

- how a colour is parsed;
- which tokens a theme defines;
- whether a pack is listed in the celebration index;
- where overrides are stored, or that they are not stored.

S6.2 adds an app adapter in `OverlayContext` that runs, in order, `validateOverlayAppearance`, a strict variant built on `validateThemeColors` (one that reports instead of dropping, which `theme-tokens.ts` gains in S6.2), and the existing payload guards. It then answers with one combined `issues` list or applies everything.

## Risks / Trade-offs

- **The pack-reference grammar exists in the BFF and in the protocol.** If the BFF changes its rule, a host can send a reference that the catalog would never bind. Mitigation: unlisted references already fall back at use (`selectCelebrationPackRef`). The protocol's JSDoc names the BFF constants, and a follow-up task in S6.2 adds a chat-api spec that asserts both regexes match. Comments in `apps/*` must not say "mirrors" (`.claude/rules/apps.md`), so the check is a test, not a comment.
- **The SDK accepts a value the iframe rejects** (for example `notacolor`). On `setOverlayOptions` the host gets a structured rejection. On the handshake, D6 retries without the appearance. The host learns about it only through `onAppearanceRejected`.
- **Restoring the snapshot can race with a newer call.** The generation counter makes the newest call win. A rejection of an older call never overwrites newer values.
- **Re-sending the whole appearance object on every update** costs at most 32 KiB per `setOverlayOptions` call, and calls are rare and made by the host. Replacing the overrides is idempotent.
- **An older iframe pins the host and silently ignores appearance**, which is the same as today for unknown fields. The host has to check `getCapabilities()`. The README says so prominently.
- **`structuredClone`** needs a recent browser. Every browser the chat supports has it, and the lib targets the same browsers. A JSON round-trip is not needed, because the validated shape is plain data.

## Migration Plan

1. S6.1 (this change) ships in a minor release of `@epam/ai-dial-chat-overlay`. No app or BFF deployment is needed. An iframe that does not advertise the capability ignores `appearance`, as the matrix states.
2. S6.2 makes the app advertise `appearance: 1`, validate atomically, compose the overrides over the palette, and select packs. It also updates `chat-overlay-app-mode` and `theme-selection`, and adds a sandbox case.
3. Rollback: revert this change and republish. Hosts compiled against the new types lose only the new symbols, and a host that keeps sending `appearance` to any iframe falls back to `theme`.

## Open Questions

None. The four questions asked before the change (allowlist, limits, rejection shape, pack-reference check) are answered above.
