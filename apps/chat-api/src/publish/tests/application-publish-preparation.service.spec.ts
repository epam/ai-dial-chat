import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApplicationResourceService } from '../../applications/application-resource.service';
import type { DialClientService } from '../../dial/dial-client.service';
import type { ApplicationPublishCopyService } from '../application-publish-copy.service';
import {
  ApplicationPublishPreparationService,
  ReferenceMismatchError,
  type ApplicationDependencyPlan,
} from '../application-publish-preparation.service';
import {
  DependencyListingError,
  DependencyListingFailure,
} from '../dependencies/dependency-listing.error';
import { PublishDependenciesService } from '../dependencies/publish-dependencies.service';
import { CatalogEntityType } from '../dto/catalog-entity-params.dto';
import { ResourceDependencyType } from '../dto/resource-dependency.dto';
import type { ApplicationPublicationScope } from '../publish-request';

const BUCKET = 'bucket-123';
const ENTITY_ID = `applications/${BUCKET}/Design/Helper__1.0.0`;
const COPY = {
  id: `applications/${BUCKET}/Design/.publish-staging/Helper__1.0.0`,
  resource: { bucket: BUCKET, path: 'Design/.publish-staging/Helper__1.0.0' },
};

const dependency = (type: ResourceDependencyType, id: string) => ({
  id,
  name: id.split('/').pop() as string,
  type,
  isPrivate: true,
});

const SKILL = dependency(ResourceDependencyType.Skill, `skills/${BUCKET}/Plan`);
const PROMPT = dependency(
  ResourceDependencyType.Prompt,
  `prompts/${BUCKET}/Greeting`,
);
const FOREIGN = dependency(
  ResourceDependencyType.Prompt,
  'prompts/other-bucket/Greeting',
);
const FILE = dependency(ResourceDependencyType.File, `files/${BUCKET}/a.txt`);
const FOLDER = dependency(
  ResourceDependencyType.File,
  `files/${BUCKET}/Helper__1.0.0/`,
);
const FOREIGN_FOLDER = dependency(
  ResourceDependencyType.File,
  'files/other-bucket/Shared/',
);

const SKILL_TARGET = `skills/public/Teams/.Helper__1.0.0.deps/${BUCKET}/Plan`;
const PROMPT_TARGET = `prompts/public/Teams/.Helper__1.0.0.deps/${BUCKET}/Greeting`;

/** The pointer the listing names for the `index`-th found dependency. */
const pointerOf = (index: number) => `/application_properties/refs/${index}`;

/** A stored body that holds each found dependency at its listed pointer. */
const bodyOf = (found: { id: string }[]) => ({
  application_type_schema_id: 'schema-1',
  application_properties: { refs: found.map(({ id }) => id) },
  iconUrl: `files/${BUCKET}/icon.png`,
});

const makeService = (
  found: unknown[],
  existing: Record<string, boolean> = {},
) => {
  const client = {
    getSkillMetadata: vi.fn(),
    listSkillMetadata: vi.fn().mockImplementation(async (_b, path: string) => ({
      response: { status: existing[`skills/public/${path}`] ? 200 : 404 },
    })),
    getPromptMetadata: vi.fn().mockImplementation(async (_b, path: string) => ({
      response: { status: existing[`prompts/public/${path}`] ? 200 : 404 },
    })),
  };
  const dependenciesService = {
    getApplicationGraphStrict: vi.fn().mockResolvedValue({
      dependencies: found.map((item, index) => ({
        dependency: item,
        pointers: [pointerOf(index)],
      })),
      folders: [],
      graph: { roots: [0], nodes: new Map(), edges: [] },
      rootId: 0,
    }),
    getDependenciesStrict: vi.fn().mockResolvedValue({ dependencies: found }),
  };
  const copyService = {
    create: vi.fn().mockImplementation(async (_s, _t, _o, rewrite) => {
      await rewrite(bodyOf(found as { id: string }[]));
      return COPY;
    }),
    delete: vi.fn().mockResolvedValue(undefined),
  };
  const applicationResources = {
    resolveOwnApplication: vi
      .fn()
      .mockResolvedValue({ bucket: BUCKET, path: 'Design/Helper__1.0.0' }),
  };
  const service = new ApplicationPublishPreparationService(
    { client } as unknown as DialClientService,
    dependenciesService as unknown as PublishDependenciesService,
    copyService as unknown as ApplicationPublishCopyService,
    applicationResources as unknown as ApplicationResourceService,
  );
  return { service, copyService, dependenciesService, applicationResources };
};

const SCOPE: ApplicationPublicationScope = {
  userSub: 'user-1',
  accessToken: 'token',
  bucket: BUCKET,
  entityId: ENTITY_ID,
  folderPath: 'Teams',
  targetResourceName: 'Helper__1.0.0',
};

describe('ApplicationPublishPreparationService', () => {
  afterEach(() => vi.restoreAllMocks());

  describe('plan', () => {
    it('keeps own non-file dependencies, targets each one and marks existing targets', async () => {
      const { service } = makeService([SKILL, PROMPT, FOREIGN, FILE], {
        [PROMPT_TARGET]: true,
      });

      const plan = await service.plan(SCOPE);

      expect(plan?.dependencies).toEqual([SKILL, PROMPT]);
      expect(plan?.toCopy).toEqual([
        { dependency: SKILL, sourceUrl: SKILL.id, targetUrl: SKILL_TARGET },
      ]);
      expect([...(plan?.targets ?? [])]).toEqual([
        [SKILL.id, SKILL_TARGET],
        [PROMPT.id, PROMPT_TARGET],
      ]);
    });

    it('keeps the pointers of every planned dependency, reused ones included', async () => {
      const { service } = makeService([SKILL, PROMPT, FOREIGN], {
        [PROMPT_TARGET]: true,
      });

      const plan = await service.plan(SCOPE);

      expect([...(plan?.pointers ?? [])]).toEqual([
        [SKILL.id, [pointerOf(0)]],
        [PROMPT.id, [pointerOf(1)]],
      ]);
    });

    it('keeps the listing, with its graph and folders, on the plan', async () => {
      const { service } = makeService([SKILL]);

      const plan = await service.plan(SCOPE);

      expect(plan?.listing?.rootId).toBe(0);
      expect(plan?.listing?.folders).toEqual([]);
    });

    it('returns an empty plan when nothing is publishable', async () => {
      const { service } = makeService([FOREIGN, FILE]);

      const plan = await service.plan(SCOPE);

      expect(plan).toMatchObject({
        dependencies: [],
        toCopy: [],
        targets: new Map(),
        pointers: new Map(),
        hasFolderReference: false,
      });
    });

    it('reports a folder reference even when no other dependency is publishable', async () => {
      const { service } = makeService([FOLDER]);

      const plan = await service.plan(SCOPE);

      expect(plan?.hasFolderReference).toBe(true);
      expect(plan?.dependencies).toEqual([]);
    });

    it('reports a folder reference next to publishable dependencies and in another bucket', async () => {
      const { service } = makeService([SKILL, FOREIGN_FOLDER]);

      const plan = await service.plan(SCOPE);

      expect(plan?.hasFolderReference).toBe(true);
      expect(plan?.dependencies).toEqual([SKILL]);
    });

    it('does not report a plain file reference as a folder', async () => {
      const { service } = makeService([SKILL, FILE]);

      const plan = await service.plan(SCOPE);

      expect(plan?.hasFolderReference).toBe(false);
    });

    it("returns undefined for another user's application without reading anything", async () => {
      const { service, dependenciesService } = makeService([SKILL]);

      const plan = await service.plan({ ...SCOPE, bucket: 'someone-else' });

      expect(plan).toBeUndefined();
      expect(
        dependenciesService.getApplicationGraphStrict,
      ).not.toHaveBeenCalled();
    });
  });

  describe('a dependency listing that fails', () => {
    const build = (error: unknown) => {
      const made = makeService([]);
      const service = new ApplicationPublishPreparationService(
        {
          client: {
            getPromptMetadata: vi.fn(),
            listSkillMetadata: vi.fn(),
          },
        } as unknown as DialClientService,
        new PublishDependenciesService(
          {} as never,
          { resolveGraph: vi.fn().mockRejectedValue(error) } as never,
        ),
        made.copyService as unknown as ApplicationPublishCopyService,
        made.applicationResources as unknown as ApplicationResourceService,
      );
      return { ...made, service };
    };
    const FAILURE = new DependencyListingError(
      DependencyListingFailure.Status,
      500,
    );

    it('reaches the caller of plan, which never reads it as no dependencies', async () => {
      const { service, copyService } = build(FAILURE);

      await expect(service.plan(SCOPE)).rejects.toBe(FAILURE);
      expect(copyService.create).not.toHaveBeenCalled();
    });

    it('reaches the caller of prepare, with no copy made', async () => {
      const { service, copyService } = build(FAILURE);

      await expect(service.prepare(SCOPE)).rejects.toBe(FAILURE);
      expect(copyService.create).not.toHaveBeenCalled();
    });
  });

  describe('stage', () => {
    const P = '/application_properties';

    /** Stages `body` against a plan whose listing names `pointers` for SKILL, and returns what the copy is written with. */
    const stageBody = async (
      body: Record<string, unknown>,
      pointers: string[],
    ) => {
      const made = makeService([SKILL]);
      made.dependenciesService.getApplicationGraphStrict.mockResolvedValue({
        dependencies: [{ dependency: SKILL, pointers }],
        folders: [],
        graph: { roots: [0], nodes: new Map(), edges: [] },
        rootId: 0,
      });
      const plan = (await made.service.plan(
        SCOPE,
      )) as ApplicationDependencyPlan;
      let written: unknown;
      made.copyService.create.mockImplementation(
        async (_s, _t, _o, rewrite) => {
          written = await rewrite(body);
          return COPY;
        },
      );
      await made.service.stage(SCOPE, plan);
      return written as Record<string, unknown>;
    };

    it('writes the target at the listed pointer and leaves the icon alone by default', async () => {
      const body = {
        application_properties: { skills: [{ url: SKILL.id }] },
        iconUrl: 'files/x',
      };

      const written = await stageBody(body, [`${P}/skills/0/url`]);

      expect(written).toEqual({
        application_properties: { skills: [{ url: SKILL_TARGET }] },
        iconUrl: 'files/x',
      });
      expect(body.application_properties.skills[0].url).toBe(SKILL.id);
    });

    it('writes the target at every pointer of one dependency', async () => {
      const written = await stageBody(
        {
          application_properties: {
            skills: [{ url: SKILL.id }],
            extra: { skill: SKILL.id },
          },
        },
        [`${P}/skills/0/url`, `${P}/extra/skill`],
      );

      expect(written.application_properties).toEqual({
        skills: [{ url: SKILL_TARGET }],
        extra: { skill: SKILL_TARGET },
      });
    });

    it.each([
      ['a fragment', `${SKILL.id}#v2`],
      ['a query', `${SKILL.id}?x=1`],
      ['the legacy metadata prefix', `metadata/${SKILL.id}`],
      ['percent-encoding', SKILL.id.replace('Plan', '%50lan')],
    ])(
      'accepts a stored value with %s and writes the clean target',
      async (_n, stored) => {
        const written = await stageBody(
          { application_properties: { skill: stored } },
          [`${P}/skill`],
        );

        expect(written.application_properties).toEqual({ skill: SKILL_TARGET });
      },
    );

    it('fails when the value at a pointer names something else, and writes nothing', async () => {
      await expect(
        stageBody({ application_properties: { skill: 'skills/b/Other' } }, [
          `${P}/skill`,
        ]),
      ).rejects.toBeInstanceOf(ReferenceMismatchError);
    });

    it.each([
      ['a pointer to a missing key', `${P}/gone`],
      ['a pointer into a missing array item', `${P}/skills/3/url`],
    ])('fails for %s', async (_n, pointer) => {
      await expect(
        stageBody({ application_properties: { skills: [] } }, [pointer]),
      ).rejects.toBeInstanceOf(ReferenceMismatchError);
    });

    it('fails when the value at a pointer is not a string', async () => {
      await expect(
        stageBody({ application_properties: { skill: { id: SKILL.id } } }, [
          `${P}/skill`,
        ]),
      ).rejects.toBeInstanceOf(ReferenceMismatchError);
    });

    it('leaves an unrelated string equal to the reference untouched', async () => {
      const written = await stageBody(
        {
          application_properties: {
            skill: SKILL.id,
            note: SKILL.id,
            list: [SKILL.id],
          },
        },
        [`${P}/skill`],
      );

      expect(written.application_properties).toEqual({
        skill: SKILL_TARGET,
        note: SKILL.id,
        list: [SKILL.id],
      });
    });

    it('sets the icon when given a url and removes it when given null', async () => {
      const { service, copyService } = makeService([]);
      const plan = (await service.plan(SCOPE)) as ApplicationDependencyPlan;
      const source = { displayName: 'A', iconUrl: 'files/old', icon_url: 'x' };

      await service.stage(
        { ...SCOPE, userSub: 'u', accessToken: 't' },
        plan,
        'files/public/new',
      );
      await service.stage(
        { ...SCOPE, userSub: 'u', accessToken: 't' },
        plan,
        null,
      );

      const setIcon = await copyService.create.mock.calls[0][3](source);
      const removeIcon = await copyService.create.mock.calls[1][3](source);
      expect(setIcon).toEqual({
        displayName: 'A',
        iconUrl: 'files/public/new',
      });
      expect(removeIcon).toEqual({ displayName: 'A' });
    });
  });

  describe('hasFolderInCopiedApplications', () => {
    const APP_FOLDER = dependency(
      ResourceDependencyType.Application,
      `applications/${BUCKET}/Loop__1.0.0`,
    );
    const APP_PLAIN = dependency(
      ResourceDependencyType.Application,
      `applications/${BUCKET}/Plain__1.0.0`,
    );
    const planOf = (...items: (typeof SKILL)[]) =>
      ({
        dependencies: items,
        toCopy: items.map((item) => ({
          dependency: item,
          sourceUrl: item.id,
          targetUrl: `target/${item.id}`,
        })),
        targets: new Map<string, string>(),
        hasFolderReference: false,
      }) as unknown as ApplicationDependencyPlan;
    const readerOf = (
      byId: Record<string, unknown[]>,
      made: ReturnType<typeof makeService>,
    ) =>
      made.dependenciesService.getDependenciesStrict.mockImplementation(
        async (_t, _u, _type, id: string) => ({
          dependencies: byId[id] ?? [],
        }),
      );

    it('is true when a copied application dependency refers to a folder, reading each one once', async () => {
      const made = makeService([]);
      readerOf({ [APP_FOLDER.id]: [FOLDER], [APP_PLAIN.id]: [FILE] }, made);

      const result = await made.service.hasFolderInCopiedApplications(
        'user-1',
        'token',
        planOf(APP_PLAIN, APP_FOLDER),
      );

      expect(result).toBe(true);
      expect(
        made.dependenciesService.getDependenciesStrict,
      ).toHaveBeenCalledTimes(2);
      expect(
        made.dependenciesService.getDependenciesStrict,
      ).toHaveBeenCalledWith(
        'token',
        'user-1',
        CatalogEntityType.Application,
        APP_FOLDER.id,
      );
    });

    it('is false for an application dependency that refers only to files', async () => {
      const made = makeService([]);
      readerOf({ [APP_PLAIN.id]: [FILE] }, made);

      expect(
        await made.service.hasFolderInCopiedApplications(
          'user-1',
          'token',
          planOf(APP_PLAIN),
        ),
      ).toBe(false);
    });

    it('reads only application dependencies', async () => {
      const made = makeService([]);

      expect(
        await made.service.hasFolderInCopiedApplications(
          'user-1',
          'token',
          planOf(SKILL, PROMPT),
        ),
      ).toBe(false);
      expect(
        made.dependenciesService.getDependenciesStrict,
      ).not.toHaveBeenCalled();
    });

    it('reads only the application of a mixed plan', async () => {
      const made = makeService([]);
      readerOf({ [APP_FOLDER.id]: [FOLDER] }, made);

      expect(
        await made.service.hasFolderInCopiedApplications(
          'user-1',
          'token',
          planOf(SKILL, APP_FOLDER),
        ),
      ).toBe(true);
      expect(
        made.dependenciesService.getDependenciesStrict,
      ).toHaveBeenCalledOnce();
    });

    it('does not read a dependency that is reused', async () => {
      const made = makeService([]);
      readerOf({ [APP_FOLDER.id]: [FOLDER] }, made);
      const plan = { ...planOf(APP_FOLDER), toCopy: [] };

      expect(
        await made.service.hasFolderInCopiedApplications(
          'user-1',
          'token',
          plan,
        ),
      ).toBe(false);
      expect(
        made.dependenciesService.getDependenciesStrict,
      ).not.toHaveBeenCalled();
    });

    it('lets a failed read through instead of reading it as no folder', async () => {
      const made = makeService([]);
      made.dependenciesService.getDependenciesStrict.mockRejectedValue(
        new Error('application read failed with status 403'),
      );

      await expect(
        made.service.hasFolderInCopiedApplications(
          'user-1',
          'token',
          planOf(APP_FOLDER),
        ),
      ).rejects.toThrow('status 403');
    });
  });

  describe('prepare', () => {
    it('returns what plan and stage produce when called separately', async () => {
      const { service } = makeService([SKILL, PROMPT], {
        [PROMPT_TARGET]: true,
      });

      const prepared = await service.prepare(SCOPE);
      const plan = (await service.plan(SCOPE)) as ApplicationDependencyPlan;
      const copy = await service.stage(SCOPE, plan);

      expect(prepared).toEqual({
        copy,
        dependencyResources: [
          { action: 'ADD', sourceUrl: SKILL.id, targetUrl: SKILL_TARGET },
        ],
        publishedDependencies: [SKILL],
        reusedCount: 1,
      });
    });

    it('returns undefined without staging when there is no dependency', async () => {
      const { service, copyService, applicationResources } = makeService([
        FOREIGN,
      ]);

      expect(await service.prepare(SCOPE)).toBeUndefined();
      expect(copyService.create).not.toHaveBeenCalled();
      expect(applicationResources.resolveOwnApplication).not.toHaveBeenCalled();
    });

    it('cleanup deletes the staged copy', async () => {
      const { service, copyService } = makeService([SKILL]);
      const prepared = await service.prepare(SCOPE);
      if (prepared == null) throw new Error('expected a prepared publication');

      await service.cleanup('user-1', 'token', prepared);

      expect(copyService.delete).toHaveBeenCalledWith('user-1', 'token', COPY);
    });
  });
});
