import { createSkillFolderLister } from '@epam/ai-dial-chat-hooks/catalog';
import {
  type SkillEditorLoadClient,
  type SkillEditorSubmitClient,
} from '@epam/ai-dial-chat-hooks/skill-editor';
import { useMemo } from 'react';
import { skillsApi } from '../../server-api/api-client';
import { publishApiClient } from '../../server-api/publish.api';
import {
  createSkill,
  downloadSkill,
  downloadSkillFile,
  listSkillFiles,
  moveSkill,
  updateSkill,
} from '../../server-api/skills.api';

const skillEditorLoadClient: SkillEditorLoadClient = {
  downloadSkill,
  downloadSkillFile,
  listSkillFiles,
};

/*
 * Used while creation is not allowed: the reusable submit workflow (its
 * retry included) then has no way to create, without knowing why.
 */
const blockedCreateSkill: SkillEditorSubmitClient['createSkill'] = () =>
  Promise.reject(new Error('Skill creation is not allowed'));

/** Inputs of `useSkillEditorClients`. */
export interface SkillEditorClientsOptions {
  /** Whether the user may create skills; otherwise `createSkill` rejects. */
  isCreationAllowed: boolean;
  /** The user's Personal bucket; the Save panel's folder lister needs it. */
  personalBucket: string | undefined;
}

/** The skill editor's clients, bound to this app's requests. */
export interface SkillEditorClients {
  /** Reads the skill archive and its files. Stable. */
  loadClient: SkillEditorLoadClient;
  /** Creates, updates and moves the skill. */
  submitClient: SkillEditorSubmitClient;
  /** The catalog publish client. Stable. */
  publishClient: typeof publishApiClient;
  /** Lists the user's Personal skill folders; `undefined` without a bucket. */
  listSkillFolders: ReturnType<typeof createSkillFolderLister> | undefined;
}

/**
 * The skill editor page's load, submit and publish clients and its folder
 * lister, bound to the app's skill and publish requests, so the page never
 * imports `server-api`.
 */
export const useSkillEditorClients = ({
  isCreationAllowed,
  personalBucket,
}: SkillEditorClientsOptions): SkillEditorClients => {
  const submitClient = useMemo<SkillEditorSubmitClient>(
    () => ({
      createSkill: isCreationAllowed ? createSkill : blockedCreateSkill,
      updateSkill,
      moveSkill,
    }),
    [isCreationAllowed],
  );
  const listSkillFolders = useMemo(
    () =>
      personalBucket
        ? createSkillFolderLister(skillsApi, personalBucket)
        : undefined,
    [personalBucket],
  );

  return {
    loadClient: skillEditorLoadClient,
    submitClient,
    publishClient: publishApiClient,
    listSkillFolders,
  };
};
