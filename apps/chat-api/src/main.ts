/*
 * Entry of `dist/app.mjs`. Telemetry starts before the application graph is loaded
 * (`observability-telemetry`, "Telemetry initialization order"):
 *
 * 1. the CommonJS launcher `dist/main.js` (`launcher/main.js`) registers the OpenTelemetry ESM
 *    loader hook before it imports this bundle;
 * 2. the static import below starts the OpenTelemetry Node SDK. It is the only static import
 *    here, so this chunk's package imports are the SDK's own;
 * 3. the dynamic `import()` then loads `./bootstrap` (Nest, Express, cookie-parser, helmet, or any DIAL SDK client) as a separate chunk,
 *    whose package imports are evaluated only now.
 *
 * Do not add a static import of application code to this file: webpack hoists every package
 * import of a chunk to the top of the emitted file, ahead of `sdk.start()`.
 */
import './telemetry/otel-sdk';

await import(/* webpackChunkName: "bootstrap" */ './bootstrap');
