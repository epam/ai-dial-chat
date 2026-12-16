/*
 * Must stay the first import in this file: `otel-sdk.ts` initializes the OpenTelemetry Node SDK
 * (HTTP/Undici instrumentation) before Nest, Express, cookie-parser, helmet, or any DIAL SDK
 * client can `require()` those modules first. This relies on `webpack.config.js`'s
 * `optimization: false` preserving import order — see `openspec/changes/archive/2026-08-05-add-observability-support/design.md` Risks if that ever changes.
 */
import './telemetry/otel-sdk';
import {
  BadRequestException,
  Logger,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import type { ValidationError } from 'class-validator';
import { useContainer } from 'class-validator';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import 'reflect-metadata';
import { AppModule } from './app/app.module';
import { createResponseCompressionMiddleware } from './app/response-compression';
import { BOOT_ROUTE_CONFLICT_POLICY } from './app/route-conflict-policy';
import { createFrontendMiddleware } from './app/static-assets';
import { clearLegacyCookies } from './auth/cookies/cookie-options';
import { TraceparentErrorFilter } from './common/filters/traceparent-error.filter';
import { configureHttpServerTimeouts } from './common/utils/http-server-timeouts';
import {
  describeErrorForLog,
  redactStackForLog,
} from './common/utils/log-safe';
import { buildCorsOptionsDelegate } from './config/cors';
import {
  buildPermissionsPolicyHeader,
  createHelmetOptions,
} from './config/csp';
import { EnvironmentVariables } from './config/environment.config';
import { resolveLogLevels } from './config/log-levels';
import { configureProxyAgents } from './net/proxy-agent.setup';
import { createOpenApiDocument } from './openapi/openapi.config';
import { attachHttpLifecycleListener } from './telemetry/http-lifecycle-listener';
import { NestOtelLogger } from './telemetry/nestjs-otel-logger';
import { createRequestTimingMiddleware } from './telemetry/request-timing';
import { traceparentMiddleware } from './telemetry/traceparent.middleware';

const validationLogger = new Logger('ValidationPipe');

/*
 * Flattens nested `ValidationError`s into `{ property, constraints }` pairs
 * for debug logging. Deliberately never includes `.value` — class-validator
 * attaches the raw submitted value to each error, and some validated DTOs
 * carry secrets (e.g. `apiKey`, OAuth `code`), which must never reach logs.
 */
const flattenValidationErrors = (
  errors: ValidationError[],
  prefix = '',
): Array<{ property: string; constraints?: Record<string, string> }> =>
  errors.flatMap((error) => {
    const property = prefix ? `${prefix}.${error.property}` : error.property;
    const own = error.constraints
      ? [{ property, constraints: error.constraints }]
      : [];
    const nested = error.children?.length
      ? flattenValidationErrors(error.children, property)
      : [];
    return [...own, ...nested];
  });

async function bootstrap() {
  const runtimeEnvironment = process.env;

  /*
   * Must run before `NestFactory.create(AppModule)`: `ProviderRegistryService.onModuleInit()`
   * performs OIDC discovery during that call, and behind a corporate proxy that discovery
   * request never completes without a proxy agent already installed.
   */
  configureProxyAgents();

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: new NestOtelLogger(
      resolveLogLevels(
        runtimeEnvironment['NODE_ENV'],
        runtimeEnvironment['LOG_LEVEL'],
      ),
    ),
    routeConflictPolicy: BOOT_ROUTE_CONFLICT_POLICY,
  });

  /*
   * Must run first, before `app.enableShutdownHooks()` and before any `app.use(...)` call below:
   * attaching directly to `app.getHttpServer()`'s raw `'request'` event is what makes this
   * instrumentation see guard rejections, body-parser failures, and unmatched routes that a Nest
   * interceptor or an `app.use()` middleware — whose visibility depends on registration order —
   * cannot (`openspec/changes/archive/2026-09-16-complete-bff-http-observability/design.md` D1). Moving this call later in `bootstrap()` would silently reopen that gap
   * for whatever gets registered ahead of it.
   */
  attachHttpLifecycleListener(app.getHttpServer());
  configureHttpServerTimeouts(app.getHttpServer());

  app.enableShutdownHooks();

  /*
   * Lets class-validator resolve custom `@ValidatorConstraint` classes (e.g.
   * `IsAllowedRedirectUriConstraint`) through Nest's DI container, so they
   * can inject `ConfigService` instead of reading `process.env` directly.
   * `fallbackOnErrors` keeps constraints with no DI needs working via plain
   * `new` construction.
   */
  useContainer(app.select(AppModule), { fallbackOnErrors: true });

  const configService = app.get(ConfigService<EnvironmentVariables, true>);

  app.use(createRequestTimingMiddleware(runtimeEnvironment));
  /* JSON API bodies only: SSE streams, proxied files and the frontend's
     static assets pass through as they are (`response-compression.ts`). */
  app.use(createResponseCompressionMiddleware());
  app.use(cookieParser());
  app.use((req: Request, res: Response, next: NextFunction) => {
    clearLegacyCookies(req, res, configService);
    next();
  });
  app.use(traceparentMiddleware);
  app.useGlobalFilters(new TraceparentErrorFilter());

  app.enableVersioning({ type: VersioningType.URI });

  const allowedIframeOrigins = configService.get('ALLOWED_IFRAME_ORIGINS', {
    infer: true,
  });
  const secureTransport =
    configService.get('AUTH_COOKIE_SECURE', { infer: true }) !== false;

  app.useBodyParser('json', {
    limit: configService.get('CONVERSATION_BODY_SIZE_LIMIT_BYTES', {
      infer: true,
    }),
  });

  // Security headers middleware
  const allowedConnectOrigins = configService.get('ALLOWED_CONNECT_ORIGINS', {
    infer: true,
  });
  const allowedImageOrigins = configService.get(
    'MARKDOWN_IMAGE_ALLOWED_ORIGINS',
    { infer: true },
  );
  app.use(
    helmet(
      createHelmetOptions(allowedIframeOrigins ?? [], secureTransport, {
        allowedConnectOrigins,
        allowedImageOrigins,
      }),
    ),
  );

  /*
   * Helmet has no built-in Permissions-Policy support, so it's applied here
   * to delegate Local Network Access to the same origins allowlisted for
   * iframe embedding (see csp.ts's buildPermissionsPolicyHeader doc comment).
   */
  const permissionsPolicyHeader = buildPermissionsPolicyHeader(
    allowedIframeOrigins ?? [],
  );
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Permissions-Policy', permissionsPolicyHeader);
    next();
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) => {
        const flattened = flattenValidationErrors(errors);
        validationLogger.warn(
          `Request body validation failed: ${JSON.stringify(flattened)}`,
        );
        return new BadRequestException(
          flattened.flatMap(({ constraints }) =>
            Object.values(constraints ?? {}),
          ),
        );
      },
    }),
  );
  const globalPrefix = configService.get('API_PREFIX', { infer: true });

  app.setGlobalPrefix(globalPrefix);
  app.enableCors(
    buildCorsOptionsDelegate({
      origin: configService.get('CORS_ORIGIN', { infer: true }),
      credentials: true,
      exposedHeaders: [
        'X-CSRF-Token',
        'X-DIAL-CLIENT-CHANNEL-ID',
        'traceparent',
      ],
    }),
  );

  app.use(
    await createFrontendMiddleware({
      allowedIframeOrigins: allowedIframeOrigins ?? [],
      allowedConnectOrigins,
      allowedImageOrigins,
      secureTransport,
      cspMode: configService.get('CSP_MODE', { infer: true }),
      allowStyleAttributes: configService.get('CSP_ALLOW_STYLE_ATTRIBUTES', {
        infer: true,
      }),
      reportUri: configService.get('CSP_REPORT_URI', { infer: true }),
      overlaySandboxEnabled: configService.get('OVERLAY_SANDBOX_ENABLED', {
        infer: true,
      }),
      apiPrefix: globalPrefix,
    }),
  );

  const port = configService.get('PORT', { infer: true });
  await app.listen(port);

  Logger.log(
    `Application is running on: http://localhost:${port}/${globalPrefix}`,
  );

  const shouldExposeSwagger = runtimeEnvironment['NODE_ENV'] !== 'production';
  if (shouldExposeSwagger) {
    const document = createOpenApiDocument(app, port);
    SwaggerModule.setup('api/docs', app, document);
    Logger.log(
      `📚 Swagger documentation available at: http://localhost:${port}/api/docs`,
    );
  }
}

bootstrap().catch((error: unknown) => {
  Logger.error(
    `Failed to start application: ${describeErrorForLog(error)}`,
    redactStackForLog(error),
  );
  process.exitCode = 1;
});
