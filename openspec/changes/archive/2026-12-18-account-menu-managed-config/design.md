## Context

The account menu reads `config.customVariables.launchpad.accountMenu` from the client config (`apps/chat/src/context/AppConfigContext.tsx`, parsed by `toAccountMenuSections`). The BFF fills `customVariables` from `CUSTOM_CLIENT_VARIABLES` (`admitCustomVariables`, registry key `customVariables`, class `opaque`, so never managed).

Managed configuration is in place and works key by key (`docs/managed-config-schema.md`):

- a registry definition opts in with `managedConfigKey({ title, description, order, value })`, and the generator exports every opted-in key into `apps/chat-api/managed-config-schema/ai-dial-chat-<version>.json`;
- `CompositeConfigProvider` resolves a key from the environment first (only when the operator set the variable), then from the active managed snapshot, then from the registry default;
- `client-config.mapper.ts` turns each resolved key into a response field. An entry may own only a part of a shared field (`part`, as the celebration delivery keys do), and the entries run in table order;
- `MANAGED_CONFIG_ACTIVE_KEYS` chooses which managed keys take effect, and `MANAGED_KEY_GROUPS` makes related keys activate together;
- the schema on `origin/development` is already 1.3.0, so this change is 1.4.0.

Managed values feed only the `ai-dial-chat` application: another served `appId` sees the environment and the defaults, and a payload published for another mapped instance comes back in `appConfig` (`Application identifiers` in the schema doc). The merged menu therefore reaches Chat only; the other applications keep reading their own source.

## Goals / Non-Goals

**Goals**

- An operator edits the account menu links in Config Studio and the next client-config refresh carries them, with no release and no restart.
- The frontend, the generated client and the endpoint shape stay as they are.
- With managed configuration off or unusable the response is byte-for-byte what it is today.

**Non-Goals**

- Building the Config Studio instance, its form or the upload (another repository, a separate authorization).
- Making `customVariables` managed, or any other opaque value.
- Changing the icon rules, the parser or the menu rows in `apps/chat`.

## Decisions

### D1: Typed managed keys, merged into `customVariables`

Two options were weighed:

1. **Typed keys merged into `customVariables.launchpad.accountMenu` (chosen).** The managed value has a schema Studio can enforce, and the response keeps the shape the frontend and the other applications already read. No DTO, OpenAPI or generated-client change.
2. A new typed response field (`config.accountMenu`). Cleaner on paper, but it needs a DTO field, `npm run openapi`, a regenerated client and a second frontend read path, and the other applications that read `customVariables` would not see it.

`customVariables` itself stays `opaque`: its content is client-owned and cannot have a bounded schema.

### D2: Two keys, one activation group

`accountMenu.applications` and `accountMenu.resources` match the two lists of the contract, so an operator edits each as a list of simple objects. They go into `MANAGED_KEY_GROUPS`: activating only one would merge a published list with an environment list the editor cannot see, which is the reason the group mechanism exists.

### D3: Environment wins, per list

The existing order is environment, then managed, then default, and a deployment that already sets `CUSTOM_CLIENT_VARIABLES` expects it to stay in charge. The new keys have no variable of their own, so the rule is applied in the mapping: a list already present in `customVariables.launchpad.accountMenu` is kept, and the managed list fills only the missing one.

Consequences to document:

- A deployment that keeps a full `launchpad.accountMenu` in the environment sees no effect from Studio. The operator removes the variable to hand the menu over.
- An empty managed list is indistinguishable from "unset", so Studio cannot remove environment entries. That matches every other managed key.
- The rule is per list, so an environment `applications` list and a managed `resources` list can coexist. The alternative, "managed wins when active", would let a stale environment value be silently shadowed; it is listed under Open Questions.

### D4: Merge rules protect the contract

The mapping touches only `launchpad.accountMenu.<part>`. When `launchpad` exists and is not a version 1 object, the mapping leaves it alone and logs one warning, because writing `accountMenu` into a version 2 object would produce a value no reader accepts. The merge copies the managed list and does not validate entries: the frontend parser already drops an invalid entry, and Studio rejects an invalid payload before it is published. The `customVariables` entry must come before the two parts in the mapping table, and a test pins the order.

### D5: Bounds sized to the payload limit

Studio's payload limit is 57,344 canonical bytes in total. A label of 60 characters, an `href` of 512 and an `icon` of 512 give about 1.2 KB per entry, so two lists of 20 stay near 46 KB and fit alone. `href` is `^https://\S+$`: stricter than the frontend (which also accepts loopback `http:` for local development), which is right for content an operator publishes. `icon` is a free string without whitespace, because the list of icon keys belongs to the frontend and a new key must not need a new schema version.

### D6: Version 1.4.0, additive

New optional keys only grow the set of valid payloads, which is a MINOR bump (`Versioning` in the schema doc). 1.3.0 stays committed and frozen. The hash is pinned by hand after `npm run managed-config-schema`, and the compatibility test proves every earlier fixture still validates.

### D7: Open source

Examples in specs, fixtures, docs and tests use "Application A" with `app-a.example.com` and the documentation link `docs.example.com`. No closed product name, logo or hostname enters the repository.

## Risks / Trade-offs

- **Studio is out of reach.** The change can pass every test and still do nothing until Studio holds an `ai-dial-chat` instance with the 1.4.0 schema. The change documents the steps; it does not perform them.
- **Environment shadows Studio** (D3). Documented in the schema doc and the BFF README so that an operator who sets both knows which wins.
- **The merge changes a response that was "opaque".** Mitigated by the tests that prove the unchanged case (mode off, empty list, other keys kept).
- **Chat only.** Another application that reads this BFF with its own `appId` does not receive the managed lists. That matches every other managed key and keeps each application's source separate; sharing one menu across applications stays with the environment variable or each application's own configuration.
- **Entry validation is split** between Studio (schema), the BFF (none) and the frontend (parser). A value that passes Studio can still be dropped by the parser, for example an own-origin link. This matches how `onboarding.hints` behaves and is stated in the key description.

## Migration Plan

1. Merge PR #10323 (the kit menu), then land this change. Nothing changes for a deployment that does not turn managed configuration on.
2. Config Studio side, in its own repository: an instance with `appId: ai-dial-chat`, the 1.4.0 artifact uploaded (separately authorized), the form rendered from the schema.
3. On a stage: `MANAGED_CONFIG_MODE=shadow` first (the comparison counts the two keys), then `active` with both keys in `MANAGED_CONFIG_ACTIVE_KEYS`, and the account menu removed from `CUSTOM_CLIENT_VARIABLES` (D3).
4. Rollback: publish the earlier revision in Studio, or set the mode to `off`.

## Open Questions

- Environment wins (D3) or managed wins when active? Environment-wins is consistent and safe, but it makes Studio ineffective on a deployment that already carries the variable. Confirm with the team that owns the deployments.
- Should the two lists be one key (`accountMenu` object with two members)? Two keys are simpler to bound and to rename; one object matches the contract's shape. Decide before the schema is uploaded, since a published key cannot be renamed without a MAJOR bump.
- Does the Studio team want `icon` as a free string, or a documented enum of the generic icon keys? The free string avoids a schema bump per key but gives the form no dropdown.
