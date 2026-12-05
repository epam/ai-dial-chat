## Context

`SigninInterruptDialog` (`libs/catalog`) renders rows that `useSigninInterrupt` (`libs/chat-hooks`) resolves; the app maps labels through `t()`. Row metadata comes from `DialToolsetDto.authSettings` or `GetExternalServiceResponseDto`.

## Decisions

### Row metadata

`SigninRowInfo` gains `iconUrl` and `oauthProviderName`. The provider name is derived from the host of `authorizationEndpoint`: known identity providers map to a brand name (Microsoft, Google, GitHub, Atlassian, Okta, Auth0, Salesforce, Slack), any other host is shown as is. Scopes already travel in `oauthSettings.scopes`.

### Resolved requests

`useSigninInterrupt` returns `resolvedRows`: one entry per announcement (login succeeded or declined) with the event id, name and outcome. The list clears when no event is pending, so it covers one dialog session. The dialog counts `resolvedRows.length` against `resolvedRows.length + rows.length` for its progress line.

### Layout modes

One pending row and nothing resolved: single mode (`PopupSize.Sm`, footer actions). Otherwise: list mode (`PopupSize.Md`, per-row actions, footer `Skip the rest` / `Log in all`). The dialog keeps `hideClose` and `closeOnOutsideClick={false}`: it is still non-dismissible, and `Skip toolset` is the way out.

### Labels

Copy that depends on a name, a provider or counts is a function label with an English default, like the existing `queueProgress`. `title`, `description`, `cancel`, `logIn` and `logInTo` are removed; hosts that set them must move to the new keys.

## Risks

- Hosts that pass the removed labels fail type-checking until they migrate (pg-chat).
- Provider detection by host is a heuristic; an unknown host shows the bare hostname.
