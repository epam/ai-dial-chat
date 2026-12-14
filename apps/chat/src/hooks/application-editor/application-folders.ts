/*
 * The Save panel's Personal folder lister for applications. Stateless, so a
 * plain module rather than a hook: the application editor imports it instead
 * of `server-api`.
 */
export { listApplicationFolders } from '../../server-api/applications';
