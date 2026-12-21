# Proposal: Name the sections of the managed `config` object

## Why

Config Studio now divides a schema's keys into sections, and takes the section names from the schema itself: `dial:meta.dial:sections` on an object and `dial:meta.dial:section` on each of its properties (Studio capability `config-schema-sections`, archived on 20 Dec 2026 in `2026-12-20-show-readable-values`, merged as `cbf9b38`). Studio never derives sections from key prefixes, so Chat's schema `1.4.0` shows all 16 config keys in one section, "Configuration", followed by "Features". Editors scroll one long form in which the tour, the banner, the celebration policy and the account menu links sit side by side. Chat owns its keys, so Chat names their sections.

## What Changes

- Every managed config key in the registry names its section with one new, required field `section` on `managedConfigKey({ … })` (`ManagedConfigKeyContract`, `apps/chat-api/src/app-config/managed-config/managed-config.types.ts:137`), next to its `order`. A string enum `ManagedConfigSection` lists the section ids.
- One ordered list `MANAGED_CONFIG_SECTIONS` of `{ id, title }` declares the sections and their order, next to `MANAGED_KEY_GROUPS` in `managed-config.constants.ts`. It is the only place a section title lives.
- The schema builder (`managed-config-schema.ts`, `keyAnnotations` at line 194 and the `config` object at line 299) emits `dial:meta.dial:section` on each config property and `dial:meta.dial:sections` on the `config` object, beside the existing `dial:propertyOrder`.
- Seven sections, in this order, matching the existing `dial:propertyOrder` ranges: Announcements (`announcement.*`, 1–3), Welcome screen (10), Onboarding tour (15), Celebrations (`ui.*`, 20–25), File Manager (30), Usage limits (`usageLimits.*`, 40–41), Account menu (`accountMenu.*`, 50–51). Titles are plain English strings, like every other title in the schema.
- New schema version **`1.4.1`** (PATCH: only `dial:meta` changes). `ai-dial-chat-1.4.1.json`, its `index.json` entry (`current: 1.4.1`), its pin, its entry in `SUPPORTED_MANAGED_CONFIG_SCHEMA_VERSIONS`, its bundled artifact in the runtime reader, and its contract fixtures. `1.0.0`–`1.4.0` stay frozen.
- Registry tests check the annotation against Studio's contract (id and title rules, one declaration per id, every key's section declared, no empty section, sections in `dial:propertyOrder` order), and the compatibility test proves `1.4.0 → 1.4.1` is a valid PATCH.
- Docs: `docs/managed-config-schema.md` (the `section` field, a "Sections" paragraph, rollout row, `current`/`supported`), `docs/managed-config-onboarding.md` (version table row and the deploy-before-publish order), `docs/managed-content.md` (the editor guide: schema version to pick and the sectioned form).

No key, type, bound, default, key title or feature changes. No **BREAKING** change: every payload valid under `1.4.0` is valid under `1.4.1` and the other way round.

## Problem

Studio shows Chat's 16 config keys as one undivided section because Chat's schema does not name sections, and Studio deliberately refuses to guess them from key fragments.

## Solution

Annotate the managed `config` object with Studio's section contract, sourced from one field per registry key plus one declaration list, and ship it as the PATCH version `1.4.1`. The closest existing model is the `order` → `dial:meta.dial:propertyOrder` path: `boundedText` (`config-registry.constants.ts:43`, emitting at line 59) and `keyAnnotations` (`managed-config-schema.ts:194`). A section is one more member of the same `dial:meta`. The section list follows the `MANAGED_KEY_GROUPS` pattern (`managed-config.constants.ts`): a contract-wide constant next to the keys it governs.

**Alternatives considered:**

1. *Leave the schema as is* (baseline): Studio keeps showing "Configuration" and "Features". Zero risk, no value for editors.
2. *A separate key → section map* beside the registry: two lists to keep in step; a new key could be exported without a section. Rejected: the type system cannot force a map entry.
3. *Required `section` field per key plus one declaration list* (chosen): a new managed config key does not compile without a section, and a test fails when a declared section is unused or a key names an undeclared one.
4. *Localized title maps now*: Studio accepts `{ "en": …, "de": … }`, but every other title in Chat's schema is English and Chat has no translation source for schema text. Rejected for now; adding translations later is another PATCH.

## Non-goals

- Sections in the `features` object (it holds one feature) or inside value schemas (lists, entries).
- Renaming key titles that the sections make redundant ("Account menu: applications"). That is a separate annotation decision.
- Translated section titles.
- Uploading `1.4.1` into any Studio instance or publishing against it, and any change in Config Studio. Both need their own authorization.
- Changes to the runtime read other than accepting the new version.

## Acceptance criteria

- `npm run managed-config-schema` writes `ai-dial-chat-1.4.1.json`, whose `config` object has `dial:meta` `{ "dial:propertyOrder": 1, "dial:sections": [ …seven declarations… ] }` and whose 16 config properties each have `dial:meta.dial:section`. `features` is unchanged.
- Removing every `dial:section` and `dial:sections` from `1.4.1` yields `1.4.0` apart from `$id`; the artifact test accepts the pair as a PATCH and every `1.4.0` valid fixture validates under `1.4.1`.
- `1.0.0`–`1.4.0` files, index entries and pins are byte-for-byte and hash-for-hash unchanged; `index.json` has `current` `1.4.1`.
- The runtime reader accepts a `1.4.1` snapshot with its pin and still accepts a `1.4.0` snapshot.
- Registry tests fail on: an id outside `^[A-Za-z0-9_-]{1,64}$`, a blank or over-100-character title, a repeated id, a key whose section is not declared, a declared section with no key, and a section order that disagrees with `dial:propertyOrder`.
- The three docs describe the sections and `1.4.1`; `npm run validate:docs` and `npm run validate:specs` pass.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `managed-config-contract`: adds the requirement that the managed `config` object names its sections, which sections exist and how a key picks one, and the `1.4.1` managed set.
- `managed-config-schema-artifact`: adds `1.4.1` as a PATCH successor of `1.4.0`, with the earlier versions frozen.
- `managed-config-runtime-reader`: adds that a build supporting `1.4.1` accepts `1.4.1` snapshots and keeps accepting `1.4.0` ones.

## Impact

- **Code:** `apps/chat-api/src/app-config/managed-config/` (`managed-config.types.ts`, `managed-config.constants.ts`, `managed-config-schema.ts`), `config-registry/config-registry.constants.ts` (16 `section` fields), `managed-runtime/snapshot-acceptance.ts` (bundled artifact), `apps/chat-api/managed-config-schema/` (new file, `index.json`). Backend only; no lib, no frontend, no API endpoint, no OpenAPI change.
- **Tests:** registry spec, `managed-config-schema.spec.ts`, `managed-config-artifact.spec.ts`, `managed-config-contract.spec.ts`, `snapshot-acceptance.spec.ts`, one new fixtures file.
- **Operations:** sections appear in Studio only after an environment runs a Chat build that supports `1.4.1`, has `1.4.1` uploaded, and has one publication made with **Change schema version** to `1.4.1`. Publishing `1.4.1` before the Chat build that reads it is deployed makes the reader reject the revision (`unsupported_schema`) and keep the previous snapshot until staleness. Deploy first, then upload and publish.
- **Rollback:** not breaking. Publish a revision against `1.4.0` (still supported), then revert the Chat change if needed. A build that never knew `1.4.1` rejects `1.4.1` revisions, so the Studio rollback comes first.
- **i18n / RTL / UI:** no Chat UI and no Chat translation key. The section titles are operator-facing English schema annotations that Studio renders. No loading surface.
