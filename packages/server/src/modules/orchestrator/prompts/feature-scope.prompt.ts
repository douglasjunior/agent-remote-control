/** Where the agent of a feature works: in its project folder for a single project, or from the workspaces root for several. */
export function buildFeatureScopePrompt(projectNames: readonly string[]): string {
  if (projectNames.length === 1) {
    return `You work in project ${projectNames[0]}; your working folder is its clone.`;
  }
  return `You work from the workspace root and may read all of it; you may change files only in these project folders: ${projectNames.join(', ')}.`;
}
