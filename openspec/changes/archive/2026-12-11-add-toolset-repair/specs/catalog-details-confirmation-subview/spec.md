# Spec Delta

## MODIFIED Requirements

### Requirement: Confirmation kinds and their copy

`DetailsConfirmationKind` (`libs/catalog/src/types/details-confirmation.ts`) SHALL enumerate exactly `Delete`, `Logout`, `Unshare`, `RevokeAccess`, `DeleteApiKey`, `Repair`, and `Unpublish`. Each kind resolves its title, message, consequence bullets, confirm label, loading status text, and variant from `ItemDetailsTexts`, falling back to the lib's English defaults:

| Kind | Title | Confirm label | Variant | Consequences default |
|---|---|---|---|---|
| `Delete` | `deleteConfirmTitle` → `deleteActionLabel` → `'Delete'` | `deleteActionLabel` | `Danger` | `deleteConfirmConsequences`, else the three-item delete list |
| `Unshare` | `unshareConfirmTitle` → `unshareLabel` → `'Remove from My List'` | `unshareLabel` | `Info` | `unshareConfirmConsequences`, else the three-item removal list |
| `RevokeAccess` | `revokeShareConfirmTitle` → `revokeShareLabel` → `'Revoke access'` | `revokeShareLabel` | `Danger` | `revokeShareConfirmConsequences`, else the three-item revoke list |
| `Unpublish` | `unpublishConfirmTitle` → `unpublishLabel` → `'Unpublish'` | `unpublishLabel` | `Danger` | `unpublishConfirmConsequences`, else the three-item unpublish list |
| `Logout` | `logoutActionLabel` → `'Log out'` | `logoutActionLabel` | `Info` | none |
| `Repair` | `repairActionLabel` → `'Repair'` | `repairActionLabel` | `Info` | none |
| `DeleteApiKey` | `deleteActionLabel` → `'Delete'` | `deleteActionLabel` | `Danger` confirm, `Info` card | none |

Removal is `Info` rather than `Danger` because it revokes only the caller's own access and is recoverable with a new invitation — nothing is destroyed for anyone else.

Revocation is `Danger` because other people irreversibly lose access; the owner must re-share to restore it. It is nonetheless not a deletion — the item survives intact for its owner, which the copy states explicitly. Its English default consequence list is: `'Everyone you shared it with loses access'`, `'Existing share links stop working'`, `'You keep full access — nothing is deleted'`. Its default loading status label is `revokingShareStatusLabel` → `'Revoking access'`.

Unpublish is `Danger` for the same reason as revocation and with the same caveat: everyone loses access to the published copy and the owner must publish again to restore it, while the source entity is untouched. Its English default consequence list is: `'Everyone loses access to the published copy'`, `'Your own copy is not deleted'`, `'You can publish it again later'`. Its default loading status label is `unpublishingStatusLabel` → `'Requesting unpublish'`, phrased as a request because the removal takes effect only after an administrator approves it (see `catalog-unpublish-flow`). It is the one kind that renders the interactive slot, and only when the item is published to more than one folder.

Repair is `Info`, not `Danger`: the item survives and its users can sign in again. Its message is `repairConfirmMessage` → `'Repair will re-register this toolset with the Authorization Server. Continue?'` for an item the user owns (`isMyApp`), and `repairForAllUsersConfirmMessage` → `'Repair will re-register this toolset with the Authorization Server. All users will need to sign in again once their current session expires. Continue?'` otherwise. Its default loading status label is `repairingStatusLabel` → `'Repairing'`.

`DeleteApiKey` is the only kind whose card and confirm button diverge: the confirm button is `Danger`, but the identity card stays `Info` via the separate `cardVariant` field, because removing one stored credential leaves the item itself untouched. Its message is `deleteApiKeyConfirmMessage(level)`, defaulting to `'Are you sure you want to delete the organization API key?'` for `CredentialsLevel.Global` and `'Are you sure you want to delete your personal API key?'` otherwise, and its loading status label is `deletingStatusLabel` → `'Deleting'`. It is listed here because the enumeration above is exhaustive; this change does not alter its behaviour.

Message defaults emphasize the item name with `<strong>`. The chat app's `CatalogView` passes its own `deleteConfirmMessage` as a `<Trans>` node whose `<bold>` tag maps to `CONFIRMATION_BOLD_COMPONENTS` (`dial-small-semi-text`), so the name stays bold in the translated copy too. Hosts supplying `deleteConfirmMessage`/`unshareConfirmMessage`/`revokeShareConfirmMessage`/`unpublishConfirmMessage` (called with the item name and, for unpublish, the single folder's label) or `unpublishSelectFolderMessage` (the multi-folder copy, called with the item name) return a `ReactNode`, so a host that wants emphasis can pass JSX; a host passing a plain translated string gets plain text. The English default revoke message is: `Revoke shared access to <strong>{name}</strong>? Anyone you shared it with will lose access.`

#### Scenario: Host text overrides win over defaults

- **GIVEN** `texts.unshareConfirmTitle`, `texts.unshareLabel`, and `texts.unshareConfirmMessage` are supplied
- **WHEN** the removal confirmation opens
- **THEN** the sub-view title, confirm button label, and body copy use those values

#### Scenario: Consequence bullets are listed

- **GIVEN** the active kind resolves to a non-empty consequence list
- **THEN** each entry renders as a bullet under the message; an empty list renders no bullets

#### Scenario: Revoke confirmation uses the danger palette and its own copy

- **GIVEN** no `revokeShare*` text overrides are supplied
- **WHEN** the revoke confirmation opens
- **THEN** its title is `'Revoke access'`, its confirm button uses the danger treatment, and its three default consequence bullets are rendered

#### Scenario: Unpublish confirmation uses the danger palette and request-phrased status

- **GIVEN** no `unpublish*` text overrides are supplied
- **WHEN** the unpublish confirmation opens
- **THEN** its title is `'Unpublish'`, its confirm button uses the danger treatment, its three default consequence bullets are rendered, and its in-flight status text reads `'Requesting unpublish'`

#### Scenario: Repair confirmation warns other users only for an item the user does not own

- **GIVEN** no `repair*` text overrides are supplied
- **WHEN** the repair confirmation opens for an item with `isMyApp: false`
- **THEN** its title and confirm button read `'Repair'`, the confirm button uses the info treatment, no consequence bullets render, and the message says that all users will need to sign in again
