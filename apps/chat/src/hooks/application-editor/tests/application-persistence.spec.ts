import type { DeploymentCreationFormValues } from '@epam/ai-dial-builder-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApplicationEditorContext } from '../../../models/application-editor';
import { getApplicationSchema } from '../../../server-api/application-schemas';
import {
  createApplication,
  listApplicationFolders,
  updateApplication,
} from '../../../server-api/applications';
import { getDeploymentDetails } from '../../../server-api/deployments';
import { AppsEditorQuery } from '../../../types/apps-editor';
import {
  createCustomApp,
  loadCustomAppSetup,
  updateCustomApp,
} from '../custom-app-persistence';
import { createQuickApp } from '../quick-app-persistence';
import {
  createSchemaApp,
  loadSchemaAppSetup,
  updateSchemaApp,
} from '../schema-app-persistence';
import { useApplicationFolderLister } from '../useApplicationFolderLister';

vi.mock('../../../server-api/applications', () => ({
  createApplication: vi.fn(),
  listApplicationFolders: vi.fn(),
  updateApplication: vi.fn(),
}));
vi.mock('../../../server-api/application-schemas', () => ({
  getApplicationSchema: vi.fn(),
}));
vi.mock('../../../server-api/deployments', () => ({
  getDeploymentDetails: vi.fn(),
}));

const METADATA = {
  name: ' Helper ',
  description: '',
  iconUrl: '',
  version: '1.0.0',
  topics: [],
  otherLocales: [],
} as unknown as DeploymentCreationFormValues;

const contextFor = (schemaId: string) =>
  ({
    searchParams: new URLSearchParams({ [AppsEditorQuery.Schema]: schemaId }),
  }) as unknown as ApplicationEditorContext;

describe('application editor persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(createApplication).mockResolvedValue({ id: 'app-1' } as never);
  });

  it('reads a custom app Setup from the deployment details', async () => {
    vi.mocked(getDeploymentDetails).mockResolvedValue({
      applicationDetails: {
        endpoint: 'https://example.com/chat',
        inputAttachmentTypes: ['image/png'],
        maxInputAttachments: 2,
      },
    } as never);

    await expect(loadCustomAppSetup('app-1', undefined)).resolves.toEqual({
      completionUrl: 'https://example.com/chat',
      featuresData: '',
      inputAttachmentTypes: ['image/png'],
      maxInputAttachments: 2,
    });
    expect(getDeploymentDetails).toHaveBeenCalledWith('app-1');
  });

  it('creates and updates a custom app through the applications requests', async () => {
    const setup = {
      completionUrl: 'https://example.com/chat',
      featuresData: '',
      inputAttachmentTypes: [],
      maxInputAttachments: '' as const,
    };

    await createCustomApp(METADATA, setup, contextFor(''), {
      folderPath: ['team'],
    });
    await updateCustomApp('app-1', METADATA, setup);

    expect(createApplication).toHaveBeenCalledWith(
      expect.objectContaining({
        name: ' Helper ',
        folderPath: 'team',
        applicationProperties: { endpoint: 'https://example.com/chat' },
      }),
    );
    expect(updateApplication).toHaveBeenCalledWith(
      'app-1',
      expect.objectContaining({ endpoint: 'https://example.com/chat' }),
    );
  });

  it('reads a schema app Setup together with its schema', async () => {
    vi.mocked(getDeploymentDetails).mockResolvedValue({
      applicationDetails: { applicationProperties: { a: 1 } },
    } as never);
    vi.mocked(getApplicationSchema).mockResolvedValue({
      type: 'object',
    } as never);

    await expect(
      loadSchemaAppSetup('app-1', {
        applicationTypeSchemaId: 'schema-1',
      } as never),
    ).resolves.toEqual({
      properties: { a: 1 },
      requiredProperties: [],
      loadedSchema: { schemaId: 'schema-1', schema: { type: 'object' } },
    });
  });

  it('creates and updates a schema app with its form properties', async () => {
    const setup = { properties: { a: 1 }, requiredProperties: [] };

    await createSchemaApp(METADATA, setup, contextFor('schema-1'));
    await updateSchemaApp('app-1', METADATA, setup);

    expect(createApplication).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Helper',
        type: 'schema-1',
        applicationProperties: { a: 1 },
      }),
    );
    expect(updateApplication).toHaveBeenCalledWith(
      'app-1',
      expect.objectContaining({ applicationProperties: { a: 1 } }),
    );
  });

  it('seeds an empty orchestrator only for a Quick Apps schema', async () => {
    await expect(
      createQuickApp(METADATA, {}, contextFor('x/quickapps2')),
    ).resolves.toEqual({ id: 'app-1' });
    await createQuickApp(METADATA, {}, contextFor('x/other'));

    const [quick, other] = vi.mocked(createApplication).mock.calls;
    expect(quick[0].applicationProperties).toEqual({
      orchestrator: {
        system_prompt: { type: 'custom', variables: {}, content: '' },
      },
      contexts: [],
      tool_sets: [],
    });
    expect(other[0].applicationProperties).toBeUndefined();
  });

  it('lists Personal application folders for the Save panel', () => {
    expect(useApplicationFolderLister()).toBe(listApplicationFolders);
  });
});
