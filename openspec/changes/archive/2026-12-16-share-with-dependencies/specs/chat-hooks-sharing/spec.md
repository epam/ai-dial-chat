# Spec Delta

## MODIFIED Requirements

### Requirement: Share-link request lifecycle hook

`@epam/ai-dial-chat-hooks` SHALL export `useShareLink`
(`libs/chat-hooks/src/useShareLink/useShareLink.ts`, also re-exported from the
`@epam/ai-dial-chat-hooks/sharing` entry point), which owns a
loading/error/stale-response-guard/re-fetch state machine for creating a DIAL
share link. Its signature is `useShareLink(shareApi: Pick<ShareApi,
'createShareLink'>, itemId: string, origin: string = window.location.origin,
options?: UseShareLinkOptions)`: an already-configured generated-client
`ShareApi` instance, the resource's full DIAL Core resource path as its
identifier, the origin the returned link is re-anchored to (DIAL Core's `url`
is rebuilt as `origin` + its path/search/hash), and optional host inputs, of
which `resolveDependencyIconUrl` is the host's lookup of a displayable icon
URL for a dependency, passed through to the dependency mapping and omitted when
the host shows no icons. It takes no initial access list: the first request (on
mount and whenever `itemId` changes, which also clears `data`) uses
`[ShareLinkAccess.View]` (`ShareLinkAccess` from `@epam/ai-dial-share`). The hook SHALL NOT accept, forward, or reference a
resource-kind parameter — `CreateShareLinkDtoResourceKindEnum` and the
`ShareResourceKind` it mirrored no longer exist, because every resource's
identifier, prompts included, is already a self-sufficient full resource
path (see `prompts-api`, `prompt-share-link`). The hook SHALL NOT construct,
configure, or hold any base URL, auth header, or CSRF token itself — that
configuration is the caller's responsibility and is fully contained in the
client instance passed in.

The hook SHALL return `UseShareLinkResult` = `{ data: ShareLinkData |
undefined, isLoading: boolean, error: Error | null, dependencies:
ShareDependencies | undefined, dependencyError: ShareDependencyError |
undefined, setAccess: (access: ShareLinkAccess[]) => void }`; a non-`Error`
rejection is wrapped as `new Error('Failed to create share link')`.
`dependencies` is `{ shared, notShared, isComplete, hasUnexpandedApplications }`
with every entry mapped to the publish panel's dependency model by the existing
`mapResourceDependencyDto` (the `notShared` entries drop their `reason`, which
no current host shows) and `hasUnexpandedApplications` read from the response as
a boolean (`false` when the response omits it), and is `undefined` when the
response has no `dependencies`. `dependencyError` is
`{ code, resourceUrl? }` when the request failed with the `422` answer of
`share-dependencies` and `undefined` otherwise. `ShareLinkData` is unchanged.
A new `resolveDependencyIconUrl` function (a host's icon lookup changes identity when its lists refresh) SHALL change how `dependencies` is mapped and SHALL NOT start another request or create another link. Calling `setAccess` SHALL trigger a re-fetch, and `dependencies` SHALL keep its
previous value while the new request is in flight, until a new response
replaces it; it SHALL be cleared when `itemId` changes and when a request
fails, so that stale lists never sit beside an error, and a stale (superseded)
failure SHALL NOT clear it. Responses from a stale
(superseded) call SHALL be discarded and SHALL NOT overwrite
`data`/`error`/`dependencies` from a more recent call.

#### Scenario: Successful link creation populates data

- **WHEN** a consumer renders the hook with a configured client instance
  whose share-link operation resolves to a value
- **THEN** `isLoading` becomes `true` during the call and `false` after, and
  `data` holds the resolved `ShareLinkData` with `error` remaining `null`

#### Scenario: Dependencies are mapped to the panel model

- **GIVEN** the operation resolves with one shared toolset and one not shared skill
- **WHEN** the hook settles
- **THEN** `dependencies.shared` and `dependencies.notShared` hold the two entries in the publish panel's dependency model, with the icon URL given by `resolveDependencyIconUrl` when the host passed one

#### Scenario: A new icon lookup does not create another link

- **GIVEN** a resolved link
- **WHEN** the host passes a new `resolveDependencyIconUrl` function
- **THEN** the share-link operation is not called again and `dependencies` carries the new icon URLs

#### Scenario: The unexpanded-applications flag is mapped

- **WHEN** the operation resolves with `dependencies.hasUnexpandedApplications: true`
- **THEN** `dependencies.hasUnexpandedApplications` is `true`, and it is `false` for a response that omits the field

#### Scenario: A response without dependencies

- **WHEN** the operation resolves for a toolset and the response has no `dependencies`
- **THEN** `dependencies` is `undefined`

#### Scenario: A refused dependency is surfaced as a typed error

- **WHEN** the operation rejects with the `422` answer `{ code: 'shareDependencyNotFound', resourceUrl }`
- **THEN** `error` is set and `dependencyError` holds the code and `resourceUrl`

#### Scenario: Access change triggers re-fetch

- **WHEN** a consumer calls `setAccess` with a new `ShareLinkAccess[]` after
  the initial fetch has resolved
- **THEN** the hook calls the client instance's share-link operation again
  with the new access array and updates `data`/`isLoading` accordingly

#### Scenario: Access change keeps the lists until the new answer arrives

- **GIVEN** a resolved link with one shared dependency
- **WHEN** `setAccess` is called and the new request is in flight
- **THEN** `dependencies` still holds that dependency

#### Scenario: A failed request clears the lists

- **GIVEN** a resolved link with two shared dependencies
- **WHEN** `setAccess` is called and the new request rejects (a network error, or the `422` answer)
- **THEN** `error` is set, `dependencies` is `undefined`, `data` still holds the previous link, and a later successful request restores `dependencies`

#### Scenario: A stale failure does not clear the lists

- **GIVEN** a request that has been superseded by a newer successful one
- **WHEN** the superseded request rejects late
- **THEN** `error` stays `null` and `dependencies` keeps the newer answer

#### Scenario: A prompt resource is requested the same way as any other

- **WHEN** a consumer renders the hook with a prompt's full `prompts/{bucket}/{path}` id as the resource identifier
- **THEN** the hook calls the client instance's share-link operation with that id and no resource-kind argument, identically to how it is called for an application, toolset, conversation, or skill id

#### Scenario: Stale response is discarded

- **WHEN** `setAccess` is called again before a previous in-flight call has
  resolved
- **THEN** the earlier call's eventual resolution SHALL NOT overwrite `data`
  or `error` — only the result of the most recently initiated call is
  reflected

#### Scenario: Fetch failure surfaces an error

- **WHEN** the client instance's share-link operation rejects
- **THEN** `error` holds the rejection (wrapped in an `Error` when it is not one), `isLoading` becomes `false`,
  and `data` is left as it was before the failed call
