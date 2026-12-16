import 'reflect-metadata';
import {
  Controller,
  Get,
  type DynamicModule,
  type ForwardReference,
  type INestApplication,
  type Type,
  VersioningType,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { STRICT_ROUTE_CONFLICT_POLICY } from '../route-conflict-policy';

/*
 * Nest's module metadata keys (`MODULE_METADATA` in `@nestjs/common/constants`),
 * spelled out so the walk below does not depend on a deep import.
 */
const IMPORTS_METADATA = 'imports';
const CONTROLLERS_METADATA = 'controllers';

type ModuleEntry =
  Type | DynamicModule | ForwardReference | Promise<DynamicModule> | undefined;

const isForwardReference = (entry: object): entry is ForwardReference =>
  'forwardRef' in entry;

const isDynamicModule = (entry: object): entry is DynamicModule =>
  'module' in entry;

/*
 * Walks every module reachable from `root` — static imports, dynamic modules
 * (including the promises `forRoot` returns) and forward references — and
 * collects their controllers, so a controller added to any module is covered
 * without editing this spec.
 */
const collectControllers = async (root: Type): Promise<Type[]> => {
  const visited = new Set<unknown>();
  const controllers = new Set<Type>();

  const visit = async (entry: ModuleEntry): Promise<void> => {
    const awaited = await entry;
    if (awaited == null) return;
    const resolved = isForwardReference(awaited)
      ? awaited.forwardRef()
      : awaited;
    if (visited.has(resolved)) return;
    visited.add(resolved);

    const moduleClass: Type = isDynamicModule(resolved)
      ? resolved.module
      : resolved;
    const dynamicPart = isDynamicModule(resolved) ? resolved : undefined;

    const ownControllers: Type[] = [
      ...(Reflect.getMetadata(CONTROLLERS_METADATA, moduleClass) ?? []),
      ...(dynamicPart?.controllers ?? []),
    ];
    ownControllers.forEach((controller) => controllers.add(controller));

    const imports: ModuleEntry[] = [
      ...(Reflect.getMetadata(IMPORTS_METADATA, moduleClass) ?? []),
      ...((dynamicPart?.imports ?? []) as ModuleEntry[]),
    ];
    for (const imported of imports) await visit(imported);
  };

  await visit(root);
  return [...controllers];
};

/*
 * Stands in for every provider. Some controller constructors read
 * configuration (`HealthController` calls `config.get`), so any property is a
 * callable that returns `undefined`; `then` stays undefined so Nest never
 * treats the stub as a promise.
 */
const createProviderStub = (): unknown => {
  const stub: unknown = new Proxy(() => undefined, {
    get: (_target, property) => (property === 'then' ? undefined : stub),
    apply: () => undefined,
  });
  return stub;
};

/*
 * Registers `controllers` the way `main.ts` does (global prefix + URI
 * versioning) under the strict policy. Every provider is a stub: route
 * registration reads controller metadata only.
 */
const initApp = async (controllers: Type[]): Promise<INestApplication> => {
  const moduleRef = await Test.createTestingModule({ controllers })
    .useMocker(createProviderStub)
    .compile();
  const app = moduleRef.createNestApplication({
    logger: false,
    routeConflictPolicy: STRICT_ROUTE_CONFLICT_POLICY,
  });
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI });
  await app.init();
  return app;
};

@Controller({ path: 'fixture-shadow', version: '1' })
class ShadowingFixtureController {
  @Get('folders')
  listFolders() {
    return [];
  }

  @Get(':name')
  getByName() {
    return {};
  }
}

@Controller({ path: 'fixture-duplicate', version: '1' })
class DuplicateFixtureController {
  @Get(':id')
  getFirst() {
    return {};
  }

  @Get(':id')
  getSecond() {
    return {};
  }
}

describe('route conflicts', () => {
  let appControllers: Type[];
  let app: INestApplication | undefined;

  beforeAll(async () => {
    /* Same placeholders `openapi-spec.ts` uses, so `ConfigModule.forRoot` validation passes. */
    vi.stubEnv(
      'DIAL_CORE_URL',
      process.env['DIAL_CORE_URL'] || 'http://localhost:8080',
    );
    vi.stubEnv(
      'AUTH_SESSION_SECRET',
      process.env['AUTH_SESSION_SECRET'] || '0'.repeat(64),
    );
    vi.stubEnv(
      'AUTH_CALLBACK_BASE_URL',
      process.env['AUTH_CALLBACK_BASE_URL'] || 'http://localhost:5000',
    );
    const { AppModule } = await import('../app.module');
    appControllers = await collectControllers(AppModule);
  }, 60_000);

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('collects controllers from nested feature modules', async () => {
    const { ToolsetsController } =
      await import('../../toolsets/toolsets.controller');
    const { ToolsetFoldersController } =
      await import('../../toolsets/toolset-folders.controller');

    expect(appControllers).toContain(ToolsetsController);
    expect(appControllers).toContain(ToolsetFoldersController);
  });

  it('registers every application route without a duplicate or a shadow', async () => {
    app = await initApp(appControllers);

    expect(app).toBeTruthy();
  }, 60_000);

  it('rejects a literal route registered before a parametric sibling, naming both handlers', async () => {
    await expect(initApp([ShadowingFixtureController])).rejects.toThrow(
      /ShadowingFixtureController#getByName[\s\S]*ShadowingFixtureController#listFolders|ShadowingFixtureController#listFolders[\s\S]*ShadowingFixtureController#getByName/,
    );
  });

  it('rejects two handlers for the same method, path and version', async () => {
    await expect(initApp([DuplicateFixtureController])).rejects.toThrow(
      /DuplicateFixtureController#getFirst[\s\S]*DuplicateFixtureController#getSecond|DuplicateFixtureController#getSecond[\s\S]*DuplicateFixtureController#getFirst/,
    );
  });
});
