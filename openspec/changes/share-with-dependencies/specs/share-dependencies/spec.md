# Spec Delta

## Purpose

Defines what a share link grants besides the shared application or conversation, how the sharer is told which dependencies are included and which cannot be shared, which access the recipient gets on them, how a link that DIAL Core refuses is reported, and where the rule is documented.

## ADDED Requirements

### Requirement: A share link for an application or a conversation grants the item's first-level dependencies in the sharer's own bucket

When a share link is created for an application (`applications/...`) or a conversation (`conversations/...`), the backend SHALL grant, in the same DIAL Core invitation as the item, every first-level dependency of the item that lives in the sharer's own bucket. Only first-level dependencies are considered: a dependency's own references SHALL NOT be resolved or granted by the backend.

For an application the dependencies are the resources its type schema marks `dial:resource` (applications, toolsets, skills, prompts and files) together with the prompts attached as `dial-prompt` skills. For a conversation they are the applications and toolsets it runs on (its model, its assistant model and its enabled add-ons), the skills its messages use, and its attachment files. Resources in the public bucket SHALL be neither listed nor sent to DIAL Core. The existing related resources of an application (its uploaded icon) and of a conversation (its attachment files in the conversation's own bucket) SHALL still be granted.

A dependency SHALL be granted once even when it is named several times, in the schema walk and in the prompt skills, or in different percent-encodings: every url sent to DIAL Core SHALL be in the encoding DIAL Core expects, and duplicates SHALL be removed from the final set of urls, because DIAL Core refuses a request that names one resource twice.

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

- **GIVEN** an own prompt is attached as a `dial-prompt` skill and also marked `dial:resource` in the schema, the first time with a raw space in its name and the second percent-encoded
- **WHEN** a share link is created
- **THEN** the prompt appears once in the DIAL Core request, encoded

#### Scenario: Public-bucket dependency is not sent

- **GIVEN** an application refers to `toolsets/public/search`
- **WHEN** a share link is created
- **THEN** that toolset is in neither list and not in the DIAL Core request

#### Scenario: Second-level dependency is not granted by the backend

- **GIVEN** an own application the shared application uses refers to an own skill itself
- **WHEN** a share link is created for the shared application
- **THEN** the request contains the dependency application and not its skill

#### Scenario: Items without dependencies are unchanged

- **WHEN** a share link is created for a toolset, a skill, a prompt or a project
- **THEN** the backend reads neither an application nor a conversation and the DIAL Core request is the one it was before

### Requirement: Dependencies the sharer cannot grant are reported as not shared and never block the link

A first-level dependency that is not in the sharer's own bucket SHALL NOT be sent to DIAL Core, because DIAL Core refuses an invitation that mixes owners and the sharer cannot grant access to someone else's resource. It SHALL be reported in the answer's `notShared` list with the reason `notOwned`, and link creation SHALL continue.

#### Scenario: Skill in another user's bucket

- **GIVEN** an application refers to an own toolset and to a skill in another user's bucket
- **WHEN** a share link is created
- **THEN** the link is created, the toolset is in `shared` and the skill is in `notShared` with reason `notOwned`, and the DIAL Core request contains no resource of the other bucket

#### Scenario: Attachment file left behind by a duplicated conversation

- **GIVEN** a conversation duplicated from a shared one still refers to a file in the original author's bucket
- **WHEN** a share link is created for it
- **THEN** that file is in `notShared` with reason `notOwned`, as it was silently dropped before this change

### Requirement: Dependencies are granted the access level of the item

Every resource the backend adds to the invitation besides the item itself (toolsets, skills, prompts, applications, the application icon, and the attachment files of a conversation) SHALL receive the same permissions as the item: `READ` for a link with `Can view`; `READ` and `WRITE` for a link with `Can edit`. This is the rule DIAL Core already applies to the files of an application's schema, which it adds itself with the application's permissions; the backend SHALL NOT send those files, so DIAL Core's own grant is the only one. A conversation link is view-only, so its dependencies are always `READ`.

`WRITE` in DIAL Core includes deleting the resource; a recipient can never re-share `WRITE`. The consequence for the sharer SHALL be visible before the link is copied: while `Can edit` is selected, the "Included in the link" description says that people with the link can edit these items (see the popover requirement).

#### Scenario: Edit access on an application

- **GIVEN** an application with an own toolset, an own prompt and an own agent
- **WHEN** a share link with `Can edit` is created
- **THEN** the application and each of the three dependencies have `READ` and `WRITE`

#### Scenario: View access on an application

- **WHEN** a share link with `Can view` is created for an application with dependencies
- **THEN** the application and every dependency have `READ` only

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

Each dependency has the shape the publish dependency endpoints already use (`id`, `name`, optional `version`, `type` of `application`, `toolset`, `prompt`, `skill` or `file`, and `location`). `shared` holds every dependency of the item that is in the sharer's own bucket and covered by the invitation, including the files of an application that DIAL Core adds itself, and is ordered as the dependencies were found. The application icon is granted but is not a dependency and is not listed. `shared` and the DIAL Core request SHALL be produced from one set, so the list can never name a resource that was not granted; the files DIAL Core adds from the schema of a dependency application (second level) are the one exception, are granted and are not listed.

`isComplete` SHALL be `false` when the dependencies of an application could not be fully read (see the failure requirement) and `true` otherwise. An item with no dependencies SHALL be answered with both lists empty and `isComplete: true`.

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

The `url` of the answer SHALL carry the item's id in an `item` query parameter (percent-encoded), because the invitation holds several resources and DIAL Core does not keep their order. The invitation page SHALL pass that value to the accept request as the optional `itemId` query parameter (see the accept requirement of `conversation-share`). A link without `item`, created before this change, SHALL keep working through the previous way of choosing the item.

#### Scenario: Link carries the item

- **WHEN** a link is created for `conversations/bucket-1/Chat`
- **THEN** the returned `url` ends with `?item=conversations%2Fbucket-1%2FChat`

#### Scenario: Recipient lands on the shared item

- **GIVEN** an invitation that holds an application, its toolset and its agent
- **WHEN** the recipient opens the link and the page accepts with `itemId` of the application
- **THEN** the recipient is taken to the application, not to the toolset or the agent

#### Scenario: Old link without a hint

- **WHEN** a recipient opens a link that has no `item` parameter
- **THEN** the item is chosen as before and the page behaves as it did

### Requirement: A failure reading an application's dependencies does not block the link; a failure reading a conversation still does

Reading the application and its schema before sharing SHALL stay best-effort: if the application cannot be read, the link SHALL be created with the application alone; if only its schema cannot be fetched, the link SHALL still carry the prompts attached as `dial-prompt` skills and the icon, which come from the application body, and no schema-driven dependencies. In both cases the failure SHALL be logged as a warning without any token and the answer SHALL carry `isComplete: false` (with empty lists when the application could not be read). Reading the conversation SHALL stay fail-closed as it is today: a failed or empty read fails link creation through the existing DIAL error mapping and DIAL Core is not called with an incomplete set.

#### Scenario: Application schema cannot be fetched

- **GIVEN** an application with an own prompt attached as a `dial-prompt` skill
- **WHEN** its type schema cannot be fetched while a link is created
- **THEN** the link is created with the application and the prompt, a warning is logged and the answer has `isComplete: false`

#### Scenario: Application cannot be read

- **WHEN** DIAL Core fails the application read
- **THEN** the link is created with the application alone and the answer has `isComplete: false` with empty lists

#### Scenario: Conversation read fails

- **WHEN** DIAL Core fails the conversation read
- **THEN** link creation fails and DIAL Core is not asked to share

### Requirement: A link that DIAL Core refuses because of a dependency is reported as an error that names it

DIAL Core reads every application of an invitation request, including a dependency application, and refuses the whole request when that application does not exist, when one of its schema files does not exist, or when one of its schema files is public or in another bucket. When the request contained at least one dependency application and DIAL Core answers `400` or `404`, `POST /api/v1/share` SHALL NOT create a link and SHALL NOT retry without the dependencies. It SHALL answer `422` with `{ "code": "shareDependencyNotFound" | "shareDependencyRejected", "resourceUrl"?: string }`: `shareDependencyNotFound` for `404`, `shareDependencyRejected` for `400`, and `resourceUrl` only when the resource can be taken from DIAL Core's message. The backend SHALL build the response itself and never forward DIAL Core's message. A refusal of a request with no dependency application, and every other status, SHALL keep the existing error mapping.

#### Scenario: Dependency agent was deleted

- **GIVEN** a conversation whose model is an own application that no longer exists
- **WHEN** a link is created and DIAL Core answers `404`
- **THEN** the answer is `422` with `code: shareDependencyNotFound` and the application as `resourceUrl`, and no link exists

#### Scenario: Agent with a file outside the sharer's bucket

- **GIVEN** an own agent application whose schema names a public file
- **WHEN** a link is created for a Quick App that uses it and DIAL Core answers `400` with `All files in the application <agent url> should belong to a requester`
- **THEN** the answer is `422` with `code: shareDependencyRejected` and the agent's url as `resourceUrl`

#### Scenario: The message names no resource

- **WHEN** DIAL Core's message holds no resource url
- **THEN** `resourceUrl` is absent and the code is still set

#### Scenario: No dependency application in the request

- **WHEN** DIAL Core answers `400` to a request that holds the item and toolsets only
- **THEN** the answer is mapped as before

### Requirement: The share popover shows the dependency sections its host supplies

`SharePopover` SHALL accept an optional slot (`dependenciesSlot`) and render it at the bottom of its content, after the expiry note, in a container that scrolls when it is taller than the popover allows, so the link and its actions stay at the top. The popover knows nothing about what the slot holds. The host application SHALL fill it, for an application and for a conversation (both the catalog and the conversation popover containers), with two sections fed by the answer:

- **Included in the link**, shown when `shared` is not empty: the publish panel's `Published` row layout (type label over the name, icon, no per-row reason). Title `share.dependenciesIncludedTitle` ("Included in the link"). Description while `Can view` is selected: `share.dependenciesIncludedDescription` ("People who open the link also get access to these items, so this {{entity}} works for them."); while `Can edit` is selected: `share.dependenciesIncludedDescriptionEdit` ("People with the link can also view and edit these items, so this {{entity}} works for them."). The description follows the selected access level at once, before the new link arrives.
- **Not shared**, shown when `notShared` is not empty: the publish panel's `Warning` layout. Title `share.dependenciesNotSharedTitle` ("Not shared"); description `share.dependenciesNotSharedDescription` ("These items belong to other people, so you cannot share them. This {{entity}} may not work fully for people who open the link.").

`{{entity}}` is the existing noun keys `publish.dependenciesEntityApplication` and `publish.dependenciesEntityConversation`. When `isComplete` is `false` the host SHALL show, instead of the two sections, a kit `Notification` with `share.dependenciesIncompleteNotice` ("We couldn't check what this {{entity}} depends on. Some items may not be shared."). Row type labels reuse `publish.dependenciesType*`. A section is not rendered for an empty list, and an item with no dependencies shows nothing new. The Quick-App-only note `share.nestedItemsNote` SHALL no longer be passed by the app and its key SHALL be removed; `SharePopover` keeps its optional `nestedItemsNote` label for other hosts.

The visual design is a first pass built from the publish panel's list and the kit's notification; it has no mockup yet.

#### Scenario: Included and not shared together

- **GIVEN** an answer with one shared toolset and one not shared skill
- **WHEN** the popover renders
- **THEN** both sections show, each with its row, below the expiry note, and the copy button is available

#### Scenario: Edit access changes the description

- **GIVEN** a loaded popover for an application with an included toolset
- **WHEN** the sharer selects "Can edit"
- **THEN** the "Included in the link" description reads that people with the link can view and edit these items

#### Scenario: Nothing to show

- **GIVEN** an answer with both lists empty and `isComplete: true`
- **WHEN** the popover renders
- **THEN** neither section nor a notice is rendered

#### Scenario: Incomplete answer

- **GIVEN** an answer with `isComplete: false`
- **WHEN** the popover renders
- **THEN** the notice is shown and neither section is rendered

#### Scenario: A conversation popover

- **WHEN** the popover is opened for a conversation
- **THEN** the sections use the noun "conversation" in their descriptions

### Requirement: The popover explains a link that was refused because of a dependency

When link creation fails with `shareDependencyNotFound` or `shareDependencyRejected`, the popover SHALL show an error in place of the link that names the resource and says what to do:

- `share.errorDependencyNotFound` ("Can't create the link: {{name}}, which this {{entity}} uses, no longer exists. Remove it from the {{entity}} and try again.") and `share.errorDependencyNotFoundUnnamed` ("Can't create the link: an item this {{entity}} uses no longer exists. Remove it from the {{entity}} and try again.");
- `share.errorDependencyRejected` ("DIAL Core can't share {{name}}, which this {{entity}} uses. Check its files and settings, or remove it from the {{entity}}.") and `share.errorDependencyRejectedUnnamed` ("DIAL Core can't share an item this {{entity}} uses. Check its files and settings, or remove it from the {{entity}}.").

`{{name}}` is the display name taken from `resourceUrl`. Any other error keeps the existing `share.errorTitle` text.

#### Scenario: Missing agent is named

- **GIVEN** the answer is `422` with `code: shareDependencyNotFound` and `resourceUrl` of an application named `Helper`
- **WHEN** the popover renders
- **THEN** it shows the not-found text with "Helper" and no link

#### Scenario: Unknown cause keeps the generic text

- **WHEN** link creation fails with any other error
- **THEN** the popover shows `share.errorTitle` as before

### Requirement: The dependency sections load as one skeleton with the link

While the link is created, the host SHALL show, for an application or a conversation, one `PublishDependenciesList` skeleton in the slot in place of the sections (what the answer holds is not known yet, and a container holds one shimmer), timed by the kit's `useSkeletonTiming` inside the list, announced through the list's own always-mounted status region with `share.dependenciesLoading` ("Checking what is included…"), and nothing else in the popover's status region SHALL repeat it. While loading, the sections' empty state and the incomplete notice SHALL NOT be shown; they appear only after loading ends. No skeleton appears for other kinds of items. A change of the section's count SHALL be announced through `share.dependenciesIncludedAnnouncement_one` / `_other` ("{{count}} item is included in the link" / "{{count}} items are included in the link") and `share.dependenciesNotSharedAnnouncement_one` / `_other` ("{{count}} item cannot be shared" / "{{count}} items cannot be shared").

When the sharer changes the access level and a new link is created, the lists SHALL stay on screen until the new answer arrives, because the dependencies do not depend on the access level.

#### Scenario: Skeleton while the link is created

- **WHEN** the popover opens for an application and the link takes longer than the skeleton delay
- **THEN** one dependency skeleton is drawn, its loading text is announced once and no empty state is shown

#### Scenario: A fast answer draws no skeleton

- **WHEN** the answer arrives within the skeleton delay
- **THEN** no skeleton is drawn and the loading text is never set

#### Scenario: Changing the access level keeps the lists

- **GIVEN** a loaded popover for an application with an included toolset
- **WHEN** the sharer selects "Can edit" and the new link is being created
- **THEN** the "Included in the link" section stays on screen

### Requirement: The dependency sections are direction- and keyboard-safe

The dependency sections SHALL use logical layout properties and mirror nothing but directional icons (the rows have none), and SHALL stay in reading order for a keyboard and screen-reader user: the sections follow the link controls and are announced by their title. The slot in `libs/share` SHALL hardcode no color or typography; the sections take theirs from the publish panel's list props and the kit.

#### Scenario: Arabic locale

- **WHEN** the popover renders in an RTL language
- **THEN** each row's icon sits at the start edge and text aligns to the start edge

### Requirement: The sharing matrix and the recipient's access are documented

`docs/` SHALL contain a sharing document, linked from `docs/architecture.md`, with: the matrix of resource type (application and Quick App, conversation) by dependency type (file, toolset, skill, prompt, agent) stating whether it is granted, in which bucket case it is reported as not shared, and the access the recipient gets (the item's own level on every dependency, `READ` for a conversation); the Scheduled Tasks rule (a task is a DIAL Scheduler record that belongs to its creator and is not shareable, while the conversations its runs create are shared like any conversation, which differs from the expectation in #9178 and is recorded there); the per-resource accepted-user limit of DIAL Core (default 10 for applications, toolsets and skills, unlimited for conversations and prompts, role settings can override) and that an accept that hits it fails as a whole; that the invitation lasts as long as the shortest lifetime among its resource types, so a conversation link with a dependency can expire sooner; that the grant is a snapshot taken when the link is created; that revoking an item does not revoke its dependencies; that `WRITE` includes deleting and cannot be re-shared; that toolset credentials are not shared; that dependencies appear in the recipient's "Shared with me" lists; and that DIAL Core adds the schema files of every application in the request, including a dependency application. It SHALL state what this model does not cover (second-level dependencies, existence of non-application dependencies) and that the same list will come from DIAL Core's dependency list once that is available.

#### Scenario: Docs validate

- **WHEN** `npm run validate:docs` runs
- **THEN** it passes with the new document and its links

### Requirement: Dependency resolution for sharing is observable and not separately gated

The feature SHALL NOT be gated behind `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES`: it applies wherever the existing share action is available. The backend SHALL log, at debug level, the number of resources granted and the number reported as not shared for each link, and SHALL NOT log tokens, resource contents or credentials. The existing warning-level log for a failed application read SHALL remain.

#### Scenario: Counts are logged without secrets

- **WHEN** a link is created for an application with two shared and one not shared dependency
- **THEN** the debug log holds the counts and no bearer token or application body
