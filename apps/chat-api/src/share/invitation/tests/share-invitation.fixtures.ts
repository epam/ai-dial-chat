import type { ConfigService } from '@nestjs/config';
import { vi } from 'vitest';
import type { EnvironmentVariables } from '../../../config/environment.config';
import type { DeploymentsService } from '../../../deployments/deployments.service';
import type { DialClientService } from '../../../dial/dial-client.service';
import type { SkillsLookupService } from '../../../skills/lookup/skills-lookup.service';
import type { ToolsetsService } from '../../../toolsets/toolsets.service';
import { ShareInvitationService } from '../share-invitation.service';

/** A service under test together with the collaborator stubs it was built from. */
export interface ShareInvitationHarness {
  service: ShareInvitationService;
  dialClient: DialClientService;
  deploymentsService: DeploymentsService;
  toolsetsService: ToolsetsService;
  skillsLookupService: SkillsLookupService;
}

export const okResponse = (data: unknown): never =>
  ({ data, response: {} as Response }) as never;

export const errResponse = (status: number): never =>
  ({ error: {}, response: { status } as Response }) as never;

export const DAY_MS = 86_400_000;

export const makeService = (
  callbackBaseUrl = 'https://example.com/callback',
): ShareInvitationHarness => {
  const dialClient = {
    client: {
      shareResource: vi.fn(),
      getConversation: vi.fn().mockResolvedValue(okResponse({ messages: [] })),
      getCustomApplication: vi
        .fn()
        .mockResolvedValue(okResponse({ application_properties: {} })),
      getInvitation: vi.fn(async () => {
        const createdAt = Date.now();
        return okResponse({ createdAt, expireAt: createdAt + 3 * DAY_MS });
      }),
    },
    baseUrl: 'http://dial-core',
    dialApiVersion: '2024-10-21',
  } as unknown as DialClientService;

  const configService = {
    get: vi.fn((key: string) =>
      key === 'AUTH_CALLBACK_BASE_URL' ? callbackBaseUrl : undefined,
    ),
  } as unknown as ConfigService<EnvironmentVariables, true>;

  const deploymentsService = {
    invalidateListCache: vi.fn().mockResolvedValue(undefined),
    resolveDeploymentItem: vi.fn().mockResolvedValue(null),
  } as unknown as DeploymentsService;

  const toolsetsService = {
    invalidateListCache: vi.fn().mockResolvedValue(undefined),
    resolveToolsetItem: vi.fn().mockResolvedValue(null),
  } as unknown as ToolsetsService;

  const skillsLookupService = {
    resolveSkillItem: vi.fn().mockResolvedValue(null),
  } as unknown as SkillsLookupService;

  const service = new ShareInvitationService(
    dialClient,
    configService,
    deploymentsService,
    toolsetsService,
    skillsLookupService,
  );
  return {
    service,
    dialClient,
    deploymentsService,
    toolsetsService,
    skillsLookupService,
  };
};
