# Spec Delta

## ADDED Requirements

### Requirement: Repair re-registers a dynamically registered OAuth client

The Catalog Details Panel SHALL show a "Repair" entry in the Manage menu of a toolset whose authentication type is `OAUTH`, whose OAuth client DIAL Core registered dynamically (`authSettings.dynamicallyRegistered: true`), and that the current user may repair. `canRepairToolset` (`libs/chat-hooks/src/catalog/catalog-derivations.ts`) decides who may repair, and `mapToolsetToCatalogItem` and `mapToolsetCredentials` store its answer as `credentials.isRepairable`. The user may repair when one of these holds:

- the toolset is public and the user is a DIAL administrator;
- the toolset is public, the host lets the user edit it in place (`canEditPublicToolset`, a writing role in its org unit), and it is not signed in at the global level. A repair deletes the global credentials, and only an administrator can sign a public toolset in at that level again;
- the user owns the toolset and it is signed in at no credentials level;
- the toolset is shared with the user with write access.

The entry SHALL be hidden for a read-only panel and when the host passes no `onRepair`. DIAL Core stays the authority: it answers 403 to a caller without write access.

Confirming the entry SHALL call `POST /api/v1/toolsets/{toolsetName}/repair`, which proxies DIAL Core `POST /v1/ops/toolset/{bucket}/{path}/repair` and invalidates the caller's toolset caches. DIAL Core issues a new client id and deletes the caller's own and the toolset's global credentials; other users keep theirs and sign in again once those stop working. A toolset id without a bucket SHALL be rejected with 400 before DIAL Core is called, and a DIAL Core 424 (the Authorization Server cannot be reached) SHALL reach the client as 424.

After a successful repair the host SHALL show a success notification and refetch the toolsets (a failed refetch is not reported as a failed repair), and `Catalog` SHALL refresh the details until neither credentials level reads as signed in. After a failure the host SHALL show the Authorization Server message for a 424 and a generic error otherwise, and `Catalog` SHALL NOT refresh the details.

The toolset editor's sign-in form offers no Repair action (follow-up).

#### Scenario: Owner repairs a signed-out toolset

- **GIVEN** a private OAuth toolset the user owns, with a dynamically registered client, signed in at no level
- **WHEN** the user opens Manage, picks "Repair" and confirms
- **THEN** the repair request is sent, a success notification shows, and the details refresh until no level reads as signed in

#### Scenario: Owner of a signed-in toolset sees no Repair

- **GIVEN** the same toolset signed in at the global level
- **WHEN** the user opens Manage
- **THEN** there is no "Repair" entry

#### Scenario: Org-unit editor repairs a published toolset without global credentials

- **GIVEN** a toolset published into an org unit, with a dynamically registered OAuth client and no global credentials, and a user the host lets edit it in place
- **WHEN** the user opens Manage
- **THEN** "Repair" is offered, also while the user is signed in personally, and its confirmation says that all users will need to sign in again

#### Scenario: Org-unit editor sees no Repair while global credentials exist

- **GIVEN** the same toolset signed in at the global level
- **WHEN** a user the host lets edit it in place, who is not an administrator, opens Manage
- **THEN** there is no "Repair" entry

#### Scenario: Non-administrator without edit rights sees no Repair on a public toolset

- **GIVEN** a public toolset with a dynamically registered OAuth client and a user who is neither an administrator nor allowed to edit it
- **WHEN** the user opens Manage
- **THEN** there is no "Repair" entry

#### Scenario: Authorization Server is unreachable

- **WHEN** a confirmed repair is answered with 424
- **THEN** the error notification says that the toolset's authorization server is unavailable, and the details are not refreshed

#### Scenario: Toolset without a dynamically registered client

- **GIVEN** an API-key toolset, or an OAuth toolset with `dynamicallyRegistered: false`
- **WHEN** the user opens Manage
- **THEN** there is no "Repair" entry
