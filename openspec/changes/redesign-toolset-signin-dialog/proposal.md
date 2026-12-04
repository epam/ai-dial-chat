## Why

### Problem

The sign-in interrupt dialog shows the same generic content for every authentication type (Issue #10190). A row is one line with a name, `Cancel` and `Log in`, so the user cannot tell whether `Log in` asks for a key or opens a provider window, why the agent needs the toolset, or what declining means. After the click there is no waiting state for OAuth, and a blocked pop-up is reported as a plain error line.

## What Changes

### Solution

Redesign `SigninInterruptDialog` around the authentication type of each pending request:

- **One request**: the heading names the resource (`Connect <name>` for an API key, `Sign in to <name>` for OAuth), a line says why, and a resource card shows the icon, name, version and an auth-type badge (`API key`, `OAuth · <provider>`). An API-key request shows a password field with a reveal toggle; an OAuth request lists what happens next, with the requested scopes when the resource declares them. A privacy note says credentials stay with the user. The footer has the primary action (`Save and continue` / `Sign in with <provider>` / `Sign in`) and a ghost `Skip toolset` that declines the request.
- **While an OAuth login runs** the body shows a waiting panel: "Finish signing in in the <provider> window".
- **A blocked pop-up** is shown as a warning section message with the retry action; other recoverable errors stay inline.
- **Several requests**: the heading reads `Connect <n> toolsets`, a progress line counts resolved requests, resolved requests stay listed as `Connected` / `Skipped`, and each pending request is a card with its own badge, field or sign-in action, error and `Skip this toolset`. The footer offers `Skip the rest` and, where available, `Log in all`.

`useSigninInterrupt` resolves the extra row metadata (icon, provider name derived from the authorization endpoint, scopes) and keeps the list of requests resolved since the dialog opened.

### Non-goals

Reopening or cancelling an OAuth window that is already open (closing it still returns the row to idle), a backend field for API-key help links (the dialog accepts one but nothing fills it yet), and human-readable scope descriptions (raw scope names are listed).

### Acceptance criteria

- API-key and OAuth requests show different, auth-specific content and primary actions.
- The sign-in action is the primary button; skipping is a ghost button.
- An OAuth login in progress shows the waiting panel; a blocked pop-up shows a warning with retry.
- With several requests, resolved ones stay listed with their outcome and the progress line counts them.
- Log in all, report retry, offline-use consent, DIAL-native hints and no-credential rows keep working.

## Capabilities

### Modified Capabilities

- `toolset-signin-interrupt`: the dialog layout and copy of the global sign-in dialog.
