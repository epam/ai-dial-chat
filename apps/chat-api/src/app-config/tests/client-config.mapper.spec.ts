import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PROJECT_CONTEXT_ALLOWED_EXTENSIONS,
  DEFAULT_PROJECT_CONTEXT_FILE_MAX_BYTES,
  DEFAULT_PROJECT_CONTEXT_TOTAL_MAX_BYTES,
} from '../../projects/constants/project-context.constants';
import {
  applyClientConfigValue,
  CLIENT_CONFIG_MAPPINGS,
  type ClientConfigMappingInput,
  createDefaultClientConfig,
} from '../client-config.mapper';
import { CONFIG_DEFINITIONS } from '../config-registry/config-registry.constants';
import { ClientConfigDto } from '../dto/client-config-response.dto';

/*
 * `app.version` is resolved by AppConfigService ahead of the loop and is the
 * only client config key the table deliberately leaves out.
 */
const SPECIAL_CLIENT_KEYS = new Set(['app.version']);

/* Response fields AppConfigService assembles itself rather than mapping. */
const SERVICE_ASSEMBLED_FIELDS = [
  'aiTextRefinementAvailable',
  'iconGenerationAvailable',
  'appVersion',
  'catalogCreationPermissions',
  'modelCatalogAvailable',
  'themesBaseUrl',
  'projectInstructionsMaxLength',
  'projectContextMaxFiles',
  'skillUploadMaxFiles',
  'skillFileUploadMaxBytes',
  'skillUploadMaxTotalBytes',
];

/* The DTO's Swagger-declared fields, stored by @ApiProperty as `:<name>`. */
const clientConfigDtoFields = (
  Reflect.getMetadata(
    'swagger/apiModelPropertiesArray',
    ClientConfigDto.prototype,
  ) as string[]
).map((entry) => entry.replace(/^:/, ''));

const clientConfigKeys = CONFIG_DEFINITIONS.filter(
  (def) => def.visibility === 'client' && def.type === 'config',
).map((def) => def.key);

const makeInput = (
  overrides: Partial<ClientConfigMappingInput> = {},
): ClientConfigMappingInput => ({
  resolved: undefined,
  appVersion: '1.2.3',
  warn: vi.fn(),
  onboardingHintExtraTargets: new Set(),
  ...overrides,
});

describe('CLIENT_CONFIG_MAPPINGS', () => {
  describe('registry coverage', () => {
    it('maps every client-visible config key except app.version', () => {
      const unmapped = clientConfigKeys.filter(
        (key) =>
          !SPECIAL_CLIENT_KEYS.has(key) && !CLIENT_CONFIG_MAPPINGS.has(key),
      );
      expect(
        unmapped,
        `unmapped client config keys: ${unmapped.join(', ')}`,
      ).toEqual([]);
    });

    it('names only keys that are client-visible config keys in the registry', () => {
      const clientKeys = new Set(clientConfigKeys);
      const stale = [...CLIENT_CONFIG_MAPPINGS.keys()].filter(
        (key) => !clientKeys.has(key) || SPECIAL_CLIENT_KEYS.has(key),
      );
      expect(stale, `stale mapping keys: ${stale.join(', ')}`).toEqual([]);
    });

    it('leaves app.version as the only unmapped client config key', () => {
      expect(
        clientConfigKeys.filter((key) => !CLIENT_CONFIG_MAPPINGS.has(key)),
      ).toEqual(['app.version']);
    });

    it('has no entry for server-visible or feature keys', () => {
      const excluded = CONFIG_DEFINITIONS.filter(
        (def) => def.visibility === 'server' || def.type === 'feature',
      ).map((def) => def.key);

      expect(excluded).toContain('utility.modelId');
      expect(excluded).toEqual(
        expect.arrayContaining([
          'analytics.url',
          'analytics.timeoutMs',
          'analytics.budgetBreakdown',
        ]),
      );
      for (const key of excluded) {
        expect(CLIENT_CONFIG_MAPPINGS.has(key), key).toBe(false);
      }
    });

    it('assigns each response field part to exactly one entry', () => {
      /* A field shared by several keys is owned part by part. */
      const owners = [...CLIENT_CONFIG_MAPPINGS.values()].map(
        ({ field, part }) => (part ? `${field}.${part}` : field),
      );
      const duplicated = owners.filter(
        (owner, index) => owners.indexOf(owner) !== index,
      );

      expect(
        duplicated,
        `fields owned twice: ${duplicated.join(', ')}`,
      ).toEqual([]);
    });
  });

  describe('service-assembled fields', () => {
    it('covers every ClientConfigDto field together with the mapped fields', () => {
      expect(
        [
          ...Object.keys(createDefaultClientConfig()),
          ...SERVICE_ASSEMBLED_FIELDS,
        ].sort(),
      ).toEqual([...clientConfigDtoFields].sort());
    });

    it('keeps catalogCreationPermissions out of the mapping table and registry', () => {
      const mappedFields = [...CLIENT_CONFIG_MAPPINGS.values()].map(
        (mapping) => mapping.field as string,
      );
      const registryKeys = CONFIG_DEFINITIONS.map((def) => def.key);

      expect(mappedFields).not.toContain('catalogCreationPermissions');
      expect(
        registryKeys.filter((key) =>
          /catalogCreation|CATALOG_CREATION_ROLES/i.test(key),
        ),
      ).toEqual([]);
      expect(
        CONFIG_DEFINITIONS.filter(
          (def) => def.envVar === 'CATALOG_CREATION_ROLES',
        ),
      ).toEqual([]);
    });
  });

  describe('createDefaultClientConfig', () => {
    it('returns a new object with new arrays and objects on each call', () => {
      const first = createDefaultClientConfig();
      const second = createDefaultClientConfig();

      expect(second).toEqual(first);
      expect(second).not.toBe(first);
      expect(second.fileManagerTabs).not.toBe(first.fileManagerTabs);
      expect(second.publicationFilterSources).not.toBe(
        first.publicationFilterSources,
      );
      expect(second.overlayAllowedOrigins).not.toBe(
        first.overlayAllowedOrigins,
      );
      expect(second.customVariables).not.toBe(first.customVariables);
      expect(second.applicationVisualizers).not.toBe(
        first.applicationVisualizers,
      );
    });

    it('does not let a mutated accumulator change later defaults', () => {
      createDefaultClientConfig().fileManagerTabs.push('leaked');

      expect(createDefaultClientConfig().fileManagerTabs).toEqual([
        'all',
        'my_files',
        'shared',
        'organization',
      ]);
    });

    /* Pins the defaults and their order, which is the response field order. */
    it('returns the same defaults in the same field order as the registry-derived contract', () => {
      const expected = {
        activeEventId: null,
        asrModelId: null,
        transcribeSizeLimitBytes: 5 * 1024 * 1024,
        defaultDeploymentId: null,
        dialCoreExternalUrl: null,
        mcpAppSandboxUrl: null,
        mcpAppTheme: null,
        mcpAppUserAgent: null,
        mcpAppHostName: null,
        fileManagerTabs: ['all', 'my_files', 'shared', 'organization'],
        overlayEnabled: false,
        overlayAllowedOrigins: [],
        allowedConnectOrigins: [],
        markdownImageAllowedOrigins: [],
        announcementHtml: null,
        announcementTitle: null,
        announcementDescription: null,
        announcements: [],
        onboardingHints: [],
        welcomeScreenDescription: null,
        footerHtmlMessage: '',
        enabledUiFeatures: null,
        customVisualizers: [],
        applicationVisualizers: {},
        customVariables: {},
        publicationFilterSources: ['title', 'role', 'dial_roles'],
        additionalContentLocales: [],
        maxAttachmentFileSizeBytes: 536_870_912,
        usageLimitsWarningThresholdPercent: 75,
        spendingLimitsMode: 'off',
        celebrationsEnabledByDefault: true,
        celebrationDelivery: {
          mode: 'bundled',
          revision: '0',
          externalScenes: [],
          externalEvents: [],
        },
        projectContextFileMaxBytes: DEFAULT_PROJECT_CONTEXT_FILE_MAX_BYTES,
        projectContextTotalMaxBytes: DEFAULT_PROJECT_CONTEXT_TOTAL_MAX_BYTES,
        projectContextAllowedExtensions: [
          ...DEFAULT_PROJECT_CONTEXT_ALLOWED_EXTENSIONS,
        ],
      };

      const defaults = createDefaultClientConfig();

      expect(defaults).toEqual(expected);
      expect(Object.keys(defaults)).toEqual(Object.keys(expected));
    });
  });

  describe('applyClientConfigValue', () => {
    it.each(['constructor', '__proto__', 'toString', 'unknown.key'])(
      'leaves the accumulator unchanged for the unmapped key %s',
      (key) => {
        const config = createDefaultClientConfig();

        expect(() =>
          applyClientConfigValue(config, key, makeInput({ resolved: 'x' })),
        ).not.toThrow();
        expect(config).toEqual(createDefaultClientConfig());
      },
    );

    it.each([
      ['none', null],
      ['easter', 'easter'],
      ['new-year', 'new-year'],
      [null, null],
    ])('maps the event %j to %j for every source', (resolved, expected) => {
      const config = createDefaultClientConfig();
      applyClientConfigValue(
        config,
        'ui.activeEventId',
        makeInput({ resolved }),
      );
      expect(config.activeEventId).toBe(expected);
    });

    it('returns a fresh copy for a wrong-shape fallback', () => {
      const first = createDefaultClientConfig();
      const second = createDefaultClientConfig();
      const initial = first.fileManagerTabs;

      applyClientConfigValue(
        first,
        'fileManager.availableTabs',
        makeInput({ resolved: 'x' }),
      );
      applyClientConfigValue(
        second,
        'fileManager.availableTabs',
        makeInput({ resolved: 'x' }),
      );

      expect(first.fileManagerTabs).toEqual([
        'all',
        'my_files',
        'shared',
        'organization',
      ]);
      expect(first.fileManagerTabs).not.toBe(initial);
      expect(first.fileManagerTabs).not.toBe(second.fileManagerTabs);
    });

    it('normalizes a provider tab list into the fixed order, as a fresh array', () => {
      const tabs = ['organization', 'my_files'];
      const config = createDefaultClientConfig();

      applyClientConfigValue(
        config,
        'fileManager.availableTabs',
        makeInput({ resolved: tabs }),
      );

      expect(config.fileManagerTabs).toEqual(['my_files', 'organization']);
      expect(config.fileManagerTabs).not.toBe(tabs);
    });

    it('substitutes the given appVersion into the footer', () => {
      const config = createDefaultClientConfig();

      applyClientConfigValue(
        config,
        'footer.html',
        makeInput({ resolved: 'Build %%VERSION%%', appVersion: '9.9.9' }),
      );

      expect(config.footerHtmlMessage).toBe('Build 9.9.9');
    });

    it('forwards the warn callback to the enabled-UI-features normalizer', () => {
      const warn = vi.fn();
      const config = createDefaultClientConfig();

      applyClientConfigValue(
        config,
        'uiFeatures.enabledUiFeatures',
        makeInput({ resolved: ['not-a-real-feature'], warn }),
      );

      expect(config.enabledUiFeatures).toBeNull();
      expect(warn).toHaveBeenCalledWith(
        'Ignoring unrecognized ENABLED_UI_FEATURES entry: "not-a-real-feature"',
      );
    });

    it('maps a resolved usage warning threshold verbatim', () => {
      const config = createDefaultClientConfig();

      applyClientConfigValue(
        config,
        'usageLimits.warningThresholdPercent',
        makeInput({ resolved: 90 }),
      );

      expect(config.usageLimitsWarningThresholdPercent).toBe(90);
    });

    it.each(['90', null, undefined])(
      'falls back to a 75% usage warning threshold for a resolved %j',
      (resolved) => {
        const config = createDefaultClientConfig();

        applyClientConfigValue(
          config,
          'usageLimits.warningThresholdPercent',
          makeInput({ resolved }),
        );

        expect(config.usageLimitsWarningThresholdPercent).toBe(75);
      },
    );

    it('defaults spendingLimitsMode to off', () => {
      expect(createDefaultClientConfig().spendingLimitsMode).toBe('off');
    });

    it.each(['off', 'shadow', 'enforce'])(
      'maps a resolved spending limits mode %s verbatim',
      (resolved) => {
        const config = createDefaultClientConfig();
        const input = makeInput({ resolved });

        applyClientConfigValue(config, 'usageLimits.spendingLimitsMode', input);

        expect(config.spendingLimitsMode).toBe(resolved);
        expect(input.warn).not.toHaveBeenCalled();
      },
    );

    it.each(['ENFORCE', 'on', 1])(
      'falls back to off with a warning for a resolved spending limits mode %j',
      (resolved) => {
        const config = createDefaultClientConfig();
        const input = makeInput({ resolved });

        applyClientConfigValue(config, 'usageLimits.spendingLimitsMode', input);

        expect(config.spendingLimitsMode).toBe('off');
        expect(input.warn).toHaveBeenCalledOnce();
      },
    );

    it('falls back to off without a warning when no spending limits mode resolved', () => {
      const config = createDefaultClientConfig();
      const input = makeInput({ resolved: undefined });

      applyClientConfigValue(config, 'usageLimits.spendingLimitsMode', input);

      expect(config.spendingLimitsMode).toBe('off');
      expect(input.warn).not.toHaveBeenCalled();
    });

    it('defaults celebrationsEnabledByDefault to true', () => {
      expect(createDefaultClientConfig().celebrationsEnabledByDefault).toBe(
        true,
      );
    });

    it('turns celebrationsEnabledByDefault off only for a resolved false', () => {
      const config = createDefaultClientConfig();

      applyClientConfigValue(
        config,
        'ui.celebrationsEnabledByDefault',
        makeInput({ resolved: false }),
      );

      expect(config.celebrationsEnabledByDefault).toBe(false);
    });

    it.each([true, undefined, null, 'false'])(
      'keeps celebrationsEnabledByDefault on for a resolved %j',
      (resolved) => {
        const config = createDefaultClientConfig();

        applyClientConfigValue(
          config,
          'ui.celebrationsEnabledByDefault',
          makeInput({ resolved }),
        );

        expect(config.celebrationsEnabledByDefault).toBe(true);
      },
    );

    it('forwards the warn callback to the announcements normalizer', () => {
      const warn = vi.fn();
      const config = createDefaultClientConfig();

      applyClientConfigValue(
        config,
        'announcement.items',
        makeInput({ resolved: 'not-an-array', warn }),
      );

      expect(config.announcements).toEqual([]);
      expect(warn).toHaveBeenCalledOnce();
    });
  });

  describe('account menu lists', () => {
    const APPLICATION = {
      label: 'Application A',
      href: 'https://app-a.example.com/',
      icon: 'apps',
      opensInNewTab: true,
    };
    const RESOURCE = {
      label: 'Documentation',
      href: 'https://docs.example.com/',
    };

    /*
     * Applies the environment value first, then the two managed lists, in the
     * order AppConfigService walks the registry.
     */
    const build = (
      customVariables: unknown,
      lists: { applications?: unknown; resources?: unknown },
      warn = vi.fn(),
    ) => {
      const config = createDefaultClientConfig();
      applyClientConfigValue(
        config,
        'customVariables',
        makeInput({ resolved: customVariables }),
      );
      applyClientConfigValue(
        config,
        'accountMenu.applications',
        makeInput({ resolved: lists.applications ?? [], warn }),
      );
      applyClientConfigValue(
        config,
        'accountMenu.resources',
        makeInput({ resolved: lists.resources ?? [], warn }),
      );
      return config.customVariables;
    };

    it('runs the two entries after the customVariables entry', () => {
      const keys = [...CLIENT_CONFIG_MAPPINGS.keys()];
      const variables = keys.indexOf('customVariables');
      expect(variables).toBeGreaterThanOrEqual(0);
      expect(keys.indexOf('accountMenu.applications')).toBeGreaterThan(
        variables,
      );
      expect(keys.indexOf('accountMenu.resources')).toBeGreaterThan(variables);
    });

    it('creates the launchpad object when no environment value exists', () => {
      expect(
        build({}, { applications: [APPLICATION], resources: [RESOURCE] }),
      ).toEqual({
        launchpad: {
          version: 1,
          accountMenu: {
            applications: [APPLICATION],
            resources: [RESOURCE],
          },
        },
      });
    });

    it('keeps an environment list and fills the other from the managed value', () => {
      const environment = [
        { label: 'From env', href: 'https://env.example.com/' },
      ];
      expect(
        build(
          {
            launchpad: {
              version: 1,
              accountMenu: { applications: environment },
            },
          },
          { applications: [APPLICATION], resources: [RESOURCE] },
        ),
      ).toEqual({
        launchpad: {
          version: 1,
          accountMenu: { applications: environment, resources: [RESOURCE] },
        },
      });
    });

    it('keeps every other custom variable and launchpad member', () => {
      expect(
        build(
          {
            supportUrl: 'https://example.com/help',
            launchpad: { version: 1, extra: true },
          },
          { applications: [APPLICATION] },
        ),
      ).toEqual({
        supportUrl: 'https://example.com/help',
        launchpad: {
          version: 1,
          extra: true,
          accountMenu: { applications: [APPLICATION] },
        },
      });
    });

    it('warns, naming the key and not the content, when an environment list wins', () => {
      const warn = vi.fn();
      const environment = [
        { label: 'Secret label', href: 'https://x.example.com/' },
      ];
      build(
        {
          launchpad: { version: 1, accountMenu: { applications: environment } },
        },
        { applications: [APPLICATION] },
        warn,
      );
      expect(warn).toHaveBeenCalledTimes(1);
      const [message] = warn.mock.calls[0];
      expect(message).toContain('accountMenu.applications');
      expect(message).not.toContain('Secret label');
    });

    it('leaves a launchpad value of another version alone and warns once per list without the content', () => {
      const warn = vi.fn();
      const environment = { launchpad: { version: 2, accountMenu: {} } };
      expect(
        build(
          environment,
          { applications: [APPLICATION], resources: [RESOURCE] },
          warn,
        ),
      ).toEqual(environment);
      expect(warn).toHaveBeenCalledTimes(2);
      for (const [message] of warn.mock.calls) {
        expect(message).not.toContain('example.com');
      }
    });

    it('leaves a launchpad value that is not an object alone', () => {
      expect(
        build({ launchpad: 'x' }, { applications: [APPLICATION] }),
      ).toEqual({ launchpad: 'x' });
    });

    it.each([[[]], [undefined], ['not-an-array'], [null]])(
      'changes nothing for the managed value %j',
      (resolved) => {
        expect(build({ supportUrl: 'x' }, { applications: resolved })).toEqual({
          supportUrl: 'x',
        });
      },
    );

    it('does not mutate the environment value or share the managed array', () => {
      const environment = { supportUrl: 'x' };
      const managed = [APPLICATION];
      const result = build(environment, { applications: managed });
      expect(environment).toEqual({ supportUrl: 'x' });
      const launchpad = result['launchpad'] as {
        accountMenu: { applications: unknown[] };
      };
      expect(launchpad.accountMenu.applications).not.toBe(managed);
      managed.push({ ...APPLICATION, label: 'Other' });
      expect(launchpad.accountMenu.applications).toHaveLength(1);
    });

    it('leaves the default response without launchpad', () => {
      expect(createDefaultClientConfig().customVariables).toEqual({});
    });
  });
});
