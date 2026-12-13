/** What creating a project, changing its preview and managing skills tell the person when they cannot go ahead. */
export const PROJECT_MESSAGES = {
  'project.nameInvalid': 'Use letters or numbers in the project name',
  'project.exists': 'A project named "{{project}}" already exists',
  'project.createFailed': 'The project could not be created: {{detail}}',
  'project.gitMissing': 'The project could not be created: Git is not installed on the computer that runs ARC. Settings › General says how to install it.',
  'skill.notCustom': 'No custom skill is named "{{name}}".',
  'projectPreview.commandRequired': 'Write a command',
  'projectPreview.commandTooLong': 'A command has at most {{max}} characters',
  'projectPreview.duplicateStepName': 'Two setup steps have the same name',
  'projectPreview.duplicateServiceName': 'Two services have the same name',
  'projectPreview.webNeedsPort': 'Service "{{service}}" shows a page, so its command must listen on {port}',
  'projectPreview.prepareTakesNoPort': 'Service "{{service}}" prepares before it listens, so its prepare command takes no {port}',
  'projectPreview.buildOnlyForWeb': 'Service "{{service}}" shows no page, so it has no build',
  'projectPreview.buildTakesNoPort': 'Service "{{service}}" builds without a port, so its build command takes no {port} or {port:<name>}',
  'projectPreview.unknownDependency': 'Service "{{service}}" depends on "{{dependency}}", which is not a service',
  'projectPreview.badPortReference': 'Service "{{service}}" names {port:{{reference}}}, which must be a dependency that listens on {port}',
  'projectPreview.cycle': 'Service "{{service}}" depends on itself through its dependencies',
} as const;
