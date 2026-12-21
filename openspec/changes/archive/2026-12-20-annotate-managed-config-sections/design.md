# Design: Name the sections of the managed `config` object

## Context

See proposal.md (Why) for motivation. The state this design starts from, checked on `development` at `9f53b8150`:

- `MANAGED_CONFIG_SCHEMA_VERSION` is `1.4.0`; `index.json` has `current` `1.4.0`, five supported versions, and the `1.4.0` pin `f8fa7fe2…d229` (14,705 canonical bytes). No open change or remote branch proposes another version.
- Each managed key's `order` becomes `dial:meta.dial:propertyOrder` through `keyAnnotations` in `apps/chat-api/src/app-config/managed-config/managed-config-schema.ts`, the same path `boundedText` uses for nested fields in `config-registry.constants.ts`. `buildManagedConfigSchema(definitions, schemaVersion)` is pure and is called by `buildManagedConfigArtifact`, the generator script `apps/chat-api/src/managed-config-schema.ts` and the schema spec.
- The 16 config keys already use disjoint `order` ranges per topic: 1–3, 10, 15, 20–25, 30, 40–41, 50–51. The only feature, `features.usageLimitsControl`, lives in the `features` object.
- The compatibility check (`schema-compatibility.fixtures.ts`) treats `title`, `description`, `dial:meta`, `isHidden`, `default` and `$id` as annotations, so a `dial:meta`-only difference is already a valid PATCH. No change to the rule is needed.
- Studio and the runtime reader compile schemas with Ajv `strict: false`, so the new `dial:*` members are ignored for validation.
- Studio's contract (`config-schema-sections`, in Config Studio's `openspec/specs/`, archived 20 Dec 2026): `dial:sections` is an ordered array of `{ id, title }`; `id` is 1–64 `[A-Za-z0-9_-]`; `title` is a non-blank string of at most 100 characters or a language map; `dial:section` names one declaration of the same object; invalid entries are ignored silently and unannotated keys fall into the object's remaining section titled by the object's `title`.

Because Studio ignores a bad annotation instead of reporting it, Chat's own tests are the only place a broken declaration is caught.

## Goals / Non-Goals

**Goals:**

- One source per fact: the section of a key sits in that key's registry entry; the id, title and order of a section sit in one list.
- A managed config key cannot be added without a section (compile time), and a declaration Studio would ignore cannot be committed (test time).

**Non-Goals:**

- Generalizing sections to `features`, nested value schemas or the root. The builder emits them for the `config` object only.
- A localized-title type. The declaration type holds a plain `string`; widening it to Studio's language map later is a type change plus a PATCH.

## Decisions

### D1. A required `section` field on the managed config contract

`ManagedConfigKeyContract` gains `readonly section: ManagedConfigSection`, where `ManagedConfigSection` is a string enum in `managed-config.types.ts` (`Announcements = 'announcements'`, `WelcomeScreen = 'welcome-screen'`, `OnboardingTour = 'onboarding-tour'`, `Celebrations = 'celebrations'`, `FileManager = 'file-manager'`, `UsageLimits = 'usage-limits'`, `AccountMenu = 'account-menu'`). `ManagedKeyAnnotations`, which features share, is unchanged, so features get no section.

*Alternatives:* an optional field (a new key would silently land in Studio's remaining "Configuration" section); a separate key → section map (two lists to keep in step, and nothing forces an entry). Rejected.

### D2. One declaration list, next to `MANAGED_KEY_GROUPS`

`MANAGED_CONFIG_SECTIONS: readonly ManagedConfigSectionDeclaration[]` in `managed-config.constants.ts`, where `ManagedConfigSectionDeclaration` is `{ readonly id: ManagedConfigSection; readonly title: string }`. The array order is the section order. The builder reads it directly, as the reader and settings read `MANAGED_KEY_GROUPS`.

*Alternative:* define the list in `config-registry.constants.ts` and pass it to `buildManagedConfigSchema` and `buildManagedConfigArtifact` as a third argument. That changes two public signatures and every caller for no gain: the list is part of the managed contract, like the key groups, not a property of any one registry entry. The per-key `section` field, which is the registry's part, stays in the registry.

*Consequence:* the generated `1.4.1` artifact depends on this constant as well as on `CONFIG_DEFINITIONS`; the artifact test already catches any drift because it regenerates the current version from source.

### D3. Emission

- `configProperty` emits `dial:meta` as `{ "dial:propertyOrder": order, "dial:section": section }`. `featureProperty` keeps `{ "dial:propertyOrder": order }`.
- The `config` object's `dial:meta` becomes `{ "dial:propertyOrder": 1, "dial:sections": [ { "id", "title" }, … ] }`, copied from `MANAGED_CONFIG_SECTIONS` in order.
- Nothing else in the document changes, so stripping `dial:sections` and `dial:section` from `1.4.1` gives `1.4.0` apart from `$id`. The artifact test proves it (task 4).

### D4. Section list, titles and order

Seven sections, in `order` sequence, with plain English titles (see the delta spec "Schema 1.4.1 sections"). Titles follow the wording editors already see: "Celebrations" and "Usage limits" from `docs/managed-content.md`, "File Manager" with Chat's capitalization, "Account menu" as in Launchpad's schema object of the same name.

The single-key sections (Welcome screen, Onboarding tour, File Manager) are kept rather than merged into a "Start page" or "Other" section: each is a separate product surface, the next planned keys (`mcpApps.theme`, `footer.html`) will need their own sections anyway, and Studio hides nothing about a one-key section. A section title that repeats its only key's title ("Onboarding tour") is accepted; renaming key titles is a separate PATCH and out of scope.

*Alternative:* localized maps (`{ "en": …, "de": … }`). Rejected for now: Chat has no translation source for schema text, and every other title in the schema is English.

### D5. Contract checks live in the test fixtures, run against the generated schema

A pure `findSectionViolations(schema)` next to `findStudioStructuralViolations` in `apps/chat-api/src/app-config/tests/managed-config/studio-contract.fixtures.ts` reproduces Studio's declaration rules plus Chat's stricter ones: id pattern, unique ids, non-blank string title ≤ 100, every `config` property names a declared id, every declaration used, and — walking the properties by `dial:propertyOrder` — the section index never decreases. It returns one message per violation naming the key or declaration. Tests run it on the generated schema (expect `[]`) and on crafted schemas for each failure in the delta spec.

Checking the generated schema, not the registry objects, tests the thing Studio reads, and covers both D1 and D2 in one place. A plain string title is required here even though Studio accepts a map, so a map cannot slip in without changing D4 on purpose.

*Alternative:* a runtime assertion in the builder. Rejected: the builder stays a pure mapping, and every other contract rule is enforced by tests.

### D6. Version `1.4.1`, wired like every earlier version

`MANAGED_CONFIG_SCHEMA_VERSION = '1.4.1'`, appended to `SUPPORTED_MANAGED_CONFIG_SCHEMA_VERSIONS`, generated with `npm run managed-config-schema`, pinned by hand, imported into `BUNDLED_ARTIFACTS` in `managed-runtime/snapshot-acceptance.ts`. The fixture file `ai-dial-chat-1.4.1.fixtures.json` copies `1.4.0`'s valid and invalid fixtures: validity is unchanged, and a copy makes the next version's superset check run against the same payloads. The `describe.each` version list in `managed-config-contract.spec.ts` gains `1.4.1`.

## Risks / Trade-offs

- [A `1.4.1` publication reaches a Chat build that does not support it] → the reader rejects it with `unsupported_schema`, keeps the previous snapshot as `degraded`, and serves defaults once it turns `stale`. Mitigation: the migration plan below orders deploy before publish, and `docs/managed-config-onboarding.md` states it next to the version table.
- [Studio's tolerant parser hides a broken declaration] → D5 enforces the contract in Chat's own tests.
- [Studio's contract changes after this proposal] → it is archived in Studio's `openspec/specs/`; task 1.2 rechecks it before coding, and a change there is a new decision, not a silent edit.
- [Another schema change lands first] → task 1.1 rechecks `current`; if `1.4.1` or higher is taken, the next free PATCH (or the other change's MINOR, carrying the sections) is used and the spec deltas are updated before implementation.
- [Editors on an older revision see the old layout] → expected: Studio shows sections only for a revision recorded against `1.4.1`. One republish of the current payload with **Change schema version** switches the layout.
- [Section titles repeat key titles in one-key sections] → accepted; see D4.

## Migration Plan

1. Merge and release Chat with `1.4.1` support.
2. Per environment, deploy that build. Nothing changes yet: snapshots published against `1.4.0` stay valid.
3. A schema manager uploads `ai-dial-chat-1.4.1.json` from the release tag and compares **Hash** with `schemaSha256` in that tag's `index.json`.
4. A publisher republishes the current content with **Change schema version** set to `1.4.1`. With `MANAGED_CONFIG_MODE` `shadow` or `active`, the next read accepts revision `1.4.1`; the effective values are the same as before.
5. Studio shows the seven sections, then "Features".

**Rollback:** publish a revision against `1.4.0` (still supported) first, then revert the Chat change if needed. Reverting Chat first would make every pod reject the live `1.4.1` revision.

Steps 3–5 run in Config Studio and are not part of this change.
