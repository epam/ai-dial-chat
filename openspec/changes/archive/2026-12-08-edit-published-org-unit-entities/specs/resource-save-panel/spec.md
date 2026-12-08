# Spec Delta

## MODIFIED Requirements

### Requirement: Save opens the Save panel in every in-scope editor

The primary Save (or Create) action of these editors SHALL open the Save panel instead of persisting immediately:

- the Quick App editor, schema-form app editor and custom app editor (`apps/chat/src/pages/ApplicationEditor/ApplicationFormEditor.tsx`);
- the toolset editor (`apps/chat/src/pages/ApplicationEditor/toolset/ToolsetApplicationEditor.tsx`);
- the prompt editor (`apps/chat/src/pages/PromptEditor/PromptEditor.tsx`);
- the skill editor (`apps/chat/src/pages/SkillEditor/SkillEditor.tsx`).

The editor's existing validation, including the creation-permission check in create mode, SHALL run first. When it fails, the panel SHALL NOT open and the existing inline errors SHALL show.

The panel opens when creating a resource (except a new Quick App, below), and when editing one the user owns (`isMy` on the loaded deployment, toolset or prompt, an application or toolset created in this session, or a skill in the user's own bucket). For a resource shared with the user, and for an entity published into an org unit that the user may write to (see `org-unit-published-entity-editing`), Save keeps saving in place, because moving and forking act on the caller's own bucket.

In create mode the editor passes a `ResourceCreateSaveAdapter` (`createIn(folderPath)`, `libs/chat-hooks/src/catalog/resource-save-adapter.ts`) and the panel offers no Version section; the version comes from the form. A new Quick App SHALL NOT open the panel on Create: that create only starts the application before its embedded editor is set up, so it is created in the Personal root and the page switches to edit mode in place, showing the embedded editor directly. Its later Saves open the panel with both roots, where it can be moved or published.

State ownership: each editor owns `isOpen` and the adapter it built when the panel opened; `useResourceSavePanel` (`libs/chat-hooks/src/catalog/useResourceSavePanel/useResourceSavePanel.ts`) owns the committed destination, the version mode, the new-version value, the version error and the submitting state.

#### Scenario: Save opens the panel without persisting
- **WHEN** a user edits an existing Quick App, toolset, custom app, schema-form app, prompt or skill they own and clicks Save with a valid form
- **THEN** the Save panel opens, and no save, update, move or publish request has been sent

#### Scenario: Create opens the panel
- **WHEN** a user fills a new prompt and clicks Create
- **THEN** the Save panel opens with no Version section, and no create request is sent until the panel's Save is confirmed

#### Scenario: New Quick App opens its editor without the panel
- **WHEN** a user clicks Create on a new Quick App with a valid form
- **THEN** the Save panel does not open, the application is created in the Personal root, and the page switches to edit mode with the embedded editor for the created application

#### Scenario: Invalid form keeps the panel closed
- **WHEN** the user clicks Save while a required metadata field is invalid
- **THEN** the panel does not open and the field shows its inline error, as today

#### Scenario: Cancel persists nothing
- **WHEN** the panel is open and the user presses Cancel, the close button or Escape
- **THEN** the panel closes, focus returns to the Save button, nothing is persisted, and the unsaved edits remain in the editor

#### Scenario: Shared resource saves in place
- **WHEN** the user edits a toolset shared with them (`isMy: false`) and clicks Save
- **THEN** the toolset is updated in place and no Save panel opens

#### Scenario: Unit entity saves in place
- **WHEN** the user edits a prompt published into an org unit where they hold `write` on prompts and clicks Save
- **THEN** the prompt is updated in place at its own URL and no Save panel opens
