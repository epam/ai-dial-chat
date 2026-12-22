# account-menu-managed-config Specification

## Purpose

How the sidebar account menu application and resource lists are managed from Config Studio: the typed `accountMenu.*` keys, their bounds, group activation, the merge into `customVariables.launchpad.accountMenu`, and the environment fallback.

## Requirements

### Requirement: The account menu lists are managed keys

The registry SHALL declare `accountMenu.applications` and `accountMenu.resources` in `apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`. Each SHALL be `type: 'config'`, `valueType: 'json'`, `visibility: 'client'`, `critical: false`, with default `[]`, and SHALL be managed through `managedConfigKey` with an operator `title`, a `description` and an `order`. Neither SHALL declare an `envVar`: the existing `CUSTOM_CLIENT_VARIABLES` carries the environment source. The descriptions SHALL NOT name an environment variable, a secret or a deployment URL.

**Feature flag:** Not gated. **RTL impact:** None. **i18n impact:** None. Titles and descriptions are schema annotations that Config Studio renders, not Chat UI strings. **Loading skeleton:** None; no UI surface changes.

#### Scenario: Both keys are exported

- **WHEN** the managed schema is generated
- **THEN** `properties.config.properties` holds `accountMenu.applications` and `accountMenu.resources`, each an array with `maxItems` 20

#### Scenario: The keys have no environment variable of their own

- **WHEN** the registry definitions of the two keys are read
- **THEN** neither has `envVar`, and `EnvConfigProvider` resolves neither of them

### Requirement: Entry bounds

A published `accountMenu.applications` entry SHALL be an object with `additionalProperties: false`, the required members `label` and `href`, and the optional members `icon` and `opensInNewTab`. A published `accountMenu.resources` entry SHALL have the same members except `opensInNewTab`. The bounds SHALL be:

- `label`: a string of 1 to 60 characters with at least one non-whitespace character;
- `href`: a string of at most 512 characters matching `^https://\S+$`;
- `icon`: a string of 1 to 512 characters matching `^\S+$`; it names an icon key, an absolute URL or a themes-service file, and the schema SHALL NOT enumerate the keys;
- `opensInNewTab`: a boolean;
- each list: at most 20 entries.

The schema SHALL use only the keywords the managed contract allows (`type`, `minLength`, `maxLength`, `pattern`, `maxItems`, `additionalProperties`, `required`) and SHALL NOT use `$ref`, `$id` or `format`. Both lists at their maximum SHALL fit the 57,344-byte payload limit together.

#### Scenario: A valid publication

- **WHEN** `config["accountMenu.applications"]` is `[{ "label": "Application A", "href": "https://app-a.example.com/", "icon": "apps", "opensInNewTab": true }]` and `config["accountMenu.resources"]` is `[{ "label": "Documentation", "href": "https://docs.example.com/", "icon": "book" }]`
- **THEN** the payload validates against the 1.4.0 artifact

#### Scenario: Limits are enforced

- **WHEN** a list has 21 entries, a label has 61 characters, an `href` starts with `http://`, or an entry has an unknown member
- **THEN** validation fails

#### Scenario: Maximal lists fit the payload limit

- **WHEN** both lists hold 20 entries with a 60-character label and 512-character `href` and `icon`
- **THEN** the canonical payload is at most 57,344 bytes

### Requirement: The two lists activate as a group

In `active` mode, `MANAGED_CONFIG_ACTIVE_KEYS` SHALL list both `accountMenu.applications` and `accountMenu.resources` or neither. A partial list SHALL fail startup, naming `MANAGED_CONFIG_ACTIVE_KEYS` and the missing key. Outside `active` mode the rule SHALL NOT apply. The two keys SHALL form one entry of `MANAGED_KEY_GROUPS` in `managed-config.constants.ts`, and the group rule of the celebration delivery keys SHALL apply to it unchanged.

#### Scenario: Partial group is refused

- **WHEN** the mode is `active` and `MANAGED_CONFIG_ACTIVE_KEYS=accountMenu.applications`
- **THEN** startup fails and the message names `MANAGED_CONFIG_ACTIVE_KEYS` and `accountMenu.resources`

#### Scenario: Whole group is accepted

- **WHEN** the mode is `active` and the list holds both keys
- **THEN** startup succeeds and the startup line lists them

### Requirement: Managed lists are merged into the client config

For each of the two keys, after `config.customVariables` is built, the client-config mapping SHALL do the following, in this order of checks:

1. When the resolved list is not a non-empty array, leave `config.customVariables` unchanged.
2. When `config.customVariables.launchpad.accountMenu[<part>]` (`applications` or `resources`) is already an array, leave it unchanged: the environment value wins per list.
3. When `config.customVariables.launchpad` exists and its `version` is not `1`, or it is not an object, leave `config.customVariables` unchanged and log one warning that names the key and not its value.
4. Otherwise set `config.customVariables.launchpad.accountMenu[<part>]` to a copy of the resolved list, creating `launchpad` as `{ version: 1, accountMenu: {} }` when it is absent, and keeping every other member of `launchpad`, of `accountMenu` and of `customVariables`.

The mapping entries of the two keys SHALL run after the `customVariables` entry. The merge SHALL NOT validate or rewrite an entry: the frontend parser keeps dropping an invalid one. Like every managed key, the published lists feed only the `ai-dial-chat` application: a request for another served `appId` SHALL see the environment value and the defaults.

#### Scenario: Managed lists with no environment value

- **GIVEN** the mode is `active`, both keys are active, and `CUSTOM_CLIENT_VARIABLES` is unset
- **WHEN** a snapshot publishes one application and one resource
- **THEN** `config.customVariables` is `{ launchpad: { version: 1, accountMenu: { applications: [<entry>], resources: [<entry>] } } }`

#### Scenario: An environment list wins

- **GIVEN** `CUSTOM_CLIENT_VARIABLES` holds `launchpad.accountMenu.applications` and the snapshot publishes both lists
- **WHEN** client-config is built
- **THEN** `applications` is the environment list and `resources` is the managed list

#### Scenario: Other variables are kept

- **GIVEN** `CUSTOM_CLIENT_VARIABLES` is `{"supportUrl":"https://example.com/help"}`
- **WHEN** a managed list is merged
- **THEN** `supportUrl` is still present next to `launchpad`

#### Scenario: A launchpad value of another version is left alone

- **GIVEN** `CUSTOM_CLIENT_VARIABLES` holds `launchpad` with `version: 2`
- **WHEN** a managed list is published
- **THEN** `config.customVariables.launchpad` is unchanged and one warning is logged without the list content

#### Scenario: Another served application sees only the environment

- **GIVEN** the mode is `active`, both keys are active and a snapshot publishes both lists
- **WHEN** client-config is requested with another served `appId`
- **THEN** `config.customVariables` equals the environment value, without the managed lists

#### Scenario: An empty managed list changes nothing

- **WHEN** the snapshot publishes `[]` for both keys
- **THEN** `config.customVariables` equals what it is without managed configuration

### Requirement: Fallback when managed configuration is not usable

When `MANAGED_CONFIG_MODE` is `off` or `shadow`, when the keys are not in `MANAGED_CONFIG_ACTIVE_KEYS`, or when no accepted snapshot exists, the two keys SHALL resolve to their default `[]` and the client config SHALL equal what the BFF returns without this change. A snapshot published for an earlier schema version SHALL leave both lists at `[]`. The existing rule "Unusable managed state falls back to environment and defaults" SHALL apply unchanged.

#### Scenario: Mode off

- **WHEN** `MANAGED_CONFIG_MODE=off` and `CUSTOM_CLIENT_VARIABLES` holds both lists
- **THEN** `config.customVariables` equals the environment value

#### Scenario: Shadow mode compares without applying

- **WHEN** `MANAGED_CONFIG_MODE=shadow` and a snapshot publishes both lists
- **THEN** the shadow comparison counts the two keys and `config.customVariables` is unchanged

#### Scenario: Rollback

- **WHEN** an earlier Config Studio revision is published again
- **THEN** the next client-config response carries that revision's lists
