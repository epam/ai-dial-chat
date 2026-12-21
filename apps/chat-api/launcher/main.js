/*
 * `node dist/main.js` entry (design D2, `finish-nestjs-esm-bundling`): registers the OTel ESM
 * loader hook, limited to the modules the HTTP/Undici instrumentations patch, before `app.mjs`.
 */
const { register } = require('node:module');
const { pathToFileURL } = require('node:url');

register('@opentelemetry/instrumentation/hook.mjs', pathToFileURL(__filename), {
  data: { include: ['http', 'https', 'undici'] },
});

import('./app.mjs').catch((error) => {
  console.error('Failed to load the application bundle:', error);
  process.exit(1);
});
