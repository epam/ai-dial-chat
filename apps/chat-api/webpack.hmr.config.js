const { readFileSync } = require('fs');
const { join } = require('path');
const { RunScriptWebpackPlugin } = require('run-script-webpack-plugin');
const TsconfigPathsPlugin = require('tsconfig-paths-webpack-plugin');
const webpack = require('webpack');
const nodeExternals = require('webpack-node-externals');
const {
  TelemetryEntryGuardPlugin,
} = require('../../tools/webpack-telemetry-entry-guard.cjs');

const LAUNCHER_PATH = join(__dirname, 'launcher', 'main.js');

/*
 * Emits `launcher/main.js` as `dist/main.js`, so the dev process starts through the same
 * CommonJS launcher as production (design D5, `finish-nestjs-esm-bundling`).
 */
class EmitLauncherPlugin {
  apply(compiler) {
    compiler.hooks.thisCompilation.tap('EmitLauncherPlugin', (compilation) => {
      compilation.fileDependencies.add(LAUNCHER_PATH);
      compilation.hooks.processAssets.tap(
        {
          name: 'EmitLauncherPlugin',
          stage: webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL,
        },
        () => {
          compilation.emitAsset(
            'main.js',
            new webpack.sources.RawSource(readFileSync(LAUNCHER_PATH)),
          );
        },
      );
    });
  }
}

/*
 * Watch + auto-restart dev config. NestJS DI/services cannot be hot-swapped via
 * webpack HMR — a full process restart on each rebuild is the reliable path.
 * Output and externals match `webpack.config.js`: a native ES module bundle `app.mjs`
 * that loads every installed package through `import`.
 */
module.exports = {
  entry: {
    app: './src/main.ts',
  },
  target: 'node',
  devtool: 'inline-source-map',
  experiments: { outputModule: true },
  externalsType: 'module',
  externals: [
    nodeExternals({
      importType: 'module',
      modulesDir: join(__dirname, '..', '..', 'node_modules'),
    }),
  ],
  output: {
    path: join(__dirname, 'dist'),
    module: true,
    chunkFormat: 'module',
    library: { type: 'module' },
    filename: '[name].mjs',
    chunkFilename: '[name].mjs',
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        exclude: /node_modules/,
        use: {
          loader: 'ts-loader',
          options: {
            transpileOnly: true,
            configFile: join(__dirname, 'tsconfig.app.json'),
          },
        },
      },
    ],
  },
  resolve: {
    extensions: ['.tsx', '.ts', '.js'],
    plugins: [
      new TsconfigPathsPlugin({
        configFile: join(__dirname, 'tsconfig.app.json'),
      }),
    ],
  },
  plugins: [
    /* Ignore emitted `.js`, but keep watching the launcher so an edit to it re-emits `main.js`. */
    new webpack.WatchIgnorePlugin({
      paths: [/^(?!.*[\\/]launcher[\\/]main\.js$).*\.js$/, /\.d\.ts$/],
    }),
    new EmitLauncherPlugin(),
    new TelemetryEntryGuardPlugin(),
    new RunScriptWebpackPlugin({ name: 'main.js', autoRestart: true }),
  ],
};
