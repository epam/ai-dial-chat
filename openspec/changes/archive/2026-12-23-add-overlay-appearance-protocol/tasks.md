# Tasks

Slicing strategy: **contract-first**. Group 1 fixes the wire types, group 2 the shared validator, and group 3 the SDK that uses both. Each group lands its own tests and docs. Group 4 holds only the integration checks. Only `libs/chat-overlay` and the docs change; nothing under `apps/*` changes (the app side is S6.2).

## 1. Wire types in the protocol module

- [x] 1.1 In `libs/chat-overlay/src/protocol/overlay-protocol.ts`, add these, keeping the file import-free and giving every symbol and field a JSDoc comment (`.claude/rules/libs.md`):
  - `OverlayAppearanceTokenFamily` (string enum `Bg = 'bg-'`, `Text = 'text-'`, `Stroke = 'stroke-'`);
  - `OverlayAppearancePackRef` (`packId`, `version`), whose JSDoc names the BFF's `THEME_PACK_ID_PATTERN` and `THEME_PACK_VERSION_PATTERN` as the source of the grammar;
  - `OverlayAppearance` (`tokens?`, `celebrationPacks?`);
  - `OverlayPayloadIssueReason` (string enum with the seven reasons from spec `chat-overlay-protocol`) and `OverlayPayloadIssue`;
  - `OverlayCapabilities` (`appearance?: number`) and `OVERLAY_APPEARANCE_CAPABILITY_VERSION = 1`.

  Verify: `npm run test:file -- libs/chat-overlay/src/protocol/tests/overlay-protocol.spec.ts` passes, and the file still has no `import`.
- [x] 1.2 In the same file, extend the existing interfaces:
  - `ChatOverlayOptions.appearance?: OverlayAppearance | null`;
  - `ChatOverlayOptions.onAppearanceRejected?: (error: OverlayRequestError) => void`;
  - `SetOverlayOptionsPayload.appearance?: OverlayAppearance | null`;
  - `SetOverlayOptionsResponse.capabilities?: OverlayCapabilities`;
  - `OverlayRequestError.issues?: OverlayPayloadIssue[]`.

  Leave `isOverlayMessageResponse` unchanged; it must keep ignoring `issues` (design D3). Verify: `npm run test:file -- libs/chat-overlay/src/protocol/tests/overlay-protocol.spec.ts` with new cases: a response whose `error` carries `issues` is accepted; a response whose `issues` is malformed is still accepted; an unknown `code` is still refused.
- [x] 1.3 Add a "Protocol API" entry to `libs/chat-overlay/README.md` for the new types and enums, listing all members of `OverlayPayloadIssueReason` and `OverlayAppearanceTokenFamily`. Verify: every name the README imports exists in `libs/chat-overlay/src/index.ts`'s export graph (checked again by `npm run validate:docs` in 4.2).

## 2. Shared appearance validator

- [x] 2.1 Create `libs/chat-overlay/src/protocol/overlay-appearance.ts`, importing only from `./overlay-protocol` (extensionless specifier).
  - Export `OVERLAY_APPEARANCE_LIMITS` (`maxTokens: 256`, `maxTokenNameLength: 64`, `maxTokenValueLength: 128`, `maxPackRefs: 16`, `maxSerializedBytes: 32768`, `maxIssues: 32`) as a frozen `as const` object.
  - Export `validateOverlayAppearance(value: unknown): OverlayPayloadIssue[]` per design D2, which fixes the check order (size, counts, entries), the plain-object test, the family grammar, the pack grammar and the index paths for unsafe keys.

  Use arrow functions, no nested ternaries, and no DOM or `CSS` access. Re-export the module from `libs/chat-overlay/src/protocol.ts`. Verify: `npm run test:file -- libs/chat-overlay/src/protocol/tests/overlay-appearance.spec.ts` (2.2).
- [x] 2.2 Write `libs/chat-overlay/src/protocol/tests/overlay-appearance.spec.ts` with an `it.each` table that covers every scenario of the spec requirements "The protocol defines the appearance shape and limits" and "Payload issues identify a failure without its value". The table includes:
  - `null` and `{}` are valid;
  - the `bg-`, `text-` and `stroke-` names pass, and `shadow-md`, `theme-font` and uppercase names fail;
  - `logoUrl` is an unknown key;
  - a number, an empty string and a 129-character value are refused;
  - bad pack references are refused, and so are extra keys in a pack reference;
  - 257 tokens and 17 pack references fail with one issue each;
  - over 32 KiB returns only `TOO_LARGE`;
  - a multi-field case returns three issues in one pass;
  - an unsafe key is reported by index;
  - 40 invalid tokens are capped at 32 issues;
  - no issue `JSON.stringify` contains a rejected value;
  - an array, a class instance and an `Object.create(null)` object are classified.

  Verify: the file passes.
- [x] 2.3 Document `validateOverlayAppearance` and `OVERLAY_APPEARANCE_LIMITS` in `libs/chat-overlay/README.md` under "Protocol API": the families, the limits, the issue paths, and a statement that colour validity is decided by the iframe, not the SDK. Verify: the README example compiles against the exports (re-checked in 4.2).

## 3. SDK: `ChatOverlay` and `ChatOverlayManager`

- [x] 3.1 `ChatOverlayRequestError` in `libs/chat-overlay/src/lib/ChatOverlay.ts` gains `readonly issues: readonly OverlayPayloadIssue[]`, which copies only the well-formed `error.issues` entries (a string `path` and a known `reason`), or `[]`. Verify: `npm run test:file -- libs/chat-overlay/src/lib/tests/ChatOverlay.spec.ts` with cases for a rejection with issues, a malformed entry being dropped, and the existing `ACTIVE_CONVERSATION_UNAVAILABLE` case exposing `issues: []`.
- [x] 3.2 Pre-send validation (spec "ChatOverlay validates appearance before storing or sending it").
  - The constructor validates `options.appearance` before creating any DOM and throws `ChatOverlayRequestError` (`INVALID_PAYLOAD`, `SET_OVERLAY_OPTIONS`, `issues`).
  - `setOverlayOptions` returns a rejected promise with the same error before writing any field or posting.

  Verify in `ChatOverlay.spec.ts`:
  - an invalid multi-field update (`theme`, `modelId`, bad token) posts nothing and leaves every stored field unchanged, as checked through the next handshake payload;
  - an invalid constructor appearance throws and leaves `#root` empty.
- [x] 3.3 Appearance storage and serialization (spec "ChatOverlay stores and sends appearance with omitted, null and object semantics").
  - Use `Object.hasOwn` for `appearance` and store a `structuredClone` of it.
  - `sendCurrentOverlayOptions` includes `appearance` whenever it is stored (object or `null`) and omits it while unset.
  - Widen the `setOverlayOptions` `Pick` with `'appearance'`.
  - Leave the four legacy `??` merges unchanged.

  Verify in `ChatOverlay.spec.ts`:
  - omitted keeps the stored value;
  - `null` is posted, and posted again on a later `theme` update;
  - an object replaces the stored value;
  - mutating the host's object after the call does not change the posted payload;
  - the handshake omits `appearance` when it was never set;
  - the legacy `theme` is posted alongside it in every case.
- [x] 3.4 Restore after a rejection (spec "A rejected options update restores the previous options", design D5). Before applying an update, snapshot the six mutable fields (`theme`, `modelId`, `overlayConversationId`, `enabledFeatures`, `auth`, `appearance`) and bump a per-instance generation counter. On an `INVALID_PAYLOAD` rejection, restore the snapshot if the generation still matches. Leave everything stored on a timeout or any other error. Verify in `ChatOverlay.spec.ts`:
  - an iframe rejection of `theme: 'dark'` plus a structurally valid bad colour restores `theme: 'light'` and an unset appearance;
  - an older rejected call after a newer call restores nothing;
  - a timed-out call keeps its values and resends them on `READY`.
- [x] 3.5 Capabilities (spec "ChatOverlay reports the iframe's capabilities").
  - Parse `capabilities` from every successful `SET_OVERLAY_OPTIONS` response, keeping `appearance` only when it is a positive integer.
  - Add `getCapabilities(): OverlayCapabilities | undefined` with a one-line JSDoc.

  Verify in `ChatOverlay.spec.ts`:
  - `undefined` before any response;
  - `{ appearance: 1 }` from a capable response;
  - `{}` from `{ applied: true }` (older iframe), with the same payload having carried `theme`;
  - `{}` for `capabilities: { appearance: '1' }`;
  - a forged response from another `window` (untrusted source) changes neither the capabilities nor the stored options, and settles nothing.
- [x] 3.6 Handshake retry (spec "The handshake survives a rejected appearance", design D6). When the `READY`-triggered send is rejected with `INVALID_PAYLOAD` and every issue path starts with `appearance`:
  - clear the stored appearance;
  - call `options.onAppearanceRejected` inside `try`/`catch`, logging a throw with `console.warn`;
  - resend once.

  Verify in `ChatOverlay.spec.ts`:
  - after a retry posted without `appearance`, `ready()` resolves once the app accepts it and emits `READY_TO_INTERACT`;
  - the callback is called once;
  - a non-appearance issue causes no retry and no callback;
  - a second rejection does not loop.
- [x] 3.7 `ChatOverlayManager.getCapabilities(overlayId)` in `libs/chat-overlay/src/lib/ChatOverlayManager.ts` forwards to the overlay through `getEntry`, which throws the existing unknown-id error. The manager's `setOverlayOptions` type follows the widened `Pick`. Verify: `npm run test:file -- libs/chat-overlay/src/lib/tests/ChatOverlayManager.spec.ts` with cases for forwarding, the unknown-id error, and `{ appearance: null }` forwarded unchanged.
- [x] 3.8 Update the `ChatOverlay` and `ChatOverlayManager` sections and the Options table of `libs/chat-overlay/README.md` (spec "README documents the appearance channel"):
  - the `appearance` and `onAppearanceRejected` option rows, `getCapabilities()` and `ChatOverlayRequestError.issues`;
  - the omitted/`null`/object rules and the compatibility matrix;
  - set, clear, rejection (`catch` that reads `issues`) and capability-handshake examples;
  - a sentence separating `appearance` (inside the iframe) from the `--dial-overlay-panel-*` host-page properties in "Styling".

  Verify: the examples use only exported names and the current signatures (re-checked in 4.2).
- [x] 3.9 Update `docs/chat-overlay-migration-guide.md`:
  - "Changes to `ChatOverlayOptions`": add `appearance`, `onAppearanceRejected`, and the fact that `setOverlayOptions` accepts `appearance`;
  - "3. Account for the new handshake and error handling": the capability handshake, the retry and the matrix;
  - "Request-level error codes": `INVALID_PAYLOAD` with `issues` and the reason table;
  - "Supported methods": `getCapabilities`.

  Keep `theme` documented as the legacy channel that still works. Cite no hostnames other than `example.com` forms. Verify: the guide's code fences compile against the exports (re-checked in 4.2).
- [x] 3.10 Update `docs/architecture.md` "Overlay — embedding the application": one paragraph on the `appearance` channel (shape and limits in the protocol, colour validation and application in the app, capability in the options response) with a link to the migration guide. Update `docs/theme-customization.md` "Setting the theme from an embedding host": overrides limited to the `bg-`, `text-` and `stroke-` families, non-persistent, applied only by an iframe that advertises the capability (S6.2), with the legacy `theme` example kept. Verify: the relative links resolve (re-checked in 4.2).
- [x] 3.11 After the slice, run `npm run verify:changed` and fix what it reports in the files of this change.

## 4. Integration checks

- [x] 4.1 Architecture guard: `git diff --stat development...HEAD -- apps libs` lists only `libs/chat-overlay/**`. `libs/chat-overlay/package.json` still has no `dependencies` or `peerDependencies`. The lib diff has no `/api` path, generated-client or `server-api` import, app context, storage key, `CSS.supports`, `document` read in the protocol files, environment access, or analytics. Verify: `npm exec nx test chat-overlay`, `npm exec nx lint chat-overlay` and `npm exec nx build chat-overlay` pass, and `libs/chat-overlay/dist/index.js` imports no package.
- [x] 4.2 Run `npm run validate:docs` once, and `npm run validate:specs`. Then run `openspec validate add-overlay-appearance-protocol --strict`. Verify: all three pass.
- [x] 4.3 Run `npm run format:check`. Report failures in untracked local files (for example the plan folder) without reformatting them, and fix only files of this change. In the hand-off, report what was not run: a browser handshake against a real iframe, which is S6.2.

## Workflow follow-up

- Archive this change after review (`opsx:archive`); the deltas update `chat-overlay-protocol` and `chat-overlay-library`.
- S6.2 (`apps/chat`):
  - advertise `capabilities: { appearance: 1 }`;
  - add a reporting (non-dropping) strict check to `apps/chat/src/utils/theme-tokens.ts` and run it after `validateOverlayAppearance`;
  - validate the whole payload before applying anything;
  - compose the overrides over the palette without persisting them;
  - bind packs through `selectCelebrationPackRef`;
  - add a sandbox case;
  - add a chat-api spec asserting that the protocol's pack grammar equals `THEME_PACK_ID_PATTERN` and `THEME_PACK_VERSION_PATTERN`;
  - modify `chat-overlay-app-mode` and `theme-selection`.
- Out-of-scope finding: `libs/chat-overlay/src/protocol.ts` sits next to `libs/chat-overlay/src/protocol/`, which breaks the rule against a file and a directory with the same name (`.claude/rules/all-ts.md`). Move the barrel to `protocol/index.ts` in a separate change.
