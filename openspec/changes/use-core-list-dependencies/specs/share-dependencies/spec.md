# Spec Delta

## MODIFIED Requirements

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
