## MODIFIED Requirements

### Requirement: Viewer iframe URL contract

`buildCustomViewerUrl({ url, applicationId, conversationId?, theme?, colorScheme?, authProvider? })` in `apps/chat/src/utils/custom-viewer.ts` SHALL build the iframe `src` with the `URL` API, setting search parameters on top of any query string the configured URL already has:

| Parameter        | Value                                         | When                              |
| ---------------- | --------------------------------------------- | --------------------------------- |
| `authProvider`   | `useUser().user.providerId`                   | only when non-empty               |
| `conversationId` | the open conversation's DIAL id               | only when a conversation is open  |
| `id`             | the application (deployment) id               | always                            |
| `theme`          | `useTheme().currentTheme` (resolved theme id) | only when set                     |
| `colorScheme`    | `useTheme().colorScheme` (`light` or `dark`)  | only when set                     |

Values SHALL be encoded by `URLSearchParams`, never by string concatenation. The 0.x `playback` parameter SHALL NOT be sent (the new chat has no playback mode).

#### Scenario: Parameters are appended to an existing query

- **WHEN** the viewer URL is `https://viewer.example.com/app?tenant=a`, the application id is `applications/abc/my app`, and no conversation is open
- **THEN** the result keeps `tenant=a`, sets `id=applications%2Fabc%2Fmy+app` (or `%20`), and has no `conversationId` parameter

#### Scenario: Missing provider is omitted, not empty

- **WHEN** the user has no `providerId`
- **THEN** the URL has no `authProvider` parameter and never starts its query with `?&`

#### Scenario: A custom dark theme sends its id and its scheme

- **WHEN** the resolved theme is `acme-night` with `colorScheme: "dark"`
- **THEN** the URL carries `theme=acme-night` and `colorScheme=dark`

### Requirement: Viewer frame component

`CustomViewerFrame` in `apps/chat/src/components/CustomViewer/CustomViewerFrame.tsx` SHALL render the viewer through `VisualizerConnector` from `@epam/ai-dial-visualizer-connector`, constructed with `domain` = the built iframe URL, `hostDomain` = `window.location.origin`, and `visualizerName` = the resolved `title`. It SHALL fill the available height and width of its container.

- **Loading:** until the connector reports ready (`READY_TO_INTERACT`), the frame SHALL show a centred spinner with an accessible status (`role="status"`, label `customViewer.loading`). The iframe SHALL carry an accessible `title` from `customViewer.frameTitle` (interpolating `{{viewerTitle}}`).
- **Data:** after ready, the frame SHALL send `SEND_VISUALIZE_DATA` (`VisualizerConnectorRequests.sendVisualizeData` from `@epam/ai-dial-shared`) with payload `{ mimeType: 'application/json', visualizerData: { isPreview: false, conversationId, layout: { width: 0, height: 0, themeId, colorScheme, currentLocale, dir } } }`, where `currentLocale` is `useLanguage().language` and `dir` is `document.documentElement.dir` (`'rtl' | 'ltr'`). `colorScheme` is `useTheme().colorScheme`. It SHALL re-send when `conversationId`, `themeId`, `colorScheme`, `currentLocale` or `dir` changes. `layout` SHALL NOT carry `logInHint`, `providerId` or `accessToken`.
- **Lifecycle:** the connector SHALL be destroyed and recreated when the iframe URL or title changes, and destroyed on unmount. A failing `send` SHALL be logged and SHALL NOT crash the page.
- **Error:** when the configured URL cannot be built, the frame SHALL render an inline error (`role="alert"`, text `customViewer.invalidUrl`) instead of an iframe.
- **Memoisation:** the iframe URL and the `SEND_VISUALIZE_DATA` payload SHALL be `useMemo`-derived so a parent re-render does not recreate the connector or re-send identical data; event callbacks passed in SHALL be read through a ref so changing their identity does not recreate the connector.

**RTL impact:** the frame is a full-bleed container (direction-agnostic); the viewer receives `dir` and handles its own layout. The spinner and error use logical properties only.

#### Scenario: Data is sent after the handshake

- **WHEN** the viewer completes `READY_TO_INTERACT`
- **THEN** the chat sends exactly one `SEND_VISUALIZE_DATA` with the current `conversationId`, `themeId`, `colorScheme`, `currentLocale` and `dir`

#### Scenario: Theme change re-sends data without reloading

- **WHEN** the user switches the theme while the viewer is open
- **THEN** a new `SEND_VISUALIZE_DATA` with the new `themeId` and `colorScheme` is sent
- **AND** the iframe is recreated only because the URL's `theme` or `colorScheme` parameter changed

#### Scenario: Spinner until ready

- **WHEN** the frame mounts and the viewer has not yet sent `READY_TO_INTERACT`
- **THEN** a status element labelled by `customViewer.loading` is visible
