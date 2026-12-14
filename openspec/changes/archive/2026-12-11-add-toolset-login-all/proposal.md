## Why

### Problem

One application can depend on any number of toolsets, and each can interrupt a completion with its own sign-in request. Today the dialog offers one login at a time: the user clicks, completes the provider in a popup, returns to the dialog and clicks again for the next toolset. This repeats even when every provider could complete silently from an existing browser session.

## What Changes

### Solution

Offer **Log in all** behind a default-off, role-aware deployment feature. One activation runs every displayed toolset target: API-key targets first, then OAuth targets, each group in display order. OAuth providers run one after another in a single authorization window that the callback page navigates itself. A failed step leaves its row for an individual retry and the run moves on. The run pauses only when its window is lost, and then offers a gesture-driven Continue.

### Non-goals

Discovery of future agent dependencies, batch sign-in for application external services, sharing credentials across toolsets, and a bulk DIAL Core endpoint are out of scope. External services stay individual: their logins add outcomes the user cannot finish inside the run (admin consent required, offline use unavailable, DIAL-native connection hints).

### Acceptance criteria

- An unconfigured deployment keeps the existing footer. An enabled user with two distinct pending toolset targets can start the run once.
- Two successful OAuth steps need one click in Chat and at most one open authorization window. Each target gets its own authorization, and each pending event gets its own report.
- With two OAuth targets whose providers complete silently from an existing identity-provider session, the run finishes with no user action after the Log in all click.
- Activating Log in all with an empty API-key field starts nothing and focuses that field.
- A mixed run recovers from a rejected key, a provider denial, a closed window and a partial report failure without repeating a completed step or logging out credentials the run has saved. Turning the feature off stops further automatic steps.

## Capabilities

### Modified Capabilities

- `toolset-signin-interrupt` gains an opt-in multi-toolset action, sequential execution, OAuth window reuse, and awaited per-event sibling reports for every login.

## Impact

The change extends `useSigninInterrupt` and the shared OAuth helpers (`popup.ts`, `handshake.ts`, `useOAuthCallbackCompletion`) in `libs/chat-hooks`, and the `ToolsetAuthCallback` page in `apps/chat`. The app container supplies resolved feature eligibility, localized strings and configured operations. The catalog library renders props. `ClientChannelContext` gains channel-bound reporting. The capability is registered next to `features.liveChatInteraction` in the chat-api config registry. `ToolsetRedirectState` gains an optional, non-secret `batch` field with run, window and step ids, so the redirect-state exception in `.claude/rules/libs.md` is updated in the same change.

The existing next-row action stays as the fallback for deployments without the flag. Opening a fresh popup after every awaited step would need a new click per step. A single reusable window costs extra callback coordination and is the only way to meet the one-click requirement. Setting the flag to false rolls back the UI through existing configuration. Library additions are optional for existing consumers.
