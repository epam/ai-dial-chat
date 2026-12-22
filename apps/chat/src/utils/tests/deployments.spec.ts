import type { DeploymentItemDto } from '@epam/ai-dial-chat-api-client';
import { describe, expect, it } from 'vitest';
import { isDeepLinkableDeployment, isProjectDeployment } from '../deployments';

describe('isProjectDeployment', () => {
  it('keeps models available regardless of application schema metadata', () => {
    expect(isProjectDeployment({ type: 'model' })).toBe(true);
    expect(
      isProjectDeployment({
        type: 'model',
        applicationTypeSchemaId: 'schemas/other',
      }),
    ).toBe(true);
  });

  it('accepts Quick Apps identified by schema id or loaded schema name', () => {
    expect(
      isProjectDeployment({
        type: 'application',
        applicationTypeSchemaId: 'schemas/quickapps2',
      }),
    ).toBe(true);
    expect(
      isProjectDeployment(
        { type: 'application', applicationTypeSchemaId: 'schema-1' },
        [{ id: 'schema-1', displayName: 'Quick app 2.0' }],
      ),
    ).toBe(true);
  });

  it.each([
    { type: 'application' },
    { type: 'application', applicationTypeSchemaId: 'custom_app' },
    { type: 'application', applicationTypeSchemaId: 'schemas/other' },
    { type: 'application', applicationTypeSchemaId: 'schemas/dial-loop' },
  ] satisfies Pick<DeploymentItemDto, 'type' | 'applicationTypeSchemaId'>[])(
    'rejects non-Quick Apps: %o',
    (deployment) => {
      expect(isProjectDeployment(deployment)).toBe(false);
    },
  );
});

describe('isDeepLinkableDeployment', () => {
  it('accepts a deployment that declares no interfaces', () => {
    expect(isDeepLinkableDeployment({})).toBe(true);
  });

  it('accepts a deployment offering the chat interface', () => {
    expect(isDeepLinkableDeployment({ interfaces: ['chat', 'mcp'] })).toBe(
      true,
    );
  });

  it('rejects an application that only declares a custom UI', () => {
    expect(isDeepLinkableDeployment({ interfaces: ['custom_ui'] })).toBe(false);
  });

  it('rejects an application that only declares MCP', () => {
    expect(isDeepLinkableDeployment({ interfaces: ['mcp'] })).toBe(false);
  });

  it('rejects a deployment hidden by the operator', () => {
    expect(isDeepLinkableDeployment({ isHidden: true })).toBe(false);
  });
});
