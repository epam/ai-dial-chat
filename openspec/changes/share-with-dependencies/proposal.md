# Proposal

## Why

Sharing an application or a conversation grants the recipient access to the item itself and to a hand-picked subset of what it uses, so the recipient often gets an item that does not work: a Quick App opens but its toolset, skill or agent answers "Access denied", a shared conversation cannot be continued because its add-on is private, or because the agent it runs on has a skill that was not granted. The sharer is never told which items travel with the link and which do not, and the recipient gets a silent failure ([#9178](https://github.com/epam/ai-dial-chat/issues/9178)).

## Problem

- **Application.** `ShareInvitationService.getApplicationRelatedResourceUrls` (`apps/chat-api/src/share/invitation/share-invitation.service.ts`) shares only the `dial-prompt` skills in `application_properties.skills[]` and the uploaded icon. Toolsets, other skills and agents (applications) the application refers to are left out. DIAL Core adds the application's schema files itself, with the application's permissions.
- **Conversation.** `getConversationRelatedResourceUrls` shares only the attachment files in the conversation's own bucket. The toolsets and agents it runs on (`model`, `assistantModelId`, `selectedAddons`) and the skills its messages use are left out.
- **Silent.** A related resource in another user's bucket is dropped without a trace, because DIAL Core refuses an invitation that mixes owners. The popover shows one static note for Quick Apps only (`share.nestedItemsNote`) and nothing for conversations.
- **Already solved elsewhere.** Publishing already reads exactly these references (`ApplicationDependencyResolver`, `collectConversationDependencies` in `apps/chat-api/src/publish/dependencies/application-dependency.resolver.ts` and `apps/chat-api/src/conversations/utils/conversation-dependencies.util.ts`) and renders them (`libs/publish-panel/src/components/PublishDependenciesList/PublishDependenciesList.tsx`). Sharing uses none of it.
- **The accept side assumes one resource.** `acceptInvitation` picks the item as the first non-file resource of the invitation, and DIAL Core does not keep the order of the resources it is given. With dependencies in the invitation the recipient could be taken to the wrong item.

## Solution

One sharing model for applications and conversations: **the link grants the item and its dependencies that the sharer owns (the first level of an application; for a conversation also the first level of each of its own dependency applications), with the access level of the item, and the popover says what is included and what is not.** "Owns" means the bucket that owns the shared item, which for a normal share is the sharer's own bucket.

- The backend builds the set of related resources from the readers publish uses, keeps the dependencies in the bucket that owns the item, and answers `POST /api/v1/share` with two lists, `shared` and `notShared` (each item with a reason). The list the user sees is the list that was granted, because both come from one function.
- **Access.** Every dependency gets the item's permissions (`READ` for `Can view`; `READ` and `WRITE` for `Can edit`). This is the rule DIAL Core already applies to an application's files and chat already applies to its prompt and icon, so it is one rule to explain. Because `WRITE` includes deleting, the popover says so while `Can edit` is selected, and the list shows exactly which items it applies to.
- **The popover** gets a `dependenciesSlot`; the app fills it with "Included in the link" (the `Published` row layout of the publish panel) and "Not shared" (its `Warning` layout), one loading skeleton, and a "could not check" notice. No toggle: an application without its dependencies is a broken application, so v1 always shares them.
- **Broken dependency applications are errors that explain.** The backend checks that each own dependency application still exists and recognizes DIAL Core's refusal of an application with a file outside the sharer's bucket; in both cases the sharer gets an error that names the application, not a silent downgrade, because the broken state is useful to the sender. Dependencies of the conversation, at both levels, are `READ` only, since its link is view-only.
- **Accept lands on the item.** The link carries the item it was created for (`?item=`), the invitation page passes it to accept, and the old choice stays as a fallback for older links.
- **Documentation** gets the unified matrix (resource type × dependency type), the recipient's access, limits and what revoke does not do.

Visuals are built from existing kit and repo components because there is no mockup yet; they are a first pass to be reviewed and reworked.

## What Changes

- `apps/chat-api/src/share/`: a dependency collector (two readers: application, conversation, and a check that dependency applications exist) used by `createShareLink`, which for a conversation also reads each own dependency application one level further; `ShareLinkResponseDto` gains an additive `dependencies` object and the link gets `?item=`; dependencies receive the item's permissions; a `422` answer for a link DIAL Core refuses because of a dependency or of a file of the shared application; `acceptInvitation` takes an optional `itemId` hint; `userSub` is passed to `createShareLink` for the schema cache; the existing best-effort application read and the fail-closed conversation read keep their behavior.
- `libs/chat-hooks` (`useShareLink`, the accept hook): returns the mapped `dependencies` (cleared when a request fails) and a typed `dependencyError` without re-running the request when the host's icon lookup changes; the accept request carries the hint; `mapResourceDependencyDto` moves to its own light module so the `./sharing` entry point gains no runtime peer (a type-only one on `@epam/ai-dial-publish-panel`, already declared); `getResourceDisplayName` joins the `utils` entry and `getToolsetFallbackName` delegates to it.
- `libs/share`: `SharePopover` gains an optional `dependenciesSlot` in a height-capped container. No new dependency.
- `libs/publish-panel`: `PublishDependenciesList` gains the additive `density` (a new string enum `PublishDependenciesDensity`, `Default` or `Compact`) and `isListScrollable`; no export is renamed and the publish panels keep their layout.
- `apps/chat`: a `ShareDependenciesSection` component composes the two `PublishDependenciesList` layouts and the notice; both share containers fill the slot; `SharedInvitationPage` forwards `item`; new `share.*` keys; the Quick-App-only `nestedItemsNote` is no longer passed.
- `libs/chat-api-client` regenerated from the backend Swagger source (`npm run openapi`).
- `docs/`: the sharing document, linked from `docs/architecture.md`; READMEs of `libs/share` and `libs/chat-hooks`.

## Non-goals

- **A "share without dependencies" switch.** Rejected above; the backend can take an optional `includeDependencies` later without a contract break.
- **Dependencies below the level that is read.** An application share reads the first level only; a conversation share reads one more level, the dependencies of its own dependency applications, and lists applications found there without reading them (the popover and the docs say their dependencies are not included). DIAL Core's `list-dependencies` operation will give a transitive list for applications; sharing and publishing move to it behind the existing `DependencyResolver` seam once it is released (an open DIAL Core change, preview endpoint). No recursive walker is written here. DIAL Core itself adds the schema files of a dependency application when it creates the invitation.
- **Checking that non-application dependencies exist.** DIAL Core checks applications only; a missing toolset, skill or prompt is granted without error. A `missing` reason is a follow-up.
- **The recipient-side "unavailable" indication** for an item that was not shared or was unshared later. It follows the availability pattern of scheduled tasks (400, 403 and 404 mean unavailable; network errors do not) and needs UI that has no mockup; recorded as a follow-up.
- **Scheduled tasks.** A task lives in DIAL Scheduler under its creator; only the conversations its runs produce are resources, and they are shared as conversations already. This deviates from the expectation in #9178 that a task is shared with the conversation; it is recorded in the docs and should be said in the issue.
- **Sharing a toolset's credentials** (`shareCredentials`), cascading revoke, and any change to DIAL Core.
- Sharing of toolsets, skills, prompts and projects themselves: they have no first-level dependencies in this model and stay as they are.

## Known limitations (documented, not guarded)

- DIAL Core counts accepted users **per resource** (defaults: 10 for applications, toolsets and skills; unlimited for conversations and prompts; roles can override). A conversation shared with an application, toolset or skill is therefore limited by that dependency's limit, and an accept that hits it fails as a whole with the existing `shareInvitationAcceptedUsersLimitReached` error.
- DIAL Core counts accepted users per resource url across **all** of the sharer's links, so every conversation that uses the same application, toolset or skill shares one cap, and the existing limit message names the conversation even when a dependency reached it.
- Hidden-entity tags (`HIDDEN_ENTITY_TAGS`) are checked for the conversation's model only, so a hidden add-on or toolset would now be granted with the conversation.
- The invitation lasts as long as the shortest lifetime among its resource types, so a conversation link with a dependency can expire sooner than before; the expiry note shows the real value.
- The grant is a snapshot: a dependency added after the link was created is not shared; revoking a resource affects that resource for all recipients and does not cascade to its dependencies (DIAL Core keeps no parent link, and a dependency may serve other shared items).
- `Can edit` gives `WRITE` on every included dependency, so a recipient can change or delete a shared toolset, skill, prompt or agent. This is by design and is stated in the popover.
- Accepted dependencies appear in the recipient's "Shared with me" lists, as the attached prompt and icon already do. Toolset credentials are not shared; the recipient authorizes the toolset themselves.
- DIAL Core refuses an application whose schema names a file that is public or in another bucket: it answers `400` `All files in the application <url> should belong to a requester` (observed). With this change the sharer gets a typed error that names the application, for the shared application itself and for every dependency application (no file is named, because Core's text does not).

## Alternatives considered

| Option | Verdict |
|---|---|
| **A. Reuse the publish readers, answer with the lists in `createShareLink` (chosen)** | One function decides what is granted and what is shown; no extra round trip; the existing popover flow (link created on open) is unchanged. |
| B. A separate "list dependencies" call before the link | The list can drift from what is granted, and the popover would need a second loading phase. Rejected. |
| C. Wait for the DIAL Core dependency list | Applications only (conversations are not accepted), preview and unreleased, it hides what the caller cannot read, and gives no warnings. Adopted later behind the resolver seam, not a reason to wait. |
| D. A recursive walk of our own now | Replaces what Core is about to provide and is the largest piece of new code. Rejected. |
| E. A "include dependencies" switch | An application without them is broken; the files of an application cannot be excluded anyway (Core adds them). Rejected for v1. |
| F. `READ` for dependencies whatever the access level | Safer, but contradicts what Core does for an application's files and what chat does for its prompt and icon, and cannot be explained as one rule. Rejected; the consequence of `Can edit` is shown instead. |
| G. On a Core refusal, retry without the dependency applications and report them as not shared | Hides a broken item from the sender behind a soft notice and adds a retry path. Rejected in favor of an error that names the resource. |
| H. Pass the item with the accept request vs. infer it | Inferring cannot be done: the invitation has no order and a dependency can be an application too. A hint in the link, with the old choice as fallback, is the smallest change. |

## Capabilities

### New Capabilities

- `share-dependencies`: what a share link grants besides the item, the access it carries, the `shared` / `notShared` answer, the `?item=` hint, the refusal error, the popover sections and the documented matrix.

### Modified Capabilities

- `conversation-share`: the popover skeleton requirement (a dependencies slot), the endpoint requirement (additive response, `?item=`, `422`), the application and conversation related-resource requirements (the same access for dependencies, `notShared` instead of silent omission, partial degrade when only the schema fails), and the accept requirement (the item hint).
- `chat-hooks-sharing`: `useShareLink` returns the dependency lists and the typed dependency error.
- `share-service-decomposition`: related resources move from `ShareInvitationService` to the dependency collector.
- `catalog-view-hook-decomposition`: `useCatalogItems` no longer owns `quickAppDeploymentIds`, which only fed the removed `isQuickApp` prop of the share popover container.

## Impact

- **Backend:** `apps/chat-api/src/share/` (service, collector, DTOs, controller, module wiring), reads from `apps/chat-api/src/publish/dependencies/` and `apps/chat-api/src/conversations/utils/`. No new endpoint: `createShareLink` keeps its `operationId` and gains a `422` response; `acceptInvitation` gains an optional query parameter. No env variable, no feature flag, no cache (the schema cache of `ApplicationSchemasService` is reused as is).
- **Libs:** `libs/share` (one optional prop, README), `libs/chat-hooks` (hook, accept hook, one `utils` helper, README), `libs/publish-panel` (`density`, `isListScrollable`, README). No new lib dependency and no manifest change, so no change to the install matrix; `./sharing` of `libs/chat-hooks` now names `@epam/ai-dial-publish-panel` as a type-only peer in the README table (it was already declared optional).
- **App:** `apps/chat` share containers, a new section component, the invitation page, `en.json`.
- **Generated client:** `libs/chat-api-client` (`npm run openapi`, `npm run openapi:check`).
- **i18n:** new user-visible strings (section titles and descriptions, announcements, the notice, five error texts: not found and refused, each named and unnamed, and a refused file of the shared application); the keys are in the spec and the design.
- **Loading surfaces:** the dependency block of the share popover loads with the link (source: `POST /api/v1/share`); it is one skeleton, timed by the kit inside `PublishDependenciesList`, announced through that list's status region, and the empty state and the notice appear only after loading ends.
- **Libraries touched and the boundary:** `libs/share`, `libs/chat-hooks` and `libs/publish-panel` are touched. Host knowledge stays outside them: the lists arrive as a slot and resolved values, the request stays in `apps/chat/src/server-api`, and the lib only places what it is given.

## Acceptance criteria

Setup: DIAL Core with Quick Apps and toolsets available, no new environment variable and no feature flag; two users, an owner and a recipient in the same organization.

1. The owner shares a Quick App that uses an own toolset, an own skill, an own prompt and an own agent. The popover shows "Included in the link" with each of them by name and type. The recipient opens the link, lands on the app, and sends a message without an "Access denied" error.
2. The owner shares a conversation that runs on an own application, enables an own toolset and uses an own skill. The popover lists them under "Included in the link"; the recipient lands on the conversation and can send a new message.
3. The owner shares a Quick App that uses a skill that belongs to another user. The link is created, and the popover lists that skill under "Not shared" with the text "These items belong to other people, so you cannot share them. This application may not work fully for people who open the link."
2a. The owner shares a conversation whose model is a Quick App with its own skill and toolset. The popover lists the application and its skill and toolset; the recipient can continue the conversation without "Access denied to the skill".
3a. When the answer says an included application was not expanded (`hasUnexpandedApplications`: any application of an application share, an application found one level below a conversation's agent), the "Included in the link" description adds "This application uses applications whose own dependencies are not included."; an application that was read adds no note.
4. Resources in the public bucket are in neither list and are not sent to DIAL Core.
5. Sharing with "Can view" gives the item and every dependency `READ`. Sharing with "Can edit" gives the item and every dependency `READ` and `WRITE`; while "Can edit" is selected the description reads "People with the link can also view and edit these items, so this application works for them."
6. A recipient opening a link that holds an application, its toolset and its agent lands on the application (not on the toolset or the agent), and an older link without `?item=` still opens its item.
7. A conversation whose model is an own application that has been deleted cannot get a link: the popover shows "Can't create the link: {name}, which this conversation uses, no longer exists. Remove it from the conversation and try again." and no invitation is created.
7a. A Quick App uses an own agent application whose schema names a public file. The link is not created and the popover shows "DIAL Core can't share {name}, which this application uses. Check its files and settings, or remove it from the application."
7b. The shared application's own schema names a public file or one of another user. The link is not created and the popover shows "Can't create the link: a file this application uses is public or belongs to someone else, so it can't be shared. Replace it with your own file and try again."
8. If reading the application fails, the link is still created, "Included" and "Not shared" are not shown, and the popover shows "We couldn't check what this application depends on. Some items may not be shared." If only the application's schema cannot be fetched, its attached prompts and icon are still shared. A conversation whose read fails still fails link creation, as before.
9. Sharing an item with no dependencies looks and behaves as before: no section is shown and the request to DIAL Core is the one it was.
9a. On a phone-width screen the rows of the dependency lists scroll inside the popover under their headings, nothing overflows horizontally, and the link and Copy stay above them.
10. While the link is created the dependency block is one skeleton (after the kit's show delay) whose loading text is announced once, and nothing is announced for a link that arrives within the delay. The layout is correct in an RTL language.
11. `docs/` contains the matrix (resource type × dependency type), the access the recipient gets, the per-resource user limit, the shortest-lifetime rule, the snapshot rule, that revoke does not cascade and that `WRITE` includes deleting; `npm run validate:docs` and `npm run validate:specs` pass.

## Rollback and compatibility

Not breaking: the new response field and the `?item=` query are additive, the request is unchanged, an older frontend ignores both, and a link without `?item=` is accepted as before. Revert the change to return to the old related-resource sets; links already created stay valid in DIAL Core and keep the grants they were created with.

## Closest existing models

- Related-resource collection and the share call: `apps/chat-api/src/share/dependencies/share-dependency-collector.service.ts` and `apps/chat-api/src/share/invitation/share-invitation.service.ts` (`createShareLink`, `acceptInvitation`); before this change the same code was `getRelatedResourceUrls` in the service.
- What the item refers to: `apps/chat-api/src/publish/dependencies/publish-dependencies.service.ts`, `apps/chat-api/src/conversations/utils/conversation-dependencies.util.ts`.
- Typed error with a code: `apps/chat-api/src/conversations/dto/conversation-model-hidden-error.dto.ts`.
- Rendering: `libs/publish-panel/src/components/PublishDependenciesList/PublishDependenciesList.tsx` and the label builders in `apps/chat/src/utils/publish.ts`.
- Mapping: `mapResourceDependencyDto` from `@epam/ai-dial-chat-hooks/catalog` (module `resource-dependency-mapper.ts`).
- Hook shape: `libs/chat-hooks/src/useShareLink/useShareLink.ts`.

## Scope flags

- Touches three shared libs (`libs/share` by one optional prop, `libs/chat-hooks`, `libs/publish-panel` by two additive list props), no new lib-to-lib edge: the section component lives in the app, so `libs/share` does not depend on `publish-panel`, which would have made every share host install its `react-file-manager` peer.
- No new context, no feature flag, no new endpoint.
