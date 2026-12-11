import { getDeploymentDetails } from '../../server-api/deployments';
import { listExternalServices } from '../../server-api/external-services';
import { getToolset, logoutToolset } from '../../server-api/toolsets';

/** The requests the embedded app editor's host answers its iframe with. */
export interface AppEditorIframeRequests {
  /** Reads a deployment's details, for a toolset's refreshed credentials. */
  getDeploymentDetails: typeof getDeploymentDetails;
  /** Reads a toolset, for its auth settings and post-login status. */
  getToolset: typeof getToolset;
  /** Logs the user out of a toolset. */
  logoutToolset: typeof logoutToolset;
  /** Lists an application's external services, for a relayed login. */
  listExternalServices: typeof listExternalServices;
}

/* Stateless, so one object for every render. */
const APP_EDITOR_IFRAME_REQUESTS: AppEditorIframeRequests = {
  getDeploymentDetails,
  getToolset,
  logoutToolset,
  listExternalServices,
};

/**
 * The toolset and external-service requests `AppEditorIframe` runs when the
 * embedded editor asks its host to log in or out, so the iframe host never
 * imports `server-api`. Stable.
 */
export const useAppEditorIframeRequests = (): AppEditorIframeRequests =>
  APP_EDITOR_IFRAME_REQUESTS;
