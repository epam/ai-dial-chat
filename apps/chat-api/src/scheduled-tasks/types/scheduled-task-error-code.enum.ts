export enum ScheduledTaskErrorCode {
  SkillUnsupported = 'scheduledTaskSkillUnsupported',
  InstructionsOrSkillRequired = 'scheduledTaskInstructionsOrSkillRequired',
  DeploymentUnavailable = 'scheduledTaskDeploymentUnavailable',
  AdminConsentRequired = 'scheduledTaskAdminConsentRequired',
  BudgetNotHeld = 'scheduledTaskBudgetNotHeld',
}
