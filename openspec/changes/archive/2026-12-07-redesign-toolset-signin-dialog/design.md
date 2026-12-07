## Context

`SigninInterruptDialog` (`libs/catalog`) renders rows that `useSigninInterrupt` (`libs/chat-hooks`) resolves; the app maps labels through `t()`. Row metadata comes from `DialToolsetDto.authSettings` or `GetExternalServiceResponseDto`.

## Decisions

### Row metadata

`SigninRowInfo` gains `iconUrl` and `oauthProviderName`. The provider name is derived from the host of `authorizationEndpoint`: a few identity providers whose brand the domain does not spell map to it (`microsoftonline.com`, `microsoftonline.us`, `microsoft.com` and `live.com` to Microsoft, `github.com` to GitHub, `auth0.com` to Auth0); any other host gives its capitalized registrable-domain label (`accounts.google.com` → `Google`, `login.example.co.uk` → `Example`, counting a generic second level such as `co`/`com` under a two-letter country code as part of the suffix), and a single-label host, a bare public suffix or an IP address is shown as is. Scopes already travel in `oauthSettings.scopes`.

### Resolved requests

`useSigninInterrupt` returns `resolvedRows`: one entry per resolved event (login succeeded or declined; a login that also resolves sibling events adds one per event) with a session key, name and outcome. The list clears when no event is pending, so it covers one dialog session. The dialog counts `resolvedRows.length` against `resolvedRows.length + rows.length` for its progress line.

### Layout modes

One pending row and nothing resolved: single mode (`PopupSize.Md`, footer actions). Otherwise: list mode (`PopupSize.Md`, per-row actions, footer `Skip the rest` / `Log in all`). The dialog keeps `hideClose` and `closeOnOutsideClick={false}`: it is still non-dismissible, and `Skip toolset` is the way out.

### Labels

Copy that depends on a name, a provider or counts is a function label with an English default, like the existing `queueProgress`. `title`, `description`, `cancel`, `logIn` and `logInTo` are removed; hosts that set them must move to the new keys.

## Risks

- Hosts that pass the removed labels fail type-checking until they migrate (pg-chat).
- Provider detection by host is a heuristic; a self-hosted identity provider shows its organization's domain label (`sso.example.com` → `Example`).
