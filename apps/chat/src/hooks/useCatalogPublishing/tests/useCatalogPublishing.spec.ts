import {
  UnpublishOutcome as CatalogUnpublishOutcome,
  type CatalogItem,
} from '@epam/ai-dial-catalog';
import {
  UnpublishOutcome,
  type DeploymentItemDto,
} from '@epam/ai-dial-chat-api-client';
import { PublishTargetTakenError } from '@epam/ai-dial-chat-hooks/catalog';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { PublicationRuleFunction } from '@epam/ai-dial-publish-panel';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BasicI18nKeys,
  PublishI18nKeys,
  ResourceSavePanelI18nKeys,
} from '../../../constants/translation-keys';
import { useNotification } from '../../../context/NotificationContext';
import { getPublishRules } from '../../../server-api/publish-rules.api';
import {
  CatalogPublishEntityType,
  copyCatalogEntityToOrgUnit,
  getCatalogPublishDependencies,
  getCatalogPublishHistory,
  getCatalogUnpublishAccess,
  publishApiClient,
  publishCatalogEntity,
  unpublishCatalogEntity,
} from '../../../server-api/publish.api';
import {
  EntityOperation,
  NotifiableEntity,
} from '../../../types/entity-notification';
import { usePublishErrorNotification } from '../../publish/usePublishErrorNotification';
import { useCatalogPublishing } from '../useCatalogPublishing';

/* Components here render without AppConfigProvider; resolve icons without a themes base URL. */
vi.mock('../../../hooks/catalog/useResolveCatalogIconUrl', async () => {
  const { resolveCatalogIconUrl } = await import('../../../utils/icon-path');
  return { useResolveCatalogIconUrl: () => resolveCatalogIconUrl };
});

vi.mock('../../../server-api/publish.api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  publishCatalogEntity: vi.fn(),
  copyCatalogEntityToOrgUnit: vi.fn(),
  unpublishCatalogEntity: vi.fn(),
  getCatalogPublishHistory: vi.fn().mockResolvedValue([]),
  getCatalogPublishDependencies: vi.fn(),
  getCatalogUnpublishAccess: vi.fn(),
}));

vi.mock('../../../server-api/publish-rules.api', () => ({
  getPublishRules: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../../context/NotificationContext', () => ({
  useNotification: vi.fn(),
}));

const makeCatalogItem = (overrides?: Partial<CatalogItem>): CatalogItem => ({
  id: 'tool-abc123',
  type: CatalogEntityType.Toolset,
  name: 'My toolset',
  version: '1.2.0',
  lastUsed: 'now',
  description: '',
  folder: [],
  topics: [],
  isMyApp: true,
  ...overrides,
});

const renderPublishing = (
  overrides: Partial<Parameters<typeof useCatalogPublishing>[0]> = {},
) => {
  const rememberPublishFolder = vi.fn();
  const notifyOperationSuccess = vi.fn();
  const showPublishError = vi.fn();
  const showSuccessNotification = vi.fn();
  const refetchToolsets = vi.fn().mockResolvedValue(undefined);
  const refetchSkills = vi.fn().mockResolvedValue(undefined);
  const refetchPrompts = vi.fn().mockResolvedValue(undefined);
  const refetchDeployments = vi.fn().mockResolvedValue(undefined);
  const view = renderHook(() =>
    useCatalogPublishing({
      deployments: [] as DeploymentItemDto[],
      schemas: [],
      rememberPublishFolder,
      notifyOperationSuccess,
      showSuccessNotification,
      refetchToolsets,
      refetchSkills,
      refetchPrompts,
      refetchDeployments,
      showPublishError,
      isAdmin: false,
      ...overrides,
    }),
  );
  return {
    ...view,
    refetchToolsets,
    refetchSkills,
    refetchPrompts,
    refetchDeployments,
    rememberPublishFolder,
    notifyOperationSuccess,
    showSuccessNotification,
    showPublishError,
  };
};

const PUBLIC_AGENT_ID = 'applications/public/Data Science/Revenue bot';

const EXTERNAL_SCHEMA_ID = 'https://example.com/schemas/externalapps';
const SCHEMA_APP_ITEM = makeCatalogItem({
  id: 'applications/bucket/classifier',
  type: CatalogEntityType.Agent,
  name: 'Classifier',
});
/* An agent whose deployment carries a non-QuickApp schema with a display name. */
const SCHEMA_APP_PUBLISHING = {
  deployments: [
    { id: SCHEMA_APP_ITEM.id, applicationTypeSchemaId: EXTERNAL_SCHEMA_ID },
  ] as DeploymentItemDto[],
  schemas: [{ id: EXTERNAL_SCHEMA_ID, displayName: 'External app' }],
};

describe('useCatalogPublishing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    /* Callers are publishers unless a test says otherwise. */
    vi.mocked(getCatalogUnpublishAccess).mockResolvedValue({
      canUnpublish: true,
    });
  });

  describe('direct publish', () => {
    const conflict = (code?: string, message = 'conflict') =>
      Object.assign(new Error(message), {
        response: new Response(
          JSON.stringify({ message, ...(code ? { code } : {}) }),
          { status: 409, headers: { 'Content-Type': 'application/json' } },
        ),
      });

    it('copies through the generated client with the joined folder and the item version', async () => {
      vi.mocked(copyCatalogEntityToOrgUnit).mockResolvedValue({
        id: 'toolsets/public/Delivery/Teams/x',
      });
      const { result } = renderPublishing();

      await result.current.handlePublishDirectly(makeCatalogItem(), [
        'Delivery',
        'Teams',
      ]);

      expect(copyCatalogEntityToOrgUnit).toHaveBeenCalledWith(
        CatalogPublishEntityType.Toolset,
        'tool-abc123',
        { folderPath: 'Delivery/Teams', version: '1.2.0' },
      );
      expect(publishCatalogEntity).not.toHaveBeenCalled();
    });

    it('sends no version for an unversioned item', async () => {
      vi.mocked(copyCatalogEntityToOrgUnit).mockResolvedValue({ id: 'x' });
      const { result } = renderPublishing();

      await result.current.handlePublishDirectly(
        makeCatalogItem({ version: undefined }),
        ['Delivery'],
      );

      expect(copyCatalogEntityToOrgUnit).toHaveBeenCalledWith(
        CatalogPublishEntityType.Toolset,
        'tool-abc123',
        { folderPath: 'Delivery' },
      );
    });

    it('rejects a target-exists 409 as a PublishTargetTakenError', async () => {
      vi.mocked(copyCatalogEntityToOrgUnit).mockRejectedValue(
        conflict('target-exists'),
      );
      const { result } = renderPublishing();

      const error = await result.current
        .handlePublishDirectly(makeCatalogItem(), ['Delivery'])
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(PublishTargetTakenError);
      expect(result.current.isTargetTakenError(error)).toBe(true);
    });

    /* The real error notification, so the text the user sees is asserted, not only the routing. */
    const renderWithErrorNotification = () => {
      const showErrorNotification = vi.fn();
      vi.mocked(useNotification).mockReturnValue({
        showErrorNotification,
      } as unknown as ReturnType<typeof useNotification>);
      const view = renderHook(() => ({
        publishing: renderPublishingHook(),
        showPublishError: usePublishErrorNotification(),
      }));
      return { ...view, showErrorNotification };
    };
    const renderPublishingHook = () =>
      useCatalogPublishing({
        deployments: [] as DeploymentItemDto[],
        schemas: [],
        rememberPublishFolder: vi.fn(),
        notifyOperationSuccess: vi.fn(),
        showSuccessNotification: vi.fn(),
        refetchToolsets: vi.fn(),
        refetchSkills: vi.fn(),
        refetchPrompts: vi.fn(),
        refetchDeployments: vi.fn(),
        showPublishError: vi.fn(),
        isAdmin: false,
      });

    const response = (status: number, body: object) =>
      Object.assign(new Error(`status ${status}`), {
        response: new Response(JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json' },
        }),
      });

    it('shows the missing-namespace message of a 403 in the error notification', async () => {
      const message = 'Write access in this org unit is missing for: toolsets';
      vi.mocked(copyCatalogEntityToOrgUnit).mockRejectedValue(
        response(403, { statusCode: 403, message }),
      );
      const { result, showErrorNotification } = renderWithErrorNotification();
      const item = makeCatalogItem();

      const error = await result.current.publishing
        .handlePublishDirectly(item, ['Delivery'])
        .catch((e: unknown) => e);
      expect(result.current.publishing.isTargetTakenError(error)).toBe(false);
      result.current.showPublishError(error, undefined, { isVersioned: true });

      await waitFor(() =>
        expect(showErrorNotification).toHaveBeenCalledWith(
          expect.objectContaining({ message }),
        ),
      );
    });

    it('shows the already-being-published text for the in-progress 409, not the taken-target text', async () => {
      vi.mocked(copyCatalogEntityToOrgUnit).mockRejectedValue(
        response(409, {
          statusCode: 409,
          message: 'This application is already being published',
          code: 'publish-in-progress',
        }),
      );
      const { result, showErrorNotification } = renderWithErrorNotification();

      const error = await result.current.publishing
        .handlePublishDirectly(makeCatalogItem(), ['Delivery'])
        .catch((e: unknown) => e);
      expect(result.current.publishing.isTargetTakenError(error)).toBe(false);
      result.current.showPublishError(error, undefined, { isVersioned: true });

      await waitFor(() =>
        expect(showErrorNotification).toHaveBeenCalledWith(
          expect.objectContaining({
            message: PublishI18nKeys.InProgressMessage,
          }),
        ),
      );
    });

    it('reports a save into the folder, remembers it and never says publish requested', () => {
      const {
        result,
        showSuccessNotification,
        notifyOperationSuccess,
        rememberPublishFolder,
      } = renderPublishing();

      result.current.handlePublishSuccess(
        makeCatalogItem(),
        ['Delivery', 'Teams'],
        true,
      );

      expect(showSuccessNotification).toHaveBeenCalledWith({
        message: ResourceSavePanelI18nKeys.SavedToFolder,
      });
      expect(notifyOperationSuccess).not.toHaveBeenCalled();
      expect(rememberPublishFolder).toHaveBeenCalledWith(['Delivery', 'Teams']);
    });

    it('still reports a request for a request-mode success', () => {
      const { result, showSuccessNotification, notifyOperationSuccess } =
        renderPublishing();

      result.current.handlePublishSuccess(
        makeCatalogItem(),
        ['Delivery'],
        false,
      );

      expect(notifyOperationSuccess).toHaveBeenCalledOnce();
      expect(showSuccessNotification).not.toHaveBeenCalled();
    });

    it('routes a failure through the existing publish error notification', () => {
      const { result, showPublishError } = renderPublishing();
      const failure = new Error('copy failed');

      result.current.handlePublishError(
        makeCatalogItem(),
        ['Delivery'],
        failure,
      );

      expect(showPublishError).toHaveBeenCalledWith(failure, undefined, {
        isVersioned: true,
      });
    });
  });

  describe('publish wiring', () => {
    it('calls publishCatalogEntity with the mapped entityType and folderPath', async () => {
      vi.mocked(publishCatalogEntity).mockResolvedValue({
        entityId: 'tool-abc123',
        entityType: 'toolset',
        folderPath: 'Organization/Data Science',
        version: '1.2.0',
        publishedAt: '2026-07-13T10:00:00.000Z',
        publishedBy: 'user@example.com',
      });
      const { result } = renderPublishing();

      await result.current.handlePublish(
        makeCatalogItem(),
        ['Organization', 'Data Science'],
        '',
        false,
      );

      expect(publishCatalogEntity).toHaveBeenCalledWith(
        'toolset',
        'tool-abc123',
        {
          folderPath: 'Organization/Data Science',
          version: '1.2.0',
        },
      );
      const [[, , body]] = vi.mocked(publishCatalogEntity).mock.calls;
      expect(body).not.toHaveProperty('rules');
    });

    it('forwards rules added in the panel to publishCatalogEntity', async () => {
      vi.mocked(publishCatalogEntity).mockResolvedValue({
        entityId: 'tool-abc123',
        entityType: 'toolset',
        folderPath: 'Organization/Data Science',
        version: '1.2.0',
        publishedAt: '2026-07-13T10:00:00.000Z',
        publishedBy: 'user@example.com',
      });
      const { result } = renderPublishing();

      await result.current.handlePublish(
        makeCatalogItem(),
        ['Organization', 'Data Science'],
        '',
        false,
        [
          {
            source: 'role',
            function: PublicationRuleFunction.Contain,
            targets: ['engineering'],
          },
        ],
      );

      expect(publishCatalogEntity).toHaveBeenCalledWith(
        'toolset',
        'tool-abc123',
        {
          folderPath: 'Organization/Data Science',
          version: '1.2.0',
          rules: [
            { source: 'role', function: 'CONTAIN', targets: ['engineering'] },
          ],
        },
      );
    });

    it("reads a folder's existing rules with the joined folder path", async () => {
      const { result } = renderPublishing();

      await result.current.handleFetchExistingRules([
        'Organization',
        'Data Science',
      ]);

      expect(vi.mocked(getPublishRules)).toHaveBeenCalledWith(
        'Organization/Data Science',
      );
    });

    it('sends publishCredentials: true when the publisher opted in', async () => {
      vi.mocked(publishCatalogEntity).mockResolvedValue({
        entityId: 'tool-abc123',
        entityType: 'toolset',
        folderPath: 'Organization/Data Science',
        version: '1.2.0',
        publishedAt: '2026-07-13T10:00:00.000Z',
        publishedBy: 'user@example.com',
      });
      const { result } = renderPublishing();

      await result.current.handlePublish(
        makeCatalogItem(),
        ['Organization', 'Data Science'],
        '',
        true,
      );

      expect(publishCatalogEntity).toHaveBeenCalledWith(
        'toolset',
        'tool-abc123',
        {
          folderPath: 'Organization/Data Science',
          version: '1.2.0',
          publishCredentials: true,
        },
      );
    });

    /* The request must be byte-identical to the pre-change one when clear. */
    it('omits publishCredentials entirely when the option is clear', async () => {
      vi.mocked(publishCatalogEntity).mockResolvedValue({
        entityId: 'tool-abc123',
        entityType: 'toolset',
        folderPath: 'Organization/Data Science',
        version: '1.2.0',
        publishedAt: '2026-07-13T10:00:00.000Z',
        publishedBy: 'user@example.com',
      });
      const { result } = renderPublishing();

      await result.current.handlePublish(
        makeCatalogItem(),
        ['Organization', 'Data Science'],
        '',
        false,
      );

      const [[, , body]] = vi.mocked(publishCatalogEntity).mock.calls;
      expect(body).not.toHaveProperty('publishCredentials');
    });

    it('sends an edited author with the publish request', async () => {
      vi.mocked(publishCatalogEntity).mockResolvedValue({
        entityId: 'tool-abc123',
        entityType: 'toolset',
        folderPath: 'Organization/Data Science',
        version: '1.2.0',
        publishedAt: '2026-07-13T10:00:00.000Z',
        publishedBy: 'user@example.com',
      });
      const { result } = renderPublishing();

      await result.current.handlePublish(
        makeCatalogItem(),
        ['Organization', 'Data Science'],
        'DIAL Team',
        false,
      );

      expect(publishCatalogEntity).toHaveBeenCalledWith(
        'toolset',
        'tool-abc123',
        {
          folderPath: 'Organization/Data Science',
          version: '1.2.0',
          author: 'DIAL Team',
        },
      );
    });

    it('trims the author before sending it', async () => {
      vi.mocked(publishCatalogEntity).mockResolvedValue({
        entityId: 'tool-abc123',
        entityType: 'toolset',
        folderPath: 'Organization/Data Science',
        version: '1.2.0',
        publishedAt: '2026-07-13T10:00:00.000Z',
        publishedBy: 'user@example.com',
      });
      const { result } = renderPublishing();

      await result.current.handlePublish(
        makeCatalogItem(),
        ['Organization', 'Data Science'],
        '  DIAL Team  ',
        false,
      );

      expect(publishCatalogEntity).toHaveBeenCalledWith(
        'toolset',
        'tool-abc123',
        expect.objectContaining({ author: 'DIAL Team' }),
      );
    });

    it.each([
      ['empty', ''],
      ['whitespace-only', '   '],
    ])(
      'omits the author key entirely when it is %s, so the backend falls back',
      async (_label, author) => {
        vi.mocked(publishCatalogEntity).mockResolvedValue({
          entityId: 'tool-abc123',
          entityType: 'toolset',
          folderPath: 'Organization/Data Science',
          version: '1.2.0',
          publishedAt: '2026-07-13T10:00:00.000Z',
          publishedBy: 'user@example.com',
        });
        const { result } = renderPublishing();

        await result.current.handlePublish(
          makeCatalogItem(),
          ['Organization', 'Data Science'],
          author,
          false,
        );

        expect(publishCatalogEntity).toHaveBeenCalledWith(
          'toolset',
          'tool-abc123',
          {
            folderPath: 'Organization/Data Science',
            version: '1.2.0',
          },
        );
      },
    );

    it('publishes an owned skill without sending a synthetic version', async () => {
      vi.mocked(publishCatalogEntity).mockResolvedValue({
        entityId: 'skills/my-bucket/analysis/revenue-skill',
        entityType: 'skill',
        folderPath: 'Organization/Data Science',
        version: '',
        publishedAt: '2026-07-13T10:00:00.000Z',
        publishedBy: 'user@example.com',
      });
      const { result } = renderPublishing();

      await result.current.handlePublish(
        makeCatalogItem({
          id: 'skills/my-bucket/analysis/revenue-skill',
          type: CatalogEntityType.Skill,
          version: '',
        }),
        ['Organization', 'Data Science'],
        '',
        false,
      );

      expect(publishCatalogEntity).toHaveBeenCalledWith(
        'skill',
        'skills/my-bucket/analysis/revenue-skill',
        {
          folderPath: 'Organization/Data Science',
        },
      );
    });

    it.each([
      CatalogEntityType.Toolset,
      CatalogEntityType.Prompt,
      CatalogEntityType.Agent,
      CatalogEntityType.Model,
      CatalogEntityType.Skill,
    ])('reports a submitted publish request naming the %s kind', (type) => {
      const { result, notifyOperationSuccess } = renderPublishing();

      result.current.handlePublishSuccess(makeCatalogItem({ type }), [
        'Organization',
        'Data Science',
      ]);

      expect(notifyOperationSuccess).toHaveBeenCalledWith(
        expect.anything(),
        EntityOperation.PublishRequested,
        { name: 'My toolset', folder: 'Data Science' },
      );
    });

    /*
     * The public root has no path segments, so naming its leaf produced
     * `folder ""` in the confirmation ([#8704](https://github.com/epam/ai-dial-chat/issues/8704)).
     */
    it('names the root label when the target folder is the public root', () => {
      const { result, notifyOperationSuccess } = renderPublishing();

      result.current.handlePublishSuccess(makeCatalogItem(), []);

      expect(notifyOperationSuccess).toHaveBeenCalledWith(
        expect.anything(),
        EntityOperation.PublishRequested,
        { name: 'My toolset', folder: BasicI18nKeys.Organization },
      );
    });

    it('names a schema app by its schema in the publish confirmation', () => {
      const { result, notifyOperationSuccess } = renderPublishing(
        SCHEMA_APP_PUBLISHING,
      );

      result.current.handlePublishSuccess(SCHEMA_APP_ITEM, [
        'Organization',
        'Data Science',
      ]);

      expect(notifyOperationSuccess).toHaveBeenCalledWith(
        NotifiableEntity.SchemaApp,
        EntityOperation.PublishRequested,
        { name: 'Classifier', folder: 'Data Science', type: 'External app' },
      );
    });

    it('propagates a publish API failure (e.g. 403) to the caller', async () => {
      vi.mocked(publishCatalogEntity).mockRejectedValue(new Error('Forbidden'));
      const { result } = renderPublishing();

      await expect(
        result.current.handlePublish(
          makeCatalogItem(),
          ['Organization'],
          '',
          false,
        ),
      ).rejects.toThrow('Forbidden');
    });

    it('rejects a target-exists 409 as a PublishTargetTakenError that the predicate recognises', async () => {
      const original = Object.assign(new Error('conflict'), {
        response: new Response(
          JSON.stringify({ message: 'taken', code: 'target-exists' }),
          { status: 409, headers: { 'Content-Type': 'application/json' } },
        ),
      });
      vi.mocked(publishCatalogEntity).mockRejectedValue(original);
      const { result } = renderPublishing();

      const error = await result.current
        .handlePublish(makeCatalogItem(), ['Organization'], '', false)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(PublishTargetTakenError);
      expect(result.current.isTargetTakenError(error)).toBe(true);
      expect(result.current.isTargetTakenError(new Error('x'))).toBe(false);
    });

    it('asks the backend whether the published path is taken, with the item version', async () => {
      const check = vi
        .spyOn(publishApiClient, 'checkPublishTarget')
        .mockResolvedValue({ taken: true });
      const { result } = renderPublishing();

      await expect(
        result.current.checkTargetExists(makeCatalogItem(), [
          'Organization',
          'Team',
        ]),
      ).resolves.toBe(true);
      expect(check).toHaveBeenCalledWith(
        CatalogPublishEntityType.Toolset,
        'tool-abc123',
        'Organization/Team',
        '1.2.0',
      );
    });

    it('never reports an item that cannot be published as taken, and sends nothing', async () => {
      const check = vi.spyOn(publishApiClient, 'checkPublishTarget');
      const { result } = renderPublishing();

      await expect(
        result.current.checkTargetExists(
          makeCatalogItem({ type: 'UNKNOWN' as CatalogEntityType }),
          ['Organization'],
        ),
      ).resolves.toBe(false);
      expect(check).not.toHaveBeenCalled();
    });

    it('tells the error notification whether the item has a version', () => {
      const { result, showPublishError } = renderPublishing();
      const error = new Error('x');

      result.current.handlePublishError(makeCatalogItem(), [], error);
      result.current.handlePublishError(
        makeCatalogItem({ version: '' }),
        [],
        error,
      );

      expect(showPublishError).toHaveBeenNthCalledWith(1, error, undefined, {
        isVersioned: true,
      });
      expect(showPublishError).toHaveBeenNthCalledWith(2, error, undefined, {
        isVersioned: false,
      });
    });

    it('fetches publish history from the endpoint and maps each entry', async () => {
      vi.mocked(getCatalogPublishHistory).mockResolvedValue([
        {
          entityId: 'tool-abc123',
          entityType: CatalogPublishEntityType.Toolset,
          folderPath: 'Organization/Data Science',
          version: '1.0',
          publishedAt: '2026-07-13T10:00:00.000Z',
          publishedBy: 'user@example.com',
          publishCredentials: false,
        },
      ]);
      const { result } = renderPublishing();

      const history = await result.current.getPublishHistory(makeCatalogItem());

      expect(getCatalogPublishHistory).toHaveBeenCalledWith(
        CatalogPublishEntityType.Toolset,
        'tool-abc123',
      );
      expect(history).toEqual([
        {
          version: '1.0',
          publishedAt: Date.parse('2026-07-13T10:00:00.000Z'),
          folderPath: ['Organization', 'Data Science'],
          publishCredentials: false,
        },
      ]);
    });

    it('shows Publish only for isMyApp items of a publishable type', () => {
      const { result } = renderPublishing();

      expect(result.current.isPublishVisible(makeCatalogItem())).toBe(true);
      expect(
        result.current.isPublishVisible(makeCatalogItem({ isMyApp: false })),
      ).toBe(false);
    });

    /*
     * [#8691](https://github.com/epam/ai-dial-chat/issues/8691): Publish used to be withheld from an item that had already been
     * published, leaving Unpublish as the owner's only action even on a brand
     * new version. The predicate must not consult publish state at all.
     */
    it('still shows Publish for an owned item that has already been published', async () => {
      vi.mocked(getCatalogPublishHistory).mockResolvedValue([
        {
          entityId: 'tool-abc123',
          entityType: CatalogPublishEntityType.Toolset,
          folderPath: 'Organization/Data Science',
          version: '1.0',
          publishedAt: '2026-07-13T10:00:00.000Z',
          publishedBy: 'user@example.com',
          publishCredentials: false,
        },
      ]);
      const { result } = renderPublishing();
      const item = makeCatalogItem();

      await result.current.getPublishHistory(item);

      expect(result.current.isPublishVisible(item)).toBe(true);
    });

    it('hides Publish on the public copy, which is not the author’s source item', () => {
      const { result } = renderPublishing();

      expect(
        result.current.isPublishVisible(
          makeCatalogItem({
            id: PUBLIC_AGENT_ID,
            type: CatalogEntityType.Agent,
            isMyApp: false,
          }),
        ),
      ).toBe(false);
    });
  });

  describe('getPublishDependencies', () => {
    it('reads the dependencies of an application and maps each entry to the panel model', async () => {
      vi.mocked(getCatalogPublishDependencies).mockResolvedValue({
        dependencies: [
          {
            id: 'toolsets/b/Search__1.0.0',
            name: 'Search',
            version: '1.0.0',
            type: 'toolset',
            location: 'Team',
          },
        ],
      });
      const item = makeCatalogItem({
        id: 'applications/b/Agent__1.0.0',
        type: CatalogEntityType.Agent,
      });
      const { result } = renderPublishing();

      const dependencies = await result.current.getPublishDependencies(item);

      expect(getCatalogPublishDependencies).toHaveBeenCalledWith(
        CatalogPublishEntityType.Application,
        'applications/b/Agent__1.0.0',
      );
      expect(dependencies).toEqual([
        {
          id: 'toolsets/b/Search__1.0.0',
          name: 'Search',
          version: '1.0.0',
          type: 'toolset',
          location: 'Team',
        },
      ]);
    });

    it('gives a dependency the icon of the loaded entity it names', async () => {
      vi.mocked(getCatalogPublishDependencies).mockResolvedValue({
        dependencies: [
          {
            id: 'applications/b/Helper__1.0.0',
            name: 'Helper',
            version: '1.0.0',
            type: 'application',
            location: '',
          },
          { id: 'prompts/b/Hi', name: 'Hi', type: 'prompt', location: '' },
        ],
      });
      const { result } = renderPublishing({
        deployments: [
          { id: 'applications/b/Helper__1.0.0', iconUrl: 'helper.png' },
        ] as DeploymentItemDto[],
      });

      const dependencies = await result.current.getPublishDependencies(
        makeCatalogItem({
          id: 'applications/b/Agent__1.0.0',
          type: CatalogEntityType.Agent,
        }),
      );

      expect(dependencies[0].iconUrl).toBeTruthy();
      expect(dependencies[1].iconUrl).toBeUndefined();
    });

    it('resolves nothing for a public copy without a request', async () => {
      const { result } = renderPublishing();

      const dependencies = await result.current.getPublishDependencies(
        makeCatalogItem({
          id: PUBLIC_AGENT_ID,
          type: CatalogEntityType.Agent,
        }),
      );

      expect(dependencies).toEqual([]);
      expect(getCatalogPublishDependencies).not.toHaveBeenCalled();
    });

    it('rejects when the request fails so the panel can show an empty list', async () => {
      vi.mocked(getCatalogPublishDependencies).mockRejectedValue(
        new Error('offline'),
      );
      const { result } = renderPublishing();

      await expect(
        result.current.getPublishDependencies(makeCatalogItem()),
      ).rejects.toThrow('offline');
    });
  });

  describe('unpublish', () => {
    beforeEach(() => {
      vi.mocked(unpublishCatalogEntity).mockResolvedValue({
        entityId: 'tool-abc123',
        entityType: 'toolset',
        folderPath: 'Organization/Data Science',
        version: '1.2.0',
        requestedAt: '2026-08-13T10:00:00.000Z',
        requestedBy: 'user@example.com',
        outcome: UnpublishOutcome.Requested,
      });
    });

    it('requests unpublish with the mapped entity type, joined folder, and version', async () => {
      const { result } = renderPublishing();

      await result.current.handleUnpublish(makeCatalogItem(), [
        'Organization',
        'Data Science',
      ]);

      expect(unpublishCatalogEntity).toHaveBeenCalledWith(
        CatalogPublishEntityType.Toolset,
        'tool-abc123',
        { folderPath: 'Organization/Data Science', version: '1.2.0' },
      );
    });

    /* A prompt or skill carries no version, and the backend recovers or empties it. */
    it('omits version for an unversioned item', async () => {
      const { result } = renderPublishing();

      await result.current.handleUnpublish(
        makeCatalogItem({ type: CatalogEntityType.Prompt, version: undefined }),
        ['Organization'],
      );

      expect(unpublishCatalogEntity).toHaveBeenCalledWith(
        CatalogPublishEntityType.Prompt,
        'tool-abc123',
        { folderPath: 'Organization' },
      );
    });

    it('reports a submitted request naming the folder leaf, not a completed removal', async () => {
      const { result, notifyOperationSuccess } = renderPublishing();

      await result.current.handleUnpublish(makeCatalogItem(), [
        'Organization',
        'Data Science',
      ]);

      expect(notifyOperationSuccess).toHaveBeenCalledWith(
        expect.anything(),
        EntityOperation.UnpublishRequested,
        { name: 'My toolset', folder: 'Data Science' },
      );
    });

    it('names the root label when the published copy sits in the public root', async () => {
      const { result, notifyOperationSuccess } = renderPublishing();

      await result.current.handleUnpublish(makeCatalogItem(), []);

      expect(notifyOperationSuccess).toHaveBeenCalledWith(
        expect.anything(),
        EntityOperation.UnpublishRequested,
        { name: 'My toolset', folder: BasicI18nKeys.Organization },
      );
    });

    it('names a schema app by its schema in the unpublish confirmation', async () => {
      const { result, notifyOperationSuccess } = renderPublishing(
        SCHEMA_APP_PUBLISHING,
      );

      await result.current.handleUnpublish(SCHEMA_APP_ITEM, [
        'Organization',
        'Data Science',
      ]);

      expect(notifyOperationSuccess).toHaveBeenCalledWith(
        NotifiableEntity.SchemaApp,
        EntityOperation.UnpublishRequested,
        { name: 'Classifier', folder: 'Data Science', type: 'External app' },
      );
    });

    it('resolves with Requested and refetches nothing for a requested outcome', async () => {
      const { result, refetchToolsets, refetchDeployments } =
        renderPublishing();

      await expect(
        result.current.handleUnpublish(makeCatalogItem(), ['Organization']),
      ).resolves.toBe(CatalogUnpublishOutcome.Requested);
      expect(refetchToolsets).not.toHaveBeenCalled();
      expect(refetchDeployments).not.toHaveBeenCalled();
    });

    it('treats a response without outcome as a request', async () => {
      vi.mocked(unpublishCatalogEntity).mockResolvedValue({
        entityId: 'tool-abc123',
        entityType: 'toolset',
        folderPath: 'Organization',
        version: '1.2.0',
        requestedAt: '2026-08-13T10:00:00.000Z',
        requestedBy: 'user@example.com',
      } as never);
      const { result, notifyOperationSuccess, showSuccessNotification } =
        renderPublishing();

      await expect(
        result.current.handleUnpublish(makeCatalogItem(), ['Organization']),
      ).resolves.toBe(CatalogUnpublishOutcome.Requested);
      expect(notifyOperationSuccess).toHaveBeenCalledOnce();
      expect(showSuccessNotification).not.toHaveBeenCalled();
    });

    describe('a removed outcome', () => {
      beforeEach(() => {
        vi.mocked(unpublishCatalogEntity).mockResolvedValue({
          entityId: 'tool-abc123',
          entityType: 'toolset',
          folderPath: 'Organization/Data Science',
          version: '1.2.0',
          requestedAt: '2026-08-13T10:00:00.000Z',
          requestedBy: 'user@example.com',
          outcome: UnpublishOutcome.Removed,
        });
      });

      it('raises the Unpublished notification, refetches the toolset list and resolves with Removed', async () => {
        const {
          result,
          notifyOperationSuccess,
          showSuccessNotification,
          refetchToolsets,
        } = renderPublishing();

        await expect(
          result.current.handleUnpublish(makeCatalogItem(), [
            'Organization',
            'Data Science',
          ]),
        ).resolves.toBe(CatalogUnpublishOutcome.Removed);

        expect(showSuccessNotification).toHaveBeenCalledOnce();
        expect(showSuccessNotification).toHaveBeenCalledWith({
          title: PublishI18nKeys.UnpublishedTitle,
          message: PublishI18nKeys.UnpublishedMessage,
        });
        expect(notifyOperationSuccess).not.toHaveBeenCalled();
        expect(refetchToolsets).toHaveBeenCalledOnce();
      });

      it.each([
        [CatalogEntityType.Skill, 'refetchSkills'],
        [CatalogEntityType.Prompt, 'refetchPrompts'],
        [CatalogEntityType.Agent, 'refetchDeployments'],
        [CatalogEntityType.Model, 'refetchDeployments'],
      ] as const)('refetches the list of a removed %s', async (type, name) => {
        const view = renderPublishing();

        await view.result.current.handleUnpublish(makeCatalogItem({ type }), [
          'Organization',
        ]);

        expect(view[name]).toHaveBeenCalledOnce();
        expect(view.refetchToolsets).not.toHaveBeenCalled();
      });

      it('still resolves with Removed when the refetch fails', async () => {
        const { result, refetchToolsets } = renderPublishing();
        refetchToolsets.mockRejectedValue(new Error('offline'));

        await expect(
          result.current.handleUnpublish(makeCatalogItem(), ['Organization']),
        ).resolves.toBe(CatalogUnpublishOutcome.Removed);
      });
    });

    it('raises no success notification when the request fails, notifying then rethrowing', async () => {
      vi.mocked(unpublishCatalogEntity).mockRejectedValue(
        new Error('Forbidden'),
      );
      const { result, notifyOperationSuccess, showPublishError } =
        renderPublishing();

      /*
       * Notified here, then rethrown so the panel's own rejection path runs
       * — matching `handlePublish`, which lets the error reach the lib.
       */
      await expect(
        result.current.handleUnpublish(makeCatalogItem(), ['Organization']),
      ).rejects.toThrow('Forbidden');

      expect(showPublishError).toHaveBeenCalledWith(
        expect.any(Error),
        EntityOperation.UnpublishRequested,
      );
      expect(notifyOperationSuccess).not.toHaveBeenCalled();
    });

    /*
     * [#8691](https://github.com/epam/ai-dial-chat/issues/8691): Unpublish used to ride the same predicate as Publish, which
     * put it on the author's private item — where it could target a folder
     * that item was never published to — and kept it off the published copy,
     * the only thing an unpublish request actually removes.
     */
    describe('isUnpublishVisible', () => {
      const makePublicAgent = (overrides?: Partial<CatalogItem>) =>
        makeCatalogItem({
          id: PUBLIC_AGENT_ID,
          type: CatalogEntityType.Agent,
          isMyApp: false,
          ...overrides,
        });

      /*
       * Who may unpublish is resolved by `getPublishHistory` (see below); this
       * predicate only says the item is the kind Unpublish applies to.
       */
      it('marks a public copy of a publishable type as unpublishable', () => {
        const { result } = renderPublishing();

        expect(result.current.isUnpublishVisible(makePublicAgent())).toBe(true);
      });

      it('withholds Unpublish from the author’s own private item', () => {
        const { result } = renderPublishing();

        expect(
          result.current.isUnpublishVisible(
            makeCatalogItem({ id: 'applications/my-bucket/Revenue bot' }),
          ),
        ).toBe(false);
      });
    });

    /*
     * [#9180](https://github.com/epam/ai-dial-chat/issues/9180): folder write
     * access offered Unpublish to every user on every copy. Only an
     * administrator or the copy's publisher gets a folder to unpublish from.
     */
    describe('who is offered Unpublish on a public copy', () => {
      const publicAgent = makeCatalogItem({
        id: PUBLIC_AGENT_ID,
        type: CatalogEntityType.Agent,
        isMyApp: false,
      });

      it('gives the copy’s publisher its folder', async () => {
        const { result } = renderPublishing();

        const history = await result.current.getPublishHistory(publicAgent);

        expect(getCatalogUnpublishAccess).toHaveBeenCalledWith(
          CatalogPublishEntityType.Application,
          PUBLIC_AGENT_ID,
        );
        expect(history.map((entry) => entry.folderPath)).toEqual([
          ['Data Science'],
        ]);
      });

      it('gives a user who did not publish the copy no folder, so no Unpublish', async () => {
        vi.mocked(getCatalogUnpublishAccess).mockResolvedValue({
          canUnpublish: false,
        });
        const { result } = renderPublishing();

        await expect(
          result.current.getPublishHistory(publicAgent),
        ).resolves.toEqual([]);
      });

      it('gives an administrator the folder without asking the backend', async () => {
        const { result } = renderPublishing({ isAdmin: true });

        const history = await result.current.getPublishHistory(publicAgent);

        expect(getCatalogUnpublishAccess).not.toHaveBeenCalled();
        expect(history).toHaveLength(1);
      });

      it('rejects when the access lookup fails, so the panel keeps Unpublish hidden', async () => {
        vi.mocked(getCatalogUnpublishAccess).mockRejectedValue(
          new Error('Bad Gateway'),
        );
        const { result } = renderPublishing();

        await expect(
          result.current.getPublishHistory(publicAgent),
        ).rejects.toThrow('Bad Gateway');
      });

      it('never asks about the author’s own item, whose history comes from the endpoint', async () => {
        const { result } = renderPublishing();

        await result.current.getPublishHistory(makeCatalogItem());

        expect(getCatalogUnpublishAccess).not.toHaveBeenCalled();
      });
    });

    /*
     * Core matches publications by *source* url and lists them from the
     * caller's own bucket, so a public id matches nothing — an empty history
     * is what left the copy with no folder to unpublish, and so no action.
     */
    describe('publish history for a public copy', () => {
      it('derives the folder from the id instead of calling the endpoint', async () => {
        const { result } = renderPublishing();

        const history = await result.current.getPublishHistory(
          makeCatalogItem({
            id: PUBLIC_AGENT_ID,
            type: CatalogEntityType.Agent,
            isMyApp: false,
            updatedAt: 1_760_000_000_000,
          }),
        );

        expect(getCatalogPublishHistory).not.toHaveBeenCalled();
        expect(history).toEqual([
          {
            version: '1.2.0',
            publishedAt: 1_760_000_000_000,
            folderPath: ['Data Science'],
          },
        ]);
      });

      /* No publication record exists to read the flag from; absent reads as false. */
      it('leaves publishCredentials unset on the synthesised entry', async () => {
        const { result } = renderPublishing();

        const history = await result.current.getPublishHistory(
          makeCatalogItem({
            id: PUBLIC_AGENT_ID,
            type: CatalogEntityType.Agent,
            isMyApp: false,
          }),
        );

        expect(history[0].publishCredentials).toBeUndefined();
      });

      it('decodes percent-encoded folder segments the id carries', async () => {
        const { result } = renderPublishing();

        const history = await result.current.getPublishHistory(
          makeCatalogItem({
            id: 'applications/public/Data%20Science/Revenue%20bot',
            type: CatalogEntityType.Agent,
            isMyApp: false,
          }),
        );

        expect(history[0].folderPath).toEqual(['Data Science']);
      });

      it('reports the public root as an empty folder path', async () => {
        const { result } = renderPublishing();

        const history = await result.current.getPublishHistory(
          makeCatalogItem({
            id: 'applications/public/Revenue bot',
            type: CatalogEntityType.Agent,
            isMyApp: false,
          }),
        );

        expect(history[0].folderPath).toEqual([]);
      });

      it('unpublishes the public copy by its own id and derived folder', async () => {
        const { result } = renderPublishing();
        const item = makeCatalogItem({
          id: PUBLIC_AGENT_ID,
          type: CatalogEntityType.Agent,
          isMyApp: false,
        });

        const [entry] = await result.current.getPublishHistory(item);
        await result.current.handleUnpublish(item, entry.folderPath);

        expect(unpublishCatalogEntity).toHaveBeenCalledWith(
          CatalogPublishEntityType.Application,
          PUBLIC_AGENT_ID,
          { folderPath: 'Data Science', version: '1.2.0' },
        );
      });
    });
  });
});
