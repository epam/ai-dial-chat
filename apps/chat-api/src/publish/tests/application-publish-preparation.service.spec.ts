import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApplicationResourceService } from '../../applications/application-resource.service';
import type { DialClientService } from '../../dial/dial-client.service';
import type { ApplicationPublishCopyService } from '../application-publish-copy.service';
import {
  ApplicationPublishPreparationService,
  ReferenceMismatchError,
  type ApplicationDependencyPlan,
} from '../application-publish-preparation.service';
import { CoreDependencyGraphResolver } from '../dependencies/core-dependency-graph.resolver';
import {
  DependencyListingError,
  DependencyListingFailure,
} from '../dependencies/dependency-listing.error';
import { PublishDependenciesService } from '../dependencies/publish-dependencies.service';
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

  describe('folder references read from one real listing', () => {
    const P = '/application_properties';
    const ROOT = {
      id: 0,
      type: 'application',
      url: ENTITY_ID,
      origin: 'private',
    };
    const node = (
      id: number,
      type: string,
      url: string,
      origin = 'private',
    ) => ({
      id,
      type,
      url,
      name: url,
      origin,
    });
    const edge = (
      from: number,
      to: number,
      pointer = `${P}/x${from}${to}`,
    ) => ({
      from,
      to,
      pointers: [pointer],
    });
    const APP_A = node(1, 'application', `applications/${BUCKET}/A__1.0.0`);
    const APP_B = node(2, 'application', `applications/${BUCKET}/B__1.0.0`);

    /** The real service chain over a faked Core listing: what `plan` and the folder check really read. */
    const build = (
      nodes: ReturnType<typeof node>[],
      edges: ReturnType<typeof edge>[],
      existingApplications: string[] = [],
    ) => {
      const listDependencies = vi.fn().mockResolvedValue({
        data: { roots: [0], nodes: [ROOT, ...nodes], edges },
        response: { status: 200 },
      });
      const getApplicationMetadata = vi
        .fn()
        .mockImplementation(async (_b: string, path: string) => ({
          response: {
            status: existingApplications.some((name) => path.endsWith(name))
              ? 200
              : 404,
          },
        }));
      const client = {
        listDependencies,
        getApplicationMetadata,
        getPromptMetadata: vi
          .fn()
          .mockResolvedValue({ response: { status: 404 } }),
        listSkillMetadata: vi
          .fn()
          .mockResolvedValue({ response: { status: 404 } }),
      };
      const dialClient = { client } as unknown as DialClientService;
      const service = new ApplicationPublishPreparationService(
        dialClient,
        new PublishDependenciesService(
          {} as never,
          new CoreDependencyGraphResolver(dialClient),
        ),
        {} as unknown as ApplicationPublishCopyService,
        {} as unknown as ApplicationResourceService,
      );
      return { service, listDependencies };
    };
    const planAndCheck = async (
      made: ReturnType<typeof build>,
    ): Promise<{ plan: ApplicationDependencyPlan; nested: boolean }> => {
      const plan = (await made.service.plan(
        SCOPE,
      )) as ApplicationDependencyPlan;
      return { plan, nested: made.service.hasFolderInCopiedApplications(plan) };
    };

    it('counts a folder of files named by a dial:file value as a reference of the application', async () => {
      const { plan } = await planAndCheck(
        build(
          [node(1, 'file', `files/${BUCKET}/knowledge/`)],
          [edge(0, 1, `${P}/contexts/0/url`)],
        ),
      );

      expect(plan.hasFolderReference).toBe(true);
      expect(plan.dependencies).toEqual([]);
    });

    it('counts a folder of prompts as a reference, though it is never copied', async () => {
      const { plan } = await planAndCheck(
        build([node(1, 'prompt', `prompts/${BUCKET}/Team/`)], [edge(0, 1)]),
      );

      expect(plan.hasFolderReference).toBe(true);
      expect(plan.dependencies).toEqual([]);
      expect(plan.toCopy).toEqual([]);
    });

    it('does not count a public folder, nor a folder named only outside /application_properties/', async () => {
      const { plan } = await planAndCheck(
        build(
          [
            node(1, 'file', 'files/public/docs/', 'public'),
            node(2, 'prompt', `prompts/${BUCKET}/Team/`),
          ],
          [edge(0, 1), edge(0, 2, '/dependencies/0')],
        ),
      );

      expect(plan.hasFolderReference).toBe(false);
    });

    it('is true when a dependency application to be copied has an edge to a folder of files', async () => {
      const { nested } = await planAndCheck(
        build(
          [APP_A, node(3, 'file', `files/${BUCKET}/kb/`)],
          [edge(0, 1), edge(1, 3, `${P}/contexts/0/url`)],
        ),
      );

      expect(nested).toBe(true);
    });

    it('is true for a dependency application that refers to a folder of prompts', async () => {
      const { nested } = await planAndCheck(
        build(
          [APP_A, node(3, 'prompt', `prompts/${BUCKET}/Team/`)],
          [edge(0, 1), edge(1, 3)],
        ),
      );

      expect(nested).toBe(true);
    });

    it("is true for a folder in another user's bucket", async () => {
      const { nested } = await planAndCheck(
        build(
          [APP_A, node(3, 'file', 'files/colleague/kb/')],
          [edge(0, 1), edge(1, 3)],
        ),
      );

      expect(nested).toBe(true);
    });

    it('is false for a dependency application that refers only to plain files', async () => {
      const { nested } = await planAndCheck(
        build(
          [APP_A, node(3, 'file', `files/${BUCKET}/a.txt`)],
          [edge(0, 1), edge(1, 3)],
        ),
      );

      expect(nested).toBe(false);
    });

    it('is false for a dependency node with no edges, such as a body Core could not read', async () => {
      const { nested } = await planAndCheck(build([APP_A], [edge(0, 1)]));

      expect(nested).toBe(false);
    });

    it('does not count a public folder or a folder named outside /application_properties/', async () => {
      const { nested } = await planAndCheck(
        build(
          [
            APP_A,
            node(3, 'file', 'files/public/kb/', 'public'),
            node(4, 'prompt', `prompts/${BUCKET}/Team/`),
          ],
          [edge(0, 1), edge(1, 3), edge(1, 4, '/interceptors/0')],
        ),
      );

      expect(nested).toBe(false);
    });

    it('does not check a dependency that is reused', async () => {
      const { plan, nested } = await planAndCheck(
        build(
          [APP_A, node(3, 'file', `files/${BUCKET}/kb/`)],
          [edge(0, 1), edge(1, 3)],
          ['A__1.0.0'],
        ),
      );

      expect(plan.dependencies).toHaveLength(1);
      expect(plan.toCopy).toEqual([]);
      expect(nested).toBe(false);
    });

    it('checks only the dependency that is copied when another is reused', async () => {
      const { nested } = await planAndCheck(
        build(
          [
            APP_A,
            APP_B,
            node(3, 'file', `files/${BUCKET}/kb/`),
            node(4, 'file', `files/${BUCKET}/other/`),
          ],
          [edge(0, 1), edge(0, 2), edge(1, 3), edge(2, 4)],
          ['A__1.0.0'],
        ),
      );

      expect(nested).toBe(true);
    });

    it('does not check a dependency of another type or a deeper level', async () => {
      const { nested } = await planAndCheck(
        build(
          [
            node(1, 'skill', `skills/${BUCKET}/Plan`),
            node(2, 'application', `applications/${BUCKET}/A__1.0.0`),
            node(3, 'prompt', `prompts/${BUCKET}/Deep`),
            node(4, 'file', `files/${BUCKET}/deep/`),
            node(5, 'file', `files/${BUCKET}/skill-kb/`),
          ],
          [edge(0, 1), edge(0, 2), edge(1, 5), edge(2, 3), edge(3, 4)],
        ),
      );

      expect(nested).toBe(false);
    });

    it('makes one listing request, and none to check the dependencies', async () => {
      const made = build(
        [APP_A, node(3, 'file', `files/${BUCKET}/kb/`)],
        [edge(0, 1), edge(1, 3)],
      );

      await planAndCheck(made);

      expect(made.listDependencies).toHaveBeenCalledOnce();
    });

    it('is false for a plan without a listing', () => {
      const made = build([], []);

      expect(
        made.service.hasFolderInCopiedApplications({
          dependencies: [],
          toCopy: [],
          targets: new Map(),
          pointers: new Map(),
          hasFolderReference: false,
        }),
      ).toBe(false);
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
