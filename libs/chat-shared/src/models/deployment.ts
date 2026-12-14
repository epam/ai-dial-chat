import type { OrchestratorModelOption } from './deployment-configuration';
import type { DeploymentFeatures } from './deployment-features';

/** A host-agnostic view model for a single deployment shown in UI components. */
export interface DeploymentItem {
  /** Unique stable identifier from DIAL Core. */
  id: string;
  /** Human-readable display name. Falls back to `id` when absent. */
  displayName?: string;
  /** URL-safe icon reference. Resolved to a usable `<img src>` by the host app before passing. */
  iconUrl?: string;
  /** Deployment kind — used to choose a fallback icon. Typically `'model'` or `'application'`. */
  type?: string;
  /** MIME types accepted as input attachments (e.g. `['audio/*', 'image/*']`). Undefined when not specified by DIAL Core. */
  inputAttachmentTypes?: string[];
  /** Feature flags for this deployment, controlling which per-conversation settings are available. */
  features?: DeploymentFeatures;
  /** Maximum number of attachments allowed per message. Undefined when not specified by DIAL Core. */
  maxInputAttachments?: number;
  /** Human-readable description of the deployment. */
  description?: string;
  /** Timestamp of last update time from DIAL Core (e.g. 1714768496000). */
  updatedAt?: number;
  /** Display version string. */
  displayVersion?: string;
  /** Whether this deployment is featured (configured via env). */
  isFeatured?: boolean;
  /** Whether this deployment is hidden (configured via env). */
  isHidden?: boolean;
  /** Topics associated with the deployment. */
  topics?: string[];
  /** Orchestrator model choices this deployment offers, when it has two or more. Empty or omitted means the item has no "Use with" submenu. */
  orchestratorModelOptions?: OrchestratorModelOption[];
  /** The currently picked orchestrator model id, when `orchestratorModelOptions` is non-empty. */
  selectedOrchestratorModelId?: string;
}
