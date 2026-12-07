/*
 * Vitest `globalSetup`: runs once in the main process, before the worker
 * threads start. Worker threads share the process time zone and ignore a
 * `process.env.TZ` change made inside a spec, so a project whose specs assume
 * UTC pins it here for every worker. A spec that needs another viewer zone
 * mocks the function that reads it instead.
 */
const setup = () => {
  process.env.TZ = 'UTC';
};

export default setup;
