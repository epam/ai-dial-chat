import {
  CredentialStatus,
  ToolsetAuthenticationType,
} from '@epam/ai-dial-catalog';
import type {
  DeploymentItemDto,
  DialToolsetDto,
} from '@epam/ai-dial-chat-api-client';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { describe, expect, it, vi } from 'vitest';
import {
  mapDeploymentToCatalogItem,
  mapDeploymentToolsetCredentials,
  mapToolsetToCatalogItem,
  type DeploymentFolderLabels,
} from '../map-deployment-to-catalog-item';

const folderLabels: DeploymentFolderLabels = {
  personal: 'Personal',
  shared: 'Shared',
  public: 'Public',
};

const resolveIconUrl = (iconUrl: string | undefined): string | undefined =>
  iconUrl;

describe('mapDeploymentToCatalogItem', () => {
  const baseDeployment: DeploymentItemDto = {
    id: 'applications/bucket/My App__1.0',
    displayName: 'My App',
    type: 'application',
    isMy: true,
    applicationTypeSchemaId: 'schemas/quickapps2',
  };

  const mapItem = (
    deployment: DeploymentItemDto,
    overrides: Partial<
      Omit<Parameters<typeof mapDeploymentToCatalogItem>[1], 'resolveIconUrl'>
    > = {},
  ) =>
    mapDeploymentToCatalogItem(deployment, {
      folderLabels,
      activeLocale: 'en',
      primaryLocale: 'en',
      resolveIconUrl,
      ...overrides,
    });

  describe('public application editing', () => {
    const SCHEMA_IDS = ['schemas/loop', 'schemas/quickapps2', 'schemas/form'];
    const publicApp = (
      applicationTypeSchemaId: string | undefined,
    ): DeploymentItemDto => ({
      id: 'applications/public/Delivery/Teams/agent__1.0.0',
      displayName: 'Agent',
      type: 'application',
      isMy: false,
      applicationTypeSchemaId,
    });
    const yes = () => true;
    const no = () => false;

    it.each(SCHEMA_IDS)(
      'makes a public application of the %s schema editable only when the host says so, passing it the deployment',
      (schemaId) => {
        const deployment = publicApp(schemaId);
        const canEditPublicApplication = vi.fn().mockReturnValue(true);

        const allowed = mapItem(deployment, {
          editableSchemaIds: SCHEMA_IDS,
          canEditPublicApplication,
        });
        const refused = mapItem(deployment, {
          editableSchemaIds: SCHEMA_IDS,
          canEditPublicApplication: no,
        });
        const unasked = mapItem(deployment, { editableSchemaIds: SCHEMA_IDS });

        expect(allowed.isEditable).toBe(true);
        expect(canEditPublicApplication).toHaveBeenCalledWith(deployment);
        expect(allowed.isMyApp).toBe(false);
        expect(refused.isEditable).toBe(false);
        expect(unasked.isEditable).toBe(false);
      },
    );

    it('keeps the schema rule: a public application whose schema is not editable has no Edit even when the host says yes', () => {
      expect(
        mapItem(publicApp('schemas/other'), {
          editableSchemaIds: SCHEMA_IDS,
          canEditPublicApplication: yes,
        }).isEditable,
      ).toBe(false);
      expect(
        mapItem(publicApp('schemas/loop'), { canEditPublicApplication: yes })
          .isEditable,
      ).toBe(false);
    });

    it('gives a public custom application Edit only while custom applications are editable', () => {
      expect(
        mapItem(publicApp(undefined), {
          isCustomAppsEditable: false,
          canEditPublicApplication: yes,
        }).isEditable,
      ).toBe(false);
      expect(
        mapItem(publicApp(undefined), {
          isCustomAppsEditable: true,
          canEditPublicApplication: yes,
        }).isEditable,
      ).toBe(true);
    });

    it('keeps the owner and schema rules when the host says no', () => {
      expect(
        mapItem(
          { ...publicApp('schemas/loop'), canEdit: true },
          { editableSchemaIds: SCHEMA_IDS, canEditPublicApplication: no },
        ).isEditable,
      ).toBe(true);
    });

    it('never asks the host about an application outside the public bucket or a model', () => {
      const canEditPublicApplication = vi.fn().mockReturnValue(true);

      const own = mapItem(
        { ...baseDeployment, isMy: false },
        { editableSchemaIds: SCHEMA_IDS, canEditPublicApplication },
      );
      const model = mapItem(
        { id: 'applications/public/x', type: 'model', displayName: 'x' },
        { editableSchemaIds: SCHEMA_IDS, canEditPublicApplication },
      );

      expect(own.isEditable).toBe(false);
      expect(model.isEditable).toBe(false);
      expect(canEditPublicApplication).not.toHaveBeenCalled();
    });
  });

  it('marks a deployment editable when it is the user’s own app built from the given schema', () => {
    const result = mapItem(baseDeployment, {
      editableSchemaIds: ['schemas/quickapps2'],
    });

    expect(result.isEditable).toBe(true);
  });

  it('is not editable when the app was built from a different schema', () => {
    const result = mapItem(baseDeployment, {
      editableSchemaIds: ['schemas/other'],
    });

    expect(result.isEditable).toBe(false);
  });

  it('is not editable when the deployment does not belong to the current user', () => {
    const result = mapItem(
      { ...baseDeployment, isMy: false },
      { editableSchemaIds: ['schemas/quickapps2'] },
    );

    expect(result.isEditable).toBe(false);
  });

  it('is not editable when no editable schema id is supplied', () => {
    const result = mapItem(baseDeployment);

    expect(result.isEditable).toBe(false);
  });

  it('marks a shared deployment editable when the user has WRITE access', () => {
    const result = mapItem(
      { ...baseDeployment, isMy: false, canEdit: true },
      { editableSchemaIds: ['schemas/quickapps2'] },
    );

    expect(result.isEditable).toBe(true);
  });

  it('is not editable when shared with only READ access', () => {
    const result = mapItem(
      { ...baseDeployment, isMy: false, canEdit: false },
      { editableSchemaIds: ['schemas/quickapps2'] },
    );

    expect(result.isEditable).toBe(false);
  });

  it('marks a custom app (no schema id) editable when the user owns it and isCustomAppsEditable is true', () => {
    const result = mapItem(
      {
        id: 'applications/bucket/My Custom App',
        displayName: 'My Custom App',
        type: 'application',
        isMy: true,
      },
      { isCustomAppsEditable: true },
    );

    expect(result.isEditable).toBe(true);
  });

  it('does not mark a custom app editable when isCustomAppsEditable is false', () => {
    const result = mapItem(
      {
        id: 'applications/bucket/My Custom App',
        displayName: 'My Custom App',
        type: 'application',
        isMy: true,
      },
      { isCustomAppsEditable: false },
    );

    expect(result.isEditable).toBe(false);
  });

  it('does not mark a custom app editable when the user does not own it', () => {
    const result = mapItem(
      {
        id: 'applications/bucket/Some App',
        displayName: 'Some App',
        type: 'application',
        isMy: false,
      },
      { isCustomAppsEditable: true },
    );

    expect(result.isEditable).toBe(false);
  });

  it('carries sharedWithMe through from the deployment DTO', () => {
    const result = mapItem({
      ...baseDeployment,
      isMy: false,
      sharedWithMe: true,
    });

    expect(result.sharedWithMe).toBe(true);
  });

  it('defaults sharedWithMe to false when the field is absent from the DTO', () => {
    const result = mapItem(baseDeployment);

    expect(result.sharedWithMe).toBe(false);
  });

  it('replaces the owner bucket with the Shared folder for a shared application', () => {
    const result = mapItem({
      ...baseDeployment,
      isMy: false,
      sharedWithMe: true,
      applicationFolder: 'applications/internal-owner-bucket/team',
    });

    expect(result.folder).toEqual(['Shared', 'team']);
    expect(result.folder).not.toContain('internal-owner-bucket');
  });

  it('uses only the Shared folder when a shared application has no folder metadata', () => {
    const result = mapItem({
      ...baseDeployment,
      isMy: false,
      sharedWithMe: true,
      applicationFolder: undefined,
    });

    expect(result.folder).toEqual(['Shared']);
  });

  it('shows an owned application under Personal with its own folders, without the bucket', () => {
    const result = mapItem({
      ...baseDeployment,
      applicationFolder: 'applications/internal-owner-bucket/team',
    });

    expect(result.folder).toEqual(['Personal', 'team']);
  });

  it('keeps readable nested folders for a public application', () => {
    const result = mapItem({
      ...baseDeployment,
      isMy: false,
      applicationFolder: 'applications/public/team',
    });

    expect(result.folder).toEqual(['Public', 'team']);
  });

  it.each(['quickapps-files-demo-ah-copy', 'quickapps-files-demo-nt-copy'])(
    'shows the organization folder for the configured application %s',
    (id) => {
      const result = mapItem(
        {
          id,
          displayName: id,
          type: 'application',
          applicationFolder: undefined,
        },
        { folderLabels: { ...folderLabels, public: 'Organization' } },
      );

      expect(result.folder).toEqual(['Organization']);
      expect(result.isMyApp).toBe(false);
      expect(result.sharedWithMe).toBe(false);
      expect(result.isEditable).toBe(false);
    },
  );

  it('uses the public label for an application with an empty folder and false ownership flags', () => {
    const result = mapItem({
      id: 'configured-app',
      displayName: 'Configured app',
      type: 'application',
      applicationFolder: '',
      isMy: false,
      sharedWithMe: false,
    });

    expect(result.folder).toEqual(['Public']);
  });

  it('keeps an owned application without folder metadata under Personal', () => {
    expect(mapItem(baseDeployment).folder).toEqual(['Personal']);
  });

  it.each(['model', 'toolset'] as const)(
    'does not infer an organization folder for deployment type %s',
    (type) => {
      const result = mapItem({
        id: 'deployment-without-folder',
        displayName: 'Deployment without folder',
        type,
      });

      expect(result.folder).toEqual([]);
    },
  );

  it('never exposes the raw bucket ID for a shared application with a nested storage path', () => {
    const result = mapItem({
      ...baseDeployment,
      isMy: false,
      sharedWithMe: true,
      applicationFolder:
        'applications/8icWyDTafGxYQfmL4ZdHYbxsDCxTMXjgjFCSW/appdata/quick-apps',
    });

    expect(result.folder).toEqual(['Shared', 'appdata', 'quick-apps']);
    expect(result.folder).not.toContain(
      '8icWyDTafGxYQfmL4ZdHYbxsDCxTMXjgjFCSW',
    );
  });

  it('sets supportsMcp to true when the deployment reports features.mcp true', () => {
    const result = mapItem({
      ...baseDeployment,
      features: { systemPrompt: false, temperature: false, mcp: true },
    });

    expect(result.supportsMcp).toBe(true);
  });

  it('sets supportsMcp to false when features.mcp is absent', () => {
    const result = mapItem(baseDeployment);

    expect(result.supportsMcp).toBe(false);
  });

  it('sets supportsChat to true when interfaces includes chat', () => {
    const result = mapItem({
      ...baseDeployment,
      interfaces: ['chat', 'mcp'],
    });

    expect(result.supportsChat).toBe(true);
  });

  it('sets supportsChat to false when interfaces does not include chat', () => {
    const result = mapItem({ ...baseDeployment, interfaces: ['mcp'] });

    expect(result.supportsChat).toBe(false);
  });

  it('sets supportsChat to true when interfaces is absent', () => {
    const result = mapItem(baseDeployment);

    expect(result.supportsChat).toBe(true);
  });

  describe('provider', () => {
    it('carries the deployment provider into the catalog item', () => {
      const result = mapItem({ ...baseDeployment, provider: 'aws' });

      expect(result.provider).toBe('aws');
    });

    it('leaves the provider unset when the deployment has none', () => {
      const result = mapItem(baseDeployment);

      expect(result.provider).toBeUndefined();
    });
  });

  describe('catalog tab membership', () => {
    it('lists an MCP-only application under Toolsets while keeping it an agent', () => {
      const result = mapItem({ ...baseDeployment, interfaces: ['mcp'] });

      expect(result.type).toBe(CatalogEntityType.Agent);
      expect(result.catalogTabs).toEqual([CatalogEntityType.Toolset]);
    });

    it('lists a chat and MCP application under both Agents and Toolsets', () => {
      const result = mapItem({
        ...baseDeployment,
        interfaces: ['chat', 'mcp'],
      });

      expect(result.type).toBe(CatalogEntityType.Agent);
      expect(result.catalogTabs).toEqual([
        CatalogEntityType.Agent,
        CatalogEntityType.Toolset,
      ]);
    });

    it('lists a custom-UI application under Agents', () => {
      const result = mapItem({ ...baseDeployment, interfaces: ['custom_ui'] });

      expect(result.catalogTabs).toEqual([CatalogEntityType.Agent]);
    });

    it('leaves membership unset when the deployment reports no interfaces', () => {
      const result = mapItem(baseDeployment);

      expect(result.type).toBe(CatalogEntityType.Agent);
      expect(result.catalogTabs).toBeUndefined();
    });

    it('leaves membership unset for a model', () => {
      const result = mapItem({
        ...baseDeployment,
        type: 'model',
        interfaces: ['chat'],
      });

      expect(result.catalogTabs).toBeUndefined();
    });

    it('keeps an MCP-only application under Agents when the Toolsets tab is unavailable', () => {
      const result = mapItem(
        { ...baseDeployment, interfaces: ['mcp'] },
        { isToolsetTabEnabled: false },
      );

      expect(result.catalogTabs).toEqual([CatalogEntityType.Agent]);
    });

    it('drops Toolsets from a chat and MCP application when the Toolsets tab is unavailable', () => {
      const result = mapItem(
        { ...baseDeployment, interfaces: ['chat', 'mcp'] },
        { isToolsetTabEnabled: false },
      );

      expect(result.catalogTabs).toEqual([CatalogEntityType.Agent]);
    });
  });
});

describe('mapToolsetToCatalogItem', () => {
  const mapItem = (
    toolset: DialToolsetDto,
    overrides: Partial<
      Omit<Parameters<typeof mapToolsetToCatalogItem>[1], 'resolveIconUrl'>
    > = {},
  ) =>
    mapToolsetToCatalogItem(toolset, {
      activeLocale: 'en',
      primaryLocale: 'en',
      resolveIconUrl,
      ...overrides,
    });

  it.each([
    [true, true],
    [false, false],
    [undefined, false],
  ])(
    'maps toolset isHidden %s to the catalog item as %s',
    (isHidden, expected) => {
      const item = mapItem({
        id: 'toolsets/bucket/tagged',
        toolset: 'toolsets/bucket/tagged',
        isHidden,
      });

      expect(item.isHidden).toBe(expected);
    },
  );

  it('maps real SDK-shaped toolset data into catalog fields', () => {
    const toolset: DialToolsetDto = {
      id: 'toolsets/bucket/folder/salesforce',
      toolset: 'toolsets/bucket/folder/salesforce',
      displayName: 'salesforce',
      description: '',
      reference: 'salesforce',
      updatedAt: 1782803923271,
      descriptionKeywords: ['crm'],
      allowedTools: ['query_accounts', 'create_lead'],
      isMy: true,
      authSettings: {
        authenticationType: 'OAUTH',
        clientId: 'client-id',
        codeChallenge: 'challenge',
        codeChallengeMethod: 'S256',
        authorizationEndpoint: 'https://example.com/authorize',
        globalAuthStatus: 'SIGNED_OUT',
        userLevelAuthStatus: 'SIGNED_OUT',
      },
    };

    const result = mapItem(toolset);

    expect(result).toMatchObject({
      id: 'toolsets/bucket/folder/salesforce',
      type: CatalogEntityType.Toolset,
      name: 'salesforce',
      topics: ['crm'],
      folder: ['folder'],
      isMyApp: true,
      isEditable: true,
      updatedAt: 1782803923271,
      details: {
        tools: {
          tools: [{ name: 'query_accounts' }, { name: 'create_lead' }],
        },
      },
    });
  });

  it('marks a toolset owned by another user as not editable', () => {
    const result = mapItem({
      id: 'salesforce',
      toolset: 'salesforce',
      isMy: false,
    });

    expect(result.isEditable).toBe(false);
  });

  it('marks a shared toolset editable when the user has WRITE access', () => {
    const result = mapItem({
      id: 'salesforce',
      toolset: 'salesforce',
      isMy: false,
      canEdit: true,
    });

    expect(result.isEditable).toBe(true);
  });

  describe('public toolset editing', () => {
    const publicToolset: DialToolsetDto = {
      id: 'toolsets/public/Delivery/search__1.0.0',
      toolset: 'toolsets/public/Delivery/search__1.0.0',
      isMy: false,
    };

    it('makes a public toolset editable when the host says so, passing it the toolset', () => {
      const canEditPublicToolset = vi.fn().mockReturnValue(true);

      const result = mapItem(publicToolset, { canEditPublicToolset });

      expect(result.isEditable).toBe(true);
      expect(canEditPublicToolset).toHaveBeenCalledWith(publicToolset);
      expect(result.isMyApp).toBe(false);
    });

    it('keeps a public toolset read-only when the host says no or passes nothing', () => {
      expect(
        mapItem(publicToolset, { canEditPublicToolset: () => false })
          .isEditable,
      ).toBe(false);
      expect(mapItem(publicToolset).isEditable).toBe(false);
    });

    it('keeps an editable public toolset editable when the host says no (isMy or canEdit still count)', () => {
      expect(
        mapItem(
          { ...publicToolset, canEdit: true },
          { canEditPublicToolset: () => false },
        ).isEditable,
      ).toBe(true);
    });

    it('never asks the host about a toolset outside the public bucket', () => {
      const canEditPublicToolset = vi.fn().mockReturnValue(true);

      const result = mapItem(
        {
          id: 'toolsets/my-bucket/search__1.0.0',
          toolset: 'search',
          isMy: false,
        },
        { canEditPublicToolset },
      );

      expect(result.isEditable).toBe(false);
      expect(canEditPublicToolset).not.toHaveBeenCalled();
    });
  });

  it('carries sharedWithMe through from the toolset DTO', () => {
    const result = mapItem({
      id: 'salesforce',
      toolset: 'salesforce',
      isMy: false,
      sharedWithMe: true,
    });

    expect(result.sharedWithMe).toBe(true);
  });

  it('defaults sharedWithMe to false when the field is absent from the toolset DTO', () => {
    const result = mapItem({ id: 'salesforce', toolset: 'salesforce' });

    expect(result.sharedWithMe).toBe(false);
  });

  it('keeps root-level toolsets without a folder when labels are not supplied', () => {
    const result = mapItem({ id: 'salesforce', toolset: 'salesforce' });

    expect(result.folder).toEqual([]);
    expect(result.name).toBe('salesforce');
  });

  it.each(['salesforce', ''])(
    'shows Organization for a configured toolset with toolset name "%s"',
    (toolset) => {
      const result = mapItem(
        { id: 'salesforce', toolset },
        { folderLabels: { ...folderLabels, public: 'Organization' } },
      );

      expect(result.folder).toEqual(['Organization']);
      expect(result.isMyApp).toBe(false);
      expect(result.sharedWithMe).toBe(false);
      expect(result.isEditable).toBe(false);
    },
  );

  it('keeps an owned toolset with a plain ID under Personal', () => {
    const result = mapItem(
      { id: 'salesforce', toolset: 'salesforce', isMy: true },
      { folderLabels },
    );

    expect(result.folder).toEqual(['Personal']);
  });

  it('keeps a shared toolset with a plain ID under Shared', () => {
    const result = mapItem(
      { id: 'salesforce', toolset: 'salesforce', sharedWithMe: true },
      { folderLabels },
    );

    expect(result.folder).toEqual(['Shared']);
  });

  it.each([
    { id: 'toolsets/public/salesforce', folder: ['Public'] },
    {
      id: 'toolsets/public/QA%20team/salesforce',
      folder: ['Public', 'QA team'],
    },
  ])('keeps the public folder path for $id', ({ id, folder }) => {
    const result = mapItem({ id, toolset: id }, { folderLabels });

    expect(result.folder).toEqual(folder);
  });

  it('does not infer Organization for an unclassified resource path', () => {
    const result = mapItem(
      { id: 'owner-bucket/salesforce', toolset: 'owner-bucket/salesforce' },
      { folderLabels },
    );

    expect(result.folder).toEqual([]);
  });

  it('shows an owned toolset under Personal with its own folders, without the bucket', () => {
    const result = mapItem(
      {
        id: 'toolsets/bucket/folder/salesforce',
        toolset: 'toolsets/bucket/folder/salesforce',
        isMy: true,
      },
      { folderLabels },
    );

    expect(result.folder).toEqual(['Personal', 'folder']);
  });

  it('shows the Shared folder for a shared toolset with no nested folder', () => {
    const result = mapItem(
      {
        id: 'toolsets/8icWyDTafGxYQfmL4ZdHYbxsDCxTMXjgjFCSW/my-toolset__0.0.1',
        toolset:
          'toolsets/8icWyDTafGxYQfmL4ZdHYbxsDCxTMXjgjFCSW/my-toolset__0.0.1',
        isMy: false,
        sharedWithMe: true,
      },
      { isAdmin: false, folderLabels },
    );

    expect(result.folder).toEqual(['Shared']);
  });

  it('shows the Shared folder plus the nested path for a shared toolset', () => {
    const result = mapItem(
      {
        id: 'toolsets/8icWyDTafGxYQfmL4ZdHYbxsDCxTMXjgjFCSW/team/my-toolset__0.0.1',
        toolset:
          'toolsets/8icWyDTafGxYQfmL4ZdHYbxsDCxTMXjgjFCSW/team/my-toolset__0.0.1',
        isMy: false,
        sharedWithMe: true,
      },
      { isAdmin: false, folderLabels },
    );

    expect(result.folder).toEqual(['Shared', 'team']);
    expect(result.folder).not.toContain(
      '8icWyDTafGxYQfmL4ZdHYbxsDCxTMXjgjFCSW',
    );
  });

  it('marks a public toolset as isPublic and manageable by an admin', () => {
    const result = mapItem(
      {
        id: 'toolsets/public/search__0.0.1',
        toolset: 'toolsets/public/search__0.0.1',
        authSettings: { authenticationType: 'API_KEY' },
      },
      { isAdmin: true },
    );

    expect(result.credentials).toMatchObject({
      isPublic: true,
      isManageableByAdmin: true,
    });
  });

  it('does not mark a public toolset as manageable for a non-admin', () => {
    const result = mapItem(
      {
        id: 'toolsets/public/search__0.0.1',
        toolset: 'toolsets/public/search__0.0.1',
        authSettings: { authenticationType: 'API_KEY' },
      },
      { isAdmin: false },
    );

    expect(result.credentials).toMatchObject({
      isPublic: true,
      isManageableByAdmin: false,
    });
  });

  it('does not mark a private toolset as public even for an admin', () => {
    const result = mapItem(
      {
        id: 'toolsets/bucket/search__0.0.1',
        toolset: 'toolsets/bucket/search__0.0.1',
        authSettings: { authenticationType: 'API_KEY' },
      },
      { isAdmin: true },
    );

    expect(result.credentials).toMatchObject({
      isPublic: false,
      isManageableByAdmin: false,
    });
  });

  it('maps both USER and GLOBAL sign-in status', () => {
    const result = mapItem({
      id: 'toolsets/public/search__0.0.1',
      toolset: 'toolsets/public/search__0.0.1',
      authSettings: {
        authenticationType: 'API_KEY',
        userLevelAuthStatus: 'SIGNED_OUT',
        globalAuthStatus: 'SIGNED_IN',
      },
    });

    expect(result.credentials).toMatchObject({
      userStatus: CredentialStatus.SignedOut,
      globalStatus: CredentialStatus.SignedIn,
    });
  });

  it('maps the API key header hint', () => {
    const result = mapItem({
      id: 'toolsets/bucket/search__0.0.1',
      toolset: 'toolsets/bucket/search__0.0.1',
      authSettings: {
        authenticationType: 'API_KEY',
        apiKeyHeader: 'X-Api-Key',
      },
    });

    expect(result.credentials).toMatchObject({ apiKeyHeader: 'X-Api-Key' });
  });

  describe('repair', () => {
    const ownSignedOut: DialToolsetDto = {
      id: 'toolsets/bucket/search__0.0.1',
      toolset: 'toolsets/bucket/search__0.0.1',
      isMy: true,
      authSettings: {
        authenticationType: 'OAUTH',
        dynamicallyRegistered: true,
        globalAuthStatus: 'SIGNED_OUT',
        userLevelAuthStatus: 'SIGNED_OUT',
      },
    };

    it('marks an own signed-out toolset with a dynamically registered client as repairable', () => {
      expect(mapItem(ownSignedOut).credentials?.isRepairable).toBe(true);
    });

    it('leaves the flag off once the own toolset is signed in', () => {
      const result = mapItem({
        ...ownSignedOut,
        authSettings: {
          ...ownSignedOut.authSettings!,
          globalAuthStatus: 'SIGNED_IN',
        },
      });

      expect(result.credentials?.isRepairable).toBeUndefined();
    });

    it('leaves the flag off for a client that was not registered dynamically', () => {
      const result = mapItem({
        ...ownSignedOut,
        authSettings: {
          ...ownSignedOut.authSettings!,
          dynamicallyRegistered: false,
        },
      });

      expect(result.credentials?.isRepairable).toBeUndefined();
    });

    it('marks a toolset shared with write access as repairable', () => {
      const result = mapItem({
        ...ownSignedOut,
        isMy: false,
        sharedWithMe: true,
        canEdit: true,
        authSettings: {
          ...ownSignedOut.authSettings!,
          userLevelAuthStatus: 'SIGNED_IN',
        },
      });

      expect(result.credentials?.isRepairable).toBe(true);
    });

    it('marks a public toolset as repairable for an administrator only', () => {
      const publicToolset: DialToolsetDto = {
        ...ownSignedOut,
        id: 'toolsets/public/search__0.0.1',
        toolset: 'toolsets/public/search__0.0.1',
        isMy: false,
      };

      expect(
        mapItem(publicToolset, { isAdmin: true }).credentials?.isRepairable,
      ).toBe(true);
      expect(
        mapItem(publicToolset, { isAdmin: false }).credentials?.isRepairable,
      ).toBeUndefined();
    });

    it('marks a public toolset as repairable for a user the host lets edit it in place while it has no global credentials', () => {
      const publicToolset: DialToolsetDto = {
        ...ownSignedOut,
        id: 'toolsets/public/Delivery/search__0.0.1',
        toolset: 'toolsets/public/Delivery/search__0.0.1',
        isMy: false,
      };

      expect(
        mapItem(publicToolset, { canEditPublicToolset: () => true }).credentials
          ?.isRepairable,
      ).toBe(true);
      expect(
        mapItem(
          {
            ...publicToolset,
            authSettings: {
              ...publicToolset.authSettings!,
              globalAuthStatus: 'SIGNED_IN',
            },
          },
          { canEditPublicToolset: () => true },
        ).credentials?.isRepairable,
      ).toBeUndefined();
    });
  });
});

describe('mapDeploymentToolsetCredentials', () => {
  it('returns undefined when authSettings is absent', () => {
    expect(
      mapDeploymentToolsetCredentials(
        'toolsets/public/x__1.0',
        undefined,
        false,
      ),
    ).toBeUndefined();
  });

  it('maps authenticationType and both status levels', () => {
    const result = mapDeploymentToolsetCredentials(
      'toolsets/public/x__1.0',
      {
        authenticationType: 'OAUTH',
        userLevelAuthStatus: 'SIGNED_IN',
        globalAuthStatus: 'SIGNED_OUT',
      },
      true,
    );

    expect(result).toMatchObject({
      authenticationType: ToolsetAuthenticationType.OAuth,
      userStatus: CredentialStatus.SignedIn,
      globalStatus: CredentialStatus.SignedOut,
      isPublic: true,
      isManageableByAdmin: true,
    });
  });

  it('reports authenticationType None for a non-admin already covered by global auth, hiding the login CTA', () => {
    const result = mapDeploymentToolsetCredentials(
      'toolsets/public/x__1.0',
      {
        authenticationType: 'OAUTH',
        userLevelAuthStatus: 'SIGNED_OUT',
        globalAuthStatus: 'SIGNED_IN',
      },
      false,
    );

    expect(result).toMatchObject({
      authenticationType: ToolsetAuthenticationType.None,
      userStatus: CredentialStatus.SignedOut,
      globalStatus: CredentialStatus.SignedIn,
    });
  });

  it('keeps the real authenticationType for an admin even when global auth is signed in', () => {
    const result = mapDeploymentToolsetCredentials(
      'toolsets/public/x__1.0',
      {
        authenticationType: 'OAUTH',
        userLevelAuthStatus: 'SIGNED_OUT',
        globalAuthStatus: 'SIGNED_IN',
      },
      true,
    );

    expect(result).toMatchObject({
      authenticationType: ToolsetAuthenticationType.OAuth,
    });
  });

  it('keeps the real authenticationType when the user is already personally signed in, even if global is also signed in', () => {
    const result = mapDeploymentToolsetCredentials(
      'toolsets/public/x__1.0',
      {
        authenticationType: 'OAUTH',
        userLevelAuthStatus: 'SIGNED_IN',
        globalAuthStatus: 'SIGNED_IN',
      },
      false,
    );

    expect(result).toMatchObject({
      authenticationType: ToolsetAuthenticationType.OAuth,
    });
  });

  it('keeps the real authenticationType for a non-public toolset even when global is signed in', () => {
    const result = mapDeploymentToolsetCredentials(
      'toolsets/personal-bucket/x__1.0',
      {
        authenticationType: 'OAUTH',
        userLevelAuthStatus: 'SIGNED_OUT',
        globalAuthStatus: 'SIGNED_IN',
      },
      false,
    );

    expect(result).toMatchObject({
      authenticationType: ToolsetAuthenticationType.OAuth,
      isPublic: false,
    });
  });
});
