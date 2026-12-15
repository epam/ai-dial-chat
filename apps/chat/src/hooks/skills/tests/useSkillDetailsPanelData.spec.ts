import * as chatHooks from '@epam/ai-dial-chat-hooks/catalog';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  downloadSkillFile,
  getSkillMetadata,
  listSkillFiles,
} from '../../../server-api/skills.api';
import { useSkillDetailsPanelData } from '../useSkillDetailsPanelData';

vi.mock('@epam/ai-dial-chat-hooks/catalog', () => ({
  useSkillDetailsPanelData: vi.fn(),
}));
vi.mock('../../../server-api/skills.api', () => ({
  downloadSkillFile: vi.fn(),
  getSkillMetadata: vi.fn(),
  listSkillFiles: vi.fn(),
}));

describe('useSkillDetailsPanelData', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('passes one stable skill details API built from the skill requests', () => {
    const options = { skillId: 'skill-1' } as unknown as Parameters<
      typeof useSkillDetailsPanelData
    >[0];

    const { rerender } = renderHook(() => useSkillDetailsPanelData(options));
    rerender();

    const calls = vi.mocked(chatHooks.useSkillDetailsPanelData).mock.calls;
    expect(calls[0][0]).toEqual({
      ...options,
      api: { downloadSkillFile, listSkillFiles, getSkillMetadata },
    });
    expect(calls[1][0].api).toBe(calls[0][0].api);
  });
});
