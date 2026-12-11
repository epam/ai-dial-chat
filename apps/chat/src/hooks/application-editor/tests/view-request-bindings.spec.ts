import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  createConversation,
  deleteConversation,
  renameConversation,
  saveConversation,
} from '../../../server-api/conversations.api';
import { getDeploymentDetails } from '../../../server-api/deployments';
import { listExternalServices } from '../../../server-api/external-services';
import { getToolset, logoutToolset } from '../../../server-api/toolsets';
import { useConversationRouteRequests } from '../../conversation/useConversationRouteRequests';
import { useAppEditorIframeRequests } from '../useAppEditorIframeRequests';
import { useAppPreviewConversationRequests } from '../useAppPreviewConversationRequests';

vi.mock('../../../server-api/conversations.api', () => ({
  createConversation: vi.fn(),
  deleteConversation: vi.fn(),
  renameConversation: vi.fn(),
  saveConversation: vi.fn(),
}));
vi.mock('../../../server-api/deployments', () => ({
  getDeploymentDetails: vi.fn(),
}));
vi.mock('../../../server-api/external-services', () => ({
  listExternalServices: vi.fn(),
}));
vi.mock('../../../server-api/toolsets', () => ({
  getToolset: vi.fn(),
  logoutToolset: vi.fn(),
}));

const expectStable = <T>(useRequests: () => T, expected: T) => {
  const { result, rerender } = renderHook(useRequests);
  const first = result.current;
  rerender();

  expect(result.current).toBe(first);
  expect(first).toEqual(expected);
};

describe('view request bindings', () => {
  it('gives the app preview chat its conversation requests', () => {
    expectStable(useAppPreviewConversationRequests, {
      createConversation,
      saveConversation,
      deleteConversation,
    });
  });

  it('gives the new-conversation route its conversation requests', () => {
    expectStable(useConversationRouteRequests, {
      createConversation,
      renameConversation,
      saveConversation,
    });
  });

  it('gives the app editor iframe host its toolset and service requests', () => {
    expectStable(useAppEditorIframeRequests, {
      getDeploymentDetails,
      getToolset,
      logoutToolset,
      listExternalServices,
    });
  });
});
