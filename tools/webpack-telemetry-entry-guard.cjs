/*
 * Fails a Nest app's webpack build when the entry chunk (`dist/app.mjs`) imports a package that
 * is not part of OpenTelemetry or Node itself.
 *
 * Each module external of an ES module chunk becomes a static `import` at the top of that chunk's
 * file, so the entry chunk's externals are all evaluated before `main.ts` runs `sdk.start()`.
 * `observability-telemetry` ("Telemetry initialization order") requires the SDK to start before
 * Nest, Express or any HTTP client is loaded, so `main.ts` imports only the telemetry module
 * statically and loads the application graph with a dynamic `import()` into a separate chunk.
 * This plugin keeps it that way: a static import of application code in `main.ts`, or a package
 * import added to the telemetry module, turns into a build error naming the package.
 */
const { builtinModules } = require('node:module');
const webpack = require('webpack');

const PLUGIN_NAME = 'TelemetryEntryGuardPlugin';

const DEFAULT_ALLOWED = [/^@opentelemetry\//];

const isNodeBuiltin = (request) =>
  request.startsWith('node:') || builtinModules.includes(request);

const getExternalRequest = (module) => {
  const { request } = module;
  if (Array.isArray(request)) return request.join('/');
  if (typeof request === 'string') return request;
  return undefined;
};

class TelemetryEntryGuardPlugin {
  /**
   * @param {{ allowed?: RegExp[] }} [options] - package requests the entry chunk may import
   *   besides Node builtins; defaults to `@opentelemetry/*`
   */
  constructor(options = {}) {
    this.allowed = options.allowed ?? DEFAULT_ALLOWED;
  }

  apply(compiler) {
    compiler.hooks.thisCompilation.tap(PLUGIN_NAME, (compilation) => {
      compilation.hooks.afterSeal.tap(PLUGIN_NAME, () => {
        const offending = new Set();
        for (const chunk of compilation.chunks) {
          if (!chunk.hasRuntime()) continue;
          for (const module of compilation.chunkGraph.getChunkModulesIterable(
            chunk,
          )) {
            if (!(module instanceof webpack.ExternalModule)) continue;
            const request = getExternalRequest(module);
            if (
              request == null ||
              isNodeBuiltin(request) ||
              this.allowed.some((pattern) => pattern.test(request))
            ) {
              continue;
            }
            offending.add(request);
          }
        }
        if (offending.size === 0) return;
        const names = [...offending]
          .sort()
          .map((request) => `'${request}'`)
          .join(', ');
        compilation.errors.push(
          new webpack.WebpackError(
            `${PLUGIN_NAME}: the entry chunk imports ${names}, which would load before the ` +
              'OpenTelemetry SDK starts. Load application code from main.ts with a dynamic ' +
              'import() of ./bootstrap.',
          ),
        );
      });
    });
  }
}

module.exports = { TelemetryEntryGuardPlugin };
