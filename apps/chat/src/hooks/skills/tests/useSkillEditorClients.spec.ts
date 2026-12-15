import * as chatHooks from '@epam/ai-dial-chat-hooks/catalog';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { skillsApi } from '../../../server-api/api-client';
import { publishApiClient } from '../../../server-api/publish.api';
import {
  createSkill,
  downloadSkill,
  downloadSkillFile,
  listSkillFiles,
  moveSkill,
  updateSkill,
} from '../../../server-api/skills.api';
import { useSkillEditorClients } from '../useSkillEditorClients';

vi.mock('@epam/ai-dial-chat-hooks/catalog', () => ({
  createSkillFolderLister: vi.fn(() => vi.fn()),
}));
vi.mock('../../../server-api/api-client', () => ({
  skillsApi: { listSkillFolders: vi.fn() },
}));
vi.mock('../../../server-api/publish.api', () => ({
  publishApiClient: { publishCatalogEntity: vi.fn() },
}));
vi.mock('../../../server-api/skills.api', () => ({
  createSkill: vi.fn(),
  downloadSkill: vi.fn(),
  downloadSkillFile: vi.fn(),
  listSkillFiles: vi.fn(),
  moveSkill: vi.fn(),
  updateSkill: vi.fn(),
}));

describe('useSkillEditorClients', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('binds the load, submit and publish clients to the skill requests', () => {
    const { result } = renderHook(() =>
      useSkillEditorClients({ isCreationAllowed: true, personalBucket: 'b' }),
    );

    expect(result.current.loadClient).toEqual({
      downloadSkill,
      downloadSkillFile,
      listSkillFiles,
    });
    expect(result.current.submitClient).toEqual({
      createSkill,
      updateSkill,
      moveSkill,
    });
    expect(result.current.publishClient).toBe(publishApiClient);
    expect(chatHooks.createSkillFolderLister).toHaveBeenCalledWith(
      skillsApi,
      'b',
    );
  });

  it('rejects creation while it is not allowed', async () => {
    const { result } = renderHook(() =>
      useSkillEditorClients({ isCreationAllowed: false, personalBucket: 'b' }),
    );

    await expect(
      result.current.submitClient.createSkill(
        ...([] as unknown as Parameters<
          typeof result.current.submitClient.createSkill
        >),
      ),
    ).rejects.toThrow('Skill creation is not allowed');
    expect(createSkill).not.toHaveBeenCalled();
  });

  it('has no folder lister without a Personal bucket', () => {
    const { result } = renderHook(() =>
      useSkillEditorClients({
        isCreationAllowed: true,
        personalBucket: undefined,
      }),
    );

    expect(result.current.listSkillFolders).toBeUndefined();
    expect(chatHooks.createSkillFolderLister).not.toHaveBeenCalled();
  });

  it('keeps the clients stable across renders with the same inputs', () => {
    const { result, rerender } = renderHook(() =>
      useSkillEditorClients({ isCreationAllowed: true, personalBucket: 'b' }),
    );
    const first = result.current;
    rerender();

    expect(result.current.loadClient).toBe(first.loadClient);
    expect(result.current.submitClient).toBe(first.submitClient);
    expect(result.current.listSkillFolders).toBe(first.listSkillFolders);
  });
});
