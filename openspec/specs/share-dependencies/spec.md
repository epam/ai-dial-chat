# share-dependencies Specification

## Purpose
Defines what a share link grants besides the shared application or conversation, how the sharer is told which dependencies are included and which cannot be shared, which access the recipient gets on them, how a link that DIAL Core refuses is reported, and where the rule is documented.

## Requirements

### Requirement: A share link for an application or a conversation grants the item's dependencies in the bucket that owns the item

When a share link is created for an application (`applications/...`) or a conversation (`conversations/...`), the backend SHALL grant, in the same DIAL Core invitation as the item, every first-level dependency of the item that lives in the bucket that owns the item (for a normal share, the sharer's own bucket; for an application, the bucket of its id, for a conversation its resolved bucket). Only first-level dependencies are considered, with one exception: for a **conversation**, the first-level dependencies of every dependency application in that bucket SHALL be granted too, because a conversation that runs on an agent cannot be continued without the agent's own skills, toolsets and files. This is exactly one extra level: an application found at that level SHALL be listed and granted but SHALL NOT be read further. For an application share nothing changes: a dependency application's own references SHALL NOT be resolved or granted by the backend.

For an application, the dependencies are of two kinds:

- The first-level dependencies DIAL Core's dependency listing gives for it, as defined in `publish-dependencies-api` ("An application's dependencies are read from DIAL Core's dependency listing"), with one listing request per application read. An application without `application_properties` has nothing a listing could name as a first-level dependency, so no listing is requested for it. These are the applications, toolsets, skills, prompts, files and folders its properties name under `dial:resource` or its synonym `dial:file`, such as the knowledge-base files and folders of a Quick App 2.0 in `contexts[].url`.
- The prompts attached as `dial-prompt` skills, read from the application body.

Publishing and sharing see the same files. DIAL Core treats `dial:file` as `dial:resource` both when it copies an application and when it adds the application's files to an invitation. A resource DIAL Core leaves out of the listing, because the sharer may not read it or it does not exist, SHALL be neither listed nor sent.

For a conversation, the dependencies are the applications and toolsets it runs on (its model, its assistant model and its enabled add-ons), the skills its messages use, and its attachment files. Resources in the public bucket SHALL be neither listed nor sent to DIAL Core. The existing related resources of an application (its uploaded icon) and of a conversation (its attachment files in the conversation's own bucket) SHALL still be granted.

The uploaded icon of every application the backend reads (the shared application, or the dependency applications of a conversation) SHALL be granted and not listed, with `READ` only like the other dependencies. An icon SHALL NOT be sent in these cases:
- it is also one of the files the listing names for that application, because DIAL Core adds those files itself and refuses a request that names one of them twice;
- it is already in the set;
- it is not in the bucket that owns the item.

A reference whose url has a `.` or `..` path segment, written literally or percent-encoded (the decoded segments are compared, after any query or fragment is dropped), SHALL NOT be treated as a dependency: it SHALL be neither listed, nor read, nor sent to DIAL Core, because such a url could walk out of its bucket when it is fetched with the sharer's token. This holds for listed references, prompts, attachment files, icons and the dependency applications that are read. The rule SHALL be enforced once, by the two readers (`ApplicationShareDependenciesReader` and `ConversationShareDependenciesReader`), where untrusted urls enter. The collector, the existence check and the plan builder SHALL trust what the readers return and SHALL NOT repeat it. A new source of urls SHALL filter them before handing them to the plan. The shared item's own id is validated by the request DTO.

A dependency SHALL be granted once even when it is named several times: in the listing and in the prompt skills, or in different percent-encodings. Every url sent to DIAL Core SHALL be written in the form DIAL Core writes it, because Core compares the urls of the request with its own as plain strings (so `Q&A.pdf` is sent as `Q&A.pdf`, a name with a comma or a plus keeps them raw, and a space is `%20`). Duplicates SHALL be removed from the final set of urls, because DIAL Core refuses a request that names one resource twice.

The item SHALL stay the first resource of the request. Items of any other kind (toolset, skill, prompt, project, model) have no dependencies in this model and SHALL be shared as before, with no extra read.

#### Scenario: Quick App with a toolset, a skill, a prompt and an agent

- **GIVEN** an application owned by the sharer refers to an own toolset, an own skill, an own prompt and an own application
- **WHEN** a share link is created for it
- **THEN** the DIAL Core request contains the application first, followed by the four dependencies

#### Scenario: Conversation running on an application with an add-on and a skill

- **GIVEN** a conversation owned by the sharer runs on an own application, has an own toolset in `selectedAddons` and a message that uses an own skill
- **WHEN** a share link is created for it
- **THEN** the DIAL Core request contains the conversation first, followed by its attachment files and the application, the toolset and the skill

#### Scenario: A dependency named twice is granted once

- **GIVEN** an own prompt is attached as a `dial-prompt` skill with a raw space in its name, and the listing also names it, percent-encoded
- **WHEN** a share link is created
- **THEN** the prompt appears once in the DIAL Core request, encoded

#### Scenario: A conversation attachment that is also a schema file is sent once in Core's form

- **GIVEN** an own file `Q&A.pdf` is attached to a conversation and the listing of an agent of the conversation names it as `files/<bucket>/Q%26A.pdf`
- **WHEN** the link is created
- **THEN** the file appears once in the DIAL Core request, as `files/<bucket>/Q&A.pdf`, and the request names no resource twice

#### Scenario: An icon that is also a schema file is not sent

- **GIVEN** an application whose icon is also one of the files the listing names for it under `/application_properties/`
- **WHEN** a share link is created
- **THEN** the DIAL Core request does not contain the icon, and the file is still granted by DIAL Core

#### Scenario: Public-bucket dependency is not sent

- **GIVEN** an application refers to `toolsets/public/search`
- **WHEN** a share link is created
- **THEN** that toolset is in neither list and not in the DIAL Core request

#### Scenario: Knowledge-base files and folders of a Quick App 2.0 are listed

- **GIVEN** an own application whose `contexts` hold a file `files/bucket-1/uploads/docs/a%20b.pdf` (`type: file`) and a folder `files/bucket-1/uploads/docs/` (`type: folder`), both marked `dial:file` by its schema
- **WHEN** a share link is created
- **THEN** both are in `shared` as files (the folder with a trailing `/`), neither is in the DIAL Core request, and the publish dependency list of the same application lists both too

#### Scenario: A knowledge-base file of another user is not shared

- **GIVEN** an application whose `contexts` hold a file in another user's bucket that is shared with the sharer, and a file in the public bucket
- **WHEN** a share link is created
- **THEN** the foreign file is in `notShared` with reason `notOwned`, the public file is in neither list, and DIAL Core's answer decides whether the link is created (see the refusal requirement)

#### Scenario: A file the sharer may not read is not reported

- **GIVEN** an application refers to a file in another user's bucket that the sharer may not read, so DIAL Core's listing has no node for it
- **WHEN** a share link is created
- **THEN** the file is in neither list and not in the DIAL Core request

#### Scenario: Second-level dependency of an application share is not granted by the backend

- **GIVEN** an own application the shared application uses refers to an own skill itself
- **WHEN** a share link is created for the shared application
- **THEN** the request contains the dependency application and not its skill

#### Scenario: A conversation whose model is an agent gets the agent's own dependencies

- **GIVEN** a conversation owned by the sharer runs on an own agent application whose listing names an own toolset, an own skill and an own file, and which has an uploaded icon
- **WHEN** a share link is created for the conversation
- **THEN** the DIAL Core request holds the conversation, the agent, the toolset, the skill and the agent's icon (the file is added by DIAL Core), every one added with `READ`, `shared` lists the agent, the toolset, the skill and the file, and the icon is not listed
- **AND** when `edit` is named for the conversation through the API, they still have `READ` only

#### Scenario: Two agents that use the same toolset

- **GIVEN** a conversation runs on one own agent and enables another, and both refer to the same own toolset
- **WHEN** a share link is created
- **THEN** the toolset is in the DIAL Core request once and in `shared` once, one listing request is made per agent, and no url appears twice in the request, including an icon that is also a schema file

#### Scenario: A skill of the agent that is not the sharer's

- **GIVEN** the agent refers to a skill in another user's bucket that is shared with the sharer, and to one in the public bucket
- **WHEN** a share link is created for the conversation
- **THEN** the foreign skill is in `notShared` with reason `notOwned`, the public one is in neither list, and the DIAL Core request holds neither

#### Scenario: An agent inside the agent is listed and not read

- **GIVEN** the agent refers to another own application
- **WHEN** a share link is created for the conversation
- **THEN** the nested application is in `shared` and in the request, its own dependencies are not read, and `hasUnexpandedApplications` is `true`

#### Scenario: A dependency application that is not the sharer's is not read

- **GIVEN** the conversation runs on an application in another user's bucket
- **WHEN** a share link is created
- **THEN** that application is in `notShared` and the backend neither reads it nor lists its dependencies

#### Scenario: A reference with a dot segment is dropped

- **GIVEN** references with a dot segment: an application's listing names `applications/<sharer-bucket>/../../x` and `skills/<sharer-bucket>/%2e%2e/secret`, and a conversation has an attachment `files/<sharer-bucket>/../other/report.pdf`
- **WHEN** a share link is created
- **THEN** none of them is in `shared` or `notShared`, none is read with the sharer's token and none is in the DIAL Core request

#### Scenario: Items without dependencies are unchanged

- **WHEN** a share link is created for a toolset, a skill, a prompt or a project
- **THEN** the backend reads neither an application nor a conversation, requests no dependency listing, and the DIAL Core request is the one it was before

### Requirement: Dependencies the sharer cannot grant are reported as not shared and never block the link

A dependency that is not in the bucket that owns the item (for a normal share, the sharer's own) SHALL NOT be sent to DIAL Core, because DIAL Core refuses an invitation that mixes owners and the sharer cannot grant access to someone else's resource. It SHALL be reported in the answer's `notShared` list with the reason `notOwned`, and link creation SHALL continue. A dependency application of a conversation that no longer exists or that DIAL Core refuses SHALL be reported with the reason `unavailable` (see the requirement on a broken application of a conversation); `notShared` has exactly these two reasons.

#### Scenario: Skill in another user's bucket

- **GIVEN** an application refers to an own toolset and to a skill in another user's bucket
- **WHEN** a share link is created
- **THEN** the link is created, the toolset is in `shared` and the skill is in `notShared` with reason `notOwned`, and the DIAL Core request contains no resource of the other bucket

#### Scenario: Attachment file left behind by a duplicated conversation

- **GIVEN** a conversation duplicated from a shared one still refers to a file in the original author's bucket
- **WHEN** a share link is created for it
- **THEN** that file is in `notShared` with reason `notOwned`, as it was silently dropped before this change

### Requirement: Dependencies are always granted READ

Every dependency the backend adds to the invitation (toolsets, skills, prompts, applications, the second-level dependencies of a conversation and the uploaded icon) SHALL receive `READ` only, whatever the kind of the item and whatever access the request names. Only the shared item itself and, for a conversation, its attachment files keep the permissions the request names. The reason is that `WRITE` in DIAL Core includes deleting the resource and a revoke does not cascade to dependencies, so a recipient with `Can edit` on an application SHALL NOT be able to delete a toolset, skill, prompt, icon or sub-agent that other items of the sharer use. A recipient can never re-share `WRITE` either.

DIAL Core adds the schema files of every application in the request itself, with that application's permissions, and the backend SHALL NOT send those files. Under `Can edit` those files therefore get `WRITE`: this is DIAL Core's own rule, not one of this backend.

#### Scenario: Edit access on an application

- **GIVEN** an application with an own toolset, an own prompt and an own agent
- **WHEN** a share link with `Can edit` is created
- **THEN** the application has `READ` and `WRITE`, and the toolset, the prompt, the agent and the application's icon have `READ` only

#### Scenario: Edit access on an application with a toolset, a skill, a sub-agent, a prompt and an icon

- **GIVEN** an application with an own toolset, an own skill, an own sub-agent application, an own prompt and an uploaded icon
- **WHEN** a share link with `Can edit` is created
- **THEN** the DIAL Core request names the application with `READ` and `WRITE` and each of the other five resources with `READ` only

#### Scenario: View access on an application

- **WHEN** a share link with `Can view` is created for an application with dependencies
- **THEN** the application and every dependency have `READ` only

#### Scenario: Edit named for a conversation through the API

- **WHEN** a share link with `edit` access is requested directly for a conversation that has a toolset, an application dependency and an attachment file
- **THEN** the toolset and the application have `READ` only, and the conversation and its attachment file have the permissions the request names

#### Scenario: View access on a conversation

- **WHEN** a share link is created for a conversation with a dependency
- **THEN** the conversation and every dependency have `READ`

### Requirement: The share-link answer lists what was shared and what was not

`POST /api/v1/share` SHALL keep its path, its request body, its operation id (`createShareLink`) and every existing status code, and SHALL add an optional `dependencies` object to its `201` response when the item is an application or a conversation. The field is absent for every other kind of item.

```json
{
  "url": "https://chat.example.com/share/invitation-1?item=applications%2Fbucket-1%2FHelper__1.0.0",
  "expiresInDays": 3,
  "expiresInHours": 72,
  "access": ["view"],
  "dependencies": {
    "isComplete": true,
    "shared": [
      { "id": "toolsets/bucket-1/Search", "name": "Search", "type": "toolset", "location": "" }
    ],
    "notShared": [
      {
        "dependency": { "id": "skills/bucket-2/Docs", "name": "Docs", "type": "skill", "location": "" },
        "reason": "notOwned"
      }
    ]
  }
}
```

Each dependency has the shape the publish dependency endpoints already use (`id`, `name`, optional `version`, `type` of `application`, `toolset`, `prompt`, `skill` or `file`, and `location`). `shared` holds every dependency of the item that is in the bucket that owns the item and covered by the invitation, including the files of an application that DIAL Core adds itself, and is ordered as the dependencies were found. The application icon is granted but is not a dependency and is not listed. `shared` and the DIAL Core request SHALL be produced from one set, so the list can never name a resource that was not granted; the files DIAL Core adds from the schema of an application the backend did not read (a dependency application of an application share, a nested application of a conversation share) are the one exception, are granted and are not listed.

Generated-client impact: the operation id stays `createShareLink`; its response model gains `dependencies` and a `422` response model is added; the accept operation gains the optional `itemId` query parameter; frontend callers use the normal (non-`Raw`) generated methods.

`dependencies` SHALL also carry an optional boolean `hasUnexpandedApplications`, computed by the backend from the plan and not guessed by a client: for an application share it is `true` when `shared` holds an application, whose own dependencies are not read; for a conversation share it is `true` when `shared` holds an application found at the second level that is not itself a direct dependency of the conversation. A client that does not know the field, or an older backend that omits it, reads it as `false`.

`isComplete` SHALL be `false` when the dependencies of an application, or of a dependency application of a conversation, could not be fully read (see the failure requirement) and `true` otherwise. An item with no dependencies SHALL be answered with both lists empty and `isComplete: true`.

#### Scenario: Answer lists both groups

- **GIVEN** an application with an own toolset and a skill in another user's bucket
- **WHEN** `POST /api/v1/share` is called with `{ "itemId": "applications/bucket-1/Helper__1.0.0", "access": ["view"] }`
- **THEN** the `201` answer carries the example above

#### Scenario: Item without dependencies

- **WHEN** a link is created for an application that refers to nothing private
- **THEN** `dependencies` is `{ "isComplete": true, "shared": [], "notShared": [] }`

#### Scenario: Another kind of item

- **WHEN** a link is created for a toolset
- **THEN** the answer has no `dependencies` field

#### Scenario: Existing clients are unaffected

- **WHEN** a client that does not know `dependencies` or the `item` query of the link calls the endpoint
- **THEN** it receives every field it received before, ignores the new ones, and the link still opens the shared item

### Requirement: The share link names the item it was created for

The `url` of the answer for an **application** SHALL carry the item's id in an `item` query parameter, percent-encoded once from the decoded id (never twice), because the invitation then holds the application and its dependency applications and DIAL Core does not keep their order. The link of every other kind of item (conversation, project, toolset, skill, prompt, model) SHALL be the bare invitation url: a conversation lands by priority and its title must not enter the url, and the others hold one resource. The `item` hint SHALL be left out when the finished link would be longer than `MAX_CALLBACK_URL_LENGTH` (2048, exported by `LoginQueryDto`'s module and reused here), because a signed-out recipient is sent to login with the link as `callbackUrl`, which login rejects above that length. The invitation page SHALL pass that value to the accept request as the optional `itemId` query parameter (see the accept requirement of `conversation-share`). The hint is only compared, decoded, with the resources of the peeked invitation: it SHALL NOT be validated as a resource id, build a path, be sent to DIAL Core or be logged, so a value that is malformed, hand-edited or names none of the invitation's resources SHALL be ignored and the item chosen by kind, and SHALL NOT fail the accept. A hint longer than `MAX_CALLBACK_URL_LENGTH` SHALL be ignored in the same way, not rejected (the query field keeps only `@IsOptional` and `@IsString`), while an unknown query parameter is still rejected. A link without `item`, created before this change, SHALL keep working: the item is then chosen by the kind priority defined in `conversation-share`.

#### Scenario: An application link carries the item, encoded once

- **WHEN** a link is created for `applications/bucket-1/Мой агент__1.0.0`
- **THEN** the returned `url` ends with `?item=applications%2Fbucket-1%2F%D0%9C%D0%BE%D0%B9%20%D0%B0%D0%B3%D0%B5%D0%BD%D1%82__1.0.0`, and the same for the id given already percent-encoded

#### Scenario: Other links are bare

- **WHEN** a link is created for a conversation, project, toolset, skill, prompt or model
- **THEN** the returned `url` is the invitation url without a query

#### Scenario: A link that would be too long drops the hint

- **GIVEN** an application whose encoded id makes the link longer than 2048 characters
- **WHEN** a link is created
- **THEN** the returned `url` has no `item` query and passes the login `callbackUrl` validation, while a link of exactly 2048 characters keeps the hint

#### Scenario: A hint over the limit is ignored

- **GIVEN** an invitation that holds an application and its toolset
- **WHEN** the accept request carries an `itemId` longer than 2048 characters
- **THEN** the accept succeeds and the item is chosen by kind

#### Scenario: Recipient lands on the shared item

- **GIVEN** an invitation that holds an application, its toolset and its agent
- **WHEN** the recipient opens the link and the page accepts with `itemId` of the application
- **THEN** the recipient is taken to the application, not to the toolset or the agent

#### Scenario: A malformed hint is ignored

- **GIVEN** an invitation that holds an application and its toolset
- **WHEN** the accept request carries `itemId` `applications/b/../x`, or `not a resource id`
- **THEN** the accept succeeds and the item is chosen by kind (the application)

#### Scenario: Old link without a hint

- **WHEN** a recipient opens a link that has no `item` parameter
- **THEN** the item is chosen by kind priority and the page behaves as it did

### Requirement: A failure reading an application's dependencies does not block the link; a failure reading a conversation still does

Reading the application and its dependency listing before sharing SHALL stay best-effort:

- If the application cannot be read, the link SHALL be created with the application alone.
- If only the dependency listing fails (as `publish-dependencies-api` defines a failure), the link SHALL still carry the prompts attached as `dial-prompt` skills and the icon, which come from the application body, and no listed dependencies.

In both cases the failure SHALL be logged as a warning without any token and the answer SHALL carry `isComplete: false` (with empty lists when the application could not be read). The same best-effort rule applies to each dependency application of a conversation that is read one level further: a failed read or listing keeps that application in the request and in `shared` and sets `isComplete: false`. Reading the conversation SHALL stay fail-closed as it is today: a failed or empty read fails link creation through the existing DIAL error mapping and DIAL Core is not called with an incomplete set.

#### Scenario: Application schema cannot be fetched

- **GIVEN** an application with an own prompt attached as a `dial-prompt` skill, and DIAL Core cannot load its type schema, so its listing answers `200` with no edge under `/application_properties/`
- **WHEN** a share link is created
- **THEN** the link is created with the application, the prompt and the icon, no listed dependency, and `isComplete: true`, because the listing does not say that it is incomplete

#### Scenario: The dependency listing fails

- **GIVEN** an application with an own prompt attached as a `dial-prompt` skill
- **WHEN** DIAL Core fails its dependency listing while a link is created
- **THEN** the link is created with the application and the prompt, a warning is logged and the answer has `isComplete: false`

#### Scenario: Application cannot be read

- **WHEN** DIAL Core fails the application read
- **THEN** the link is created with the application alone and the answer has `isComplete: false` with empty lists

#### Scenario: A dependency application of a conversation cannot be read

- **GIVEN** a conversation runs on an own agent and DIAL Core fails the read or the dependency listing of the agent
- **WHEN** a share link is created
- **THEN** the link is created with the agent but without its dependencies, the warning holds no token, and the answer has `isComplete: false`

#### Scenario: One broken agent does not affect another

- **GIVEN** a conversation runs on two own agents and DIAL Core fails the dependency listing of the first only
- **WHEN** a share link is created
- **THEN** the second agent's dependencies are granted and the answer has `isComplete: false`

#### Scenario: A second-level application that no longer exists is not listed

- **GIVEN** an own agent of a conversation refers to an own application that no longer exists, so the agent's listing has no node for it
- **WHEN** a share link is created
- **THEN** the application is in neither list nor in the DIAL Core request, the agent and its other dependencies stay, and the answer has `isComplete: true`

#### Scenario: A second-level application is checked for existence

- **GIVEN** an own agent's listing names an own application that is deleted before the link is created
- **WHEN** the existence check gets `404` for it
- **THEN** the application is left out and reported in `notShared` with reason `unavailable`, and the answer has `isComplete: true`

#### Scenario: A second-level application of an application share is checked for existence

- **GIVEN** an application share whose listing names an own dependency application that is deleted before the link is created
- **WHEN** the existence check gets `404` for it
- **THEN** the answer is `422` with `code: shareDependencyNotFound` and that application as `resourceUrl`, and DIAL Core is not asked to share

#### Scenario: Conversation read fails

- **WHEN** DIAL Core fails the conversation read
- **THEN** link creation fails and DIAL Core is not asked to share

### Requirement: A link that cannot be created because of an application of an application share is reported as an error that names it

DIAL Core reads every application of an invitation request, including a dependency application. It answers a missing application or a missing schema file with `500` (not `404`), and refuses an application whose schema names a file that is public or in another bucket with `400` and the text `All files in the application <url> should belong to a requester`. For an **application share** the backend SHALL handle dependency applications in two steps, the shared application itself in one, and SHALL NOT retry without any of them:

- **Before calling DIAL Core**, it SHALL check that each dependency application in the bucket that owns the item exists, by reading it with the sharer's token, and SHALL read no application twice. A dependency application that no longer exists when the listing is made is not a node of it and so never reaches this check; the check covers one deleted between the listing and the share. A `404` SHALL answer `422` with `{ "code": "shareDependencyNotFound", "resourceUrl": "<the application>" }`, create no link and not ask DIAL Core to share. Any other failure of that read SHALL be logged as a warning without a token and SHALL NOT block the link; DIAL Core's answer decides.
- **After DIAL Core answers `400`** with the text above, and the url in it (compared after percent-decoding) is one of the dependency applications of the request, it SHALL answer `422` with `{ "code": "shareDependencyRejected", "resourceUrl": "<that application>" }` and create no link.
- **After DIAL Core answers `400`** with the text above, and the url in it (compared after percent-decoding) is the url of the **shared application itself**, it SHALL answer `422` with `{ "code": "shareApplicationFileRejected", "resourceUrl": "<the shared application>" }` and create no link. The body does not name the file, because DIAL Core's text does not.

A **conversation share** SHALL NOT answer `shareDependencyNotFound` or `shareDependencyRejected`: it leaves the broken dependency application out (see the next requirement). Every other refusal keeps the existing error mapping: the same `400` text for an application that is neither the shared one nor a dependency of the request, DIAL Core's other `400` texts (a duplicate resource, resources of different owners, re-share rules), `500` and any other status. The backend SHALL build the `422` body itself and never forward DIAL Core's message.

#### Scenario: Dependency application of an application share was deleted

- **GIVEN** an application that refers to an own application that no longer exists, so its listing has no node for it
- **WHEN** a link is created
- **THEN** the link is created without that application, which is in neither list, and DIAL Core is asked once

#### Scenario: Dependency application of an application share was deleted after the listing

- **GIVEN** the listing names an own dependency application that is deleted before the existence check
- **WHEN** a link is created
- **THEN** the existence check gets `404`, the answer is `422` with `code: shareDependencyNotFound` and the application as `resourceUrl`, no link exists and DIAL Core was not asked to share

#### Scenario: Agent with a file outside the sharer's bucket in an application share

- **GIVEN** an own agent application whose schema names a public file
- **WHEN** a link is created for a Quick App that uses it and DIAL Core answers `400` with `All files in the application <agent url> should belong to a requester`
- **THEN** the answer is `422` with `code: shareDependencyRejected` and the agent's url as `resourceUrl`, DIAL Core is asked once

#### Scenario: The shared application itself has such a file

- **GIVEN** an application whose schema names a file under `files/public/` or in another user's bucket
- **WHEN** a link is created and DIAL Core answers `400` with `All files in the application <the shared application's url> should belong to a requester`
- **THEN** the answer is `422` with `code: shareApplicationFileRejected` and the shared application's url as `resourceUrl`, no link exists, DIAL Core is asked once and its message is not in the body

#### Scenario: Another `400` keeps its mapping

- **WHEN** DIAL Core answers `400` with `Duplicated resource` to a request that holds a dependency application
- **THEN** the answer is mapped as before

#### Scenario: A dependency application is read once

- **GIVEN** a conversation whose model and add-on are own applications, one of which refers to a further own application
- **WHEN** the link is created
- **THEN** each of the three applications is read once before DIAL Core is asked to share, and a dependency listing is requested once for each of the two that are expanded

#### Scenario: The shared application itself is gone

- **GIVEN** an application share whose own read answers `404`
- **WHEN** the link is created
- **THEN** the answer is not `shareDependencyNotFound`, which is only for dependencies, and the link names the application alone

#### Scenario: The existence check fails for another reason

- **WHEN** reading a dependency application fails with a network error or `500`
- **THEN** a warning is logged, the check does not block, and the request goes to DIAL Core

#### Scenario: Missing schema file of a dependency application

- **WHEN** DIAL Core answers `500` because a file of a dependency application's schema does not exist
- **THEN** the answer is mapped as before, for an application share and for a conversation share alike

### Requirement: A broken dependency application of a conversation is left out of the link and reported

A conversation that could be read before this feature SHALL still get a share link when a dependency application of it (an agent it ran on, or a sub-agent found through an agent) no longer exists or DIAL Core refuses to share it. Only dependency applications of a conversation are left out; the keeping of a hard `422` for an application share is defined by the previous requirement. The backend SHALL, for an item whose id starts with `conversations/`:

- **Missing application.** Leave out a dependency application whose read answers `404`, and a nested dependency application that the existence check finds missing. It SHALL be in neither the DIAL Core request nor `shared`, and SHALL be listed in `notShared` with the reason `unavailable` (`ShareNotSharedReason.Unavailable`, which the API documents and the generated client carries). A nested application that no longer exists when the agent's dependency listing is made is not a node of that listing; it is never found, and so is in neither list.
- **Refused application.** When DIAL Core answers `400` with the text above and the url in it (compared after percent-decoding) is a dependency application of the request, leave that application out and ask again. It SHALL repeat while DIAL Core names another dependency application; each retry removes one application that was in the previous request, so there are at most as many retries as dependency applications. A `400` that names no dependency application of the request, and any other status, keep the existing mapping, and a failure that cannot be attributed to an application (`500`, `502`, a missing schema file) SHALL stay an error and SHALL NOT be answered with a link without dependencies.
- **What leaves with it.** The dependencies and the uploaded icon that entered the plan only through the left-out application SHALL leave with it and SHALL NOT be listed. A dependency that is also a first-level dependency of the conversation, or is reachable through an application that stays, SHALL stay.
- **No new reads.** The plan after a refusal SHALL be rebuilt from what was already read: DIAL Core is not asked to read or list any application again.
- **Not incomplete.** A left-out application SHALL NOT set `isComplete` to `false`. Each one SHALL be logged at `warn` with its resource url only, without a token or DIAL Core's text.

#### Scenario: A deleted agent still gets a link

- **GIVEN** a conversation runs on an own agent application that no longer exists, and uses an own toolset
- **WHEN** a share link is created
- **THEN** the link is created, the agent is in `notShared` with reason `unavailable`, the toolset is in `shared`, the DIAL Core request holds no agent, and `isComplete` is `true`

#### Scenario: A sub-agent missing before the listing is not found

- **GIVEN** a conversation runs on an own agent that refers to an own application that no longer exists, so the agent's listing has no node for it
- **WHEN** a share link is created
- **THEN** the agent stays, the sub-agent is in neither list and is not sent, and the "its own dependencies are not included" note is not raised for it

#### Scenario: A missing sub-agent is left out

- **GIVEN** the agent's listing names an own application that is deleted before the existence check
- **WHEN** a share link is created
- **THEN** the agent stays, and the sub-agent is in `notShared` with reason `unavailable` and is not sent

#### Scenario: DIAL Core refuses an agent over a public file

- **GIVEN** a conversation runs on an own agent whose schema names a public file, and the agent also has its own toolset and icon
- **WHEN** a share link is created and DIAL Core answers `400` with `All files in the application <agent url> should belong to a requester`
- **THEN** the request is sent again without the agent, its toolset and its icon, the second request is accepted, and the answer lists the agent in `notShared` with reason `unavailable`

#### Scenario: Two refusals in a row

- **GIVEN** a conversation uses two agents that DIAL Core refuses one after the other
- **WHEN** a share link is created
- **THEN** the request is sent three times, the last one holds the conversation alone, and both agents are in `notShared` with reason `unavailable`

#### Scenario: A shared toolset stays

- **GIVEN** a toolset is a first-level dependency of a conversation and also a dependency of an agent that is left out
- **WHEN** a share link is created
- **THEN** the toolset is still sent and listed in `shared`

#### Scenario: A refusal that names nothing known keeps its mapping

- **WHEN** DIAL Core answers `400` with the text above for an application that is not a dependency of the conversation, or with another text
- **THEN** the answer is mapped as before and DIAL Core is asked once

#### Scenario: A server error is not hidden

- **WHEN** DIAL Core answers `500` to a conversation share that holds an agent
- **THEN** the answer is `502` as before and no link without the agent is tried

#### Scenario: An application share keeps the hard errors

- **GIVEN** an application share whose dependency application is deleted after the listing, or refused by DIAL Core
- **WHEN** a link is created
- **THEN** the answer is the `422` of the previous requirement

### Requirement: A conversation link can leave out its agents, toolsets and skills

`POST /api/v1/share` SHALL accept an optional boolean `includeDependencies` in its request body (default `true`; a value that is not a boolean SHALL be rejected with `400`, and the field SHALL pass the whitelist validation). It applies to conversations only and SHALL be ignored for every other item, an application included. The decision SHALL be made in the dependency collector, not in the controller. When it is `false` for a conversation the backend SHALL:

- still read the conversation, so the hidden-model check and the fail-closed read are unchanged, and SHALL NOT read any dependency application nor run the existence check;
- send the conversation and its attachment files only, handled as when the option is on: own-bucket files with the permissions the request names and listed in `shared`, files of other buckets in `notShared` with reason `notOwned`;
- send and list no application, toolset or skill;
- answer with `dependencies` carrying `isComplete: true` and `hasUnexpandedApplications: false`.

The reason is DIAL Core's per-resource accepted-user cap (default 10 for an application, toolset and skill), which makes a link that also grants the agent stop working for everyone when the agent reaches it.

#### Scenario: A conversation without its dependencies

- **GIVEN** a conversation that uses an own agent, an own toolset, an own skill, an own attachment file and an attachment file of another user
- **WHEN** a link is requested with `includeDependencies: false`
- **THEN** no application is read, the DIAL Core request holds the conversation and the own file only, `shared` lists the own file, `notShared` lists the other file with `notOwned`, and `isComplete` is `true`

#### Scenario: Default and `true` include the dependencies

- **WHEN** a link is requested for the same conversation without `includeDependencies`, or with `true`
- **THEN** the agent, the toolset and the skill are sent and listed as before

#### Scenario: Ignored for an application

- **WHEN** a link is requested for an application with `includeDependencies: false`
- **THEN** its dependencies are granted and listed as for any application share

#### Scenario: A string is rejected

- **WHEN** the body has `includeDependencies: "false"`
- **THEN** the answer is `400` and DIAL Core is not asked to share

### Requirement: The conversation popover offers to leave the dependencies out

`useShareLink` (`@epam/ai-dial-chat-hooks`) SHALL accept `includeDependencies` among its `options` (default `true`) and SHALL send `includeDependencies: false` to the share operation only while it is `false`. A change of the option SHALL request a new link with the access levels last asked for and SHALL keep the previous `dependencies` on screen while it loads, as a change of access does; a rerender with the same value SHALL NOT request again. The app wrapper `useShareLink(itemId, options?)` SHALL pass it through.

`ShareConversationPopoverContainer` SHALL render a kit `Checkbox` (2.0) at the top of the dependency slot, checked by default, with the label `share.includeDependenciesLabel` ("Also share the agents and other items this conversation uses") and the caption `share.includeDependenciesHint` ("Turn this off to share only the conversation and its files. Agents and their items may limit how many people can open the link."), which the checkbox uses as its description. It SHALL be shown only once an answer has listed at least one application, toolset or skill in `shared`, and from then on for as long as the popover is mounted, so that the answer without them does not remove the control that asked for it. Its state SHALL be local to the popover (it starts checked on every open and for another conversation). While the new request runs the lists give way to the loading skeleton (see the skeleton requirement), although the hook itself keeps its previous `dependencies` until the answer. The application popover SHALL NOT show it. The control is a native checkbox input, so it is reachable and operable by keyboard and has an accessible name and description.

#### Scenario: Hidden until there is something to leave out

- **WHEN** the first answer lists files only, or has not arrived
- **THEN** no checkbox is shown

#### Scenario: Shown, then kept

- **GIVEN** the first answer lists a toolset
- **WHEN** the sharer unchecks the box and the answer without dependencies arrives
- **THEN** the checkbox is still shown and unchecked, and checking it asks for a link with the dependencies again

#### Scenario: Keyboard

- **WHEN** the sharer tabs to the checkbox and presses Space
- **THEN** it toggles and the hook is called with the new `includeDependencies`

### Requirement: The share popover shows the dependency sections its host supplies

`SharePopover` SHALL accept an optional slot (`dependenciesSlot`) and render it at the bottom of its content, after the expiry note, in a container whose height is capped (`max-h-[40vh]`) and that is the slot's only vertical scroller (`overflow-y-auto`, with the sideways clip kept), so the link and its actions stay at the top and everything the host puts in the slot, headings included, scrolls together; no heading is sticky. Every child of the container SHALL keep its content height (`*:shrink-0`), so no list, heading or notice can be squeezed to nothing or overlap another. The popover knows nothing about what the slot holds. The host application SHALL fill it, for an application and for a conversation (both the catalog and the conversation popover containers), with two sections fed by the answer, drawn in the compact density of the publish panel's list (a 32 px icon, one typography step smaller, tighter rows), which does not scroll by itself:

- **Included in the link**, shown when `shared` is not empty: the publish panel's `Published` row layout (type label over the name, icon, no per-row reason). Title `share.dependenciesIncludedTitle` ("Included in the link"). Description `share.dependenciesIncludedDescription` ("People who open the link can also view these items, so this {{entity}} works for them."), the same whatever access level is selected, because every dependency is granted `READ` only.
- **Not shared**, shown when `notShared` is not empty: the publish panel's `Warning` layout. Title `share.dependenciesNotSharedTitle` ("Not shared"); description `share.dependenciesNotSharedDescription` ("These items can't be shared: they belong to other people or are no longer available. This {{entity}} may not work fully for people who open the link."), which covers both reasons, `notOwned` and `unavailable`.

When the answer's `hasUnexpandedApplications` is `true`, the "Included in the link" section SHALL add the sentence `share.dependenciesIncludedNestedNote` ("This {{entity}} uses applications whose own dependencies are not included."), because the backend did not read the dependencies of an included application. An included application that the backend did read (a dependency application of a conversation) adds no note.

The sections are shown for an item whose id starts with `applications/` or `conversations/` and for no other kind of item, including the other catalog items and projects that use the same popover container.

`{{entity}}` is the existing noun keys `publish.dependenciesEntityApplication` and `publish.dependenciesEntityConversation`. When `isComplete` is `false` the host SHALL show a kit `Notification` with `share.dependenciesIncompleteNotice` ("We couldn't check what this {{entity}} depends on. Some items may not be shared."). The text SHALL be announced once, by a visually hidden `LiveRegion` that stays mounted before the notice appears and carries the same text while it is shown; the visible `Notification` SHALL be static content (`role="note"`), not a second live region. The notice SHALL be drawn together with the two sections, fed by what the backend did report (`shared`, `notShared` and the nested-dependencies note as received), because an incomplete answer still lists what was granted and skipped. The notice still waits for the loading skeleton to end, as before. Row type labels reuse `publish.dependenciesType*`. A section is not rendered for an empty list, and an item with no dependencies shows nothing new. The Quick-App-only note `share.nestedItemsNote` SHALL no longer be passed by the app and its key SHALL be removed; `SharePopover` keeps its optional `nestedItemsNote` label for other hosts.

When a request fails (a network error or a `422`), the dependency lists SHALL NOT stay on screen beside the error text. While a new access level is loading the lists stay, with the same description.

The visual design is a first pass built from the publish panel's list and the kit's notification; it has no mockup yet.

#### Scenario: Included and not shared together

- **GIVEN** an answer with one shared toolset and one not shared skill
- **WHEN** the popover renders
- **THEN** both sections show, each with its row, below the expiry note, and the copy button is available

#### Scenario: Edit access does not change the description

- **GIVEN** a loaded popover for an application with an included toolset
- **WHEN** the sharer selects "Can edit"
- **THEN** the "Included in the link" description still reads that people who open the link can view these items

#### Scenario: A failed access change leaves no stale lists

- **GIVEN** a loaded popover for an application with an included toolset
- **WHEN** the sharer selects "Can edit" and the request fails
- **THEN** the error text is shown, the trigger is back at "Can view", and no dependency list is shown

#### Scenario: The incomplete notice is announced once

- **GIVEN** a popover whose dependency block has not answered yet
- **WHEN** the answer arrives with `isComplete: false`
- **THEN** the hidden live region, which was mounted before, holds the notice text and the visible notice is a static note

#### Scenario: An application that was not expanded adds the nested note

- **GIVEN** an answer whose `hasUnexpandedApplications` is `true`
- **WHEN** the popover renders
- **THEN** the "Included in the link" section says that application's own dependencies are not included

#### Scenario: An expanded application adds no note

- **GIVEN** an answer whose `shared` holds an agent of a conversation and whose `hasUnexpandedApplications` is `false`
- **WHEN** the popover renders
- **THEN** the "Included in the link" section adds no nested note

#### Scenario: A toolset or a project is shared

- **WHEN** the popover opens for a toolset, a skill, a prompt or a project
- **THEN** no dependency section, notice or skeleton is rendered

#### Scenario: Nothing to show

- **GIVEN** an answer with both lists empty and `isComplete: true`
- **WHEN** the popover renders
- **THEN** neither section nor a notice is rendered

#### Scenario: Incomplete answer

- **GIVEN** an answer with `isComplete: false`
- **WHEN** the popover renders
- **THEN** the notice is shown above the sections for the `shared` and `notShared` entries the answer holds, and the nested note appears when `hasUnexpandedApplications` is `true`

#### Scenario: A conversation popover

- **WHEN** the popover is opened for a conversation
- **THEN** the sections use the noun "conversation" in their descriptions

### Requirement: The popover explains a link that was refused because of an application

For an application, when link creation fails with `shareDependencyNotFound`, `shareDependencyRejected` or `shareApplicationFileRejected`, the popover SHALL show an error in place of the link that names the resource and says what to do:

- `share.errorDependencyNotFound` ("Can't create the link: {{name}}, which this {{entity}} uses, no longer exists. Remove it from the {{entity}} and try again.") and `share.errorDependencyNotFoundUnnamed` ("Can't create the link: an item this {{entity}} uses no longer exists. Remove it from the {{entity}} and try again.");
- `share.errorDependencyRejected` ("DIAL Core can't share {{name}}, which this {{entity}} uses. Check its files and settings, or remove it from the {{entity}}.") and `share.errorDependencyRejectedUnnamed` ("DIAL Core can't share an item this {{entity}} uses. Check its files and settings, or remove it from the {{entity}}.");
- `share.errorApplicationFileRejected` ("Can't create the link: a file this {{entity}} uses is public or belongs to someone else, so it can't be shared. Replace it with your own file and try again."), which names no file and no application.

`{{name}}` is the display name taken from `resourceUrl`. Any other error keeps the existing `share.errorTitle` text. The conversation popover SHALL NOT map these codes: a conversation share never fails with them, so it always shows `share.errorTitle`.

#### Scenario: Missing agent is named

- **GIVEN** the answer is `422` with `code: shareDependencyNotFound` and `resourceUrl` of an application named `Helper`
- **WHEN** the popover renders
- **THEN** it shows the not-found text with "Helper" and no link

#### Scenario: A refused file of the shared application is explained

- **GIVEN** the answer is `422` with `code: shareApplicationFileRejected`
- **WHEN** the popover renders
- **THEN** it shows the file refusal text with the noun of the shared item and no link

#### Scenario: Unknown cause keeps the generic text

- **WHEN** link creation fails with any other error
- **THEN** the popover shows `share.errorTitle` as before

### Requirement: The dependency sections load as one skeleton with the link

While the first link is created and no answer has arrived yet, the host SHALL show, for an application or a conversation, one `PublishDependenciesList` skeleton in the slot in place of the sections (what the answer holds is not known yet, and a container holds one shimmer), timed by the kit's `useSkeletonTiming` inside the list, announced through the list's own always-mounted status region with `share.dependenciesLoading` ("Checking what is included…"), and nothing else in the popover's status region SHALL repeat it. While loading, the sections' empty state and the incomplete notice SHALL NOT be shown; they appear only after loading ends. No skeleton appears for other kinds of items. A change of the section's count SHALL be announced through `share.dependenciesIncludedAnnouncement_one` / `_other` ("{{count}} item is included in the link" / "{{count}} items are included in the link") and `share.dependenciesNotSharedAnnouncement_one` / `_other` ("{{count}} item cannot be shared" / "{{count}} items cannot be shared").

When the sharer changes the access level and a new link is created, the lists SHALL stay on screen and no skeleton SHALL be drawn until the new answer arrives, because the dependencies do not depend on the access level.

The one other case is the conversation popover's checkbox (`share.includeDependenciesLabel`): the dependencies do change with it, so the lists it would leave stale SHALL NOT stay on screen. While the request that a change of the checkbox started is in flight, the conversation popover container SHALL pass the section no dependencies, so the same skeleton as the first load is drawn, timed by `useSkeletonTiming` (a fast answer draws none, a slow one draws it and keeps it for the kit's minimum time), announced once through the list's status region, with the incomplete notice and the empty state hidden. The request is tracked from the change until the first settled render after it started, so it ends with the answer or with an error and no skeleton outlives it. The checkbox stays mounted, enabled and focused, and its being offered SHALL NOT depend on the hidden lists. After a failed request the container shows what the hook reports for the failure (the error text and no lists, as for any failed request). The application popover is not affected.

#### Scenario: Skeleton while the link is created

- **WHEN** the popover opens for an application and the link takes longer than the skeleton delay
- **THEN** one dependency skeleton is drawn, its loading text is announced once and no empty state is shown

#### Scenario: A fast answer draws no skeleton

- **WHEN** the answer arrives within the skeleton delay
- **THEN** no skeleton is drawn and the loading text is never set

#### Scenario: Changing the access level keeps the lists

- **GIVEN** a loaded popover for an application with an included toolset
- **WHEN** the sharer selects "Can edit" and the new link is being created
- **THEN** the "Included in the link" section stays on screen and no skeleton is drawn

#### Scenario: Toggling the checkbox draws the skeleton

- **GIVEN** a loaded conversation popover whose lists show an agent
- **WHEN** the sharer unchecks "Also share the agents and other items this conversation uses" and the new link takes longer than the skeleton delay
- **THEN** the old lists are gone, one dependency skeleton is drawn and announced once, the checkbox stays enabled, and the new lists show after the answer once the skeleton's minimum time has passed

#### Scenario: A fast answer to the checkbox draws no skeleton

- **WHEN** the answer arrives within the skeleton delay
- **THEN** no skeleton is drawn and the new lists show

#### Scenario: A failed request after the checkbox leaves no skeleton

- **WHEN** the request started by the checkbox fails
- **THEN** no skeleton is shown, the checkbox is still offered, and the error is shown as for any failed request

### Requirement: The dependency sections are direction-, keyboard- and phone-safe

The dependency sections SHALL use logical layout properties and mirror nothing but directional icons (the rows have none), and SHALL stay in reading order for a keyboard and screen-reader user: the sections follow the link controls and are announced by their title. The slot in `libs/share` SHALL hardcode no color or typography; the sections take theirs from the publish panel's list props and the kit. On a phone-width screen the slot SHALL scroll as one block inside the popover, nothing SHALL overflow horizontally, and the link and its actions SHALL stay reachable above it. While the slot's content is taller than its cap, the slot container SHALL be a keyboard-focusable scroll region: `tabIndex` 0, `role="region"` and an accessible name, so arrow keys scroll it and the popover's Tab trap includes it. The name comes from the optional label `dependenciesRegionLabel` of `SharePopover`'s `labels` (default "What the link includes"), which the app fills with `share.dependenciesRegionLabel` in both popover containers. While the content fits, or the slot holds only visually hidden live regions, the container SHALL have no role, name or tab stop. Overflow SHALL be measured with the existing `useIsVerticallyClamped` hook of `libs/chat-shared`, which observes the container's size with a `ResizeObserver` and disconnects on unmount; the container changes size exactly when its content crosses the cap. A control inside the slot, such as the conversation popover's checkbox, stays its own tab stop.

#### Scenario: Arabic locale

- **WHEN** the popover renders in an RTL language
- **THEN** each row's icon sits at the start edge and text aligns to the start edge

#### Scenario: Phone width

- **WHEN** the popover renders at a phone width with several dependencies
- **THEN** the slot scrolls vertically inside the popover as one block, headings and rows together, and the page does not scroll horizontally

#### Scenario: Overflowing slot is a focusable region

- **GIVEN** a slot whose content is taller than its cap
- **WHEN** the sharer presses Tab from the Copy button
- **THEN** the slot container, named "What the link includes", takes focus and arrow keys scroll it, and the next Tab reaches the first control inside it

#### Scenario: Fitting slot is not a tab stop

- **GIVEN** a slot whose content fits, or that holds only visually hidden live regions
- **WHEN** the popover renders
- **THEN** the container has no `tabindex`, role or name

#### Scenario: The region follows the content

- **WHEN** the content grows past the cap and later shrinks to fit
- **THEN** the container becomes a focusable region and then a plain container again

### Requirement: The publish panel's dependency list offers a compact density and does not scroll

`PublishDependenciesList` (`libs/publish-panel`) SHALL accept an optional additive prop `density`, a value of the string enum `PublishDependenciesDensity` (`Default`, `Compact`; default `Default`). It has no scrolling prop: the list grows to its content and a host that bounds its height scrolls the whole block itself. The enum SHALL be exported from the lib's index next to `PublishDependenciesAppearance`, no existing export SHALL be renamed, and with neither prop the list SHALL render exactly as before, so the publish panels are unchanged.

In the `Compact` density the list SHALL draw, in both appearances: a 32 px icon (a 24 px file glyph); the heading in `dial-small-semi-text`; the name in `dial-small-semi-text` (`Published`) or `dial-tiny-semi-text` (`Warning`); the location and version in `dial-tiny-text`; and row padding of `py-1.5` (`Published`) or `py-1` (`Warning`). The skeleton rows SHALL follow the same icon size and padding. A typography class given as a prop (`headingClassName`, `nameClassName`, `metaClassName`, `captionClassName`, `typeClassName`) SHALL always win over the density, and the list SHALL hardcode no color.

The section and the list of rows SHALL carry no `min-h-0` or overflow class in any density or appearance.

#### Scenario: Default density is unchanged

- **WHEN** the list renders without `density`
- **THEN** its typography classes, row padding and icon sizes (32 px for `Warning`, 40 px for `Published`) are the ones it had before, and neither the section nor the list carries `min-h-0` or an overflow class

#### Scenario: Compact density in both appearances

- **WHEN** the list renders with `density` `Compact`
- **THEN** every icon is 32 px (a file glyph 24 px), the heading and names use the compact classes, the location uses `dial-tiny-text`, and the rows use `py-1.5` for `Published` and `py-1` for `Warning`

#### Scenario: An explicit typography class wins

- **WHEN** the list renders in `Compact` density with `nameClassName` set
- **THEN** the names use the given class and not the compact default

#### Scenario: The skeleton follows the compact geometry

- **WHEN** the list is loading in `Compact` density
- **THEN** the skeleton's icons are 32 px and its rows use the compact padding

#### Scenario: The list does not scroll by itself

- **WHEN** the list renders in either appearance
- **THEN** neither the section nor the rows' list carries a scrolling or `min-h-0` class

### Requirement: The sharing matrix and the recipient's access are documented

`docs/` SHALL contain a sharing document, linked from `docs/architecture.md`, with: the matrix of resource type (application and Quick App, conversation) by dependency type (file, toolset, skill, prompt, agent) stating whether it is granted, in which bucket case it is reported as not shared, and the access the recipient gets (`READ` on every dependency; the item itself and, for a conversation, its attachment files keep the permissions of the request; the schema files DIAL Core adds itself get the application's permissions, so `WRITE` under `Can edit`); the Scheduled Tasks rule (a task is a DIAL Scheduler record that belongs to its creator and is not shareable, while the conversations its runs create are shared like any conversation, which differs from the expectation in #9178 and is recorded there); the per-resource accepted-user limit of DIAL Core (default 10 for applications, toolsets and skills, unlimited for conversations and prompts, role settings can override) and that an accept that hits it fails as a whole; that the invitation lasts as long as the shortest lifetime among its resource types, so a conversation link with a dependency can expire sooner; that the grant is a snapshot taken when the link is created; that revoking an item does not revoke its dependencies; that `WRITE` includes deleting and cannot be re-shared, and why no dependency is ever granted it; that toolset credentials are not shared; that dependencies appear in the recipient's "Shared with me" lists; and that DIAL Core counts accepted users per resource across all of the sharer's links, so every conversation that uses the same application, toolset or skill shares one cap, and that the existing limit message names the conversation even when a dependency reached the limit; that DIAL Core adds the schema files of every application in the request, including a dependency application, and answers a missing application with `500`. It SHALL state what this model does not cover (the dependencies of an application one level below a conversation's agent, and of an application share's dependency applications; the existence of non-application dependencies, and hidden-entity tags on dependencies, which are checked for the conversation's model only) and that a conversation's agents are read one level further, that more resources mean more per-resource user limits, and that the same list will come from DIAL Core's dependency list once that is available.

#### Scenario: Docs validate

- **WHEN** `npm run validate:docs` runs
- **THEN** it passes with the new document and its links

### Requirement: Dependency resolution for sharing is observable and not separately gated

The feature SHALL NOT be gated behind `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES`: it applies wherever the existing share action is available. The backend SHALL log, at debug level, the number of resources granted and the number reported as not shared for each link, and SHALL NOT log tokens, resource contents or credentials. The existing warning-level log for a failed application read SHALL remain.

#### Scenario: Counts are logged without secrets

- **WHEN** a link is created for an application with two shared and one not shared dependency
- **THEN** the debug log holds the counts and no bearer token or application body
