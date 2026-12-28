import { userConfigApi } from './api-client';

export const getUserConfig = () => userConfigApi.getUserConfig();

export const pinConversation = (conversationId: string, isPinned: boolean) =>
  userConfigApi.updatePin({
    updatePinsDto: { path: conversationId, isPinned },
  });

/** Pins or unpins a project; the BFF stores `projects/` ids under `projects.pinnedIds`. */
export const pinProject = (projectId: string, isPinned: boolean) =>
  userConfigApi.updatePin({
    updatePinsDto: { path: projectId, isPinned },
  });

export const updateInstalledToolset = (id: string, isInstalled: boolean) =>
  userConfigApi.updateInstalledToolset({
    updateInstalledDto: { id, isInstalled },
  });

export const updateInstalledDeployment = (id: string, isInstalled: boolean) =>
  userConfigApi.updateInstalledDeployment({
    updateInstalledDto: { id, isInstalled },
  });

export const updateInstalledPrompt = (id: string, isInstalled: boolean) =>
  userConfigApi.updateInstalledPrompt({
    updateInstalledPromptDto: { id, isInstalled },
  });

export const updateInstalledSkill = (id: string, isInstalled: boolean) =>
  userConfigApi.updateInstalledSkill({
    updateInstalledSkillDto: { id, isInstalled },
  });

export const updateSelectedDeployment = (id: string | null): Promise<void> =>
  userConfigApi.updateSelectedDeployment({
    updateSelectedDeploymentDto: { id },
  });

/**
 * Sets or clears the Chats budget (`chat.budget`) and/or the Scheduled tasks default
 * (`scheduler.budget`) of the user config; an omitted field is left unchanged.
 * @param budgets - a budget id sets the value, `null` clears it
 */
export const updateUserConfigBudgets = (budgets: {
  chat?: string | null;
  scheduler?: string | null;
}) => userConfigApi.updateUserConfigBudgets({ updateBudgetsDto: budgets });
