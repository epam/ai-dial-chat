# Sharing: what a share link grants

This document states what `POST /api/v1/share` grants today, what the sharer is told, what the recipient gets, and which limits come from DIAL Core. It covers applications (including Quick Apps) and conversations; every other kind of item is shared as itself.

## What a link grants

A share link is one DIAL Core invitation. `ShareInvitationService.createShareLink` (`apps/chat-api/src/share/invitation/share-invitation.service.ts`) puts the shared item first in the request and adds the resources that belong to it, each with `READ` (see [What the recipient gets](#what-the-recipient-gets)):

- **An application** (`applications/...`): the resources DIAL Core's own dependency listing names under its `application_properties` (applications, toolsets, skills, prompts, files and folders, whichever marker names them: `dial:resource` or its deprecated synonym `dial:file`, such as the knowledge-base files and folders of a Quick App 2.0, `contexts[].url`), the prompts attached as `dial-prompt` skills, and its uploaded icon.
- **A conversation** (`conversations/...`): the applications and toolsets it runs on (its model, assistant model and enabled add-ons), the skills its messages use, and its attachment files. Each of those applications that is in the sharer's own bucket (an agent, which may be a Quick App) is read once more, and what it refers to is granted too: its skills, toolsets, prompts, files and folders, and its uploaded icon. Without them the recipient could open the conversation but not continue it (`Access denied to the skill …`).
- **Anything else** (toolset, skill, prompt, project, model): no dependencies in this model. The backend reads neither an application nor a conversation, and the answer has no `dependencies` field.

Dependencies are read **one level** when an application is shared, and **two levels** when a conversation is shared (the conversation's dependencies, and what its own dependency applications refer to). An application found at the last level read is listed and granted but not read, and the popover says its own dependencies are not included. DIAL Core does add the schema files of every application in the request, including a dependency application (see [What DIAL Core checks](#what-dial-core-checks)).

The same rule applies to both: a dependency in the bucket that owns the shared item (for a normal share, the sharer's own bucket) is granted, one in another user's private bucket is reported as **not shared**, and one in the public bucket is in neither list because everyone can already read it.

## Matrix

What the backend does with a dependency, by what is shared (rows) and what it refers to (columns). "Own" means the bucket that owns the shared item, which for a normal share is the sharer's bucket; "foreign" means another user's private bucket.

| Shared item                         | Application (agent)                                                                                                        | Toolset                                  | Skill                                               | Prompt                             | File or folder                                                                                                                                                                                                                       |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | --------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Application, Quick App**          | Own: included. Foreign: not shared. Public: neither list. A missing one: error (422)                                       | Own: included; foreign: not shared       | Own: included; foreign: not shared                  | Own: included; foreign: not shared | Named by the schema (`dial:resource`, or `dial:file` for the Quick App 2.0 `contexts`): own is listed as included and added by DIAL Core, not sent by chat-api; foreign or public makes DIAL Core refuse the application (see below) |
| **Conversation**                    | Model, assistant model or add-on: own included, foreign not shared, a missing own one: left out as unavailable             | Add-on: own included, foreign not shared | Used by a message: own included, foreign not shared | Not collected                      | Attachment: own is sent and listed as included, foreign is not shared, public is in neither list                                                                                                                                     |
| **Conversation, through its agent** | An own agent's own application: included and not read further; foreign: not shared; a missing one: left out as unavailable | Own: included; foreign: not shared       | Own: included; foreign: not shared                  | Own: included; foreign: not shared | `dial:resource` or `dial:file` file of the agent: own is listed and added by DIAL Core; foreign or public makes DIAL Core refuse the agent                                                                                           |

Notes on the matrix:

- **Public** resources are never listed and never sent. DIAL Core rejects a request that names a `public/` url.
- **Files an application names**, through `dial:resource` or `dial:file`, are listed in "Included in the link" but are not sent: DIAL Core adds them itself with the application's permissions, and sending one as well makes DIAL Core see a duplicate. For the same reason the application's uploaded icon is not sent when it is also one of those files. The icon is granted but is never listed, because it is not a dependency.
- **What DIAL Core leaves out of its listing is not reported.** The listing has no node for a resource the sharer may not read (for example a file in another user's bucket), for one that does not exist, or for one behind a schema or a stored body Core could not use, so such a resource is in neither list. A folder is still listed, because Core names a folder without checking that it exists or that the sharer may read it. A short name that Core resolves to a `platform` resource is not listed either: it is not the sharer's to grant.
- A schema file that is public or in another bucket makes DIAL Core refuse the application (see [What DIAL Core checks](#what-dial-core-checks)). For an application share the link is then not created, and the sharer gets a `422` error (`shareApplicationFileRejected` for the shared application itself, `shareDependencyRejected` for a dependency application). For a conversation share the broken dependency application is left out of the link and reported (see [A broken application of a conversation](#a-broken-application-of-a-conversation)).
- **An agent of a conversation is read one level, and only in the bucket that owns the conversation.** An agent in another bucket or in the public bucket is not read. If the read of an own agent fails, the agent stays in the link, the answer has `isComplete: false`, and the popover shows the "couldn't check" notice. The agent's icon is granted `READ` and is not listed. Everything added through an agent is `READ`, like every dependency.
- **A url with a dot segment is never a dependency.** A stored reference such as `applications/<bucket>/../../x` or `%2e%2e` is not listed, not read with the sharer's token and not sent, like the prompts that already dropped `..`. The two readers (`ApplicationShareDependenciesReader`, `ConversationShareDependenciesReader`) are the one place where the rule is enforced, because untrusted stored references enter there; the collector, the existence check and the plan builder trust them and do not check again, so a new source of urls must filter them. The shared item's own id is validated by the request DTO (`IsDialResourceId` rejects a `.` or `..` segment).
- A dependency named several times, in different percent-encodings or in both the listing and the `dial-prompt` skills, is granted once. DIAL Core refuses a request that names one resource twice. Every url of the request is written the way DIAL Core writes its own (a space is `%20`, but `$ & + , ; = : @` stay raw, as in `Q&A.pdf`), because Core compares the request urls with its own as plain strings when it decides whether a schema file is already in the request.
- An item with no dependencies answers `dependencies` with empty lists and `isComplete: true`, and the popover shows nothing new.

## What the recipient gets

- **Dependencies are always `READ`**, for an application link and for a conversation link alike: the dependency applications, toolsets, skills, prompts, what is added through a conversation's agents, and the uploaded icon. Only the item itself follows the request (`READ` for "Can view", `READ` and `WRITE` for "Can edit"), and so do a conversation's attachment files. A conversation link is view-only in the product, and a direct API call that names `edit` for a conversation gives the conversation and its attachment files the permissions the request names, and everything else `READ` only. The popover's "Included in the link" description is the same under both access levels.
- **The schema files are the one exception, and it is DIAL Core's rule.** Core adds the schema files of every application in the request itself, with that application's permissions, so under "Can edit" those files get `WRITE`. chat-api does not send them and cannot change that.
- **Why no dependency gets `WRITE`:** `WRITE` includes deleting the resource in DIAL Core, and a revoke does not cascade to the dependencies. A recipient with "Can edit" on an application could otherwise delete a toolset, skill, prompt, icon or sub-agent that the sharer's other applications use. A recipient can never re-share `WRITE`.
- **Landing:** an application link names its item (`?item=<item id>`, percent-encoded once from the decoded id) and the invitation page sends it to `GET /api/v1/share/invitations/{invitationId}` as the optional `itemId` query. When it names a resource of the invitation, the recipient lands on that item. Otherwise (an older link, a hint that matches nothing, or a hand-edited or malformed one, which is ignored and never fails the accept) the item is the first resource of the highest-priority kind: conversation, project, application, skill, toolset, prompt, file. DIAL Core keeps no order for an invitation's resources, so the hint is what makes an application link land on the application and not on its dependency application. Only application links carry it: a conversation link already wins by priority (and its title stays out of the url), and a toolset, skill, prompt or project invitation holds one resource, so those links are bare. The hint is also left out when the finished link would be longer than a login `callbackUrl` may be (`MAX_CALLBACK_URL_LENGTH`, 2048, exported from `apps/chat-api/src/auth/dto/login-query.dto.ts`), because a signed-out recipient is sent to login with the link as its callback and login answers `400` for a longer one; a long non-ASCII name triples in length when encoded. On the accept side a hint longer than that limit is ignored like a malformed one, never rejected.
- **"Shared with me":** every accepted resource appears in the recipient's own lists, as the attached prompts and the icon already did. A dependency shows up there as a separate shared item.
- **Toolset credentials are not shared.** The recipient authorizes the toolset with their own credentials.

## What the sharer sees

`POST /api/v1/share` keeps its path, request and `createShareLink` operation id. Its `201` answer adds an optional `dependencies`:

```json
{
  "url": "https://chat.example.com/catalog/shared/invitation-1?item=applications%2Fbucket-1%2FHelper__1.0.0",
  "expiresInDays": 3,
  "expiresInHours": 72,
  "access": ["view"],
  "dependencies": {
    "isComplete": true,
    "hasUnexpandedApplications": false,
    "shared": [
      {
        "id": "toolsets/bucket-1/Search__1.0.0",
        "name": "Search",
        "version": "1.0.0",
        "type": "toolset",
        "location": ""
      }
    ],
    "notShared": [
      {
        "dependency": {
          "id": "skills/bucket-2/Docs",
          "name": "Docs",
          "type": "skill",
          "location": ""
        },
        "reason": "notOwned"
      }
    ]
  }
}
```

`shared` and the DIAL Core request come from one function (`buildShareDependencyPlan`, `apps/chat-api/src/share/dependencies/share-dependency-plan.util.ts`), so the list can never name a resource that was not granted. The one exception is the files DIAL Core adds from the schema of an application that chat-api did not read (a nested application): they are granted and not listed.

`hasUnexpandedApplications` is `true` when `shared` holds an application whose own dependencies were not read: any application of an application share, or an application found one level below a conversation's agent. The popover adds its note from this field. A client that does not know it, or an older backend that omits it, reads it as `false`.

`isComplete` is `false` when an application's dependencies could not be fully read (an application left out as `unavailable` does not count):

- If the application cannot be read, the link is created with the application alone and both lists are empty.
- If only DIAL Core's dependency listing fails (a status other than `200`, no answer, or a body that is not a graph), the prompts attached as `dial-prompt` skills and the icon, which come from the application body, are still granted. An application without `application_properties` is not listed at all and stays complete.
- In both cases the failure is logged as a warning without a token, and the popover shows "We couldn't check what this application depends on. Some items may not be shared." above the lists, which still show what the answer reports as granted and skipped.

Reading a conversation stays **fail-closed**: a failed or empty read fails link creation through the usual DIAL Core error mapping and DIAL Core is not asked to share. The hidden-model check runs first (`403` with `code: conversationModelHidden`).

The popover (`SharePopover`'s `dependenciesSlot`, filled by `SharePopoverContainer` for ids starting with `applications/` and by `ShareConversationPopoverContainer` for conversations) shows "Included in the link" and "Not shared" under the expiry note, one loading skeleton until the first answer arrives, and keeps the lists on screen while a new access level loads. Both lists use the compact density of `PublishDependenciesList`, which does not scroll by itself. The slot container (`max-h-[40vh]`, children `shrink-0`) is the only scroller, so headings and rows scroll together and nothing overlaps; it never overflows sideways. While its content is taller than the cap it is a keyboard-focusable `region` named "What the link includes" (`share.dependenciesRegionLabel`), so arrow keys scroll it and the popover's Tab trap includes it; while the content fits it is not a tab stop.

## What DIAL Core checks

DIAL Core's share call expands **every application in the request** (`ShareService.initializeShare`, `addCustomApplicationRelatedFiles`). It reads the application, lists its schema files and adds them with that application's permissions. The consequences, which chat-api turns into the errors below:

- A schema file that does not exist, or an application that does not exist, is a `RuntimeException` in DIAL Core's controller and is answered `500`, not `404`. chat-api maps a `500` to a generic `502`.
- A schema file that is public or in another bucket is answered `400` with `All files in the application <application url> should belong to a requester`. The url is the application's, not the file's.
- DIAL Core refuses a request whose resources have different owners, a `public/` url, and a resource named twice (`Duplicated resource`).
- The order of the resources of an invitation is not kept.

For an **application** share, chat-api reports a broken application as an error that names it, and never retries without it. A conversation share leaves it out instead (see [below](#a-broken-application-of-a-conversation)):

| Code                           | When                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Body                                           |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `shareDependencyNotFound`      | Before DIAL Core is asked, one `getCustomApplication` read per dependency application in the bucket that owns the item, under the sharer's token, answers `404`. Any other failure of that read is a warning and does not block; DIAL Core's answer decides. No application is read twice: a conversation's own dependency applications are read once when the plan is built and the check reads only the second-level ones and those whose read failed. For a conversation a `404` does not fail the share: the application is left out (see below). | `422`, `resourceUrl` of the application        |
| `shareDependencyRejected`      | DIAL Core answers `400` with the text above and its url, compared percent-decoded, is a dependency application of the request.                                                                                                                                                                                                                                                                                                                                                                                                                        | `422`, `resourceUrl` of the application        |
| `shareApplicationFileRejected` | DIAL Core answers `400` with the text above and its url is the shared application itself: a file its schema names is public or belongs to someone else. No file is named.                                                                                                                                                                                                                                                                                                                                                                             | `422`, `resourceUrl` of the shared application |

The `422` body is built by chat-api and DIAL Core's message is never forwarded. Every other refusal keeps the existing mapping: the same text for an application that is neither the shared one nor a dependency, `Duplicated resource`, resources of different owners, `500`, and any other status. A missing schema file of a dependency application is also a generic error, because the existence check does not read schemas.

### A broken application of a conversation

A conversation that was readable before this feature must still get its link when one agent it ran on was deleted or can no longer be shared, so a conversation share never answers `shareDependencyNotFound` or `shareDependencyRejected`. The dependency application is **left out** and listed in `notShared` with the reason `unavailable` (the other reason is `notOwned`):

- **Missing agent.** A dependency application of the conversation whose read answers `404`, or a sub-agent found through an agent that the existence check finds missing, is left out. A missing own application is no longer an error. A sub-agent that no longer existed when DIAL Core listed the agent's dependencies is not in the listing, so it is in neither list; one deleted after the listing is `unavailable`.
- **One listing per agent.** Each own dependency application is listed with its own request, so an agent whose listing fails stays in the link with `isComplete: false` and the other agents are unaffected.
- **Refused by DIAL Core.** When DIAL Core answers `400` with the text above and its url is a dependency application of the plan, the request is sent again without that application, and again for each further application DIAL Core names. Each retry removes one application that was in the previous request, so there are at most as many retries as dependency applications and the loop always ends. A `400` that names no known dependency application, and any other status, keep the existing mapping.
- **What leaves with the application.** The dependencies and the uploaded icon that only that application contributed are left out with it and are not listed. What the conversation or another remaining agent also uses stays.
- **Not incomplete.** A left-out application is reported, not unknown, so `isComplete` stays `true`. Each one is logged as a warning with its resource url only, without a token or DIAL Core's text.
- **Still errors.** A failure that names no dependency application (`500`, `502`, a missing schema file) is never downgraded to a link without dependencies.

Nothing changes for an application share when a dependency application is deleted between the listing and the share: the existence check still answers `422` `shareDependencyNotFound`. One already gone when DIAL Core listed the application is simply not in the listing, so the link is created without it. A refused dependency application still answers the `422` above. The popover's "Not shared" description therefore covers both causes: the items belong to other people, or are no longer available.

## Limits and lifetime

These come from DIAL Core and are not exposed to chat-api, so the sharer cannot be warned in advance:

- **Accepted users are counted per resource, across all of the sharer's links.** The defaults are 10 for applications, toolsets and skills, and unlimited for conversations and prompts. Every conversation that uses the same application, toolset or skill therefore shares one cap. A conversation link that reaches through an agent grants more resources, and each of them has its own cap, so the link can fail to accept because of a toolset or skill the sharer never named.
- **An accept is atomic.** One resource over its limit fails the whole accept with `shareInvitationAcceptedUsersLimitReached`. The message names the conversation, even when a dependency reached the limit.
- **The invitation lasts as long as the shortest lifetime among its resource types.** A conversation link with a dependency can expire sooner than a plain conversation link. The expiry note in the popover is read from the created invitation, so it shows the real value.

### Sharing a conversation without its dependencies

Because of the cap above, a conversation link that also grants its agent, toolsets and skills stops working for everyone, including the first ten, once one of those items has ten accepted users from any of the sharer's links. `POST /api/v1/share` therefore takes an optional boolean `includeDependencies` (default `true`, ignored for every item except a conversation). With `false`:

- The conversation read still runs, so the hidden-model check and the read failure rules are the same. No dependency application is read and no existence check runs.
- The request holds the conversation and its attachment files only, with the permissions of the request. Own-bucket files are listed in `shared`, files of other buckets are reported in `notShared` with `notOwned`, as when the option is on.
- No application, toolset or skill is sent or listed. The answer still carries `dependencies`, with `isComplete: true` and `hasUnexpandedApplications: false`.

The decision lives in `ShareDependencyCollector.collect` (its `options` argument), not in the controller. The conversation popover shows a checkbox, checked by default, above the lists once the first answer has listed an application, toolset or skill, and it stays for the life of the popover. Toggling it asks for a new link with the access last asked for; while that request runs the lists give way to the same loading skeleton as the first load (a fast answer draws none), so the agents just switched off do not stay on screen. The checkbox stays mounted and enabled meanwhile, and an access change in the application popover still keeps its lists. The recipient of a link without them can open the conversation, but a conversation that ran on an agent they cannot use may not continue to work for them.

## Snapshot and revoke

- **The grant is a snapshot taken when the link is created.** A dependency added to the application or conversation afterwards is not shared; create a new link.
- **Revoking does not cascade.** `POST /api/v1/share/revoke` revokes the shares of the resource it names for every recipient. DIAL Core keeps no parent link between an item and its dependencies, and a dependency may serve other shared items, so the dependencies stay shared.

## Scheduled tasks

A scheduled task is a record in DIAL Scheduler that belongs to its creator, and it is not a resource that can be shared. Only the conversations its runs produce are resources, and they are shared like any other conversation, with the rules above. This differs from the expectation in issue #9178 that a task is shared together with its conversation; it is recorded here and should be said in the issue.

## What is not covered

- **Dependencies below the level that is read.** For an application share, what an included application refers to; for a conversation share, what an application found below its agent refers to. chat-api does not grant them, and DIAL Core adds only that application's schema files.
- **Existence of non-application dependencies.** DIAL Core checks applications only, and chat-api's existence check covers applications only. A missing toolset, skill or prompt is granted without an error.
- **Hidden entities.** `HIDDEN_ENTITY_TAGS` is checked for the conversation's model only, so a hidden add-on or toolset is granted with the conversation.
- **A switch to share an application without dependencies.** An application without its dependencies is broken, so an application link always includes them. Only a conversation has the option below.
- **The recipient's view of an item that was not shared or was unshared later.** The recipient sees the usual "Access denied" from the item.

## How the application dependencies are read

`ApplicationShareDependenciesReader` reads an application once for what only its body carries (the read status, the prompts attached as `dial-prompt` skills, the uploaded icon) and takes everything else from DIAL Core's dependency listing, through `CoreDependencyGraphResolver` (`apps/chat-api/src/publish/dependencies/`, the resolver the publish panel and publishing use too). It sends one listing request per application, and only when the application has `application_properties`. The reader keeps the first level: the nodes the application names under `/application_properties/` whose origin is `private` and whose type is application, toolset, prompt, skill or file. DIAL Core's graph also holds what those nodes refer to, but the reader does not use it, so `shared` stays one level deep for an application and two for a conversation, with no change to the contract or the UI. The reader still drops every url with a dot segment, because stored references enter the sharing model here. The listing is `x-preview` and needs a DIAL Core build that contains epam/ai-dial-core#2538 (not in a release yet).

## Where the code lives

| Concern                                           | Location                                                                                                                                                                   |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan of what is granted and listed                | `apps/chat-api/src/share/dependencies/share-dependency-plan.util.ts`                                                                                                       |
| Readers and the collector                         | `apps/chat-api/src/share/dependencies/` (`application-share-dependencies.reader.ts`, `conversation-share-dependencies.reader.ts`, `share-dependency-collector.service.ts`) |
| Existence check and the Core refusal mapping      | `dependency-application-existence.check.ts`, `share-dependency-refusal.util.ts` in the same folder                                                                         |
| Contract (`dependencies`, the `422`, accept hint) | `apps/chat-api/src/share/dto/` (`share-dependencies.dto.ts`, `share-dependency-error.dto.ts`, `accept-invitation-query.dto.ts`)                                            |
| Request lifecycle and mapping                     | `useShareLink` and `useAcceptShareInvitation` in `@epam/ai-dial-chat-hooks/sharing`                                                                                        |
| Popover and its slot                              | `@epam/ai-dial-share` (`dependenciesSlot`), `apps/chat/src/components/ShareDependenciesSection/`, `SharePopoverContainer` and `ShareConversationPopoverContainer`          |

The behavior is not behind `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES` and needs no environment variable. The backend logs the number of granted and not shared dependencies per link at debug level, and never a token, a body or a credential.
