import {
  useSkillDetailsPanelData as useSkillDetailsPanelDataState,
  type UseSkillDetailsPanelDataOptions,
  type UseSkillDetailsPanelDataResult,
} from '@epam/ai-dial-chat-hooks/catalog';
import {
  downloadSkillFile,
  getSkillMetadata,
  listSkillFiles,
} from '../../server-api/skills.api';

/* Module scope keeps the identity stable across renders. */
const SKILL_DETAILS_API: UseSkillDetailsPanelDataOptions['api'] = {
  downloadSkillFile,
  listSkillFiles,
  getSkillMetadata,
};

/** Options of the app's `useSkillDetailsPanelData`: the lib's, without the requests. */
export type SkillDetailsPanelDataOptions = Omit<
  UseSkillDetailsPanelDataOptions,
  'api'
>;

/**
 * App-edge wrapper around the lib's `useSkillDetailsPanelData`: supplies the
 * app's skill metadata, file listing and file download requests, so the skill
 * details panel never imports `server-api`.
 */
export const useSkillDetailsPanelData = (
  options: SkillDetailsPanelDataOptions,
): UseSkillDetailsPanelDataResult =>
  useSkillDetailsPanelDataState({ ...options, api: SKILL_DETAILS_API });
