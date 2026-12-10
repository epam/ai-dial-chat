# schema-app-editor Specification

## Purpose

The apps editor kind for applications of a runner schema without an embedded editor: how `/apps-editor` picks it, the schema-form Setup built with `SchemaRenderer`, one-request creation with `applicationProperties`, editing, and required-property validation.

## Requirements

### Requirement: The apps editor picks its kind from the schema's editor URL

`ROUTES.AppsEditor` SHALL keep rendering `ApplicationEditorPage` with `kind={ApplicationEditorKind.QuickApp}`, and `ApplicationEditorPage` SHALL resolve the effective kind with `resolveSchemaEditorKind(schemas, searchParams.get(AppsEditorQuery.Schema))` (`apps/chat/src/utils/application-editor.ts`), reading `schemas` from `useDeployments()`:

- a known schema **without** `editorUrl` → `ApplicationEditorKind.SchemaApp` (`'schema-app'`), whose definition is `schemaAppDefinition`;
- a schema **with** `editorUrl`, or a schema not (yet) in the list → `ApplicationEditorKind.QuickApp`, the embedded-editor flow unchanged: metadata first, then the "Create the application to configure its setup" pending step, then the iframe.

While `useDeployments().isLoading` is true and `schemas` is empty, the kind is pending, so an editor-less schema does not flash the embedded-editor layout first. In edit mode the page SHALL render `ApplicationFormEditor` with `isKindPending` and the provisional definition: the editor header with Back and Cancel over `EntityEditor`'s loading skeleton, announcing `messageKeys.loadingOverlay`, with none of the kind's loads started and no Setup mounted. When the list arrives, the resolved definition SHALL take over that same mount — the editor is not remounted, its Setup state and Metadata defaults re-seed for the resolved kind, and its own loads start — so one skeleton, announced once, covers the schema list and the edited app's setup, the header (and focus on Back or Cancel) stays, and nothing blank shows in between. In create mode the creation check is pending for that time, so `RequireCatalogCreation` shows its own pending state. Once the list has resolved, a change of kind, route kind or schema is a new editor session: `RequireCatalogCreation`, and the form under it, are remounted and the creation is checked afresh. Other routes' kinds are not resolved.

`SchemaApp` SHALL be registered in `APPLICATION_EDITOR_DEFINITIONS` (`apps/chat/src/pages/ApplicationEditor/definitions/index.ts`).

#### Scenario: A schema with an editor URL keeps the embedded editor

- **WHEN** `/apps-editor?schema=<id>` is opened and that schema has an `editorUrl`
- **THEN** the page shows the Metadata section and the "Create the application to configure its setup" step, and no schema form

#### Scenario: A schema without an editor URL opens the schema form

- **WHEN** `/apps-editor?schema=<id>` is opened and that schema has no `editorUrl`
- **THEN** the page shows the Metadata section and a form rendered from the schema, with no pending-create step and no iframe

#### Scenario: The schema form is used even without declared properties

- **WHEN** the editor-less schema declares no properties
- **THEN** the schema-app editor still opens, and the form reports that there are no configurable properties

#### Scenario: A skeleton stands in before the schema list arrives

- **WHEN** an existing app is opened while the schema list is still loading and empty
- **THEN** `ApplicationEditorPage` shows the editor header, with working Back and Cancel, over form skeletons, and loads no schema until it can resolve the kind

#### Scenario: One skeleton from the schema list to the form
- **GIVEN** an existing schema-form app was opened while the schema list was loading, and the skeleton has been drawn
- **WHEN** the schema list arrives while the app's details are still loading
- **THEN** the same header and Back button stay, the skeleton stays drawn with its one announcement, and the form replaces it once the details are in and the skeleton has had its minimum time — no second skeleton or announcement follows

### Requirement: The schema-app Setup renders the schema with SchemaRenderer

`SchemaAppSetup` (`apps/chat/src/pages/ApplicationEditor/setup/SchemaAppSetup.tsx`) SHALL load the full JSON schema for `AppsEditorQuery.Schema` through `getApplicationSchema(schemaId)` (`apps/chat/src/server-api/application-schemas.ts`) in a `useEffect` with a cancelled flag, and render it with the kit's 2.0 `SchemaRenderer` (`variant={SchemaRendererVariant.Flat}`), which replaced the former 1.0 `DialSchemaRenderer`. Its `onChange` and `onDefaultValues` SHALL both write the whole value into the setup's `properties`. An empty schema id fails without a request.

The edited app's Setup mounts only once the page's skeleton is gone, so the schema SHALL NOT wait for it: the schema app definition's `loadSetup` requests the schema of the edited deployment (`applicationTypeSchemaId`) alongside `getDeploymentDetails` and settles once both have (`loadApplicationSchema`, `apps/chat/src/pages/ApplicationEditor/setup/application-schema-request.ts`). It returns the outcome in the loaded setup as `loadedSchema` (`schemaId` plus the schema, or no schema when the request failed), and an edit-mode `SchemaAppSetup` renders that schema when it is the one the route names, instead of starting its own request. No module-level state carries the schema, so a remount or StrictMode's doubled effects request nothing again; create mode, or a schema the deployment does not name, requests the schema when the Setup mounts. A failed schema request is not a failed `loadSetup`: the Setup shows its own load error. `loadedSchema` is never sent to DIAL Core.

`skipUntouched` SHALL be on while no submit is blocked and off while a missing required property blocks it (`skipUntouched={!errors.properties}`), so after a blocked Create/Save every missing required field is marked invalid, not only the touched ones (WCAG 3.3.1).

Its states SHALL be:

| State | Rendering |
|---|---|
| schema loading | a `SkeletonShimmer` of three `FormFieldSkeleton` fields in the Setup slot, timed by `useSkeletonTiming` with a crossfade and announcing `appsEditor.schemaForm.loadingLabel` ("Loading application settings") once drawn; the error, empty and form states appear only after it. The saved properties and, in parallel, the schema of an edited app load behind the page's own skeleton, before the Setup mounts, so the Setup's own skeleton is normally not drawn for an edited app |
| schema load failed | `ErrorMessageNotification` with `appsEditor.schemaForm.loadFailed` |
| ready, but no top-level property is shown (none declared, or every one `isHidden` directly or through its `$defs` reference — `hasVisibleSchemaProperties`) | `NoDataContent` with `appsEditor.schemaForm.empty` instead of the renderer |
| ready, create mode | the renderer without `defaultValue`, so it fills in the schema's defaults |
| ready, edit mode | the renderer, with `defaultValue` set to the schema's top-level `default`s overlaid by the saved `properties` (`getSchemaTopLevelDefaults`), so a property added to the schema after the app was saved gets its default |
| required property missing on submit | a `role="alert"` line with `appsEditor.schemaForm.requiredMissing` above the renderer, and every missing required field marked invalid |

The renderer reads `defaultValue` only on mount, so in edit mode it SHALL mount only after the saved properties have loaded.

The setup model is `SchemaApplicationSetup` (`apps/chat/src/models/application-editor.ts`): `properties?: Record<string, unknown>` and `requiredProperties: string[]`. The component SHALL copy the schema's top-level `required` list into `requiredProperties` whenever the two differ as sets, because loading an edited app replaces the whole setup.

The component SHALL report `onReadyChange(false)` until the form is shown and the schema's `required` list is in the setup, and `true` afterwards; `ApplicationFormEditor` disables Create/Save while the Setup is not ready, in create mode as in edit mode. So a submit can never be validated against an empty required list while the schema is still loading.

**Endpoint reused** — no new endpoint. `GET /api/v1/application-schemas/:id` (operationId `getApplicationSchema`, generated `applicationsApi.getApplicationSchema({ id })`, normal method), cached server-side under `application-schemas:item:<userSub>:<schemaId>` for 60 seconds with TTL-only invalidation, as `application-schemas-get` specifies. Example: `GET /api/v1/application-schemas/https%3A%2F%2Fexample.com%2Fschemas%2Ftext-classification` → `200 { "$id": "…", "type": "object", "properties": { "labels": { "type": "string", "title": "Labels" } }, "required": ["labels"] }`; `400` for an invalid or empty id, `401`/`403` pass through, `404` when unknown, `429` when DIAL Core rate-limits, `502` for upstream 5xx, `503` when DIAL Core is unreachable — all shown as the load-failed message.

**i18n**: `appsEditor.schemaForm.loadFailed` ("Failed to load the application settings. Please try again."), `appsEditor.schemaForm.requiredMissing` ("Fill in all required settings."), declared as `AppsEditorI18nKeys.SchemaFormLoadFailed` / `SchemaFormRequiredMissing`. The renderer's own texts are left at the kit's English defaults.

**RTL**: none beyond the kit renderer and the shared editor layout, which use logical properties.

**Feature gate**: none of its own; the page is reached only through the runner Create options and Edit, which `OverlayFeature.SchemaApps` gates.

**Memoisation**: the properties change handler SHALL be a `useCallback`; the component is exported through `memo`.

#### Scenario: The form is built from the schema

- **WHEN** the schema declares a `labels` string property titled "Labels"
- **THEN** the Setup shows a "Labels" field, and `getApplicationSchema` was called with the schema id

#### Scenario: A failed schema load is reported

- **WHEN** `getApplicationSchema` rejects
- **THEN** the Setup shows `appsEditor.schemaForm.loadFailed` and no form

#### Scenario: Edit waits for the saved properties

- **WHEN** an existing app is opened before its details have loaded
- **THEN** the Metadata and Setup sections show the page's loading skeleton, and the form mounts afterwards pre-filled with the saved values

#### Scenario: Edit requests the schema alongside the saved properties

- **WHEN** an existing app whose deployment names its schema is opened and its details are still loading
- **THEN** the schema is already requested, and the form that replaces the skeleton renders from that one request

### Requirement: A schema app is created in one request with its properties

`schemaAppDefinition` (`apps/chat/src/pages/ApplicationEditor/definitions/schemaAppDefinition.tsx`) SHALL use `ApplicationCreateStrategy.AllAtOnce`, so the Metadata and the form values are sent together and the editor then returns to `ROUTES.Catalog`. Its `create` SHALL call `createApplication` (`POST /api/v1/applications`, operationId `createApplication`) with `type` set to the schema id and `applicationProperties` set to the form value (`{}` when empty), plus the trimmed name, description, icon, version, topics and locale fields.

Example body:

```json
{
  "name": "Classifier",
  "type": "https://example.com/schemas/text-classification",
  "applicationProperties": { "labels": "spam,ham" }
}
```

Its `validateSetup` SHALL return a `properties` error (`appsEditor.schemaForm.requiredMissing`) when any name in `requiredProperties` has no value — absent, `null` or an empty string (`getMissingRequiredProperties`). This is the rule `SchemaRenderer` marks a required field invalid by, so every field that blocks a save is also highlighted; `false`, `0`, a whitespace-only string and an empty array count as values. Only top-level required properties are checked; nested ones are left to the renderer's own highlighting.

The page title SHALL use the schema's `displayName` (`appsEditor.createTitle` / `appsEditor.editTitle` with `{{type}}`), falling back to `appsEditor.defaultTypeName`. The definition reports success through `getNotificationTarget: resolveSchemaNotificationTarget`: the `Quick app` copy for the QuickApp schema, the `SchemaApp` copy naming the schema's `displayName` (e.g. "External app edited successfully") for any other known schema, and the generic `Agent` copy when the schema is unknown (see `entity-operation-notifications`). The embedded-editor kind (`quickAppDefinition`) resolves its notifications the same way.

#### Scenario: Creation is blocked while a required property is empty

- **WHEN** the schema requires `labels`, the user fills the name and leaves `labels` empty, then clicks Create
- **THEN** `appsEditor.schemaForm.requiredMissing` is shown, the `labels` field is marked invalid, and `createApplication` is not called

#### Scenario: Create waits for the schema

- **WHEN** the schema is still loading
- **THEN** the Create button is disabled

#### Scenario: One request carries the form values

- **WHEN** the user fills the name "Classifier" and `labels` with "spam,ham", then clicks Create
- **THEN** `createApplication` is called once with `type` equal to the schema id and `applicationProperties: { labels: "spam,ham" }`
- **AND** the editor navigates to the Catalog

### Requirement: An edited schema app loads and saves its properties

`schemaAppDefinition.loadSetup` SHALL read `applicationDetails.applicationProperties` from `getDeploymentDetails(appId)` (`{}` when absent). Its `update` SHALL call `updateApplication` (`PATCH /api/v1/applications/:applicationName`, operationId `updateApplication`) with the Metadata fields and `applicationProperties` set to the form value, which replaces the stored `application_properties` as `applications-write-api` specifies. The id query parameter is `AppsEditorQuery.AppId`.

#### Scenario: Saved properties are shown and saved back

- **WHEN** an app whose `applicationProperties` are `{ labels: "a,b" }` is opened for editing, the user changes `labels` to "a,b,c" and clicks Save
- **THEN** the form first shows "a,b"
- **AND** `updateApplication` is called with the app id and `applicationProperties: { labels: "a,b,c" }`
