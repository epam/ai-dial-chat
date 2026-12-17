## Why

The sidebar account menu in `apps/chat` lists the product links and help links an operator configures. Today the only source is the `CUSTOM_CLIENT_VARIABLES` environment variable of the BFF, as `customVariables.launchpad.accountMenu`. An operator who wants to add, reorder or fix a link has to edit the deployment and restart the BFF, on every environment.

Chat already reads Config Studio for the onboarding tour, announcements, the welcome text and the usage limits (`docs/managed-config-schema.md`). The account menu belongs with them: it is operator content that changes without a release. It cannot be managed today because `customVariables` is a local-only key of the class `opaque` (client-owned JSON with no declared schema), and a managed key needs a bounded value schema that Config Studio can render and enforce.

## What Changes

Two typed managed keys carry the menu, and the BFF merges them into the client config in the shape the frontend already parses. The frontend does not change.

- **Registry:** `accountMenu.applications` and `accountMenu.resources` in `config-registry.constants.ts`, each `type: 'config'`, `valueType: 'json'`, `visibility: 'client'`, default `[]`, managed through `managedConfigKey` with a bounded value schema:
  - at most 20 entries per list;
  - an entry is `{ label, href, icon? }`, and an application also has `opensInNewTab?`;
  - `label` is non-blank text of at most 60 characters; `href` matches `^https://\S+$` and has at most 512 characters; `icon` is a string of at most 512 characters without whitespace (an icon key, an absolute URL or a themes-service file name; the frontend decides which);
  - neither key has an environment variable of its own.
- **Group:** the two keys are one `MANAGED_KEY_GROUPS` entry, so `MANAGED_CONFIG_ACTIVE_KEYS` lists both or neither in `active` mode.
- **Schema 1.4.0:** a MINOR bump (the set of valid payloads only grows). `MANAGED_CONFIG_SCHEMA_VERSION`, `SUPPORTED_MANAGED_CONFIG_SCHEMA_VERSIONS`, the hand-pinned `PINNED_MANAGED_CONFIG_SCHEMA_SHA256`, the generated `ai-dial-chat-1.4.0.json` and `index.json`, and the contract fixtures.
- **Client config:** `client-config.mapper.ts` merges the managed lists into `config.customVariables.launchpad.accountMenu`. An environment value wins per list: a list already present in `CUSTOM_CLIENT_VARIABLES` is never replaced, which is the same order the other managed keys follow (environment, then managed, then default). With no managed list and no environment list the response is exactly what it is today.
- **Docs:** `docs/managed-config-schema.md` (rollout row, counts, a section for the menu and what Config Studio must hold), `docs/managed-config-onboarding.md` and `apps/chat-api/README.md` where they list managed keys or the activation list.

No endpoint, DTO field or generated-client change is planned: the merged value stays inside `config.customVariables`, a generic map. The only DTO change allowed is the annotation text of `customVariables` if it still says the BFF gives it no semantics.

No new user-visible strings and no UI change, so there is no i18n, RTL or accessibility impact and no loading surface.

## Non-goals

- **Config Studio itself.** The instance for `appId: ai-dial-chat`, the upload of the schema artifact and the Studio form live in another repository. Uploading is a separate authorization (`docs/managed-config-schema.md`, "Not authorized by this contract"). This change only produces the artifact and documents what Studio needs.
- **`customVariables` stays `opaque`.** It is not made managed; only the two new keys are.
- **No change to the frontend parser** `toAccountMenuSections`, the icon rules or the menu rows.
- **No renaming of the `launchpad` contract key.** It is a shared contract of several applications.
- **No managed list of product artwork.** Icons stay keys, absolute URLs or themes-service files.
- **No Launchpad `appConfig` path.** Chat does not read another application's payload for its menu.

## Dependencies

- PR epam/ai-dial-chat#10323 (the kit `UserMenu` and `toAccountMenuSections`) must be merged first: this change relies on `config.customVariables.launchpad.accountMenu` being the frontend's input. After it merges, the `user-menu` spec sentence "forwarded unchanged by the BFF" becomes "forwarded, with managed lists merged in" and the change updates it.
- Open-source rule: no closed product names, logos or example data. Examples use "Application A" and `app-a.example.com`.

## Capabilities

### New Capabilities

- `account-menu-managed-config`: the two managed keys, their value bounds, how the BFF merges them into `customVariables`, the precedence of an environment list, the activation group and the fallback when managed configuration is off, inactive or unusable.

### Modified Capabilities

- `managed-config-contract`: schema 1.4.0 manages the 1.3.0 set plus the two keys; a payload cannot carry more than 20 entries per list; every earlier publication stays valid.
- `client-config-endpoint`: `config.customVariables` is no longer purely the `customVariables` registry value; the BFF adds the managed account menu lists to `launchpad.accountMenu` when they apply.
