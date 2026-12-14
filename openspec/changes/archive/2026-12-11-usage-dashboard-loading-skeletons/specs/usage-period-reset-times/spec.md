## MODIFIED Requirements

### Requirement: Usage refreshes from DIAL Core when a reset boundary passes

The Usage page SHALL request fresh data by re-invoking `getUserUsage()` when the earliest future
reset boundary among the displayed aggregate cards elapses while the tab is mounted.

The system SHALL NOT locally zero a `used` value, restore a `total`, recompute a status, or
synthesize any post-reset state. Usage figures SHALL only ever be replaced by a resolved
`getUserUsage()` response.

Scheduling rules:

- The delay SHALL be computed as `earliestResetMs - Date.now()` plus a small settle margin, so Core
  has rolled the window over before the request is sent.
- The delay SHALL be clamped to `2 ** 31 - 1` ms. A delay exceeding `setTimeout`'s 32-bit ceiling
  overflows and fires immediately, which would cause a re-fetch storm; when clamped, the timer SHALL
  re-arm on wake instead of re-fetching.
- The timer SHALL be cleared on unmount and re-derived whenever `usage` changes.
- On `visibilitychange` to `visible`, the tab SHALL re-check whether the boundary has elapsed, since
  a suspended device may have fired the timer late or not at all.
- The re-fetch SHALL be silent: no section's loading skeleton SHALL be shown, and no announcement is
  made.
- If the re-fetch rejects, the existing `usageError` notification path applies and the previously
  rendered figures remain on screen.

#### Scenario: Boundary elapses and fresh data replaces the figures
- **WHEN** the day card's `resetsAt` elapses while the Usage page is open
- **THEN** `getUserUsage()` is called again and the rendered figures come from that new response

#### Scenario: Usage is never locally reset
- **WHEN** a boundary elapses but the re-fetch has not yet resolved
- **THEN** the previously fetched `used`/`total` values remain rendered unchanged; nothing is
  zeroed or restored locally

#### Scenario: A far-future boundary does not fire immediately
- **WHEN** the earliest boundary is more than `2 ** 31 - 1` ms away (a month boundary can be)
- **THEN** the timer is clamped, no immediate re-fetch occurs, and the timer re-arms on wake

#### Scenario: Waking after a missed boundary refreshes
- **WHEN** the tab becomes `visible` again and the earliest boundary has already passed
- **THEN** `getUserUsage()` is called

#### Scenario: Refresh failure preserves what is on screen
- **WHEN** the boundary-triggered re-fetch rejects
- **THEN** the existing error notification path fires and the last successful figures stay rendered

#### Scenario: No boundary means no timer
- **WHEN** no displayed card carries a future `resetsAt`
- **THEN** no timer is armed and no extra request is made
