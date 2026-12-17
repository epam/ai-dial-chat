# AI DIAL Chat

A modern full-stack chat application built with Nx monorepo, featuring a React frontend and NestJS backend with DIAL Core integration.

## This is the new DIAL Chat

DIAL Chat has been rewritten from the ground up — new UI, new architecture,
new package layout.

- **New UI.** Every surface was redesigned.
- **Built out of libraries, not one monolith.** The interface is composed from
  the packages in [`libs/`](#libraries) — the composer, the message list, the
  catalog, the sidebar, the panels, and more. Each one takes its data, strings,
  and behaviour through props, so you can restyle it, rearrange it, or swap a
  piece out without forking the app. See [Libraries](#libraries) and
  [Theme Customization](docs/theme-customization.md).
- **A backend-for-frontend.** The frontend no longer talks to DIAL Core
  directly; `apps/chat-api` owns authentication, configuration, and every
  upstream call.

### Using the legacy chat?

The previous chat continues to live on the **`development-0.x`** branch and
will keep receiving fixes until it reaches end of life at the **end of 2026**.
After that it is no longer maintained, so plan the move before then.
[Migrating from the Legacy DIAL Chat](#migrating-from-the-legacy-dial-chat)
below is the starting point.

## 📚 Table of Contents

- [Overview](#overview)
- [Migrating from the Legacy DIAL Chat](#migrating-from-the-legacy-dial-chat)
- [Architecture](#architecture)
- [Prerequisites](#prerequisites)
- [Quick Start](#quick-start)
- [Project Structure](#project-structure)
- [Development](#development)
- [Available Scripts](#available-scripts)
- [Applications](#applications)
- [Libraries](#libraries)
- [Documentation](#documentation)
- [Code Quality](#code-quality)
- [Deployment](#deployment)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)

## Overview

AI DIAL Chat is a comprehensive chat application platform featuring:

- **Frontend**: Modern React application with TypeScript, Vite, and Tailwind CSS
- **Backend**: NestJS REST API with Swagger documentation
- **Internationalization**: Multi-language ready — English by default, RTL supported
- **Integration**: EPAM AI DIAL Core connectivity
- **Monorepo**: Nx-powered workspace for efficient development

## Migrating from the Legacy DIAL Chat

The legacy chat is maintained on the `development-legacy` branch until the end of 2026. Because 1.0 is a rewrite rather than an upgrade, moving a deployment is a
deliberate migration — there is no in-place upgrade path.

Start with the [Legacy Chat Migration Guide](docs/legacy-chat-migration-guide.md):
what changed, an ordered checklist, the legacy → new environment-variable
mapping, what happens to existing user data, and the capabilities with no
successor yet. The areas below have their own detailed guides.

### Overlay (embedded chat)

The chat is embedded into a host page as an iframe driven over a `postMessage`
protocol. The host-side library lives in
[`libs/chat-overlay`](libs/chat-overlay) and is published as
`@epam/ai-dial-chat-overlay`, replacing the legacy `@epam/ai-dial-overlay`
package. The integration model is the same, but the new package is **not** a
drop-in replacement: deployment configuration, authentication options,
feature-flag names, data shapes, and parts of the API changed.

Follow the [Chat Overlay Migration Guide](docs/chat-overlay-migration-guide.md),
which covers:

- Deployment config: `IS_IFRAME` → `OVERLAY_ENABLED`, the origin allowlist, and
  the cookie settings a cross-site iframe needs
- Authentication: the `signInOptions` object is removed — its `autoSignIn` /
  `signInProvider` pair becomes `auth.autoSignInProvider`, next to the
  per-provider `auth.providerUiModes` map that opts a provider into
  same-window login
- The `INIT_READY` → `READY` → `READY_TO_INTERACT` handshake, request queuing,
  and the four `OverlayRequestErrorCode` values
- Changed method signatures, response payloads, and the narrowed
  `OverlayChatMessage` / `OverlayConversation` shapes
- All 48 `OverlayFeature` flags: legacy → new names, flags that became
  unconditional, flags with no successor yet, and the default-on baseline
- `ChatOverlayManager` options and the widget chrome it now owns

Before touching the host application, try the migrated API against a real
deployment in the [Chat Overlay Sandbox](apps/chat-overlay-sandbox/README.md) —
it has a ready-made page for each integration case (direct overlay, manager,
conversation list, feature flags, per-provider auth UI modes).

### Themes

Themes are still served by a standalone themes host and applied as CSS custom
properties, but `THEMES_CONFIG_HOST` became `THEMES_CONFIG_URL`, the palette was
redesigned, and the default theme flipped from dark to light. A legacy
`config.json` loads without an error and applies almost nothing, so the token
names have to be ported deliberately.

[Theme Customization](docs/theme-customization.md) documents the configuration
format and the full token list, and carries a legacy → new mapping table plus
the features with no replacement (`additional_css`, the `custom-logo` flag).

## Architecture

```
┌─────────────────────────────────────────────────┐
│                   AI DIAL Chat                  │
├─────────────────────────────────────────────────┤
│                                                 │
│  ┌─────────────────┐      ┌─────────────────┐   │
│  │   React App     │◄────►│   NestJS API    │   │
│  │   (Port 4207)   │      │   (Port 5000)   │   │
│  │                 │      │                 │   │
│  │  - Vite         │      │  - REST API     │   │
│  │  - Tailwind     │      │  - Swagger      │   │
│  │  - i18next      │      │  - Static Files │   │
│  │  - React Router │      │  - DIAL Core    │   │
│  └─────────────────┘      └─────────────────┘   │
│         │                         │             │
│         └─────────┬───────────────┘             │
│                   │                             │
│          ┌────────▼────────┐                    │
│          │  Shared Libs    │                    │
│          │  - UI Components│                    │
│          │  - Utilities    │                    │
│          └─────────────────┘                    │
│                                                 │
└─────────────────────────────────────────────────┘
```

For the production CSP browser check, run
`npm exec -- nx run @epam/chat:test-csp-browser`; see the
[chat CSP test prerequisites and scope](apps/chat/README.md#content-security-policy).

## Prerequisites

- **Node.js**: 24 or higher (production images build on `node:24.24.0-alpine3.24`)
- **npm**: 11 or higher (bundled with Node 24)
- **Git**: Latest version

## Quick Start

### 1. Clone and Install

```bash
git clone <repository-url>
cd ai-dial-chat
npm install
```

### 2. Configure Environment

Set up the API environment variables:

```bash
cp apps/chat-api/.env.template .env.local
```

Edit `.env.local` with your configuration. At least one identity provider must
be configured — a provider is registered only when its `CLIENT_ID` variable is
set. The template ships nine providers (Auth0, Azure AD, Azure B2C, GitLab,
Google, Keycloak, PingID, Cognito, Okta); Keycloak is shown here:

```bash
PORT=5000
API_PREFIX=api
CORS_ORIGIN=http://localhost:4207
AUTH_SESSION_SECRET=<64-character-hex-secret>
AUTH_CALLBACK_BASE_URL=http://localhost:5000
AUTH_POST_LOGOUT_REDIRECT_URI=http://localhost:4207
AUTH_KEYCLOAK_CLIENT_ID=your-client-id
AUTH_KEYCLOAK_SECRET=<client-secret>
AUTH_KEYCLOAK_HOST=keycloak.example.com/realms/dial
# DIAL_CORE_URL=https://your-dial-core-url.example.com
# DIAL_API_VERSION=2024-10-21
# DIAL_API_KEY=your-dial-api-key
# THEMES_CONFIG_URL=https://your-themes-config-url.example.com
```

`apps/chat-api/.env.template` is the authoritative list — it documents every
supported variable, including the per-provider auth fields, announcement banner
and footer content, file-transfer and skill upload limits, voice/ASR, the
utility model, catalog filtering, CSP/overlay origins, and feature toggles.
[`apps/chat-api/README.md`](apps/chat-api/README.md) explains each group.

### 3. Start Development

**Option 1: Start both apps together**

```bash
npm run start:all
```

**Option 2: Start individually**

```bash
# Terminal 1 - Frontend
npm run start

# Terminal 2 - Backend
npm run start:api
```

### 4. Access the Applications

- **React App**: http://localhost:4207
- **API Server**: http://localhost:5000/api
- **Swagger Docs**: http://localhost:5000/api/docs

## Project Structure

```
ai-dial-chat/
├── apps/
│   ├── chat/                    # React frontend application
│   │   ├── src/
│   │   │   ├── app/             # Root app component and routing shell
│   │   │   ├── components/      # React components
│   │   │   ├── context/         # React context providers
│   │   │   ├── hooks/           # Shared hooks
│   │   │   ├── i18n/            # Internationalization
│   │   │   ├── pages/           # Route-level pages
│   │   │   ├── server-api/      # Backend adapters (the only REST-aware layer)
│   │   │   ├── main.tsx         # Entry point
│   │   │   ├── tailwind.css     # Tailwind entry
│   │   │   └── styles.scss      # Global styles
│   │   ├── public/              # Static assets
│   │   ├── vite.config.mts      # Vite configuration
│   │   └── README.md            # Frontend docs
│   │
│   ├── chat-api/                # NestJS backend application
│   │   ├── src/
│   │   │   ├── app/             # Root module and DIAL Core service
│   │   │   ├── auth/            # OIDC login/logout, session cookies, refresh
│   │   │   ├── config/          # Validated environment configuration
│   │   │   ├── <domain>/        # One folder per backend domain
│   │   │   └── main.ts          # API entry point
│   │   ├── .env.template        # Environment template
│   │   ├── .env.local           # Local environment (gitignored)
│   │   ├── webpack.config.js    # Webpack configuration
│   │   └── README.md            # Backend docs
│   │
│   ├── chat-overlay-sandbox/    # Host page for testing the chat overlay
│   │   ├── src/cases/           # One page per overlay integration case
│   │   ├── vite.config.mts      # Vite configuration
│   │   └── README.md            # Sandbox docs
│   │
│   ├── mcp-app-sandbox/         # Separate-origin MCP Apps sandbox proxy (port 3100)
│   └── storybook/               # Shared Storybook for every UI library (port 6010)
│       ├── .storybook/          # Story globs, theme/direction/viewport toolbar, Tailwind entry
│       └── README.md            # How to run it and write stories
│
├── libs/                        # 32 @epam/* workspace libraries (see Libraries)
├── docs/                        # Architecture, design docs, migration guides
├── openspec/                    # Spec-driven change workflow and config
├── tools/                       # OpenAPI, Postman, and publishing scripts
├── scripts/                     # Repository maintenance scripts
├── postman/                     # Generated Postman collection
├── agents/                      # Shared agent instructions
├── .claude/                     # Claude Code configuration
├── nx.json                      # Nx configuration
├── package.json                 # Root dependencies
├── tsconfig.base.json           # Base TypeScript config
├── eslint.config.mjs            # ESLint configuration
└── tools/tailwind/theme.css     # Shared Tailwind theme (tokens, breakpoints)
```

## Development

### Technology Stack

**Frontend**

- React 19
- TypeScript 6.0
- Vite 8
- Tailwind CSS 4
- React Router 8
- i18next 26 / react-i18next 17
- EPAM AI DIAL UI Kit 0.17

**Backend**

- NestJS 12
- TypeScript 6.0
- Swagger/OpenAPI 12
- Express 5
- Webpack 5

**Development Tools**

- Nx 24
- ESLint 9
- Prettier 3
- Vitest 4
- Storybook 10 (one shared Storybook for the UI libraries, `apps/storybook`, port 6010)
- Knip 6 (dead-code analysis, not run in CI)

### Nx Commands

Nx provides powerful commands for managing the monorepo:

```bash
# Serve a specific app
nx serve <app-name>

# Build a specific app
nx build <app-name>

# Test a specific app
nx test <app-name>

# Lint a specific app
nx lint <app-name>

# Run a target for multiple projects
nx run-many --target=<target> --projects=<projects>

# Run affected commands (only changed projects)
nx affected --target=<target>

# Visualize project dependencies
nx graph
```

## Available Scripts

### Root Level Scripts

| Command                 | Description                                         |
| ----------------------- | --------------------------------------------------- |
| `npm run start`         | Start React app (port 4207)                         |
| `npm run start:api`     | Start NestJS API (port 5000)                        |
| `npm run start:api:dev` | Start the API in webpack HMR watch mode             |
| `npm run start:all`     | Start both apps in parallel                         |
| `npm run build`         | Build React app                                     |
| `npm run build:api`     | Build NestJS API                                    |
| `npm run build:all`     | Build all projects                                  |
| `npm run test`          | Run all tests                                       |
| `npm run test:ci`       | Run the CI unit tests in one Vitest run (shardable) |
| `npm run test:ci:nx`    | Run the tests that need a build, through Nx         |
| `npm run lint`          | Lint all projects with `--fix`, then format         |
| `npm run lint:check`    | Lint and check formatting without writing (CI mode) |
| `npm run lint:fix`      | Fix linting issues only                             |
| `npm run lint:affected` | Lint only affected projects                         |
| `npm run format`        | Format code with Prettier                           |
| `npm run format:check`  | Check code formatting                               |
| `npm run graph`         | Visualize project dependencies                      |
| `npm run knip`          | Report unused files, exports and dependencies       |

### OpenAPI & Postman

The generated API client in `libs/chat-api-client` is part of the endpoint
contract — run these after any change to a `chat-api` controller or DTO.

| Command                   | Description                                           |
| ------------------------- | ----------------------------------------------------- |
| `npm run openapi`         | Regenerate the OpenAPI spec and the typed client      |
| `npm run openapi:check`   | Verify the committed client matches the current spec  |
| `npm run openapi:spec`    | Emit only the OpenAPI document                        |
| `npm run openapi:sdk`     | Emit only the generated SDK                           |
| `npm run postman`         | Generate the Postman collection from the current spec |
| `npm run postman:refresh` | Regenerate the spec and then the Postman collection   |

### Managed configuration schema

Config Studio validates `ai-dial-chat` publications against a schema generated from
the `chat-api` configuration registry and committed in
`apps/chat-api/managed-config-schema/`. Regenerate it after changing a managed
registry entry; a test fails when the committed files drift. See
[docs/managed-config-schema.md](docs/managed-config-schema.md).

| Command                         | Description                                                                                         |
| ------------------------------- | --------------------------------------------------------------------------------------------------- |
| `npm run managed-config-schema` | Regenerate the current schema version and `index.json` (Nx target `chat-api:managed-config-schema`) |

### Publishing & docs validation

| Command                       | Description                                         |
| ----------------------------- | --------------------------------------------------- |
| `npm run build:publishable`   | Build every project tagged `publishable`            |
| `npm run publish`             | Publish every project tagged `publishable`          |
| `npm run publish:dry`         | Dry-run the publish pipeline with a preview version |
| `npm run validate:agent-docs` | Validate the agent instruction documents            |

## Applications

### Chat (React Frontend)

The main user interface for the chat application.

**Key Features:**

- Modern React 19 with hooks
- Responsive design with Tailwind CSS
- Real-time chat interface
- Multi-language ready, English by default
- Language switcher component
- Integration with DIAL UI Kit

**Documentation**: [`apps/chat/README.md`](apps/chat/README.md)

**Port**: 4207

### Chat API (NestJS Backend)

RESTful API server with OpenAPI documentation.

**Key Features:**

- NestJS framework
- Swagger/OpenAPI documentation
- CORS configuration
- Bearer authentication support
- Static file serving for React app
- Environment-based configuration
- DIAL Core integration

**Documentation**: [`apps/chat-api/README.md`](apps/chat-api/README.md)

**Port**: 5000

### Chat Overlay Sandbox

A host page that embeds a deployed chat through
`@epam/ai-dial-chat-overlay`, with one case per integration scenario — direct
overlay, overlay manager, conversation list, feature flags, and per-provider
auth UI modes. Use it to exercise the overlay API against a real deployment
without wiring it into your own application first.

**Key Features:**

- One page per overlay integration case
- Live `enabledFeatures` and `setOverlayOptions()` experimentation
- Served by `chat-api` at `/overlay-sandbox/` when
  `OVERLAY_SANDBOX_ENABLED=true`, or run locally against any chat host via
  `VITE_CHAT_OVERLAY_HOST`

**Documentation**: [`apps/chat-overlay-sandbox/README.md`](apps/chat-overlay-sandbox/README.md)

**Port**: 4300

### Storybook (`apps/storybook`)

One Storybook for every UI library; stories sit next to the components in `libs/*/src`.

```sh
npm exec nx storybook @epam/ai-dial-chat-storybook
```

- Light/dark, LTR/RTL and mobile/desktop from the toolbar
- Resolves libraries from source: no library build needed
- Static build: `npm exec nx build-storybook @epam/ai-dial-chat-storybook` writes `apps/storybook/storybook-static/`

**Documentation**: [`apps/storybook/README.md`](apps/storybook/README.md)

**Port**: 6010

## Libraries

All libraries live in `libs/*` and resolve through `tsconfig.base.json` paths
plus the Nx project graph. `apps/chat` consumes them as workspace packages —
every `package.json` under `libs/` is still `private: true`, so nothing is
published to npm today. Each library has its own README with its public API.

| Package                               | Path                                                       | Purpose                                                                                                         |
| ------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `@epam/ai-dial-chat-shared`           | [`libs/chat-shared`](libs/chat-shared)                     | Shared domain models, utilities, and UI primitives consumed by every lib                                        |
| `@epam/ai-dial-chat-hooks`            | [`libs/chat-hooks`](libs/chat-hooks)                       | Headless React hooks and DIAL Core adapters shared by chat hosts, including the MCP Apps and OAuth entry points |
| `@epam/ai-dial-chat-api-client`       | [`libs/chat-api-client`](libs/chat-api-client)             | Generated OpenAPI client for the chat API (consumed only by app adapters)                                       |
| `@epam/ai-dial-chat-overlay`          | [`libs/chat-overlay`](libs/chat-overlay)                   | Embeddable `ChatOverlay` / `ChatOverlayManager` and the postMessage protocol                                    |
| `@epam/ai-dial-visualizer-connector`  | [`libs/visualizer-connector`](libs/visualizer-connector)   | Visualizer host/client connectors and the typed application-editor adapters                                     |
| `@epam/ai-dial-catalog`               | [`libs/catalog`](libs/catalog)                             | Catalog for browsing models, applications, tools, prompts, and skills                                           |
| `@epam/ai-dial-celebrations`          | [`libs/celebrations`](libs/celebrations)                   | Seasonal start-page celebrations with lazily loaded Halloween and New Year scenes hosts can switch on and off   |
| `@epam/ai-dial-conversation-input`    | [`libs/conversation-input`](libs/conversation-input)       | Message composer — model selection, attachments, voice input, edit mode                                         |
| `@epam/ai-dial-conversation-messages` | [`libs/conversation-messages`](libs/conversation-messages) | Message bubbles with actions and source citations                                                               |
| `@epam/ai-dial-conversation-panel`    | [`libs/conversation-panel`](libs/conversation-panel)       | Virtualized conversation-history sidebar with grouping, tabs, and search                                        |
| `@epam/ai-dial-conversation-stages`   | [`libs/conversation-stages`](libs/conversation-stages)     | Agent processing stages shown during response streaming                                                         |
| `@epam/ai-dial-navigation-panel`      | [`libs/navigation-panel`](libs/navigation-panel)           | Primary navigation — icon rail, collapsible sidebar, user menu and mobile sheet                                 |
| `@epam/ai-dial-sidebar`               | [`libs/sidebar`](libs/sidebar)                             | Resizable sidebar shell — header, search, empty state                                                           |
| `@epam/ai-dial-source-panel`          | [`libs/source-panel`](libs/source-panel)                   | Conversation sources — uploaded files and generated citations                                                   |
| `@epam/ai-dial-quotations`            | [`libs/quotations`](libs/quotations)                       | Citation and annotation components, hooks, and utilities                                                        |
| `@epam/ai-dial-attachment-canvas`     | [`libs/attachment-canvas`](libs/attachment-canvas)         | Viewer for attachment content — images, PDFs, JSON, markdown, code, text                                        |
| `@epam/ai-dial-attachment-input`      | [`libs/attachment-input`](libs/attachment-input)           | File input with upload validation, drag-and-drop, progress                                                      |
| `@epam/ai-dial-mcp-apps`              | [`libs/mcp-apps`](libs/mcp-apps)                           | Host-agnostic MCP Apps message-matching/caching logic and inline preview                                        |
| `@epam/ai-dial-onboarding-tour`       | [`libs/onboarding-tour`](libs/onboarding-tour)             | Onboarding hints as cards shown one after another                                                               |
| `@epam/ai-dial-starter-buttons`       | [`libs/starter-buttons`](libs/starter-buttons)             | Starter prompts that overflow into a dropdown when space runs out                                               |
| `@epam/ai-dial-share`                 | [`libs/share`](libs/share)                                 | Share popover UI and share-link types                                                                           |
| `@epam/ai-dial-publish-panel`         | [`libs/publish-panel`](libs/publish-panel)                 | Publish-to-folder UI and state flow                                                                             |
| `@epam/ai-dial-prompt-editor`         | [`libs/prompt-editor`](libs/prompt-editor)                 | Host-agnostic prompt authoring form with an inline folder picker                                                |
| `@epam/ai-dial-prompts`               | [`libs/prompts`](libs/prompts)                             | Favorite-prompts panel and the prompt-parameters popup for the composer                                         |
| `@epam/ai-dial-skill-editor`          | [`libs/skill-editor`](libs/skill-editor)                   | Skill authoring form with a file tree and conflict handling                                                     |
| `@epam/ai-dial-skills`                | [`libs/skills`](libs/skills)                               | Skill selection for the composer — favorites, slash-command menu, skill chips and archive import dialog         |
| `@epam/ai-dial-builder-form`          | [`libs/builder-form`](libs/builder-form)                   | Builder/editor form shells, editor layout, and shared deployment-creation field set                             |
| `@epam/ai-dial-toolset-editor`        | [`libs/toolset-editor`](libs/toolset-editor)               | Host-agnostic toolset editor with validation and injected auth/persist callbacks                                |
| `@epam/ai-dial-scheduled-tasks`       | [`libs/scheduled-tasks`](libs/scheduled-tasks)             | Scheduled Tasks surfaces — cards, create form, detail view, run history                                         |
| `@epam/ai-dial-projects`              | [`libs/projects`](libs/projects)                           | Projects page — search, sort and the card grid of available projects                                            |
| `@epam/ai-dial-settings-panel`        | [`libs/settings-panel`](libs/settings-panel)               | Settings area surfaces — the vertical tab rail and the Preferences field group                                  |
| `@epam/ai-dial-usage-dashboard`       | [`libs/usage-dashboard`](libs/usage-dashboard)             | Usage page cost-limit cards and per-model limits table                                                          |

### Library isolation

Libraries must stay free of host and external-system knowledge: no REST paths,
generated clients, app contexts, auth/session/cookies, environment variables,
feature flags, routing, analytics, storage keys, or third-party SDK setup.
Applications adapt those concerns and pass data, resolved values, and behaviour
into libs through props, typed callbacks, or narrow interfaces.
`@epam/ai-dial-chat-api-client` is the single exception — it is generated from
the backend's OpenAPI document, and apps consume it through
`apps/chat/src/server-api`.

## Documentation

### In this repository

- [Architecture](docs/architecture.md) - The structural map: apps, libraries, backend domains, contexts, routes, and cross-cutting mechanisms
- [Chat App Documentation](apps/chat/README.md) - Frontend details
- [Chat API Documentation](apps/chat-api/README.md) - Backend details
- [Observability](docs/observability.md) - OpenTelemetry configuration, metric contracts, and importable Grafana dashboard examples
- [Chat Overlay Sandbox](apps/chat-overlay-sandbox/README.md) - Host page for exercising the overlay API
- [Storybook](apps/storybook/README.md) - Shared Storybook for the UI libraries: running it and writing stories
- [Theme Customization](docs/theme-customization.md) - Configuring a theme and porting one from the legacy chat
- [Responses API Integration](docs/responses-api-integration.md) - How the app consumes the DIAL Responses API
- [Host Install Matrix](docs/host-install-matrix.md) - What an embedding host installs per set of libs
- [Onboarding Anchors](docs/onboarding-anchors.md) - The elements an `ONBOARDING_HINTS` entry can point at
- [Reusable Chat Workflows](docs/reusable-chat-workflows.md) - Skill import, file attachment and prompt selection as public package APIs, and the client application adoption map
- [Authentication (BFF, encrypted cookie)](docs/auth/auth-bff-encrypted-cookie.md) - OIDC login/logout, session cookies, transparent token refresh
- [Auth Diagrams](docs/auth/auth-diagrams/README.md) - Rendered Mermaid diagrams for every auth flow
- [Testing the Auth Implementation](docs/auth/testing-current-auth-implementation.md) - Manual and automated auth verification

### Migration guides

- [Legacy Chat Migration Guide](docs/legacy-chat-migration-guide.md) - Moving a deployment from the legacy DIAL Chat to 1.0
- [Chat Overlay Migration Guide](docs/chat-overlay-migration-guide.md) - Migrating an embedded overlay from the legacy chat
- [Chat API environment variables](apps/chat-api/README.md#environment-variables) - The full variable reference, with `apps/chat-api/.env.template` as the annotated source

### External

- [Swagger API Docs](http://localhost:5000/api/docs) - Interactive API documentation (running locally)
- [Nx Documentation](https://nx.dev) - Nx workspace guide

## Code Quality

### Linting

The project uses ESLint with TypeScript support:

```bash
# Lint all projects
npm run lint

# Fix linting issues
npm run lint:fix

# Lint only changed files
npm run lint:affected
```

### Formatting

Code formatting is handled by Prettier alone; ESLint does not check it, so
`npm run lint:fix` and `npm run lint:affected` leave formatting as it is.
`npm run lint` and `npm run lint:check` run Prettier after ESLint, and CI
checks formatting in the `Validate agent configuration` job:

```bash
# Format all files
npm run format

# Check formatting
npm run format:check
```

### Dead-code analysis

[Knip](https://knip.dev) reports unused files, exports, types, enum members
and dependencies. It is advisory: nothing in CI runs it, and its findings are
candidates to check, not a deletion list — an export no app imports may still
be public API of a published lib. Configuration lives in `knip.ts`.

```bash
# Production code plus tests and tooling
npm run knip

# Production code only: code that only tests keep alive shows up as unused
npm run knip:production
```

Never run `knip --fix`.

### Testing

Tests are run with Vitest:

```bash
# Run all tests
npm run test

# Test specific app
nx test chat
nx test chat-api

# Test with coverage
nx test chat --coverage
```

## Deployment

### Building for Production

```bash
# Build all projects
npm run build:all

# Or build individually
npm run build        # Frontend
npm run build:api    # Backend
```

### Build Outputs

- **Frontend**: `apps/chat/dist/`
- **Backend**: `apps/chat-api/dist/`
- **Overlay sandbox**: `apps/chat-overlay-sandbox/dist/`

### Production Deployment

The NestJS API serves both the API endpoints and the built React application:

1. Build both applications
2. Deploy the API server with the built frontend alongside it
3. The API serves static files from `apps/chat/dist/`
4. All routes except `/api/*` (and `/overlay-sandbox/*` when the sandbox is
   enabled) fall through to the React app's `index.html`

`Dockerfile` at the repository root builds this arrangement into a single image.
The Release Workflow publishes three images per run, all with the same tags:

| Image                          | Dockerfile                        | Contents                                                                                                                |
| ------------------------------ | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `ai-dial-chat`                 | `Dockerfile`                      | BFF + React SPA + overlay sandbox                                                                                       |
| `ai-dial-chat-bff`             | `apps/chat-api/Dockerfile`        | BFF only, for a frontend hosted elsewhere; see [Docker image (BFF only)](apps/chat-api/README.md#docker-image-bff-only) |
| `ai-dial-chat-mcp-app-sandbox` | `apps/mcp-app-sandbox/Dockerfile` | Separate-origin MCP Apps sandbox proxy; see the [sandbox deployment guide](apps/mcp-app-sandbox/README.md)              |

All production images use npm during the build and dependency installation,
then remove npm/npx and npm's bundled dependencies and cache from the final image.
The applications start directly with `node`; runtime npm commands are unavailable.

### Environment Variables in Production

Ensure these environment variables are set in production:

```bash
PORT=5000
API_PREFIX=api
CORS_ORIGIN=https://your-frontend-domain.com
AUTH_SESSION_SECRET=<64-character-hex-secret>
AUTH_CALLBACK_BASE_URL=https://your-api-domain.com
AUTH_POST_LOGOUT_REDIRECT_URI=https://your-frontend-domain.com
AUTH_KEYCLOAK_CLIENT_ID=your-client-id
AUTH_KEYCLOAK_SECRET=<client-secret>
AUTH_KEYCLOAK_HOST=keycloak.example.com/realms/dial
DIAL_CORE_URL=https://your-dial-core-url
DIAL_API_VERSION=2024-10-21
DIAL_API_KEY=your-production-api-key
THEMES_CONFIG_URL=https://your-themes-url
CHAT_VERSION=<ci-build-identifier>
```

Every variable is validated at boot by
`apps/chat-api/src/config/environment.config.ts`, so a missing or malformed
value fails the container fast rather than at first request.

### DIAL Core OAuth Redirect Allowlist

Toolset OAuth also requires a setting on the DIAL Core deployment. Add the
Chat callback URL to Core's
[`toolsets.security.allowedRedirectUris`](https://github.com/epam/ai-dial-core/blob/development/README.md#static-settings):

```text
https://your-frontend-domain.com/auth/toolset-signin
```

Use the public Chat origin (the URL users open), not
`AUTH_CALLBACK_BASE_URL` when the frontend and API use different origins. Keep
the redirect URIs for any other clients, such as the Admin panel, in the same
array. This is a static Core setting, so restart DIAL Core after changing it.
See the [Chat API deployment setup](apps/chat-api/README.md#dial-core-oauth-redirect-allowlist)
for a configuration example.

## Troubleshooting

### Port Conflicts

If you see "Port already in use" errors:

**React App (4207):**

- Change port in `apps/chat/vite.config.mts`

**NestJS API (5000):**

- Change `PORT` in `.env.local`

### CORS Issues

Ensure the `CORS_ORIGIN` in the API matches the frontend URL.

### Nx Cache Issues

Clear Nx cache if you experience build issues:

```bash
nx reset
```

### Installation Issues

Clear dependencies and reinstall:

```bash
rm -rf node_modules package-lock.json
npm install
```

### TypeScript Errors

Sync Nx project references:

```bash
nx sync
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the project-level contribution
policy, and [SECURITY.md](SECURITY.md) for reporting vulnerabilities.

### Development Workflow

1. Create a feature branch
2. Make your changes
3. Run linting and tests (`npm run lint:check`, `npm run test`)
4. Regenerate the API client if you touched an endpoint contract (`npm run openapi`)
5. Update the affected docs — including [`docs/architecture.md`](docs/architecture.md) when the structure changes — in the same commit
6. Commit and push
7. Create a pull request

### Commit Message Format

Follow conventional commits:

```
feat: add new feature
fix: fix bug
docs: update documentation
style: formatting changes
refactor: code refactoring
test: add tests
chore: maintenance tasks
```

### Code Style

- Follow the ESLint configuration
- Use Prettier for formatting
- Write meaningful comments
- Add tests for new features

## Learn More

### Nx

- [Nx Documentation](https://nx.dev)
- [Nx Cloud](https://cloud.nx.app)
- [Nx Console](https://nx.dev/getting-started/editor-setup) - VSCode extension

### React

- [React Documentation](https://react.dev)
- [Vite Guide](https://vitejs.dev/guide/)
- [Tailwind CSS](https://tailwindcss.com/docs)

### NestJS

- [NestJS Documentation](https://docs.nestjs.com)
- [Swagger Documentation](https://swagger.io/docs/)

### i18next

- [i18next Documentation](https://www.i18next.com/)
- [react-i18next](https://react.i18next.com/)

## License

[Apache License 2.0](LICENSE)

## Support

For issues and questions:

- Check existing documentation
- Review troubleshooting section
- Contact the development team

---

Built with ❤️ using Nx, React, and NestJS
