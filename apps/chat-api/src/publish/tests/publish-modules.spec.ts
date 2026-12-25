import { CacheModule } from '@nestjs/cache-manager';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { DialCoreModule } from '../../dial/dial-core.module';
import { ApplicationShareDependenciesReader } from '../../share/dependencies/application-share-dependencies.reader';
import { ShareModule } from '../../share/share.module';
import { ApplicationValuesDependencyResolver } from '../dependencies/application-values-dependency.resolver';
import { CoreDependencyGraphResolver } from '../dependencies/core-dependency-graph.resolver';
import { PublishDependenciesService } from '../dependencies/publish-dependencies.service';
import { PublishModule } from '../publish.module';

/*
 * A provider missing from a module's `providers` fails only when Nest builds
 * the module at boot, which no unit test of a class notices.
 */
const compile = (module: unknown) =>
  Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        load: [
          () => ({
            DIAL_CORE_URL: 'http://core.test',
            AUTH_CALLBACK_BASE_URL: 'http://chat.test',
          }),
        ],
      }),
      CacheModule.register({ isGlobal: true }),
      DialCoreModule,
      module as never,
    ],
  }).compile();

describe('modules that resolve application dependencies', () => {
  it('PublishModule builds with the Core listing resolver wired into the dependencies service', async () => {
    const moduleRef = await compile(PublishModule);

    const service = moduleRef.get(PublishDependenciesService);
    expect(service).toBeInstanceOf(PublishDependenciesService);
    expect(moduleRef.get(CoreDependencyGraphResolver)).toBeInstanceOf(
      CoreDependencyGraphResolver,
    );
    expect(moduleRef.get(ApplicationValuesDependencyResolver)).toBeDefined();
    await moduleRef.close();
  });

  it('ShareModule builds with the Core listing resolver provided', async () => {
    const moduleRef = await compile(ShareModule);

    expect(moduleRef.get(CoreDependencyGraphResolver)).toBeInstanceOf(
      CoreDependencyGraphResolver,
    );
    expect(moduleRef.get(ApplicationShareDependenciesReader)).toBeInstanceOf(
      ApplicationShareDependenciesReader,
    );
    await moduleRef.close();
  });
});
