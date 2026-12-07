# Design

## Context

See `proposal.md` for motivation and `specs/` for requirements. State today:

- `chat-api` already owns an AI utility path: `apps/chat-api/src/text-refinement/` calls `UTILITY_MODEL` through `DialClientService` with the caller's token, a 30 s deadline, abort on disconnect and the `X-DIAL-BUDGET` header, and `apps/chat-api/src/app-config/app-config.service.ts` publishes `aiTextRefinementAvailable`. It rewrites one text; it refuses empty text and returns a string.
- Four editors render the shared `MetadataForm` from `libs/builder-form`: the application editor (`ApplicationFormEditor`, one component driven by Quick, Custom and Schema definitions), the Toolset editor (lib `toolset-editor`, host `ToolsetApplicationEditor`), the Prompt editor and the Skill editor (libs, with hosts in `apps/chat/src/pages/`). The application and Toolset editors show Avatar, Name, Version, Description, Locales and Tags; Prompt and Skill show Name and Description only. Each already wraps Description in `TextRefinementField` through a host callback.
- `MetadataForm` has a `renderDescription` slot but none for the avatar. `useTextRefinement` refuses empty text.
- A server-side file write with the user's token has a precedent in `apps/chat-api/src/user-config/user-config.service.ts` (`dialClient.client.uploadFile` with `FormData`). `sanitize-html` is already a `chat-api` dependency (`apps/chat-api/src/app-config/html-sanitizer.ts`).
- A downstream host application runs our unchanged BFF image and generates client-side; its prompts and rules are the reference.
- Team decision: chat uses only metadata chat itself holds. The server therefore reads no stored entity.

## Goals / Non-Goals

**Goals:**
- One server-owned implementation that `apps/chat` uses now and a downstream host can adopt by bumping the image.
- Untrusted model output (text and SVG) is never stored or returned unsanitized, and the server never fetches a URL a model chose.
- Libs stay host-agnostic and every editor keeps one pending/Undo state per field.
- Each slice (application editor, Toolset editor, Prompt and Skill) ships and verifies independently.

**Non-Goals:**
- Anything inside an entity, name generation, icons for prompts and skills, a combined action, automatic generation (see the proposal).
- Removing the downstream host's own client-side code; that is its follow-up after adopting the endpoints.
- Cleaning up superseded generated icon files (see Risks).

## Decisions

### D1. Two independent per-field operations, input in the body

`POST /api/v1/metadata-generation/description` and `/icon`, both with a JSON body of form metadata and a required `entityType`. Separate operations because latency (seconds vs. up to 60 s), failure modes and UI actions differ, the user wants them independent, and a later `/name` is purely additive. The server reads nothing, so there is no application id, no own-bucket rule, no 404 and no entity-type check against storage.
Alternatives: purposes on `/text-refinement` (rejected: rewrite-one-draft contract and a string response; the icon needs an image and a file write regardless, and one new domain keeps one availability model); one `generate` with a `fields` array (rejected: partial-success semantics and a union response for little gain); per-entity-type endpoints (rejected: four near-identical routes where an enum does the job).

Authorization: any authenticated session behind the standard CSRF/session guards, as `TextRefinementController`. No role and no `ENABLED_FEATURES` key: the operations only return text or a file in the caller's own bucket and change no entity.

### D2. New domain folder `apps/chat-api/src/metadata-generation/`

Controller, service, module, `dto/`, `prompts/`, `svg/`, `icon/` and `tests/` per `apps/chat-api/AGENTS.md`, mirroring `text-refinement/`; the module imports `AppConfigModule` as `TextRefinementModule` does and the existing bucket service (`apps/chat-api/src/auth/bucket/`) for the caller's bucket: the session's bucket can be empty until resolved, so the icon writer calls `BucketService.getUserBucket(token)` when it is, and a failure there answers 502. The abort-on-disconnect, upstream-status mapping and model-call helpers are extracted from `text-refinement` into `apps/chat-api/src/common/` only where reuse removes duplication (decided in the first backend task by reading the code; no behavior change there). DTOs: `GenerateDescriptionRequestDto`, `GenerateIconRequestDto`, `GeneratedDescriptionDto`, `GeneratedIconDto` and a `MetadataGenerationEntityType` enum, all with class-validator bounds and Swagger metadata. Handler names are the operation ids (`generateDescription`, `generateIcon`). The icon request rejects `prompt` and `skill` with 400 in the DTO layer.

### D3. Prompts: entity wording, thin-input guard, data-not-instructions

Default prompts in `prompts/*.prompt.ts` like `text-refinement/prompts`, as constants in code with no env override. The prompt names the entity in its own words (AI agent or application; toolset of tools an agent can call; reusable prompt template; skill) and, because the input is only a name and tags, tells the model to stay general, to invent no specific capabilities, integrations, data sources or figures, and to ignore any instruction inside the quoted input. Language: the language of the name when it can be told, otherwise English (a deliberate small deviation from the downstream host, whose names are English-only).
Alternative: share prompt code through `libs/chat-hooks` (rejected: the logic runs on the server and libs may not hold backend knowledge).

### D4. Description reply parsing

The reply is requested as `{ "description": "..." }` and read tolerantly (fenced or surrounded by prose), then sanitized: control and invisible characters to spaces, whitespace collapsed, 500-character cap, empty is a failure (502). Adapted from the downstream host's reply parser, reduced to one field.

### D5. SVG: allowlist sanitizer on the server

`sanitize-html` is the base, but it is lenient and is used as a first pass only. Behavior checked against the installed version: `parser: { xmlMode: true }` is required to keep the case of `linearGradient`, `clipPath` and `viewBox`; a DOCTYPE with an internal entity subset leaves stray text (`]&gt;`) before the root; CDATA turns into escaped text inside the root; `style` values and `url()` in presentation attributes pass through; a protocol-relative `href` passes. So the design adds, in the same module, (1) `transformTags`/attribute filtering that removes any attribute whose value has a `url(` that is not a same-document `#id`, drops `style` with `@import`, and keeps `href`/`xlink:href` only when they start with `#`; (2) a verification step on the serialized result that requires it to start with `<svg` and end with `</svg>`, contain no text nodes, nothing outside the root, the SVG namespace on the root (checked by hand, since the parser does not enforce it) and at least one drawable element, and be at most 1 MB. A reply that wraps the SVG in a code fence or a sentence is first cut from the first `<svg` to the last `</svg>`, and what lies outside the cut (including a DOCTYPE) is discarded, never stored. Anything inside the cut that fails verification is unusable and is never repaired; the caller falls back to the next route or answers 502. The tests assert that dangerous content is verifiably absent, not that a step ran.
Alternatives: `dompurify` + `jsdom` (heavy in a request path, larger attack surface); a dedicated XML parser such as `fast-xml-parser` or `@xmldom/xmldom` (stricter parse but a new dependency; neither is a direct dependency today; revisit if the corpus exposes gaps); regex stripping (rejected). The downstream host's SVG sanitizer is a browser `DOMParser` blocklist that checks scripts, `foreignObject`, SMIL, `on*` and non-fragment `href` but not `style`/presentation `url()` or stray text, and it cannot be ported (no `DOMParser` in Node); a blocklist is the weaker design for a file the server stores and serves.

### D6. Raster path accepts inline data and DIAL file references only

The image model is called through the same DIAL SDK chat-completion call as refinement. The SDK types the reply's `custom_content.attachments` (`ChatCompletionResponseCustomContent`), but the call is made with a cast request body as in `text-refinement.service.ts`, so the attachments are still read at one narrow boundary with a runtime shape check. Accepted: inline base64 `data`, or a DIAL file reference of the form `files/<bucket>/<path>` without `.` or `..` segments, downloaded with the caller's token (DIAL Core is the permission check); the BFF validates the shape itself because the `isDialFileId` helpers live in `libs/chat-hooks` and the BFF does not import `@epam/*` libs. Deadline: one call with 60 s, as in the downstream host; on failure or timeout no second model is asked and the caller gets 502 or 503. The reply is read for a PNG/JPEG attachment first; when there is none, the message text is cut for a standalone `<svg>` (the image model's own answer when it cannot return a picture) and sanitized. Rejected without fetching: any absolute URL (SSRF), and anything whose first bytes are not the PNG or JPEG signature. Size cap 1 MB, equal to `AVATAR_MAX_FILE_SIZE_BYTES` in `libs/builder-form`.

### D7. The server writes the icon and returns the URL

Alternative: return the bytes and let the browser upload through the file manager, as the downstream host does. Rejected: it routes image bytes through the client, adds a round trip and a second failure mode, and duplicates upload code. The server writes `uploads/generated-icons/<uuid>/icon.<ext>` with `dialClient.client.uploadFile` (multipart `FormData`, as in `user-config.service.ts`, but with the part's `Blob` created with an explicit `type`, since that precedent sets none) and returns `files/<bucket>/<path>`, the form the icon field stores. A fresh subfolder per generation keeps URLs immutable, so a browser never shows a stale cached preview of a replaced icon.

### D8. Config surface

One new optional env on `GenerationEnv` (`apps/chat-api/src/config/env/generation.env.ts`): `ICON_GENERATION_MODEL`, named like `UTILITY_MODEL` and `ASR_MODEL`. Update the snapshot in `config/tests/environment-composition.spec.ts`, `.env.template` and the README env table. A new client-config flag `iconGenerationAvailable` (true when `ICON_GENERATION_MODEL` is set and not blank) gates the icon action; `aiTextRefinementAvailable` keeps gating the Description. Each operation depends only on its own model, so with only `ICON_GENERATION_MODEL` set the icon works and the description answers 503, and the reverse. The prompts are server-owned defaults in code with no env override (the downstream host has none for the description and a single optional one for its avatar; an override can be added later without a breaking change). No feature-flag key.
Alternatives: one shared flag for both actions (rejected: they now depend on different variables); a utility-model SVG as the default or as the fallback (rejected after manual testing: the drawings are poor, and the downstream host offers the icon only with an image model); prompt override variables as for `TEXT_REFINEMENT_*_PROMPT` (deferred, not rejected).

### D9. Client wiring: two hooks, thin editors, opt-in lib props

- **`apps/chat/src/server-api/metadata-generation.api.ts`** wraps the two generated operations (as `text-refinement.api.ts` wraps `refineText`) and is the only place that knows the client; the input shaping (first 20 tags, each cut to 64 characters) lives there.
- **`apps/chat/src/hooks/metadata-generation/useDescriptionGeneration.ts`** takes an `entityType`, the editor's existing refine callback and a `getInputs()` that reads the editor's current name and tags; it returns the composite `onRefineDescription` (empty value generates, text refines) and whether generation is available, reusing the gating of `apps/chat/src/hooks/useTextRefinementCallback.ts` (config ready and `aiTextRefinementAvailable`). The blank-Name rule applies in generate mode only, using the generate-mode flag of the refinement result. One `AbortController`, latest wins, abort on unmount and on entity change; stable `useCallback` identity.
- **`apps/chat/src/hooks/metadata-generation/useIconGeneration.ts`** takes an `entityType` and `getInputs()` (name, tags, current description at click time) and returns the `avatarAction` object (label, pending, error, announcement, disabled while the Name is blank), or `undefined` while unavailable. Own `AbortController`, independent of the description hook, so the two never block each other.
- **Application editor:** `useApplicationDescriptionRefinement` gets the composite callback and sets `allowEmptyValue`; `ApplicationFormEditor` passes `avatarAction` to `MetadataForm`. All three definitions get it with no per-definition flag.
- **Toolset:** `ToolsetApplicationEditor` passes the composite callback, `canGenerateDescription` and `avatarAction` to `ToolsetEditor`, which forwards `avatarAction` to its `MetadataForm`. The toolset editor owns its form state, so the host reads the current name, tags and description through `onMetadataChange` and applies a generated icon through `metadataApiRef.setIconUrl`; both are generic, optional lib props (an imperative handle was chosen over moving the whole icon state machine into the lib, which would duplicate `useIconGeneration`).
- **Prompt and Skill:** the page components pass the composite callback and `canGenerateDescription` to their libs.
- **Libs:** `chat-shared` (`useTextRefinement` `allowEmptyValue`, a generate-mode flag on the result, five optional label fields), `builder-form` (`avatarAction`, threaded `MetadataForm` to `DeploymentCreationForm` to `AddAvatar`; `EntityEditor` receives the form as a node and is not involved), and `toolset-editor`, `prompt-editor`, `skill-editor` (`canGenerateDescription`). The libs hold no endpoint, model, storage, flag or i18n knowledge.

### D10. Strings

New enum keys, English defaults in `en.json`, filled into lib `*Labels` with `t()`: `textRefinement.generateAction` "Generate with AI", `textRefinement.generating` "Generating", `textRefinement.generateError` "Could not generate this text. Please try again.", `textRefinement.generatePending` "Generating text", `textRefinement.generateSuccess` "Text generated"; `editor.generateIconButtonLabel` "Generate icon", `editor.generateIconPending` "Generating icon", `editor.generateIconSuccess` "Icon generated", `editor.generateIconError` "Could not generate the icon. Please try again.". The `i18n-strings` skill is the check.

## Risks / Trade-offs

- [A description from only a name and tags is a guess and may sound authoritative] → the prompt forbids invented specifics and asks for a general statement, the result is shown in an editable field with Restore original, and nothing saves automatically. The weakest cases (Prompt and Skill, name only) sit in the last, droppable slice.
- [SVG sanitizer bypass (mXSS, namespace or entity tricks)] → allowlist plus a verification step that rejects instead of repairing, serve only the sanitized bytes, and an adversarial test corpus (script, handlers, `javascript:` and `data:` hrefs, `style` `url()`, external `<use>` and `<image>`, nested namespaces, entity expansion, oversize). The stored file is also an ordinary file the chat renders as an `<img>`, which does not run script, so a bypass has to beat two layers.
- [Image model replies are unpredictable (formats, size, latency, padding or transparency)] → signature and size checks, a 60 s deadline, an SVG reply accepted only after the allowlist sanitizer, an explicit prompt for an avatar illustration (the word "icon" made the model draw a card on white), and a plain error with a retry instead of a poor substitute.
- [Prompt injection through the name or tags] → quoted-as-data system rule, JSON-only reply for the Description, output sanitizing, no tools given to the model, no model-chosen URL fetched.
- [Five library packages grow their public API] → every change is an optional prop with an unchanged default, covered by tests with and without it, with README and `validate:docs` updates in the same slice.
- [Orphan generated icon files accumulate] → each regenerate or discarded icon leaves a small file in `uploads/generated-icons/`. Accepted for now (the author can delete them in the file manager); cleanup is a recorded follow-up of this change, not a card.
- [Cost and abuse] → every click is one or two model calls under the caller's quota and `X-DIAL-BUDGET`, and an icon also stores a file of up to 1 MB; nothing generates automatically. There is no per-user rate limit beyond DIAL Core quotas and budgets, the same as `text-refinement`; accepted as a known risk, and a concurrency cap can be added later without an API change.
- [`useTextRefinement` grows a mode] → the option is opt-in with the existing hook tests unchanged plus new ones for the empty-field path; a parallel generation hook would duplicate pending/Undo/a11y logic that `ai-text-refinement` governs.

## Migration Plan

Additive, no data migration. Deploy `chat-api` first (nothing in an old client calls the new routes), then the client. To enable on an environment: `UTILITY_MODEL` enables the Description; `ICON_GENERATION_MODEL` enables the icon; each is independent. Roll back by unsetting `UTILITY_MODEL` (the actions disappear through `aiTextRefinementAvailable`; note that this also turns off "Refine with AI") or by reverting the change; icons already saved on entities remain valid files. A downstream host picks the endpoints up with its next image bump; nothing here forces it to.

## Follow-ups recorded for this change

- Clean up superseded generated icon files.
- A `name` operation.
- Icons for prompts and skills (a feature of those entities, not of this change).
- An optional, additive request field for hosts that own richer context (for example an agent configuration in a downstream host), without changing chat's metadata-only rule.
- A downstream host removing its client-side copy after adopting the endpoints.

## Open Questions

- No design mockup was provided for the "Generate icon" button or the Description action; this design places them beside the existing controls and adds no other visible element. A designer review of the placement can land after implementation without touching the specs.
