# Spec Delta

## ADDED Requirements

### Requirement: Editor credentials act on the level resolved from the toolset id

Every credential action the toolset editor performs SHALL apply to the credentials level resolved from the toolset's id, using the same public/private rule as the catalog and the sign-in dialog (`catalog-toolset-credentials`, `toolset-signin-interrupt`): a toolset in the public bucket SHALL use `USER` level, any other toolset SHALL use `GLOBAL` level. This covers the Log In button for an API-key toolset, the automatic API-key login after a save, Log Out, and the OAuth login popup flow. The level is resolved from the id the toolset has once it is saved, so a toolset created by the very action that logs in uses its new id.

The editor SHALL NOT offer a level choice. The editor's logged-in state SHALL be read from the status of the level the editor writes to, and from no other level, so the Log In and Log Out controls and the automatic post-save login agree with the status that the catalog and the Quick app show for the same toolset.

#### Scenario: API-key login on a private toolset is stored at GLOBAL level
- **GIVEN** a private toolset with API-key authentication that is signed out
- **WHEN** the user enters a key and clicks Log In in the editor
- **THEN** the login request carries `credentialsLevel: GLOBAL`, and a Quick app that uses the toolset shows it as logged in

#### Scenario: Automatic login after save uses the resolved level
- **GIVEN** a user creates a private API-key toolset with login enabled and an API key
- **WHEN** the save completes
- **THEN** the automatic login is sent with `credentialsLevel: GLOBAL` for the id the save returned

#### Scenario: Public toolset keeps USER level
- **GIVEN** a toolset in the public bucket
- **WHEN** the user logs in from the editor
- **THEN** the login request carries `credentialsLevel: USER`

#### Scenario: OAuth login on a private toolset uses the resolved level
- **WHEN** the user logs in to a private OAuth toolset from the editor
- **THEN** the authorization popup flow and the status check that follows it use `GLOBAL` level

#### Scenario: Log Out clears the level that Log In wrote
- **GIVEN** a private toolset signed in at `GLOBAL` level
- **WHEN** the user logs out in the editor
- **THEN** the logout request carries `credentialsLevel: GLOBAL`

#### Scenario: Logged-in state follows the resolved level
- **GIVEN** a private toolset whose `globalAuthStatus` is `SIGNED_IN` and `userLevelAuthStatus` is `SIGNED_OUT`
- **WHEN** the editor opens it
- **THEN** the editor shows it as logged in and the post-save login is skipped

#### Scenario: A credential saved at USER level on a private toolset shows as logged out
- **GIVEN** a private toolset whose `userLevelAuthStatus` is `SIGNED_IN` and `globalAuthStatus` is `SIGNED_OUT`
- **WHEN** the editor opens it
- **THEN** the editor shows it as logged out, so a new login stores the credential at `GLOBAL` level and the Quick app status becomes logged in

#### Scenario: The level depends only on the bucket of the id
- **GIVEN** private toolset ids `toolsets/<bucket>/My%20toolset__1.0.0` and `toolsets/<bucket>/My toolset__1.0.0`, and an id that does not start with `toolsets/`
- **WHEN** the editor resolves the level for each
- **THEN** all three resolve to `GLOBAL`, so encoding and spaces in the name do not change the level, and only an id in the `public` bucket resolves to `USER`

#### Scenario: A GLOBAL login the user may not make is refused
- **GIVEN** a private toolset the user can edit but for which DIAL Core refuses a `GLOBAL` credential (the user lacks full access to the resource)
- **WHEN** the user clicks Log In in the editor
- **THEN** the editor shows the existing login-failure notification with the trace id, stays logged out, and does not retry at `USER` level

#### Scenario: Log Out after a first-time Log In uses the same level
- **GIVEN** an unsaved private API-key toolset
- **WHEN** the user clicks Log In (which saves the toolset) and then Log Out in the same editor session
- **THEN** the logout request carries the same `credentialsLevel` as the login request

#### Scenario: Saving a legacy toolset without a key leaves it logged out
- **GIVEN** a private API-key toolset with login enabled whose `userLevelAuthStatus` is `SIGNED_IN` and `globalAuthStatus` is `SIGNED_OUT`
- **WHEN** the user changes only its description and clicks Save without entering a key
- **THEN** the toolset is saved, no login request is sent, the existing `USER` credential is left as it is, and the toolset still shows as logged out in the editor and in the Quick app

#### Scenario: Saving with a key logs in at GLOBAL level
- **GIVEN** the same legacy toolset
- **WHEN** the user types the key and clicks Save
- **THEN** the toolset is saved and the automatic login is sent with `credentialsLevel: GLOBAL`

#### Scenario: Log In stays unavailable without a key
- **GIVEN** an existing API-key toolset with login enabled that is logged out and has no key typed
- **THEN** the Log In button is disabled until a key is entered, while Save stays enabled

#### Scenario: Switching an existing toolset to API-key login still needs the key
- **GIVEN** an existing toolset that was saved with no authentication or with OAuth
- **WHEN** the user switches it to API Key with login and leaves the key empty
- **THEN** Save is disabled until a key is typed, and the key field is marked required

#### Scenario: The key field is marked optional only where the save does not need it
- **GIVEN** an existing toolset that was saved as API Key with login
- **THEN** the API key field is not marked required, and for a toolset being created it is

#### Scenario: A new toolset still needs the key
- **GIVEN** a toolset being created with API-key authentication and login enabled
- **WHEN** the API key field is empty
- **THEN** Save is disabled and the editor shows the API-key-required error once the field has been touched

#### Scenario: The key header stays required
- **GIVEN** an existing API-key toolset with login enabled and an empty key header
- **THEN** Save is disabled whether or not a key is typed

#### Scenario: The tool list does not load without credentials
- **GIVEN** an existing API-key toolset that is logged out at the resolved level and has no key typed
- **THEN** the editor does not request the toolset's tool list, even though Save is enabled

#### Scenario: Save of a toolset the user may not sign in to at GLOBAL level
- **GIVEN** a private API-key toolset for which DIAL Core refuses a `GLOBAL` credential from this user
- **WHEN** the user saves it with a key
- **THEN** the toolset is saved, the automatic login fails with the existing login-failure notification, and the editor stays open

#### Scenario: Another user's global credential does not look like the user's own login on a public toolset
- **GIVEN** a public toolset whose `globalAuthStatus` is `SIGNED_IN` and `userLevelAuthStatus` is `SIGNED_OUT`
- **WHEN** an admin opens it in the editor
- **THEN** the editor shows it as logged out, as before

**i18n:** none, no user-visible string is added. **RTL / direction:** none, no layout change. **Responsive:** none, no layout change.
