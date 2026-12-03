/** What the agent reads first when the set-up of its task folder did not go through. */
export function buildTaskFolderSetupNotice(failures: readonly string[]): string {
  return `[TASK_FOLDER]\nThe set-up of your task folder reported:\n${failures.map(failure => `- ${failure}`).join('\n')}\nDo what the project needs yourself before you start.\n[/TASK_FOLDER]`;
}
