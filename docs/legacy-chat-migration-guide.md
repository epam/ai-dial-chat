# Migrating from the Legacy DIAL Chat

This is the entry point for teams moving a deployment from the legacy DIAL Chat
(`epam/ai-dial-chat`, 0.x) to this application (1.0). It covers what changes for
an operator — configuration, authentication, feature flags, themes, embedding,
and existing user data — and links to the detailed guide for each area.

It does **not** cover moving data between DIAL Core instances. Both chats read
and write the same DIAL Core storage, so a migration in place keeps its data;
see [User data](#user-data) for what 1.0 does with it.

## What changed at a glance

| Area                 | Legacy chat                                                        | 1.0                                                                         |
| -------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| Runtime              | Next.js app with API routes                                        | React SPA (`apps/chat`) + NestJS BFF (`apps/chat-api`)                      |
| Configuration        | Read by both server and browser, `NEXT_PUBLIC_*` baked in at build | Read only by `chat-api`, served to the browser at runtime                   |
| Authentication       | NextAuth in the Next.js app                                        | Server-side OIDC with an encrypted session cookie, no tokens in the browser |
| Storage              | DIAL Core                                                          | DIAL Core — unchanged                                                       |
| Conversation folders | Supported                                                          | Not yet — the list is flat; folders are planned                             |
| Marketplace          | `marketplace`                                                      | Catalog (`catalog`)                                                         |
| Overlay package      | `@epam/ai-dial-overlay`                                            | `@epam/ai-dial-chat-overlay`                                                |
| Themes               | `THEMES_CONFIG_HOST`, legacy token set, dark by default            | `THEMES_CONFIG_URL`, redesigned token set, light by default                 |

One operational consequence is worth stating on its own: **the frontend no
longer reads environment variables.** Everything is served by `chat-api` through
its client-configuration endpoint, so changing configuration is a restart of the
API, never a rebuild of the frontend image.

## Migration checklist

1. Stand up `chat-api` with DIAL Core access and at least one auth provider.
   If the provider uses a private CA, configure its trust bundle before startup
   as described in [Private certificate authorities](#private-certificate-authorities).
2. Port environment variables — see [Environment variables](#environment-variables).
   For external PDF or Office previews, configure the trusted document origins
   as described in [External document previews](#external-document-previews).
3. Re-register the OIDC redirect URI and the post-logout redirect URI with every
   identity provider. Both moved in 1.0 — the callback path gained the `/v1` API
   version segment — see [Authentication](#authentication).
4. If the deployment uses toolset OAuth, add the public Chat callback URI to
   DIAL Core's redirect allowlist and restart Core — see
   [Authentication](#authentication).
5. Port UI feature flags — see [UI feature flags](#ui-feature-flags).
6. Port the themes configuration — see [Themes](#themes).
7. Port any embedded-overlay integration — see [Embedding](#embedding).
8. Point a non-production deployment at a copy of real storage and verify
   existing conversations — see [User data](#user-data).
9. Review the [capabilities not in 1.0 yet](#capabilities-not-in-10-yet) and
   decide what to do about the flows that depend on them.

## Environment variables

The full reference for the variables 1.0 accepts is
[`apps/chat-api/README.md`](../apps/chat-api/README.md#environment-variables),
alongside the annotated `apps/chat-api/.env.template`; the tables below only
describe what happens to a legacy deployment's variables. The source of truth is
`apps/chat-api/src/config/environment.config.ts`, validated at boot.

### Renamed or re-shaped

| Legacy                      | 1.0                                                        | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DIAL_API_HOST`             | `DIAL_CORE_URL`                                            | Internal URL, never exposed to browsers.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `NEXTAUTH_SECRET`           | `AUTH_SESSION_SECRET`                                      | Must be 64 hex characters (32 bytes) — generate a new one rather than reusing the old.                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `NEXTAUTH_URL`              | `AUTH_CALLBACK_BASE_URL`                                   | Public base URL of the **API**, used to build OIDC redirect URIs. The callback path changed too — see [Authentication](#authentication).                                                                                                                                                                                                                                                                                                                                                                                               |
| `APP_BASE_ORIGIN`           | `CORS_ORIGIN`                                              | Origin of the browser application; also used by the CSRF origin check. Defaults to `AUTH_CALLBACK_BASE_URL` when not set.                                                                                                                                                                                                                                                                                                                                                                                                              |
| `IS_IFRAME`                 | `OVERLAY_ENABLED`                                          | `ALLOWED_IFRAME_ORIGINS` keeps its name and now also gates incoming `postMessage`.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `ENABLED_FEATURES`          | `ENABLED_UI_FEATURES`                                      | Same replace semantics; several flag names changed — see below.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `THEMES_CONFIG_HOST`        | `THEMES_CONFIG_URL`                                        | Add `THEMES_SERVICE_TIMEOUT_MS` if 5 s is too tight.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `DEFAULT_MODEL`             | `DEFAULT_DEPLOYMENT`                                       | Deployment id shown to users with no persisted selection.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `HIDDEN_ENTITY_TAG`         | `HIDDEN_ENTITY_TAGS`                                       | Now plural, comma-separated.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `PUBLICATION_FILTERS`       | `PUBLICATION_FILTER_SOURCES`                               | Used only while `ORG_UNITS_ENABLED` is off; with org units on, DIAL Chat offers no access rules and unit rights decide access.                                                                                                                                                                                                                                                                                                                                                                                                         |
| `ANNOUNCEMENT_HTML_MESSAGE` | kept, or `ANNOUNCEMENT_TITLE` + `ANNOUNCEMENT_DESCRIPTION` | The legacy variable still works; the structured form is opt-in.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `AVAILABLE_LOCALES`         | `ADDITIONAL_CONTENT_LOCALES`                               | Content locales only: the translation targets offered for a toolset's or application's Name/Description. UI languages are no longer configured here, and the primary locale is always `en`. The legacy variable is still read, with a startup deprecation warning, while the new one is absent. 0.x took its primary locale from the first entry, so on a deployment whose first entry was not `en`, primary Name/Description values were stored under that locale; check that content before upgrading, because 1.0 reads `en` first. |
| `PROXY_LANGUAGE_HEADER`     | none — fixed `X-Lang` header                               | Legacy named the outbound language header (default `accept-language` since #8377); 1.0 always sends the UI language as `X-Lang` and has no variable for it. DIAL Core reads it through its own `PROXY_LANGUAGE_HEADER` setting, which deployments must point at `X-Lang`.                                                                                                                                                                                                                                                              |

### Carried over unchanged

`DIAL_API_KEY`, `DIAL_API_VERSION`, `DIAL_CORE_EXTERNAL_URL`,
`ALLOWED_IFRAME_ORIGINS`, `CUSTOM_VISUALIZERS`, `ADMIN_ROLE_NAMES`,
`DIAL_ROLES_FIELD`, `FOOTER_HTML_MESSAGE`, `ASR_MODEL`, and every per-provider
`AUTH_{PROVIDER}_*` variable (Auth0, Azure AD, GitLab, Google, Keycloak, PingID,
Cognito, Okta) keep their names and meaning.

Two additions apply to all providers in 1.0: `AUTH_POST_LOGOUT_REDIRECT_URI`
defaults to `AUTH_CALLBACK_BASE_URL` when not set explicitly, and each provider
can now override roles handling with `AUTH_{PROVIDER}_ADMIN_ROLE_NAMES` and
`AUTH_{PROVIDER}_DIAL_ROLES_FIELD`. Azure B2C is newly supported.

### Carried over with fields dropped

`APPLICATION_VISUALIZERS` keeps its name, its JSON-object shape keyed by
application id, and its grouped delivery: every attachment an entry claims goes
to one iframe together, rendered inline in the message with an expand control
that opens the same payload in the Attachment Canvas. `contentType` stays
optional, and the attachments an entry does not claim keep rendering as ordinary
tiles. An existing value can be copied over as-is — invalid entries are dropped
with a log rather than failing boot.

`borderless` and `withoutTitle` still work: `borderless` drops the inline
frame's border, background, and header divider, and `withoutTitle` hides the
header's title text while keeping the expand-to-canvas button.

Three field groups no longer do anything, and are accepted only so a copied
configuration still works:

- `passAuthInfo` / `passExplicitToken`, with the `accessToken` they fed. 1.0
  auth is server-side; the browser holds an encrypted session cookie and never
  an access token, and legacy's `ALLOW_TOKEN_IN_SESSION` is itself gone.
- `expanded` — it opened the collapsible attachments section, which 1.0 does
  not have, the same reason the paired `ATTACHMENT_TYPES_*` variables were
  dropped. It is logged as an unrecognized field and otherwise ignored.
- `logInHint` / `providerId`, which only mattered for the auth forwarding above.

`ALLOW_VISUALIZER_SEND_MESSAGES` is ported. When it is on, a custom or
application visualizer can post `${title}/SEND_MESSAGE` with payload
`{ message: string }`, the wire format `ChatVisualizerConnector.sendMessage`
already emits. The text is sent as a user message in the conversation the
visualizer belongs to. It is dropped while a response is streaming, in a
read-only conversation, when an overlay host enables `disabled-send`, and from
a canvas opened in another conversation. Nothing is posted back to the iframe.
The value is now parsed strictly: only `true`, `1` or `yes` turn it on, and any
other value leaves it off. Legacy turned it on for any non-empty value, so
`ALLOW_VISUALIZER_SEND_MESSAGES=false` used to enable it.

### Dropped with no replacement

| Legacy variables                                                                                                                                                                                                                                                                    | Why                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_DEFAULT_SYSTEM_PROMPT`, `NEXT_PUBLIC_DEFAULT_TEMPERATURE`, `NEXT_PUBLIC_RESOURCE_MAX_SEGMENT_BYTES`, `NEXT_PUBLIC_STAGE_CONTENT_LIMIT`, `APP_BASE_PATH`                                                                                        | The frontend reads no environment variables at all in 1.0.                                                                                               |
| `AUTH_FORCE_STRICT`, `AUTH_ADDITIONAL_PARAMS`, `AUTH_TEST_TOKEN`, `ALLOW_TOKEN_IN_SESSION`, `SHOW_TOKEN_SUB`, `ALLOW_OPEN_SIGNIN_PAGE_IN_IFRAME`                                                                                                                                    | Auth moved server-side; the browser never holds a token. Same-window login in an iframe is now a per-provider overlay option instead of a global switch. |
| `ALLOWED_IFRAME_SOURCES`, `ALLOWED_SCRIPT_SOURCES`                                                                                                                                                                                                                                  | CSP is managed by `helmet` in `chat-api`.                                                                                                                |
| `STORAGE_TYPE`                                                                                                                                                                                                                                                                      | DIAL Core is the only storage backend.                                                                                                                   |
| `THEME_DEFAULT_ID`                                                                                                                                                                                                                                                                  | The default is light, then the user's stored choice.                                                                                                     |
| `RECENT_MODELS_IDS`, `TOPICS`, `MAX_PROMPT_TOKENS_DEFAULT_PERCENT`, `MAX_PROMPT_TOKENS_DEFAULT_VALUE`, `ATTACHMENT_TYPES_EXPANDED`, `ATTACHMENT_TYPES_BORDERLESS`, `ATTACHMENT_TYPES_WITHOUT_TITLE`, `CODE_GENERATION_WARNING`, `CODE_EDITOR_PYTHON_VERSIONS`, `WIDGETS_SCHEMA_IDS` | The corresponding UI or behaviour has no successor yet. `FEATURED_MODEL_IDS` covers the catalog's featured list, which is not the same as recent models. |
| `REPORT_ISSUE_CODE`, `REQUEST_API_KEY_CODE`, `TMS_URL`, `ISSUE_URL`, `AZURE_FUNCTIONS_API_HOST`                                                                                                                                                                                     | The report-an-issue and request-API-key dialogs were not migrated.                                                                                       |
| `QUICK_APPS_HOST`, `QUICK_APPS_MODEL`, `QUICK_APPS_SCHEMA_ID`, `EXTERNAL_APPS_SCHEMA_ID`, `CODE_APPS_ROLES`                                                                                                                                                                         | Application authoring is configured differently; `DEV_QUICKAPPS_EDITOR_URL` is the only remaining QuickApps knob.                                        |

### Worth setting in 1.0

These have no legacy counterpart but change user-visible behaviour:
`AUTH_COOKIE_SECURE`, `ALLOWED_CONNECT_ORIGINS`, `OVERLAY_SANDBOX_ENABLED`, `RESPONSES_API_ENABLED`,
`SCHEDULED_TASKS_ENABLED` / `_ROLES`, `LIVE_CHAT_INTERACTION_ENABLED` / `_ROLES`,
`FILE_MANAGER_AVAILABLE_TABS`, `UTILITY_MODEL` with
`LLM_CONVERSATION_NAMING_ENABLED`, `ASR_ENABLED_ROLES`, `ANNOUNCEMENTS`,
`CHAT_VERSION`, and the `ARCHIVE_*` / `SKILL_*` transfer limits.

### External document previews

The legacy `development-old` chat did not set `connect-src` or `default-src` in
its application CSP, so that policy did not restrict external document fetches.
The new chat defaults to `connect-src 'self' blob:`. To preserve external PDF and
Office previews, set trusted document origins on `chat-api`:

```dotenv
ALLOWED_CONNECT_ORIGINS=https://documents.example.com
```

This is a new setting, not a renamed legacy variable. Adding a portal to
`ALLOWED_IFRAME_ORIGINS` does not authorize document fetches from that portal.
The connection allowlist applies in both CSP modes; switching to `report-only`
alone does not remove the enforced connection restriction. Restart `chat-api`
and reload the chat page or overlay iframe after changing it. Remote-server CORS
and authorization still apply. See the authoritative
[CSP configuration reference](../apps/chat-api/README.md#content-security-policy)
for origin syntax, redirect destinations, and reverse-proxy requirements.

## Authentication

The provider variables mostly survive, but the mechanism is different: the
browser never receives a token, and `chat-api` holds the OIDC session in an
encrypted `HttpOnly` cookie, refreshing the access token transparently.
Practical consequences for a migration:

- **Re-register the redirect URI with every identity provider — the path changed,
  not only the host.** 1.0 serves the OIDC callback from the API, under the
  versioned API prefix:

  ```text
  {AUTH_CALLBACK_BASE_URL}/api/v1/auth/callback/{providerId}
  ```

  `{providerId}` is the provider's id as returned by
  `GET /api/v1/auth/providers` — `keycloak`, `auth0`, `azure-ad`, `azure-b2c`,
  `gitlab`, `google`, `ping-id`, `cognito`, `okta` — so a Keycloak client that
  served the legacy chat changes like this:

  | Deployment | Valid redirect URI                                       |
  | ---------- | -------------------------------------------------------- |
  | Legacy     | `https://chat.example.com/api/auth/callback/keycloak`    |
  | 1.0        | `https://chat.example.com/api/v1/auth/callback/keycloak` |

  The extra `/v1` is easy to miss when `AUTH_CALLBACK_BASE_URL` happens to equal
  the legacy `NEXTAUTH_URL`, because then the host does not change at all. It is
  fixed by the `AUTH_CALLBACK_PATH` constant in
  `apps/chat-api/src/auth/utils/public-base-url.util.ts` and is not derived from
  `API_PREFIX`, so it cannot be configured back to the legacy path. A client left
  on the legacy URI is rejected by the IdP before the callback is reached —
  Keycloak answers the authorization request with `Invalid parameter:
redirect_uri`.

- **Register the post-logout redirect URI with the provider as well.** In 1.0
  this is `AUTH_POST_LOGOUT_REDIRECT_URI` when set, or `AUTH_CALLBACK_BASE_URL`
  otherwise, and federated logout sends the browser there through the IdP, so
  it must be in the client's post-logout allow-list (Keycloak: _Valid post
  logout redirect URIs_). Unlike the callback it points at the **application**
  origin, not the API — set `AUTH_POST_LOGOUT_REDIRECT_URI` explicitly when
  that differs from `AUTH_CALLBACK_BASE_URL`.
- **Allow Chat's toolset OAuth callback in DIAL Core.** When toolset OAuth is
  used and more than one client can start sign-in for the same toolset, add the
  1.0 callback URI to Core's `toolsets.security.allowedRedirectUris`, preserving
  the entries for other clients such as the Admin panel:

  ```text
  <CHAT_PUBLIC_ORIGIN>/auth/toolset-signin
  ```

  This uses the public origin from which users open Chat, not
  `AUTH_CALLBACK_BASE_URL` when the frontend and API are exposed separately.
  The setting is read at Core startup, so restart DIAL Core after changing it.
  See the
  [Chat API deployment setup](../apps/chat-api/README.md#dial-core-oauth-redirect-allowlist)
  for the Core configuration example.

- **A deployment reached on more than one URL lists the others explicitly.**
  next-auth derived its URL from `X-Forwarded-Host`/`Host` when
  `AUTH_TRUST_HOST` was set, and quietly replaced a `callbackUrl` from another
  origin with its own. 1.0 does neither: a `callbackUrl` on an unlisted origin
  is rejected with `400 Invalid callbackUrl`. List every other public URL of
  the same deployment — an Entra application proxy external URL, for
  example — in `AUTH_ADDITIONAL_CALLBACK_BASE_URLS` and register its redirect
  URI with the IdP; see
  [More than one public URL](../apps/chat-api/README.md#more-than-one-public-url).
- Existing sessions do not carry over. Users log in once after the switch.
- Provider configuration keeps the legacy shape: one set of discrete
  `AUTH_{PROVIDER}_*` variables per provider, registered when its `CLIENT_ID` is
  set. Per-provider tables with required fields, defaults, and issuer derivation
  are in `apps/chat-api/README.md` § "Auth provider environment variables".
- For a cross-site iframe deployment, set `AUTH_COOKIE_SECURE=true` so the
  session cookie is `SameSite=None; Secure`.

### Private certificate authorities

In 1.0, `chat-api` discovers every configured OIDC provider during startup. A
provider certificate issued by a private CA therefore causes startup to fail
unless that CA is already trusted by the Node.js process.

Provide the deployment's private CA bundle when migrating. Mount the PEM-encoded
bundle into the `chat-api` container and set `NODE_EXTRA_CA_CERTS` to its
in-container path before the process starts. The complete Docker Compose example
and certificate-chain guidance are in the Chat API README section
[Trusting a private certificate authority](../apps/chat-api/README.md#trusting-a-private-certificate-authority).
Do not use `NODE_TLS_REJECT_UNAUTHORIZED=0`, which disables certificate
verification for every HTTPS connection made by the process.

Design detail — cookie format, refresh, federated logout, `SessionGuard` — is in
[`docs/auth/`](./auth/).

## UI feature flags

`ENABLED_FEATURES` becomes `ENABLED_UI_FEATURES`, and the set of recognized
values changed: some flags were renamed (`marketplace` → `catalog`), some became
unconditional behaviour and are no longer accepted, and some have no successor
yet. Unrecognized entries are logged and dropped, so a legacy value does nothing
beyond producing a warning. The one exception is `custom-applications`, kept
accepted transitionally: it resolves to its replacement `schema-apps` and logs a
deprecation warning.

The authoritative tables — renamed, became unconditional, no successor, plus the
complete list of the 41 supported flags and which are on by default — are in the
[Chat Overlay Migration Guide § Migrate UI feature flags](chat-overlay-migration-guide.md#6-migrate-ui-feature-flags).
They apply to a plain deployment too, not only to embedded ones.

### Role-restricted creation

Legacy `ENABLED_FEATURES_ROLES` mapped UI flags to the roles allowed to see
them. It has no rename in 1.0, and neither it nor `ENABLED_UI_FEATURES_ROLES`
is read: `ENABLED_UI_FEATURES` is the same for every user. Do not copy a legacy
role map into a new variable as-is.

Where a legacy rule only meant "these roles may create such entities", it
moves to `CATALOG_CREATION_ROLES`, a creation-only policy that leaves browsing,
using and editing existing entities alone (see
[Catalog creation roles](../apps/chat-api/README.md#catalog-creation-roles)).
Translate each rule by what it restricted, for example:

```json
// Legacy ENABLED_FEATURES_ROLES (simplified)
{ "custom-applications": ["app-authors"] }
```

```json
// CATALOG_CREATION_ROLES
{
  "types": {
    "schema-app": ["app-authors"],
    "custom-app": ["app-authors"]
  },
  "schemas": {
    "https://example.test/schemas/runner-A": ["team-A"]
  }
}
```

- `custom-applications` → `types.schema-app`: runner-based applications.
- Add `types.custom-app` only when schema-less custom applications should be
  restricted as well.
- Restrict individual runners under `schemas`, keyed by their **exact** schema
  id; a display name does not match.
- `toolsets` → `types.toolset`, when only those roles should create toolsets.
  The meaning changes: legacy hid toolsets from users without a listed role,
  while 1.0 shows every user the toolsets available to them and lets them
  sign in to one. Only creation stays with the listed roles. To hide toolsets
  from everyone, leave `toolsets` out of `ENABLED_UI_FEATURES`; it cannot be
  hidden per role.
- Legacy flags for other UI surfaces (sharing, publishing, settings, …) have no
  mapping in this policy. They stay global through `ENABLED_UI_FEATURES` or an
  overlay host's `enabledFeatures`.

## Themes

The themes service and the `config.json` shape are unchanged, but the CSS
variable names the application reads were redesigned and the default palette is
now light. A legacy theme file loads without an error and applies almost
nothing — keys nothing reads are set silently, and every unset token falls back
to a light value.

[Theme Customization](theme-customization.md) has the configuration format, the
full token list, the legacy → new mapping, and the two capabilities with no
replacement (`additional_css` injection and the `custom-logo` flag).

## Embedding

Hosts embedding the chat replace `@epam/ai-dial-overlay` with
`@epam/ai-dial-chat-overlay`. The iframe + `postMessage` model is the same, but
the handshake, several method signatures, the message and conversation payload
shapes, and the feature-flag set all changed.

[Chat Overlay Migration Guide](chat-overlay-migration-guide.md) is the complete
path, and `apps/chat-overlay-sandbox` is a ready-made host page for verifying an
integration against a real deployment before touching your own.

## Custom Viewers

Applications configured with `viewer_url` or `dial:applicationTypeViewerUrl`
keep working without changes to their DIAL Core configuration. On the chat side:

- Move the viewer origin from `ALLOWED_IFRAME_SOURCES` (dropped) to
  `ALLOWED_IFRAME_ORIGINS`.
- The `playback` query parameter is no longer sent; 1.0 has no playback mode.
- The viewer title — and with it the `<title>/` message namespace — is the
  display name as configured, no longer localised. A viewer whose `appName`
  matched a translated title must switch to the configured one.
- From `CREATED_CONVERSATION_SUCCESS` and `UPDATED_CONVERSATION_SUCCESS` only
  `payload.conversation.id` is read; the chat reloads the conversation itself.
- The iframe sandbox no longer allows forms, popups, downloads or presentation.

[Custom Viewers](custom-viewers.md) has the full contract.

## User data

Both chats store conversations in the same DIAL Core buckets, so a deployment
migrated in place keeps its data. What differs is how 1.0 presents it:

- **Conversations are listed recursively from the bucket root**, so items the
  legacy chat created inside folders still appear — as a flat list. Nothing is
  lost: the resources keep their paths, and folder support is planned, so the
  hierarchy is simply not rendered yet.
- **Playback and replay conversations have no UI yet.** The resources are
  untouched and nothing rewrites them; both modes are planned.
- **Publications and shares** continue to work through DIAL Core; the filter
  sources are configured with `PUBLICATION_FILTER_SOURCES`, and the access-rules
  editor is offered only while `ORG_UNITS_ENABLED` is off.

Validate against a copy of real storage before switching production over. A
conversation written by the legacy chat carries fields 1.0 does not read, and
the safest way to learn what that means for your content is to look at it.

## Capabilities not in 1.0 yet

Beyond the feature flags listed in the overlay guide, these legacy capabilities
are absent from 1.0 today. Most are planned — plan around their current absence,
not around their permanent loss.

| Capability                            | Status                                                              |
| ------------------------------------- | ------------------------------------------------------------------- |
| Conversation folders                  | Planned — the conversation list is flat for now                     |
| Playback and replay                   | Planned                                                             |
| Compare mode                          | Planned                                                             |
| Report an issue / Request API key     | No successor planned                                                |
| Message custom buttons (overlay)      | No successor planned                                                |
| `additional_css` stylesheet injection | Replaced — restyle through theme tokens and the libs' styling props |

`additional_css` is the one with a deliberate replacement rather than a gap.
Deployment-wide colors belong in the theme configuration
([Theme Customization](theme-customization.md)); anything a token does not cover
is adjusted where the component is used, through each lib's
`styles={{ colors, typography }}` contract
([`openspec/lib-styling-guide.md`](../openspec/lib-styling-guide.md)). Both
survive an upgrade, which a stylesheet targeting generated class names does not.

Conversation import and export are available in 1.0 from the conversation panel,
though not through the overlay API.

## Related

- [Chat API](../apps/chat-api/README.md#environment-variables) — the full variable reference for 1.0
- [Chat Overlay Migration Guide](chat-overlay-migration-guide.md) — embedding and UI feature flags
- [Theme Customization](theme-customization.md) — theming and legacy theme migration
- [Custom Viewers](custom-viewers.md) — application viewers in 1.0
- [Architecture](architecture.md) — how 1.0 is put together
- [Auth subsystem](./auth/) — OIDC, session cookie, refresh, logout
