/** What creating a project and managing skills tell the person when they cannot go ahead. */
export const PROJECT_MESSAGES = {
  'project.nameInvalid': 'Use letters or numbers in the project name',
  'project.exists': 'A project named "{{project}}" already exists',
  'project.createFailed': 'The project could not be created: {{detail}}',
  'project.gitMissing': 'The project could not be created: Git is not installed on the computer that runs ARC. Settings › General says how to install it.',
  'skill.notCustom': 'No custom skill is named "{{name}}".',
} as const;
