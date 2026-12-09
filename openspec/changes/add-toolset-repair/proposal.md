# Proposal

## Why

A toolset whose OAuth client DIAL Core registered dynamically stops working when that client expires or is removed on the Authorization Server: nobody can sign in. The previous chat (`development-0.x`) had a "Repair" action that asks DIAL Core to register a new client. Chat 2.0 had none, so the only way out was to recreate the toolset.

## What Changes

- chat-api: `POST /api/v1/toolsets/{toolsetName}/repair` proxies DIAL Core `repairToolSet` (`POST /v1/ops/toolset/{bucket}/{path}/repair`), invalidates the caller's toolset caches, rejects a toolset id without a bucket with 400 and passes a DIAL Core 424 (Authorization Server unreachable) through as 424.
- chat-hooks: `canRepairToolset` decides who may repair; the toolset mappers set `credentials.isRepairable`; `useCatalogToolsetCredentials` takes one optional `repair` group (operation and copy) and returns `handleRepair`, which notifies the outcome and rejects after a failed repair.
- catalog: a "Repair" entry in the details Manage menu and a `DetailsConfirmationKind.Repair` confirmation; `Catalog` refreshes the details after a successful repair only.
- chat: `CatalogView` wires the operation and the translated copy.
- Who may repair: the 0.x rule (an administrator on a public toolset, the owner of a signed-out toolset, a user with shared write access), plus a user the host lets edit a public toolset in place, such as an editor in its org unit, while the toolset has no global credentials. DIAL Core allows a repair to anyone with write access, but a repair deletes the global credentials and only an administrator can restore them.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `catalog-toolset-credentials`: adds the Repair requirement.
- `catalog-details-confirmation-subview`: `DetailsConfirmationKind` gains `Repair`, with its copy.

## Impact

- `apps/chat-api/src/toolsets/`, `libs/chat-api-client` (regenerated), `libs/chat-hooks/src/catalog/`, `libs/catalog/src/components/Details/`, `libs/catalog/src/components/Catalog/Catalog.tsx`, `apps/chat/src/components/CatalogView/CatalogView.tsx`, `apps/chat/src/i18n/locales/en.json`.
- Known limitations, follow-ups:
  - The toolset editor's sign-in form has no Repair action (0.x had one in `ToolsetLoginForm`).
  - chat-api caches toolsets per user for up to 60 seconds and a repair clears only the caller's entries, so another user may read the old client id until their cache expires.
