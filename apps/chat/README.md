# Chat Application

## Custom Core API operations adapter

`apps/chat/src/server-api/custom-api.api.ts` exports `callCustomApiOperation(id, signal?)`,
a thin adapter over the generated `customApiApi.getCustomApiOperationRaw` (see
`libs/chat-api-client/README.md#custom-core-api-operations`) for the
deployment-configured, disabled-by-default BFF bridge documented in
`apps/chat-api/README.md#custom-core-api-operations`. It decodes the response
envelope's `data` field as `unknown` by reading `.raw.json()` directly, rather
than trusting the generated client's `{ [key: string]: unknown }` typing,
because the real value may be any JSON value — array, object, string, number,
boolean, or null.

This parent change ships no UI, no React state, and no startup request for
this adapter — it exists so a future client-specific change can call
`callCustomApiOperation` and add its own domain validation, presentation,
loading/error handling, and tests. `signal` supports cancellation the same way
other adapters in this folder do; there is no retry and no cache (every call
reaches the BFF, which itself applies no cache). The BFF accepts no query or
request body for this operation in v1 — parameterized calls and writes are a
separate, not-yet-built contract extension. Local BFF concurrency bounds
(32 total / 4 per caller in-flight) are independent of whatever business rate
limit Core's own configured Route enforces; see the BFF README for both.

## Manual scheduled-task runs

The feature-gated task detail page can start the saved task definition with
**Start now**. It sends one bodyless request and immediately prepends the
server-accepted run to History; it does not edit, resume, or otherwise change
the saved schedule. A completed one-time trigger or an expired recurring
window only ends automatic scheduling: a non-deleted task can still be run
manually.

While the returned run is in progress, the page checks its status every two
seconds for at most 70 seconds. The ordinary History refresh and its pagination
remain intact. A delayed or unavailable status keeps the last confirmed row and
offers a GET-only status refresh; the app never retries the non-idempotent start
request automatically. A credential-stage failure displays the existing
offline-credentials sign-in flow. Completing that sign-in leaves the failed row
in History and requires a new explicit Start now activation.

The 70-second observation deadline also cancels a pending status read. Returning
to a visible tab respects a Scheduler retry delay. A newly observed credentials
failure rechecks the route's credentials state, and a failed initial History
load retains its retry action alongside any accepted manual run.

Run history refreshes the shared conversation list to discover each chat's unread
state. Start now also refreshes it when a conversation first appears or its run
status changes, so a new manual run shows as unread without reloading the page.
Opening the chat from task History, sources History, the conversation panel, or a
direct URL marks it viewed, including when the panel is closed. Pending and
successful viewed writes survive stale list responses for the current user;
failed writes restore unread state and can be retried by leaving and reopening
the chat.
Rapidly opening several run chats queues their viewed writes within the current
app instance; older list responses cannot replace a newer successfully loaded
conversation snapshot. A newer failed request does not discard an older success.

### Unread dot for regular chats

A regular chat shows the unread dot when its answer arrived while the user was
not looking at it. The backend reports `isUnread: true` for a chat in the user's
own bucket that was updated after a one-time read-before baseline
(`.client_data/.conversations-read-baseline.json`, created by the first list
request) and is not in the viewed ids (`.client_data/.viewed-conversations.json`).
Older chats are read by condition, nothing is migrated; scheduled runs keep their
own viewed file.

- Starting a generation (send, regenerate, edit) marks the chat unread in the
  local list at once, and the server removes it from the viewed ids when the
  completion starts.
- The open conversation never shows the dot, so watching a chat generate shows no
  dot, and leaving it mid-stream shows the dot immediately.
- The conversation page marks an open unread chat viewed once it has loaded and
  its stream is not running; returning to a chat that is still generating writes
  nothing, and the chat is marked when the stream ends while it is open. Leaving
  mid-stream never marks it. The panel's active-conversation sync only marks
  scheduled runs.
  A failed recovery of a generating chat keeps it unread, and a viewed write
  queued when a generation starts in that chat is dropped.
- Renaming a read chat keeps it read. A failed viewed write leaves a regular chat
  read locally; the next list that still reports it unread retries once.

History and Start now pass expected chat ids to
`ConversationsContext.refreshConversations(expectedIds?)`. Missing chats get up to
five additional list requests, two seconds apart after each request settles.
These requests share a retry queue in the provider and continue after a run
finishes or the user navigates to its chat. Discovery stops when metadata arrives,
the retry budget is exhausted, the user changes, or the provider unmounts.
An ordinary refresh without expected ids does not start retries.

## Scheduled task skills

Create/edit compose the reusable skills field into the scheduled-task form.
The field matches the model/agent input: search and favorites open in a desktop
dropdown or mobile bottom sheet, Browse opens the skill catalog, and the trailing
clear button removes the selected skill. Favorites come from the existing
personal, shared, and public skills collections and favorites context.
Task-form favorite rows omit the hover tooltip and View details action.
Skill selection is always available. Support comes from the draft model's
deployment entry, independent of chat's active model. Missing/false support
blocks saving a skill and immediately shows the shared chat message. Typed
BFF validation errors preserve the form; deployment-not-found errors do not
replace it with the missing-task page. A change in deployment skill support
clears a stale server capability error and revalidates the current draft,
allowing retry when support recovers without requiring the user to reselect
the model or skill.

Detail and conversation task summaries show a resolved skill name, falling
back to its full reference only after a temporary metadata error. Skill names
remain hidden until all selected references finish resolving, avoiding a flash
of raw resource paths.
Metadata responses 400, 403 and 404 mark the reference unavailable: previews
show the decoded final path segment followed by ` (unavailable)` in the error
text color, with the tooltip ?The skill has been deleted or access revoked?.
Unavailable skills use a pointer cursor; the tooltip is also available on keyboard focus.
HTTP 400 is included because this metadata endpoint returns it for deleted
skills as well. Availability is not cached for the whole session: changing
the selection or reopening the editor retries metadata for missing references.
Removing and re-adding a reference also retries if it is selectable again;
a deleted skill absent from the catalog cannot be re-added from the dropdown.
Model/agent previews similarly wait for the deployment catalog, then mark a
missing deployment with a short name, ` (unavailable)`, error text, a pointer
cursor, and ?The model or agent has been deleted or access revoked?. Catalog
failures do not imply deletion. Matching supports IDs, references and encoded
application names. The conversation panel continues to show the run?s model. These
lookups belong to app adapters; the libraries receive resolved values and
callbacks.

The AI DIAL Chat frontend — a React 19 single-page application served by
`apps/chat-api`. It is the user-facing surface for conversations, the entity
catalog, prompts, skills, scheduled tasks, publishing, sharing, and file
management, all backed by DIAL Core through the chat API.

For the structural map of the whole workspace — module boundaries, context
inventory, backend domains, SSE streaming, theming token flow — see
[`docs/architecture.md`](../../docs/architecture.md). This file covers what is
specific to running and developing `apps/chat`.

## Conversation reload recovery

After a reply finishes, the conversation page and application preview reload
the server's conversation. If that read fails, the received answer stays on
screen with a separate "Couldn't refresh this conversation" notification.
"Retry loading" repeats the read; it does not regenerate or save the answer.
The action is disabled while reading or generating, and successful
reconciliation clears the notification. Explicit backend save failures and
reads returning an unresolved empty placeholder still use the unsaved-answer
warning. A failed read alone establishes neither success nor failure of saving.

## Feature loading

The app uses automatic chunk splitting, UI Kit `/grid` and `/editors` imports,
the shared `/file-manager` entry and lazy conversation and pinned-project
publishing panels. Heavy feature engines load when their features are
activated.

Six things keep them off the first paint:

- Every lib declares `sideEffects` in its `package.json` (CSS/SCSS only, or
  `false`), so importing one symbol from a lib's root barrel does not keep
  every other module of that barrel.
- `vite.config.mts` gives `ag-grid-*` and `@epam/ai-dial-react-file-manager`
  their own chunk groups (`build.rolldownOptions.output.codeSplitting`), so
  small shared modules are never co-located with them. Everything else the
  entry imports statically (the `$initial` tag) goes into two chunks,
  `vendor` (third-party JS) and `app-shell` (app and lib modules plus every
  stylesheet the entry imports), so a cold load fetches a handful of files and
  one stylesheet instead of ~150 module preloads and a dozen render-blocking
  stylesheets. That stylesheet keeps the dev server's cascade order: Inter,
  kit, file manager, CSS Modules, Tailwind, `styles.scss`.
- Conversation messages are lazy (`ConversationMessageItemLoader`,
  `src/utils/conversation-message-loader.ts`): the message bubbles, stages and
  citations carry the markdown engine, which the home page — a conversation
  without messages — never renders. `app.tsx` fetches the chunk at once on any
  other entry route, where messages can be the LCP element, and after the page
  has loaded on `/`; once loaded, a message renders without suspending.
- Closed lazy overlays (the sources panel, the attachment canvas, the sign-in
  interrupt dialog, the onboarding tour, the model and prompt catalogs, the
  skill details panel) mount, still closed, only at the first idle period after
  both the document `load` event and the conversation view's first commit
  (`markFirstScreenRendered`, with a 3 s fallback after `load`), or earlier if
  they open first (`useDeferredOverlayMount`, `src/utils/load-idle.ts`). A
  mounted `lazy()` component downloads its chunk even while it renders nothing,
  so mounting them at page load fetched their chunks alongside the home route's.
- `public/boot-prefetch.js`, inlined into the `index.html` head, sends
  `GET /api/v1/auth/me`, `/api/v1/client-config?appId=ai-dial-chat` and
  `/api/v1/user-config` while the bundle downloads.
  `createBootPrefetchFetch` (`src/server-api/boot-prefetch.ts`) is the generated
  client's `fetchApi`. The first GET of each of these URLs within 10 s takes the
  early response instead of a second request, and every later request goes to
  the network. The load right after a logout sends none of them.
- Inter is self-hosted through `@fontsource-variable/inter`, imported in
  `main.tsx`; the page loads no third-party stylesheet. `index.html` preloads
  the Latin subset, which every page draws, so the font request starts with the
  document instead of after the stylesheet; Vite rewrites the link to the same
  hashed file the stylesheet references.

## Celebration events

Set `UI_EVENT=halloween` or `UI_EVENT=new-year` on chat-api to select an event.
`none` or an omitted value disables events. The former `HALLOWEEN_ENABLED`
setting and `features.halloweenEnabled` flag are removed. Deploy the frontend
and backend together when migrating that setting. Event selection uses the
existing client-config refresh lifecycle; it is not a calendar scheduler.

Each user can turn the event off or on with the **Seasonal celebrations**
switch in Settings → Preferences. A saved choice is stored per browser under
the `celebrationsEnabled` `localStorage` key (`useCelebrationPreference`).
Until the user saves one, the switch follows the operator default
`config.celebrationsEnabledByDefault` (`UI_EVENT_ENABLED_BY_DEFAULT` on
chat-api, on unless set to `false`, `0` or `no`), which is read live and never
written to storage. The switch is shown only while
an event is configured and the host does not hide user settings.

Only `/` renders event decoration and intercepts its optional secret phrase.
Existing conversations send text normally. The current modules are:

| Event       | Click scenes                                                                                                                | Secret phrase                                                                           |
| ----------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `halloween` | Ghosts, connected web, bats, cat, witches, ghost train, portal, ravens, candy rain, invisible paw prints, dancing skeletons | `trick or treat` → random descending spiders, cauldron, mimic, pumpkin bowling or mummy |
| `new-year`  | Snow, confetti, flying sleighs                                                                                              | `happy new year` → confetti                                                             |

The celebrations themselves live in
[`@epam/ai-dial-celebrations`](../../libs/celebrations/README.md), which documents
every scene, decoration behavior and the runtime. The app only adapts itself to
the library in [`CelebrationHost`](src/context/CelebrationHost.tsx): it passes the
configured event on `/` once the user config is ready and the celebrations preference is on, the navigation key as the
reset key, labels translated from the existing `halloween.*` and `newYear.*` keys,
the success toast as the notification sink, `useIsMobile`, and the composer,
starter-list and history-panel anchors. The app keeps every scene enabled.

### Adding an event

1. Add the event to the library as a new entry point; see the library README.
2. Register its loader in `EVENTS` and its translated labels in
   [`CelebrationHost`](src/context/CelebrationHost.tsx), adding the keys to
   `translation-keys.ts` and `en.json`.
3. New IDs require no backend enum, provider, header or composer changes.

## Content Security Policy

Production HTML is served by `chat-api` with a fresh style nonce. Vite inserts
the nonce placeholder and metadata. The app-owned build adapter in
`tools/vite/csp-nonce.mjs` adds that nonce to style elements created by the
installed OOXML, UI Kit, and file-manager distributions and the local overlay
style helper. This covers their independently bundled grid runtimes without
loading those features eagerly. It does not patch browser DOM APIs or authorize
HTML-supplied styles. Published libraries remain independent of this host
configuration.

Deploy this build together with the backend. See the backend's
[CSP rollout and reporting settings](../chat-api/README.md#content-security-policy).
Legacy builds without the nonce marker need an explicit `CSP_MODE=report-only` and log a
startup warning; the default `enforce` mode rejects them at startup.
The Vite development server does not enforce the production policy; validate
using built assets served by the backend before enabling enforcement.

Run `npm exec -- nx run @epam/chat:test-csp-browser` to build a fixture with the
actual application Vite configuration and check the installed UI Kit grid, file
manager, PDF/DOCX/XLSX previews, and rejected injections in Chromium under strict CSP.
The image tests count requests to loopback HTTPS servers in both CSP modes,
verify delivery of image violations from the shell and sandbox, and render
messages without CSP to check the client independently. They need OpenSSL
on PATH and Playwright Chromium (`npm exec -- playwright install chromium`).
To use a local Chrome installation, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`
to its executable before running the target.

## Features

### Conversations

- Streaming assistant responses over SSE, with agent processing stages shown live
- Message editing, regeneration, copy, like/dislike, and per-message actions
- Attachments — upload, drag-and-drop, clipboard paste, and an inline viewer for
  images, PDFs, code, JSON, markdown, and plain text
- Citations and source panels for retrieval-grounded answers
- Conversation history sidebar with search, grouping, tabs, and renaming
- Import/export queue for moving conversations in and out
- LLM-assisted conversation naming when the backend enables a utility model

### Voice dictation

With voice input enabled, the microphone button (`Dictate` tooltip) records one complete audio file. Nothing
is uploaded or recognized during capture. After Stop, the microphone is released,
the complete file is validated against `TRANSCRIBE_SIZE_LIMIT_BYTES` and uploaded
once, and its transcription is appended to the existing draft. The configured ASR
deployment takes precedence over the selected audio-capable model. Audio is not
added to the message attachment tray, and the message is not sent automatically.

The waveform replaces the textarea during recording and processing in both voice
modes. Keyboard text entry is unavailable; the existing draft is preserved. After
recognition the textarea returns and receives focus. Cancellation aborts pending
requests and ignores late results; cancellation and errors preserve the draft.

`Record voice` in the add menu, immediately before Chat settings, records an audio
attachment without calling transcription. It is available when the selected model
accepts audio, attachments and voice input are enabled, and the assistant is not
streaming. Its file uses the existing attachment validation/upload pipeline.
Configured ASR can enable Dictate even for a model that cannot accept audio files.

Temporary recognition failures (HTTP 429, 502, 503, 504) get up to two retries of
the same uploaded file. The app honors `Retry-After`; without it, 429/503 wait
30 then 60 seconds, and 502/504 wait 2 then 4 seconds. Total retry waiting is
limited to 90 seconds per recording. A longer requested delay ends processing
with an unavailable message. Cancellation aborts both requests and retry timers.

### Entities and authoring

- Catalog of models, applications, tools, prompts, and skills, with favorites,
  topic filtering, and grid/list views
- Editors for applications, toolsets, custom apps, prompts, and skills
- Prompt selection and parameter substitution directly in the composer
- Scheduled tasks — create, edit, inspect run history (feature-gated)
- Publishing to shared folders and share-by-link with recipient management
- DIAL file manager for browsing personal, shared, and organization files

### Platform

- OIDC login through the backend BFF, with a session cookie and transparent
  token refresh; interactive toolset sign-in during a completion
- Overlay mode — the whole app can run embedded in a host page over the
  `postMessage` protocol from `@epam/ai-dial-chat-overlay`
- Runtime theming from `/api/themes`, applied as CSS custom properties
- Server-driven UI feature toggles, announcement banner, and footer message
- Mobile-first responsive layout with bottom sheets and a mobile nav bar
- Internationalization through `react-i18next`, with RTL direction switching

## Prerequisites

- Node.js 24 or higher
- npm 11 or higher
- A running `apps/chat-api` instance (the frontend has no direct DIAL Core access)

## Getting Started

### 1. Install Dependencies

From the root of the monorepo:

```bash
npm install
```

### 2. Development Mode

The frontend calls the API through a relative `/api` prefix, so start both:

```bash
npm run start:all
```

Or serve the frontend alone against an already-running API:

```bash
npm exec nx serve chat
```

The application will be available at `http://localhost:4207`.

### 3. Production Build

```bash
npm exec nx build chat
```

The built files are output to `apps/chat/dist/` and served by `chat-api` in
production — every route except `/api/*` falls through to the SPA.

## Project Structure

```
apps/chat/
├── src/
│   ├── app/                     # Root component, routing, layout shell
│   ├── components/              # Feature components (see below)
│   ├── constants/               # Route helpers, translation keys, feature keys
│   ├── context/                 # React context providers (see below)
│   ├── hooks/                   # Shared hooks
│   ├── i18n/                    # i18n configuration and locale JSON
│   ├── models/                  # App-level domain models
│   ├── pages/                   # Route-level pages
│   ├── server-api/              # Backend adapters — the only REST-aware layer
│   ├── styles/                  # Global CSS and MCP App UI variables
│   ├── tests/                   # App-level tests (routes, router)
│   ├── types/                   # Enums and shared types (incl. ROUTES)
│   ├── utils/                   # App-level utilities
│   ├── main.tsx                 # Entry point — mounts the data router
│   ├── app-routes.tsx           # buildAppRoutes: the splat route tree
│   ├── AppRoot.tsx              # Provider stack and top-level <Routes>
│   ├── tailwind.css             # Tailwind entry
│   └── styles.scss              # Global styles
└── README.md                    # This file
```

Most UI is composed from the workspace libraries in `libs/*` — this app supplies
the data, translated strings, and callbacks they need. See the
[Libraries table](../../README.md#libraries) for what each one owns.

### Routes

Route paths are declared once in the `ROUTES` enum
(`src/types/routes.ts`) — the one exception is `/overlay-close`, declared in
`AppRoot.tsx`; build parameterized paths with the helpers in
`src/constants/routes.ts` rather than by string concatenation.

| Route                                 | Page                                                                                       |
| ------------------------------------- | ------------------------------------------------------------------------------------------ |
| `/`                                   | Active conversation (or the new-chat composer)                                             |
| `/conversations/:id`                  | A specific conversation                                                                    |
| `/conversations/shared/:invitationId` | Accept a shared-conversation invitation                                                    |
| `/catalog`                            | Entity catalog                                                                             |
| `/catalog/shared/:invitationId`       | Accept a shared-entity invitation                                                          |
| `/apps-editor`                        | Application editor                                                                         |
| `/toolset-editor`                     | Toolset editor                                                                             |
| `/toolset-editor/callback`            | Registered OAuth redirect for toolset IdPs                                                 |
| `/custom-app-editor`                  | Custom application editor                                                                  |
| `/prompt-editor`                      | Prompt editor                                                                              |
| `/skill-editor`                       | Skill editor                                                                               |
| `/auth/toolset-signin`                | Interactive toolset sign-in                                                                |
| `/files`                              | DIAL file manager                                                                          |
| `/settings`, `/settings/:tab`         | Settings page with its tab rail                                                            |
| `/usage`                              | Usage page (limits and spend)                                                              |
| `/projects`                           | Projects list (feature-gated)                                                              |
| `/projects/new`                       | Create a project                                                                           |
| `/projects/view/:bucket/*`            | Project view                                                                               |
| `/projects/edit/:bucket/*`            | Edit a project                                                                             |
| `/projects/chat/:bucket/*`            | A conversation inside a project                                                            |
| `/projects/shared/:invitationId`      | Accept a shared-project invitation                                                         |
| `/scheduled-tasks`                    | Scheduled tasks list (feature-gated)                                                       |
| `/scheduled-tasks/new`                | Create a scheduled task                                                                    |
| `/scheduled-tasks/:scheduleId`        | Scheduled task detail and run history                                                      |
| `/scheduled-tasks/:scheduleId/edit`   | Edit a scheduled task                                                                      |
| `/login`                              | Login entry point                                                                          |
| `/overlay-close`                      | Closes the overlay's external sign-in window (declared in `AppRoot.tsx`, outside `ROUTES`) |

Project chat IDs are `projects/{bucket}/{projectPath}/.conversations/{name}`.
Build their links with `getProjectConversationRoute`; the resulting route is
`/projects/chat/{bucket}/{projectPath}/.conversations/{name}` with each segment
URL-encoded. Former `conversations/` project-chat links are not aliases. BFF
endpoints remain under `/api/v1/projects/:id/conversations`.

This is an intentional compatibility break for project chats created by the
`conversations/` implementation shipped in 1.3.x and 1.4.x with
`PROJECTS_ENABLED` on. After upgrading, those chats are not listed or counted,
and their old links cannot be opened in Chat. Their files remain in Core and
in the project's ZIP download, but cannot be opened or deleted individually
through the project-chat UI. There is no automatic migration or legacy-folder
fallback; the BFF, frontend and reusable hooks must be upgraded together.

Pages are lazy-loaded behind `Suspense` and wrapped in a `RouteErrorBoundary`,
so a failure in one route does not take the shell down.

### Contexts

State that spans routes lives in providers under `src/context/`:

| Context                         | Owns                                                                 |
| ------------------------------- | -------------------------------------------------------------------- |
| `AppConfigContext`              | Server-resolved app configuration                                    |
| `UiFeaturesContext`             | Enabled UI feature flags                                             |
| `UserConfigContext`             | Per-user persisted preferences                                       |
| `ThemeContext`                  | Active theme and its CSS custom properties                           |
| `ConversationsContext`          | Conversation list, selection, and mutations                          |
| `ConversationPanelContext`      | Sidebar panel state                                                  |
| `GenerationContext`             | In-flight generation and streaming state                             |
| `DeploymentsContext`            | Models, applications, and their capabilities                         |
| `PromptsContext`                | Prompts and favorites                                                |
| `SkillsContext`                 | Skills                                                               |
| `FavoriteApplicationsContext`   | Favorited applications                                               |
| `SourcesSidebarContext`         | Conversation sources panel                                           |
| `ActiveScheduledTaskContext`    | The scheduled task being viewed or edited                            |
| `ClientChannelContext`          | Server-initiated interactions (toolset sign-in prompts)              |
| `NotificationContext`           | Toast notifications                                                  |
| `OrgUnitsContext`               | The user's DIAL Core org units and the save/publish checks           |
| `UserBudgetsContext`            | The user's DIAL Core budgets and the selected budget                 |
| `UnsavedChangesContext`         | Dirty state of the mounted builder and the discard dialog            |
| `ConversationDataSourceContext` | Where a conversation loads, saves and streams (regular or project)   |
| `IsolatedModelViewContext`      | Temporary `?isolated-model-id` embed mode                            |
| `ChatLayoutHeaderSlotContext`   | The desktop top-bar slot offered to the routed page                  |
| `VisualizerMessageContext`      | Lets a visualizer in the canvas send a message into its conversation |
| `CelebrationHost`               | Adapts the app to `@epam/ai-dial-celebrations`                       |
| `MarkdownImagePolicyHost`       | Message images that may load (`CONTENT_IMAGE_ALLOWED_ORIGINS`)       |
| `context/auth`                  | `UserContext` — auth status, the user profile, refresh and reset     |
| `context/overlay`               | Overlay-mode bridges for the postMessage protocol                    |

## Configuration

The frontend reads no environment variables of its own at runtime — everything
is resolved by `chat-api` and delivered through `/api/v1/client-config`,
`/api/v1/user-config`, and `/api/themes`. Configure behaviour in the API's
environment instead;
see [`apps/chat-api/README.md`](../chat-api/README.md) and
`apps/chat-api/.env.template`.

Values that most visibly change this app:

- `THEMES_CONFIG_URL` — theme configuration source; see
  [`docs/theme-customization.md`](../../docs/theme-customization.md)
- `ENABLED_UI_FEATURES` — the complete list of enabled UI features
- `DEFAULT_DEPLOYMENT` — the deployment preselected for a new conversation
- `ANNOUNCEMENT_*` / `ANNOUNCEMENTS` / `FOOTER_HTML_MESSAGE` — banner and footer copy
- `OVERLAY_ENABLED` / `ALLOWED_IFRAME_ORIGINS` — overlay embedding
- `SCHEDULED_TASKS_ENABLED` — the scheduled tasks route and its nav entry
- `SCHEDULED_TASK_BUDGETS_ENABLED` — the per-task budget, the Scheduled tasks default budget in Settings and the per-task budgets view; turn it on only with a DIAL Scheduler that resolves task budgets

## Styling

### Tiers

1. **Tailwind utilities** for layout and spacing — the default.
2. **SCSS modules** (`*.module.scss`) when a component needs CSS custom
   properties, pseudo-element styling, or state selectors Tailwind cannot reach.
3. **Global styles**: `src/tailwind.css` is the Tailwind entry (shared theme,
   preflight, utilities, all unlayered so they load after and win over the
   kit's stylesheet on source order). It imports the `html`/`body`/`#root`
   defaults from `src/styles/base.css`; `src/styles.scss` holds the MCP app CSS
   variables.

The styling contract shared with `libs/*` — CSS variable naming, what belongs in
a module versus a utility class, and the `styles={{ colors, typography }}` prop
shape — is in
[`openspec/lib-styling-guide.md`](../../openspec/lib-styling-guide.md).

### Breakpoints

`tools/tailwind/theme.css` defines the default layout variants:

| Variant   | Query               |
| --------- | ------------------- |
| `mobile`  | `max-width: 1279px` |
| `desktop` | `min-width: 1280px` |

Menu and right-panel policies additionally use `phone` (<768px), `tablet`
(768px inclusive to 1280px exclusive) and `tablet-up` (>=768px). Use
`useIsMobile` for layout, `useIsPhone` for menus and `useIsTablet` for bounded
right overlays, all from `@epam/ai-dial-chat-shared`. Do not use
`sm:`/`md:`/`lg:`/`xl:`, deprecated tablet prefixes, or `window.innerWidth`
to choose presentation.

### RTL

The UI must work in right-to-left locales. Use logical Tailwind utilities
(`ms-*`, `pe-*`, `text-start`, `start-*`, `border-s-*`) rather than physical
ones, and mirror directional icons with `rtl:scale-x-[-1]`. The full rule set is
in [`.claude/rules/rtl.md`](../../.claude/rules/rtl.md).

## Internationalization (i18n)

### Supported languages

- English (`en`) — the default, and the only locale shipped today

Adding one is a code change, not deployment configuration: create
`src/i18n/locales/<lang>.json` with every key from `en.json`, register it in
`src/i18n/config.ts`, add it to the language selector, and — for a right-to-left
language — add its code to `RTL_LANGUAGES` so `document.documentElement.dir`
flips. `ar`, `he`, `fa`, and `ur` are already listed there.

### Language detection

The app resolves the active language from, in order:

1. `localStorage` (saved preference)
2. Browser navigator settings

### Adding translations

1. Add the key to `src/i18n/locales/en.json` **and** declare it in the matching
   string enum in `src/constants/translation-keys.ts`.
2. Reference it through the enum — never pass a raw string literal to `t()`:

```tsx
import { useTranslation } from 'react-i18next';

const MyComponent: FC<Props> = () => {
  const { t } = useTranslation();
  return <div>{t(ChatI18nKeys.WelcomeScreen)}</div>;
};
```

Before adding a key, grep `en.json` for the English string — generic action
labels ("Copy", "Cancel", "Save") already live under `ButtonsI18nKeys` and
should be reused rather than re-declared per feature.

Every `aria-label` must be translated too: libraries expose label props with
English defaults, and this app passes `t(...)` values in.

## Testing

### Reply to selected message text

Reply stays hidden while selection is in progress and appears after pointer release
or completion of keyboard selection, including repeated selections.

Select text inside one completed user or assistant message and activate **Reply**
to add it to the current composer as `reply-<uuid>.txt`. The UTF-8 file contains
the selected visible text, including whitespace and Unicode. The typed draft is
preserved; Reply focuses the composer without sending. The file uses normal
attachment upload, size/count validation, preview, retry, removal and URL-based
send behavior. A loading or failed upload blocks sending; removing its draft tile
does not delete the uploaded file.

Reply is available only in an editable conversation whose selected model permits
text attachments. It is unavailable during streaming or message editing, with
disabled input/files, and in read-only views. Cross-message selections, attachment
viewers, control-only selections and tool output are excluded. Inline citations,
annotations and links within selected message text do not hide Reply; the file
preserves the browser-selected text, including selected marker labels. Tab reaches Reply after
selection; Enter/Space activates it and Escape dismisses it. Touch and RTL use the
same flow.

```bash
# Run all tests
npm exec nx test chat

# Watch mode
npm exec nx test chat -- --watch

# With coverage
npm exec nx test chat -- --coverage
```

Test configuration:

- Environment: `jsdom`
- Coverage provider: `v8`
- Coverage output: `./test-output/vitest/coverage`

Tests query by role, label, and semantic text — this repository does not use
`data-testid`.

## Linting

```bash
# Run linter
npm exec nx lint chat

# Auto-fix linting issues
npm exec nx lint chat -- --fix
```

## Accessibility

The app targets WCAG 2.1 AAA. In practice that means decorative icons inside
labeled controls are `aria-hidden`, toggles expose `aria-pressed` /
`aria-expanded`, hidden panels with focusable children use `inert` rather than
`aria-hidden`, dynamic feedback is announced through an `aria-live` status
region, and text colors resolve to at least 7:1 contrast. The full pattern list
is in [`.claude/rules/a11y.md`](../../.claude/rules/a11y.md).

## TypeScript

- Strict mode enabled, `moduleResolution: "bundler"`
- Relative imports omit source extensions (`./Component`, not `./Component.tsx`)
- Custom type definitions in `src/i18n/i18next.d.ts`
- String enums, not string-literal unions, for finite value sets

## Browser Support

Modern evergreen browsers: Chrome, Firefox, Safari, and Edge (latest).

## Related Documentation

- [Architecture](../../docs/architecture.md)
- [Chat API](../chat-api/README.md)
- [Theme Customization](../../docs/theme-customization.md)
- [Responses API Integration](../../docs/responses-api-integration.md)
- [Authentication](../../docs/auth/auth-bff-encrypted-cookie.md)
- [Chat Overlay Migration Guide](../../docs/chat-overlay-migration-guide.md)

## Contributing

1. Create a feature branch from `development`
2. Make your changes with tests
3. Ensure all tests pass: `npm exec nx test chat`
4. Ensure linting passes: `npm exec nx lint chat`
5. Update the docs a change affects — including `docs/architecture.md` when the
   structure changes — in the same commit
6. Create a pull request to `development`

## License

Copyright © EPAM Systems. Released under the
[Apache License 2.0](../../LICENSE).

### Application credentials in Catalog and Quick Apps

Catalog application details expose API-key, OAuth and DIAL-native external-service
credentials when `liveChatInteraction` is enabled. Each service is independent and
credential changes are refreshed immediately. The Chat `ApplicationCredentials`
adapter maps API data and translations into `@epam/ai-dial-catalog` forms, which
reuse the toolset credentials UI. Metadata loading lives in
`useApplicationCredentials` from `@epam/ai-dial-chat-hooks`; Chat supplies the configured clients and the existing login/logout flow.
The Quick Apps iframe receives
`applicationCredentials=true` when the host supports these forms. Sending
`{ type: 'REQUEST_APPLICATION_CREDENTIALS', appId: 'applications/public/my-agent' }`
from that iframe opens the same host dialog; no credentials are sent through
`postMessage`. See [the authentication flow](../../docs/auth/auth-bff-encrypted-cookie.md#proactive-application-credential-forms).
An editor that already knows the one service to connect checks `externalServiceLogin=true`
and sends
`{ type: 'REQUEST_EXTERNAL_SERVICE_LOGIN', appId, serviceId, offlineUsageConsent }` instead:
the host signs the user in to that service at `USER` level without the dialog, opening only
the provider's consent popup, and answers with `EXTERNAL_SERVICE_LOGIN_RESULT`.

## AI text refinement

Skill, scheduled-task, and prompt forms opt into Description and Instructions refinement, and the application and toolset editors into Description refinement, only when the backend returns `config.aiTextRefinementAvailable: true`. The host selects one of eight `TextRefinementPurpose` values and passes a stable callback, cancellation signal, and translated labels to the libraries. Fields remain editable during requests; editing the active field cancels it. Save waits for refinement, and Undo is local to the current draft.

Run `npm exec -- nx run @epam/chat:test-refinement-browser` for Chromium checks of both forms at 360/900/1280/1920px, in LTR and Arabic RTL, using deterministic callbacks without a live model. Geometry evidence is written to `tmp/text-refinement-browser/geometry.json`.

The task editor marks unavailable skills with removable error tags and marks
an unavailable model/agent field invalid. Unavailable skills also show a field-level
error caption explaining why Save is blocked. Both use short names, the unavailable
suffix and explanatory tooltips. Save stays disabled during availability checks
and while any unavailable selection remains; submission also validates this
state before calling the API. Removing the skill or replacing the model restores
saving once the remaining form values are valid.

## AI metadata generation

The application (Quick, Custom and Schema App), toolset, prompt and skill editors can write an empty Description from the Name and tags in the form: the Description action reads "Generate with AI" while the field is empty and calls `POST /api/v1/metadata-generation/description` with the UI language (`hooks/metadata-generation/useDescriptionGeneration.ts`). It is offered under the same `config.aiTextRefinementAvailable` flag as refinement. The application and toolset editors also offer "Generate icon" beside the avatar (`hooks/metadata-generation/useIconGeneration.ts`, `POST /api/v1/metadata-generation/icon`) while `config.iconGenerationAvailable` is true; the libraries run the request and apply the returned file reference to the form, and nothing is saved until the author saves. Both actions are disabled while the Name is blank and work on create forms too.

## Tablet menus and right panels

From 768px menus use anchored dropdown/popover presentation and Catalog uses its normal labeled header Create button; below 768px Create remains a floating icon-only button. At 768-1279px sources, attachment previews, catalog/skill details and publication drawers overlay the page with bounded widths; navigation and conversation-panel layout retain their 1280px boundary. The app owns route-specific canvas defaults and sources-width persistence.
