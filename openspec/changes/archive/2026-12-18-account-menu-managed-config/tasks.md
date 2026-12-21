## 1. Baseline

- [x] 1.1 Start from `origin/development` (branch `feat/account-menu-managed-config`), run `npm run test:file -- apps/chat-api/src/app-config/tests/managed-config/managed-config-artifact.spec.ts` and the registry spec once to record a green baseline and the current key counts.
- [x] 1.2 Check whether PR #10323 has merged; the `user-menu` spec update in task 6.3 needs it.

## 2. Registry keys

- [x] 2.1 In `apps/chat-api/src/app-config/config-registry/config-registry.constants.ts` add `ACCOUNT_MENU_APPLICATIONS_SCHEMA` and `ACCOUNT_MENU_RESOURCES_SCHEMA` next to the onboarding and announcement schemas: arrays of at most 20 entries, entry members and bounds as in `specs/account-menu-managed-config/spec.md` (label 1 to 60 non-blank, `href` at most 512 matching `^https://\S+$`, `icon` at most 512 matching `^\S+$`, `opensInNewTab` boolean on applications only), annotations with `title`, `description` and `dial:propertyOrder`.
- [x] 2.2 Add the two definitions `accountMenu.applications` and `accountMenu.resources` (`type: 'config'`, `valueType: 'json'`, `visibility: 'client'`, `defaultValue: []`, no `envVar`, `owner: 'chat-team'`) with `managedConfigKey({ title, description, order, value })`. The descriptions name no environment variable, secret or URL.
- [x] 2.3 Update the `customVariables` description, which says the keys have no BFF-defined semantics, to mention the managed account menu lists.
- [x] 2.4 Verify: `npm run test:file -- apps/chat-api/src/app-config/tests/config-registry/config-registry.constants.spec.ts` (update its counts and its list of managed keys).

## 3. Group and activation

- [x] 3.1 Add the pair as a second entry of `MANAGED_KEY_GROUPS` in `apps/chat-api/src/app-config/managed-config/managed-config.constants.ts`.
- [x] 3.2 Extend the settings tests of `managed-runtime/managed-runtime.settings.ts` (partial list refused in `active`, whole list accepted, partial list ignored in `shadow`, message names `MANAGED_CONFIG_ACTIVE_KEYS` and the missing key).
- [x] 3.3 Verify the shadow comparison counts the two keys without applying them.

## 4. Client config merge

- [x] 4.1 In `apps/chat-api/src/app-config/client-config.mapper.ts` add a mapping helper for the two parts, placed after the `customVariables` entry, implementing the four checks of the "Managed lists are merged" requirement (empty list, environment list wins, non-version-1 `launchpad` left alone with one warning, otherwise merge keeping every other member).
- [x] 4.2 Unit tests in `apps/chat-api/src/app-config/tests/client-config.mapper.spec.ts`: no env and both lists; env `applications` wins and managed `resources` fills in; `supportUrl` kept; `launchpad` version 2 left alone and one warning per list without the list content; empty list unchanged; the entry order (a test fails if the parts come before `customVariables`).
- [x] 4.3 Service-level tests in `apps/chat-api/src/app-config/tests/app-config.service.managed.spec.ts`: mode `off`, `shadow`, `active` with both keys, a snapshot of an earlier schema version, and another served `appId` seeing only the environment value.
- [x] 4.4 If the `customVariables` annotation in `apps/chat-api/src/app-config/dto/client-config-response.dto.ts` changes, run `npm run openapi` and `npm run openapi:check` and rebuild `chat-api-client`; otherwise confirm no contract artifact changes.

## 5. Schema 1.4.0

- [x] 5.1 Set `MANAGED_CONFIG_SCHEMA_VERSION` to `1.4.0` and add it to `SUPPORTED_MANAGED_CONFIG_SCHEMA_VERSIONS`.
- [x] 5.2 Run `npm run managed-config-schema`; commit `apps/chat-api/managed-config-schema/ai-dial-chat-1.4.0.json` and the updated `index.json` (`current: 1.4.0`).
- [x] 5.3 Pin the printed hash by hand in `PINNED_MANAGED_CONFIG_SCHEMA_SHA256`.
- [x] 5.4 Add the 1.4.0 contract fixtures next to the existing ones in `apps/chat-api/src/app-config/tests/managed-config/fixtures/` (valid: both lists, one list, maximal lists; invalid: 21 entries, 61-character label, `http://` link, unknown member, `$ref`-style value) and register them in `studio-contract.fixtures.ts` and `schema-compatibility.fixtures.ts`.
- [x] 5.5 Tests: earlier fixtures validate under 1.4.0, 1.3.0 is unchanged and frozen, the representative publication and the maximal lists fit 57,344 bytes (`managed-config-artifact.spec.ts`, `managed-config-contract.spec.ts`).

## 6. Docs and specs

- [x] 6.1 `docs/managed-config-schema.md`: a 1.4.0 row in the rollout table, the key counts, a section "The account menu" (the keys, bounds, the environment-wins rule, the group, how it reaches `customVariables`, and "What Config Studio needs": an instance with `appId: ai-dial-chat`, the 1.4.0 artifact uploaded, nothing else) and the new `current` and `supported` lists.
- [x] 6.2 `docs/managed-config-onboarding.md` and `apps/chat-api/README.md` where they list managed keys or the group rule for `MANAGED_CONFIG_ACTIVE_KEYS`; `apps/chat-api/.env.template` comment next to `CUSTOM_CLIENT_VARIABLES` pointing out that Studio fills the lists the variable leaves out. Examples use "Application A" and `app-a.example.com` only.
- [x] 6.3 After PR #10323 merges: update `openspec/specs/user-menu/spec.md` ("forwarded unchanged by the BFF" becomes "forwarded, with the managed lists merged in") and `docs/architecture.md` (account menu paragraph).
- [x] 6.4 Run `npm run validate:docs` and `npm run validate:specs`.

## 7. Close

- [x] 7.1 `npm run verify:changed`, then `npm exec nx test chat-api`, `npm exec nx lint chat-api` and `npm exec nx build chat-api`.
- [x] 7.2 Scan the diff from the merge-base for closed product names, brand words and any image file; there must be none.
- [x] 7.3 Run the five-axis review (`code-review-and-quality`) before merge.
- [x] 7.4 Hand over to the Config Studio team: the artifact file, the key bounds and the migration plan from `design.md`. Uploading the artifact into a Studio instance is not part of this change and needs its own authorization.
