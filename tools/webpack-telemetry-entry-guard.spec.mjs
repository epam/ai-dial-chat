import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import webpack from 'webpack';

const require = createRequire(import.meta.url);
const {
  TelemetryEntryGuardPlugin,
} = require('./webpack-telemetry-entry-guard.cjs');

const fixtureRoot = mkdtempSync(join(tmpdir(), 'telemetry-entry-guard-'));

after(() => {
  rmSync(fixtureRoot, { recursive: true, force: true });
});

/*
 * Builds a fixture with the externals setup of the Nest apps' `webpack.config.js`: an ES module
 * bundle whose bare package requests all stay external `import`s.
 */
const build = (name, files) => {
  const dir = join(fixtureRoot, name);
  Object.entries(files).forEach(([file, source]) => {
    writeFileSync(join(fixtureRoot, `${name}-${file}`), source);
  });
  return new Promise((resolve, reject) => {
    webpack(
      {
        mode: 'none',
        target: 'node',
        context: fixtureRoot,
        entry: { app: `./${name}-main.js` },
        experiments: { outputModule: true },
        externalsType: 'module',
        externals: [
          ({ request }, callback) =>
            /^[@a-z]/.test(request)
              ? callback(null, `module ${request}`)
              : callback(),
        ],
        output: {
          path: dir,
          module: true,
          chunkFormat: 'module',
          library: { type: 'module' },
          filename: '[name].mjs',
          chunkFilename: '[name].mjs',
        },
        plugins: [new TelemetryEntryGuardPlugin()],
      },
      (error, stats) => (error ? reject(error) : resolve(stats)),
    );
  });
};

const errorMessages = (stats) =>
  stats
    .toJson({ all: false, errors: true })
    .errors.map(({ message }) => message);

describe('TelemetryEntryGuardPlugin', () => {
  it('accepts an entry that imports only telemetry and loads the app dynamically', async () => {
    const stats = await build('split', {
      'main.js': [
        "import '@opentelemetry/api';",
        "import 'node:async_hooks';",
        'await import(/* webpackChunkName: "bootstrap" */ \'./split-bootstrap.js\');',
      ].join('\n'),
      'bootstrap.js': "import '@nestjs/core';\nimport 'express';\n",
    });

    assert.deepEqual(errorMessages(stats), []);
  });

  it('rejects an entry that imports an application package statically', async () => {
    const stats = await build('static', {
      'main.js':
        "import '@opentelemetry/api';\nimport './static-bootstrap.js';\n",
      'bootstrap.js': "import '@nestjs/core';\nimport 'express';\n",
    });

    const messages = errorMessages(stats);
    assert.equal(messages.length, 1);
    assert.match(messages[0], /imports '@nestjs\/core', 'express'/);
  });
});
