## MODIFIED Requirements

### Requirement: Preview is a full-page mode

While `isPreviewing` is `true`, `ApplicationFormEditor` (`apps/chat/src/pages/ApplicationEditor/ApplicationFormEditor.tsx`) SHALL hide the whole `EntityEditor` (header, Metadata column, Setup column) and SHALL show the editor definition's `Preview` component in its place, filling the page area that `EntityEditor` occupied.

- `EntityEditor` SHALL stay mounted while hidden. Its wrapper gets the `hidden` class and `inert`, so the settings iframe is neither unmounted nor reloaded and no hidden control can receive focus.
- When the definition supplies a `Preview` component and the editor is in edit mode, `ApplicationFormEditor` SHALL mount it as soon as the editor is in edit mode, not on the first preview. It stays mounted while previewing and while not previewing, so a preview session survives leaving and re-entering preview.
- Today only `quickAppDefinition` supplies `Preview` (`QuickAppPreview`, `apps/chat/src/pages/ApplicationEditor/setup/QuickAppPreview.tsx`).

`QuickAppPreview` SHALL render, top to bottom:

1. **Header row.** A 2.0 `GhostButton` labelled `appsEditor.previewChat.backToSetup` ("Back to setup") with a leading `IconArrowNarrowLeft` (`stroke={DIAL_KIT_ICON_STROKE}`, `aria-hidden`, mirrored in RTL with `rtl:scale-x-[-1]`). Clicking it calls the `onExit` prop. This is the only way to leave preview.
2. **Banner.** A full-width strip with:
   - the label `appsEditor.previewChat.bannerLabel` ("Preview mode"), rendered with the `dial-tiny-lead-semi-text` scale class (which uppercases it) in the accent colour;
   - the text `appsEditor.previewChat.bannerText`, rendered through `Trans` so the interpolated `{{name}}` (the app display name: `metadata.name`, falling back to the schema's `displayName`) is bold.

   The banner SHALL use theme tokens for its background and border (no hardcoded hex values) and SHALL be static text (no live region).
3. **Chat area.** `AppPreviewChat`, filling the remaining height. Its content keeps the centred, max-width column `ConversationView` already uses.

The page SHALL include a heading for the preview surface: a visually hidden `<h1>` with the `bannerLabel` text, so the page keeps an `h1` while the editor's own `h1` is hidden.

**State ownership:** `ApplicationFormEditor` owns `isPreviewing` and `previewResetKey` as React state of the editor, declared in `useApplicationPreview` (the new `apps/chat/src/hooks/application-editor/useApplicationPreview.ts`), which the editor calls. The same hook owns the Preview-button registry and the effect that returns focus to the visible Preview button when the preview closes. No new context is introduced.

**Memoisation:** `onExit` SHALL be a stable `useCallback`, and `QuickAppPreview` SHALL be exported as `memo(QuickAppPreview)`.

**RTL:** the header, banner and chat use logical properties only. The back arrow is mirrored; the banner has no directional icons.

**Mobile:** the same layout at all breakpoints. The header row and banner wrap their text, and the chat area scrolls on its own. `EditorLayout`'s mobile bottom action bar is hidden together with `EntityEditor`.

#### Scenario: Entering preview hides the editor and shows the preview page
- **WHEN** the user clicks Preview in edit mode and `startPreview` resolves
- **THEN** the editor's title, Metadata form, Setup section, Preview, Cancel and Save buttons are not visible
- **AND** a "Back to setup" button, a "Preview mode" banner naming the app, and the preview chat are visible

#### Scenario: Hidden editor is not focusable
- **WHEN** preview mode is active
- **THEN** pressing Tab never moves focus into the Metadata form, the settings iframe, or the editor header

#### Scenario: Banner names the edited app
- **WHEN** preview mode is active for an app whose Metadata name is "Design Review Agent"
- **THEN** the banner reads "You are previewing Design Review Agent. Send a message to test how it responds. Usage is following your limits.", with "Design Review Agent" in bold

#### Scenario: Back arrow mirrors in RTL
- **WHEN** the active locale is RTL and preview mode is active
- **THEN** the back arrow icon points toward the inline-start edge (mirrored), and the header and banner content are laid out right to left


#### Scenario: Preview state lives in useApplicationPreview
- **WHEN** `ApplicationFormEditor` renders a definition with a `Preview` in edit mode
- **THEN** `isPreviewing` and `previewResetKey` come from `useApplicationPreview`, and opening, leaving and resetting the preview behave exactly as the scenarios above describe
