const { join } = require('path');
const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');
const nodeExternals = require('webpack-node-externals');
const {
  TelemetryEntryGuardPlugin,
} = require('../../tools/webpack-telemetry-entry-guard.cjs');

/*
 * Native ES module bundle `dist/app.mjs`; every installed package stays external and loads
 * through `import`. `dist/main.js` is the CommonJS launcher copied from `launcher/main.js`,
 * which registers the OpenTelemetry ESM hook first (design D1/D2, `finish-nestjs-esm-bundling`).
 */
module.exports = {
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
    clean: true,
    module: true,
    chunkFormat: 'module',
    library: { type: 'module' },
    filename: 'app.mjs',
    /* `src/bootstrap.ts`, loaded by `main.ts` after the SDK starts, becomes `bootstrap.mjs`. */
    chunkFilename: '[name].mjs',
    ...(process.env.NODE_ENV !== 'production' && {
      devtoolModuleFilenameTemplate: '[absolute-resource-path]',
    }),
  },
  plugins: [
    new NxAppWebpackPlugin({
      target: 'node',
      compiler: 'tsc',
      main: './src/main.ts',
      tsConfig: './tsconfig.app.json',
      assets: [
        './src/assets',
        { input: './launcher', glob: 'main.js', output: '.' },
      ],
      optimization: false,
      outputHashing: 'none',
      generatePackageJson: false,
      sourceMap: true,
      externalDependencies: 'none',
      mergeExternals: true,
    }),
    new TelemetryEntryGuardPlugin(),
  ],
};
