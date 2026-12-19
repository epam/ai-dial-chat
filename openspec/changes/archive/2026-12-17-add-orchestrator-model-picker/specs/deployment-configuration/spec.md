# Spec Delta

## MODIFIED Requirements

### Requirement: Shared types for deployment configuration schema

`libs/chat-shared/src/models/deployment-configuration.ts` SHALL export the following interfaces (all with JSDoc on every property):

- **`StarterWidgetOptions`** — DIAL widget options for a starter button entry:
  - `populateText: string | null` — text to populate in the input field; `null` means the starter carries no text of its own
  - `submit: boolean` — when true, auto-submits after populating
  - `confirmationMessage: string | null` — optional confirmation prompt before submission

- **`StarterOption`** — one entry in a `starter` property's `oneOf` array:
  - `const: number` — numeric schema `const` value (used as React key)
  - `title: string` — display label for the button
  - `'dial:widgetOptions': StarterWidgetOptions` — DIAL-specific widget options

- **`OrchestratorModelOption`** — one entry in an `orchestrator_model` property's `oneOf` array:
  - `const: string` — the deployment id to send back as the pick
  - `title: string` — display label for the model

- **`DeploymentConfigurationSchemaProperty`** — a single property within a deployment configuration JSON Schema:
  - `default?: unknown`
  - `description?: string`
  - `'dial:widget'?: string`
  - `oneOf?: StarterOption[] | OrchestratorModelOption[] | unknown[]`
  - `[key: string]: unknown` index signature

- **`DeploymentConfigurationSchema`** — the JSON Schema object returned by the configuration endpoint:
  - `type?: string`
  - `title?: string`
  - `additionalProperties?: boolean | Record<string, unknown>`
  - `properties?: Record<string, DeploymentConfigurationSchemaProperty>`
  - `isChatMessageInputDisabled?: boolean` — mapped by the backend from `dial:chatMessageInputDisabled`
  - `[key: string]: unknown` index signature

All five interfaces SHALL be re-exported from `libs/chat-shared/src/index.ts`.

#### Scenario: StarterOption shape matches DIAL Core API response

- **WHEN** DIAL Core returns a starter `oneOf` entry such as `{ const: 1, title: "WEO US GDP projection", "dial:widgetOptions": { populateText: "What is...", submit: true, confirmationMessage: null } }`
- **THEN** it is assignable to `StarterOption` without casting

#### Scenario: OrchestratorModelOption shape matches DIAL Core API response

- **WHEN** DIAL Core returns an `orchestrator_model` `oneOf` entry such as `{ const: "claude-sonnet-5-5", title: "Claude Sonnet" }`
- **THEN** it is assignable to `OrchestratorModelOption` without casting

---

### Requirement: Frontend consumption of deployment configuration schema

The system SHALL expose the deployment configuration schema (`DeploymentConfigurationSchema`) to frontend consumers for:
1. Extracting starter options from `properties.*.oneOf` arrays (existing behavior).
2. Extracting tool toggle metadata from every boolean property of the schema.
3. Extracting the orchestrator model options a deployment offers from its `properties.orchestrator_model.oneOf` array, when present (see the `orchestrator-model-selection` capability).

The `DeploymentsContext` SHALL continue to expose `selectedDeploymentConfiguration: DeploymentConfigurationSchema | null` unchanged. Downstream consumers (hooks, components) are responsible for interpreting specific schema properties.

#### Scenario: Existing starter extraction unchanged
- **WHEN** the deployment configuration schema contains a property with `oneOf` starter options and `dial:widget: "starter"`
- **THEN** `getStartersFromSchema()` continues to extract and render starter buttons as before

#### Scenario: Tool extraction from boolean properties
- **WHEN** the deployment configuration schema contains a boolean-typed property
- **THEN** the `useToolsMenu` hook extracts that property's `title` and `default` to construct a `ToolMenuItem`, one per boolean property

#### Scenario: Non-boolean properties ignored
- **WHEN** the deployment configuration schema contains non-boolean properties (strings, numbers, `oneOf` starters)
- **THEN** those properties are NOT rendered as tool menu items

#### Scenario: Schema with both starters and tools
- **WHEN** the schema contains both a starter property (with `oneOf`) and a boolean tool property
- **THEN** both starter buttons and the Tools menu item render independently without interference

#### Scenario: Orchestrator model extraction from the reserved property name
- **WHEN** the deployment configuration schema contains `properties.orchestrator_model` with a `oneOf` array of two or more `{const, title}` entries
- **THEN** the orchestrator model picker extracts those entries as the deployment's offered models, as defined by the `orchestrator-model-selection` capability

#### Scenario: Non-reserved oneOf properties ignored by the orchestrator model picker
- **WHEN** the deployment configuration schema contains an `oneOf` property that is neither `starter`/`button` nor `orchestrator_model`
- **THEN** that property is NOT treated as orchestrator model options

#### Scenario: Schema with starters, tools, and orchestrator models
- **WHEN** the schema contains a starter property (with `oneOf`), a boolean tool property, and an `orchestrator_model` property
- **THEN** starter buttons, the Tools menu item, and the orchestrator model picker all render independently without interference
