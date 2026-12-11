/*
 * The create page's save request for `useScheduledTaskSubmit`. Stateless, so
 * a plain module rather than a hook: the page imports it instead of
 * `server-api`.
 */
export { createScheduledTask } from '../../server-api/scheduled-tasks.api';
