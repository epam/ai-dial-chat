## MODIFIED Requirements

### Requirement: Extensions section renders heading, description, and service table

The Extensions tab SHALL render a page heading "Extensions" (the `dial-h1-text` page-heading pattern used by the Usage tab) and a description "Access additional tools and capabilities through extensions." (the `dial-small-text` pattern), followed by a table listing the connected external services, built with ARIA table semantics (`role="table"`/`role="row"`/`role="columnheader"`/`role="cell"`). The table shell — the `role="table"` container, the header row, and the shared desktop grid template — SHALL render through the presentational `ExtensionsSection` component from `@epam/ai-dial-settings-panel` (the `ModelLimitsSection` pattern in `libs/usage-dashboard`), with the tab passing labels, the service row, the warning flag, and the trailing action as props: column headers in the section's caption-style class, the header row hidden below the `desktop:` breakpoint with rows stacking, and grid-template columns Name / Description / trailing action on `desktop:`.

The table SHALL have exactly three columns: **Name**, **Description**, and a visually empty trailing action column whose header carries an `sr-only` localized label (visually empty, still announced to screen readers). While the deployment has the service configured (the gate reports `Available` — configured and disconnected — or `Hidden` — connected), the table SHALL render exactly one row — the external Scheduler auth service. While the check is in flight (`Checking`) the tab SHALL pass `isLoading` to `ExtensionsSection`, which keeps the table and its header row and shows the row skeleton with the localized `extensions.loading` label ("Loading extensions") — no Spinner and no visible loading caption. No row SHALL render while the deployment reports the service unconfigured (`Unavailable`) or the check errored (`Error`). The row's visibility, warning flag, limited-access state and action kind SHALL come from `resolveExtensionServiceRow` (`@epam/ai-dial-chat-hooks/offline-credentials`). The section heading and description render in every state.

#### Scenario: Section renders heading, description, and column headers

- **WHEN** the Extensions tab renders
- **THEN** the page shows the "Extensions" heading, the description text, and a table whose header row exposes Name and Description column headers plus the visually empty action column header

#### Scenario: Configured service renders one row

- **WHEN** the gate reports `Available` (configured and disconnected) or `Hidden` (connected)
- **THEN** the table renders exactly one row for the external Scheduler auth service

#### Scenario: Unconfigured or errored check renders no rows

- **WHEN** the gate reports `Unavailable` (the deployment has no configured offline OAuth client) or `Error`
- **THEN** the table renders no service rows, while the section heading and description remain

#### Scenario: In-flight check shows the row skeleton inside the table

- **WHEN** the gate reports the check as in flight (`Checking`) for longer than the skeleton delay
- **THEN** the table and its column headers stay visible, the row group shows the row skeleton announced as "Loading extensions", and no Spinner is rendered, with the heading and description still present

### Requirement: Row action switches between Log in and Log out with the connection state

The row's action cell SHALL render a state-dependent action through `ExtensionServiceAction` (`@epam/ai-dial-settings-panel`), with its kind resolved by `resolveExtensionServiceRow`: **Log out** while the gate reports `connected: true` and `schedulerServiceConsent` is not `signed_out`, **Log in** while a login is possible (the gate's `connect` settings present and `schedulerServiceConsent` is not `signed_out`), the kit `Badge` (`@epam/ai-dial-ui-kit`, `BadgeVariant.Filled`, `BadgeColor.Red`) with the localized "Limited access" text while `schedulerServiceConsent` is `signed_out` — replacing the action button entirely, because neither logging in nor logging out can restore the missing administrator consent — and an empty cell when the row renders but Core sent no usable `connect` settings — while the check is in flight the table shows its row skeleton with no service row, and while the check errored no row renders. Consent is evaluated before the login state: `signed_out` wins regardless of `connected`. The Log out button SHALL carry the `IconLogout` glyph (icon-before, `aria-hidden`, the kit's stroke token; the button label is the accessible name). The Log in action SHALL be the existing offline-credentials login flow (`useOfflineCredentialsLogin`) driven with the gate's `connect` settings — the same flow the Scheduled Tasks page banner drives; the button SHALL be disabled (with an in-flight label) while a login is in flight. The Log in flow itself is unchanged — its outcome handling, announcements, and failure presentation stay as specified.

#### Scenario: Connected row shows the Log out button

- **WHEN** the gate reports `connected: true` and `schedulerServiceConsent` is `signed_in` or `unknown`
- **THEN** the row's action cell renders the Log out button with a localized accessible name and the logout icon (`aria-hidden`)

#### Scenario: Disconnected row shows the Log in button

- **WHEN** the gate reports `available: true` and `connected: false` and `schedulerServiceConsent` is `signed_in` or `unknown`
- **THEN** the row's action cell renders the Log in button, and activating it starts the OAuth popup login flow

#### Scenario: Revoked consent replaces the action with the red badge

- **WHEN** the gate reports `schedulerServiceConsent: 'signed_out'`
- **THEN** the row's action cell renders the red filled `Badge` with the localized "Limited access" text instead of any Log in or Log out button, whether `connected` is `true` or `false`

#### Scenario: Row without usable connect settings renders an empty action cell

- **WHEN** the row renders (the service is configured) but the check carried no usable `connect` object and `schedulerServiceConsent` is not `signed_out`
- **THEN** the row's action cell renders no button

#### Scenario: Log in button is disabled while the flow is in flight

- **WHEN** a login flow started from the row is in flight
- **THEN** the Log in button is disabled with its in-flight label, and repeated activations do not start a second flow
