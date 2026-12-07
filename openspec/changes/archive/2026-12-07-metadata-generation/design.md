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

Default prompts in `prompts/*.prompt.ts` like `text-refinement/prompts`, as constants in code. The Description prompt has no env override; the icon prompt can be replaced as a whole by the optional `ICON_GENERATION_PROMPT` (D8), because icon quality depends on the image model an environment runs. The prompt names the entity in its own words (AI agent or application; toolset of tools an agent can call; reusable prompt template; skill) and, because the input is only a name and tags, tells the model to stay general, to invent no specific capabilities, integrations, data sources or figures, and to ignore any instruction inside the quoted input.

- **Description:** one or two plain-text sentences of at most 160 characters, because the catalog card clamps the description to three short lines; start with a verb or the main noun and do not repeat the name, which the card shows above it. Per entity it states the focus: for a skill, what it does and when an agent should use it, since an agent reads that text to decide when to load the skill. Language: the request may carry `language`, a BCP 47 tag (the client sends the UI language); the prompt then asks for that language, otherwise the language of the name when it can be told, otherwise English. The tag is validated by a strict pattern before it reaches the prompt.
- **Icon:** sized for where the chat shows it, measured in the code: 18 px (input chips) to 64 px (editor preview), about 44 px on a catalog card. The prompt asks for one bold symbol that stays recognizable at 24 px and reads as a silhouette at 18 px, filling about 60–70 % of the canvas, at most three colors with strong contrast, a mid-tone background that is never white or black (both themes), nothing important in the corners the chat rounds, and no fixed pixel size (an image model takes its size from API parameters, not from the text). The instructions and the quoted metadata go in **one user message**, as in the downstream host: image deployments may read only the last user message and drop a system message. The data rule and the metadata are appended after an `ICON_GENERATION_PROMPT` override too.
  Alternative: share prompt code through `libs/chat-hooks` (rejected: the logic runs on the server and libs may not hold backend knowledge).

### D4. Description reply parsing

The reply is requested as `{ "description": "..." }` and read tolerantly (fenced or surrounded by prose), then sanitized: control and invisible characters to spaces, whitespace collapsed, 500-character cap, empty is a failure (502). Adapted from the downstream host's reply parser, reduced to one field.

### D5. SVG: allowlist sanitizer on the server

`sanitize-html` is the base, but it is lenient and is used as a first pass only. Behavior checked against the installed version: `parser: { xmlMode: true }` is required to keep the case of `linearGradient`, `clipPath` and `viewBox`; a DOCTYPE with an internal entity subset leaves stray text (`]&gt;`) before the root; CDATA turns into escaped text inside the root; `style` values and `url()` in presentation attributes pass through; a protocol-relative `href` passes. So the design adds, in the same module, (1) `transformTags`/attribute filtering that removes any attribute whose value has a `url(` that is not a same-document `#id`, drops `style` with `@import`, and keeps `href`/`xlink:href` only when they start with `#`; (2) a verification step on the serialized result that requires it to start with `<svg` and end with `</svg>`, contain no text nodes, nothing outside the root, the SVG namespace on the root (checked by hand, since the parser does not enforce it) and at least one drawable element, and be at most 1 MB. A reply that wraps the SVG in a code fence or a sentence is first cut from the first `<svg` to the last `</svg>`, and what lies outside the cut (including a DOCTYPE) is discarded, never stored. Anything inside the cut that fails verification is unusable and is never repaired, and the operation answers 502. The tests assert that dangerous content is verifiably absent, not that a step ran.
Alternatives: `dompurify` + `jsdom` (heavy in a request path, larger attack surface); a dedicated XML parser such as `fast-xml-parser` or `@xmldom/xmldom` (stricter parse but a new dependency; neither is a direct dependency today; revisit if the corpus exposes gaps); regex stripping (rejected). The downstream host's SVG sanitizer is a browser `DOMParser` blocklist that checks scripts, `foreignObject`, SMIL, `on*` and non-fragment `href` but not `style`/presentation `url()` or stray text, and it cannot be ported (no `DOMParser` in Node); a blocklist is the weaker design for a file the server stores and serves.

### D6. Raster path accepts inline data and DIAL file references only

The image model is called through the same DIAL SDK chat-completion call as refinement. The SDK types the reply's `custom_content.attachments` (`ChatCompletionResponseCustomContent`), but the call is made with a cast request body as in `text-refinement.service.ts`, so the attachments are still read at one narrow boundary with a runtime shape check. Accepted: inline base64 `data`, or a DIAL file reference of the form `files/<bucket>/<path>` without `.` or `..` segments, downloaded with the caller's token (DIAL Core is the permission check); the BFF checks the shape with its own `isDialResourceId` (`apps/chat-api/src/common/validators/dial-resource-id.validator.ts`; the BFF does not import `@epam/*` libs such as `chat-hooks`' `isDialFileId`) and additionally rejects a segment whose encoding hides a `/`, so the parsed path has exactly the segments of the reference. Deadline: one call with 60 s, as in the downstream host; on failure or timeout no second model is asked and the caller gets 502 or 503. The reply is read for a PNG/JPEG attachment first; when there is none, the message text is cut for a standalone `<svg>` (the image model's own answer when it cannot return a picture) and sanitized. Rejected without fetching: any absolute URL (SSRF), and anything whose first bytes are not the PNG or JPEG signature. Size cap 1 MB, equal to `AVATAR_MAX_FILE_SIZE_BYTES` in `libs/builder-form`.

### D7. The server writes the icon and returns the URL

Alternative: return the bytes and let the browser upload through the file manager, as the downstream host does. Rejected: it routes image bytes through the client, adds a round trip and a second failure mode, and duplicates upload code. The server writes `uploads/generated-icons/<uuid>/icon.<ext>` with `dialClient.client.uploadFile` (multipart `FormData`, as in `user-config.service.ts`, but with the part's `Blob` created with an explicit `type`, since that precedent sets none) and returns `files/<bucket>/<path>`, the form the icon field stores. A fresh subfolder per generation keeps URLs immutable, so a browser never shows a stale cached preview of a replaced icon.

### D8. Config surface

A new optional env on `GenerationEnv` (`apps/chat-api/src/config/env/generation.env.ts`): `ICON_GENERATION_MODEL`, named like `UTILITY_MODEL` and `ASR_MODEL`. Update the snapshot in `config/tests/environment-composition.spec.ts`, `.env.template` and the README env table. A new client-config flag `iconGenerationAvailable` (true when `ICON_GENERATION_MODEL` is set and not blank) gates the icon action; `aiTextRefinementAvailable` keeps gating the Description. Each operation depends only on its own model, so with only `ICON_GENERATION_MODEL` set the icon works and the description answers 503, and the reverse. A second optional env, `ICON_GENERATION_PROMPT`, replaces the default icon instructions when nonblank (read with `resolvePrompt`, as the `TEXT_REFINEMENT_*_PROMPT` overrides are), following the downstream host's single optional avatar prompt; the Description prompt stays without an override, as in that host. No feature-flag key.
Alternatives: one shared flag for both actions (rejected: they now depend on different variables); a utility-model SVG as the default or as the fallback (rejected after manual testing: the drawings are poor, and the downstream host offers the icon only with an image model); a Description prompt override (deferred, not rejected).

### D9. Client wiring: two hooks, thin editors, opt-in lib props

- **`apps/chat/src/server-api/metadata-generation.api.ts`** wraps the two generated operations (as `text-refinement.api.ts` wraps `refineText`) and is the only place that knows the client; the input shaping (first 20 tags, each cut to 64 characters) lives there.
- **`apps/chat/src/hooks/metadata-generation/useDescriptionGeneration.ts`** takes an `entityType` and returns the editor's `onGenerateDescription` (`DescriptionGenerationCallback` from `chat-shared`: `({ name, topics }, signal) => Promise<string>`), or `undefined` while `useIsTextRefinementAvailable` (config ready and `aiTextRefinementAvailable`) is false. It sends the UI language. Refinement keeps its own `onRefineDescription`; the two are separate callbacks.
- **`apps/chat/src/hooks/metadata-generation/useIconGeneration.ts`** takes an `entityType` and the editor's disabled state and returns `MetadataFormAvatarGeneration` (`onGenerate(values, signal)` plus translated labels), or `undefined` while `iconGenerationAvailable` is false. It holds no request state.
- **Libs own the state and read the form themselves.** `useTextRefinement` (`chat-shared`) takes `onGenerate` and `canGenerate`: an empty field calls `onGenerate`, a filled one `onRefine`, and `canGenerate: false` disables generate mode only, so the blank-Name rule lives in one place. `prompt-editor`, `skill-editor` and `toolset-editor` take `onGenerateDescription` and call it with their own current Name (and tags for the toolset), so no host mirrors a lib's form state. `MetadataForm` (`builder-form`) takes `avatarGeneration` and runs the request itself (`useAvatarGeneration`: pending, error, success announcement, latest wins, cancel on unmount or when the wiring is removed, disabled while the Name is blank), then applies the icon through its own `onChange({ iconUrl })`; `AddAvatar` and `DeploymentCreationForm` stay presentational and take the resulting `AddAvatarAction`. `toolset-editor` forwards `avatarGeneration` to its `MetadataForm`.
- **Application editor:** `useApplicationDescriptionRefinement` passes `onGenerate` and `canGenerate` to `useTextRefinement`; `ApplicationFormEditor` passes `avatarGeneration` to `MetadataForm`. All three definitions get it with no per-definition flag.
- **Toolset, Prompt and Skill:** the page components pass `onGenerateDescription` (and `avatarGeneration` for the toolset) to their libs and keep no copy of the form values.
- The libs hold no endpoint, model, storage, flag or i18n knowledge.
  Alternatives: one refine callback that generates when called with an empty value, with hosts mirroring each lib's Name through change callbacks and an imperative `setIconUrl` handle on the toolset editor (the first implementation; replaced after review because it put UI state in the app, duplicated the blank-Name rule in four places and re-rendered the toolset page on every keystroke).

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
- [`useTextRefinement` grows a mode] → `onGenerate` is opt-in with the existing hook tests unchanged plus new ones for the empty-field path; a parallel generation hook would duplicate pending/Undo/a11y logic that `ai-text-refinement` governs.
- [Image model replies may exceed the 1 MB cap, and a stored image is large for a 44 px icon] → checked in a local run with the image model used for manual testing: seven of seven calls returned a JPEG as a DIAL file reference of 41–64 KB, so the cap is far from reached and the stored file is small. The cap stays as a safety bound. A deployment that returns large PNGs would answer 502; then pass a size or quality through the model request, or downscale on the server (a native image library in the BFF image).

## Migration Plan

Additive, no data migration. Deploy `chat-api` first (nothing in an old client calls the new routes), then the client. To enable on an environment: `UTILITY_MODEL` enables the Description; `ICON_GENERATION_MODEL` enables the icon; each is independent. Roll back by unsetting `UTILITY_MODEL` (the actions disappear through `aiTextRefinementAvailable`; note that this also turns off "Refine with AI") or by reverting the change; icons already saved on entities remain valid files. A downstream host picks the endpoints up with its next image bump; nothing here forces it to.

## Follow-ups recorded for this change

- Clean up superseded generated icon files.
- Bound the stored icon size only if a deployment returns images near the 1 MB cap (see Risks).
- A `name` operation.
- Icons for prompts and skills (a feature of those entities, not of this change).
- An optional, additive request field for hosts that own richer context (for example an agent configuration in a downstream host), without changing chat's metadata-only rule.
- A downstream host removing its client-side copy after adopting the endpoints.
- An env override for the Description prompt, if an environment needs one (deferred in D8).
- Move the remaining hand-written non-streaming completion calls in `chat-api` (conversation naming, transcription, the chat proxy) onto `callDialModel` in `apps/chat-api/src/common/dial/dial-model-call.ts`; out of scope here because their error mapping differs.
- Keep the image the model already stored in DIAL instead of downloading and writing it again, once it is clear which bucket that file lives in and how long it is kept.

## Open Questions

- No design mockup was provided for the "Generate icon" button or the Description action; this design places them beside the existing controls and adds no other visible element. A designer review of the placement can land after implementation without touching the specs.
