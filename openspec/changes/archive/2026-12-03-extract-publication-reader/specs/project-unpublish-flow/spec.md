## MODIFIED Requirements

### Requirement: chat-hooks decides who is offered Unpublish

The decision SHALL live in `libs/chat-hooks` — the resolver in `libs/chat-hooks/src/catalog/unpublishable-folders.ts`, the hook in `libs/chat-hooks/src/catalog/useUnpublishableFolders/useUnpublishableFolders.ts` — exported from the root and `./catalog` entry points, because it is pure logic over DIAL Core publish data that every DIAL-Core-backed host needs as-is. It is generic over the catalog entity type, so the catalog flow can adopt it later. It lives under `./catalog` rather than `./project` so the `./project` entry point gains no `@epam/ai-dial-publish-panel` peer.

- `resolveUnpublishableFolders(client, target, isAdmin)` returns `Promise<string[][]>` and rejects when a request fails.
- `useUnpublishableFolders(client, target, isAdmin)` returns `{ isResolved, folders, refresh }`.
- `client` is `Pick<PublishApiClient, 'getCatalogPublishHistory' | 'getCatalogUnpublishAccess'>` (`createPublishApiClient`), passed in already configured and referentially stable; `target` is `{ entityType, entityId, isOwner } | null`.
- The lib constructs no client and reads no app context, i18n, auth or feature flag.

Decision table:

| Target | Lookup | Folders |
| --- | --- | --- |
| Own entity (`isOwner`, id not public) | `getCatalogPublishHistory(entityType, entityId)` mapped with `mapPublishHistoryEntryDto` | each live entry's `folderPath`, de-duplicated by joined path, history order (newest first) |
| Public copy (`isPublicCatalogEntityId(id)`), administrator | none | `[getPublicCatalogEntityFolderPath(id)]` |
| Public copy, non-administrator | `getCatalogUnpublishAccess(entityType, entityId)` | `[getPublicCatalogEntityFolderPath(id)]` when `canUnpublish`, else `[]` |
| Anything else (not owned, not public) | none | `[]` |

"Live" is what the BFF already returns: an `APPROVED` removal cancels the folder, a `PENDING` one does not (`resolvePublicationsForSource` in `apps/chat-api/src/publish/publication.util.ts`).

Resolution states of `useUnpublishableFolders`:

| State | `isResolved` | `folders` |
| --- | --- | --- |
| No target (`null`) | `false` | `[]` |
| No lookup needed (rows 2 and 4) | `true` once the effect runs, with no request | as in the table |
| Lookup in flight | `false` | `[]` |
| Resolved | `true` | as in the table |
| First lookup failed | `true` | `[]` — no notification is raised |
| `refresh()` failed for the same entity | `true` | unchanged — the folders already reported stay, so Unpublish does not flip back to Publish while the copy is live |

The lookup runs when the entity type, id, `isOwner`, `isAdmin` or `client` changes, inside `useEffect` with a cancelled flag so a response for a previous entity cannot land on the next one. `refresh()` re-runs it without clearing the folders already reported. `refresh` is `useCallback`-memoised and the result `useMemo`-memoised.

The server-side history (`publish-history:{entityType}:{entityId}`, 60 s) and unpublish-access (`unpublish-access:{bucket}:{entityType}:{entityId}`, 60 s) caches already exist in the BFF: the history cache in `PublicationReaderService` (`apps/chat-api/src/publish/publication-reader.service.ts`) and the unpublish-access cache in `PublishService`. The client adds no cache. The BFF drops the history entry on a successful publish/unpublish, which is when the host calls `refresh()`.

The app adapter `useProjectUnpublish` (`apps/chat/src/hooks/projects/useProjectUnpublish.ts`) SHALL call `useUnpublishableFolders(publishApiClient, { entityType: Project, entityId: project.id, isOwner: false }, isAdmin)`, with `publishApiClient` exported from `apps/chat/src/server-api/publish.api.ts` and `isAdmin` from `useUser().user?.isAdmin` (`apps/chat/src/context/auth/UserContext.tsx`). It exposes the result as `isPublishStateResolved`, `publishedFolders` and `refreshPublishState`, and owns only the confirmation dialog state, the unpublish request and its notifications. `isOwner` is always `false` here, whatever `project.canManage` says: a personal project can be published any number of times, to different folders or under different versions, so it never offers Unpublish and keeps offering Publish; Unpublish belongs to the published copy (a public id), for an administrator or the user the BFF confirms published it. No context is introduced; the state is page-local. Its `requestUnpublish` and confirm/close handlers are `useCallback`-memoised and its result `useMemo`-memoised.

#### Scenario: Owner of a published entity (generic hook)

- **GIVEN** `isOwner: true` and history resolves to one entry in `Organization/Data`
- **THEN** `folders` is `[['Organization', 'Data']]` and `isResolved` is `true`

#### Scenario: Owner of an unpublished project

- **GIVEN** `isOwner: true` and history resolves to `[]`
- **THEN** `folders` is `[]`

#### Scenario: Administrator on a public copy

- **GIVEN** `isAdmin: true` and the id is `projects/public/Data/Sales`
- **THEN** `folders` is `[['Data']]` without any request

#### Scenario: Publisher on a public copy

- **GIVEN** `isAdmin: false` and `getCatalogUnpublishAccess` answers `canUnpublish: true`
- **THEN** `folders` holds the copy's folder

#### Scenario: Other user on a public copy

- **GIVEN** `isAdmin: false` and `canUnpublish: false`
- **THEN** `folders` is `[]`

#### Scenario: Entity the caller does not own

- **GIVEN** an entity the caller does not own (`isOwner: false`, not public)
- **THEN** no request is issued and `folders` is `[]`

#### Scenario: Failed lookup settles silently

- **GIVEN** the history request rejects
- **THEN** `isResolved` is `true`, `folders` is `[]`, and no notification is shown

#### Scenario: A failed refresh keeps the folders

- **GIVEN** the folders resolved to `[['Organization', 'Data']]`
- **WHEN** `refresh()` runs and the lookup rejects
- **THEN** `isResolved` stays `true` and `folders` is still `[['Organization', 'Data']]`

#### Scenario: Switching entities discards the previous response

- **WHEN** the entity id changes while the previous lookup is in flight
- **THEN** the previous response is ignored and the new entity's lookup decides `folders`

