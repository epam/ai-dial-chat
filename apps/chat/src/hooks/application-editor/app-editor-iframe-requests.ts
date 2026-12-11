/*
 * The toolset and external-service requests `AppEditorIframe` runs when the
 * embedded editor asks its host to log in or out. Stateless, so a plain
 * module rather than a hook: the iframe host imports these instead of
 * `server-api`.
 */
export { getDeploymentDetails } from '../../server-api/deployments';
export { listExternalServices } from '../../server-api/external-services';
export { getToolset, logoutToolset } from '../toolsets/toolset-requests';
