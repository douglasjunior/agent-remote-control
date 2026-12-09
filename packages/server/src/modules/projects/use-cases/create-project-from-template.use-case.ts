import type { ProjectTemplateId } from '@agent-remote-control/protocol/project';
import { failureOf, type Refused } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { IGitAvailabilityPort } from '../../requirements/ports/git-availability.port.js';
import { IWorkspacePort } from '../../workspace/ports/workspace.port.js';
import { PROJECT_TEMPLATES } from '../constants/project-templates.constant.js';
import { IProjectRepositoryPort } from '../ports/project-repository.port.js';
import { IProjectSettingsPort } from '../ports/project-settings.port.js';
import { IProjectSetupPort } from '../ports/project-setup.port.js';
import { IProjectTemplatesPort } from '../ports/project-templates.port.js';
import { IProjectsChangeNotifierPort } from '../ports/projects-change-notifier.port.js';
import { projectSlug } from '../utils/project-slug.util.js';


export type CreateProjectResult =
  /** `setupError` is the end of the output of a setup command that failed; the project exists and the command is kept to run again. */
  | { readonly ok: true; readonly project: string; readonly setupError?: string }
  | Refused;

/**
 * Makes a project folder in the workspace from a template: a copy of the template, a git repository with its first
 * commit, the commands that run it saved for the project, and the setup command run once.
 */
@Injectable()
export class CreateProjectFromTemplateUseCase {
  private readonly logger = new Logger(CreateProjectFromTemplateUseCase.name);

  constructor(
    @Inject(IWorkspacePort) private readonly workspace: IWorkspacePort,
    @Inject(IProjectTemplatesPort) private readonly templates: IProjectTemplatesPort,
    @Inject(IProjectRepositoryPort) private readonly repository: IProjectRepositoryPort,
    @Inject(IProjectSettingsPort) private readonly settings: IProjectSettingsPort,
    @Inject(IProjectSetupPort) private readonly setup: IProjectSetupPort,
    @Inject(IProjectsChangeNotifierPort) private readonly notifier: IProjectsChangeNotifierPort,
    @Inject(IGitAvailabilityPort) private readonly git: IGitAvailabilityPort,
  ) {}

  async execute(input: { readonly template: ProjectTemplateId; readonly name: string; readonly runSetup?: boolean }): Promise<CreateProjectResult> {
    const project = projectSlug(input.name);
    if (project === null) {
      return { ok: false, ...failureOf('project.nameInvalid') };
    }
    if ((await this.workspace.listProjectFolders()).includes(project)) {
      return { ok: false, ...failureOf('project.exists', { project }) };
    }
    if (!await this.git.isAvailable()) {
      return { ok: false, ...failureOf('project.gitMissing') };
    }
    const template = PROJECT_TEMPLATES[input.template];
    const directory = this.workspace.resolveRepositoryPath(project);

    try {
      await this.templates.copy(template, directory);
    } catch (error) {
      return { ok: false, ...failureOf('project.createFailed', { detail: errorMessage(error) }) };
    }
    try {
      await this.repository.initialize(directory);
      await this.settings.save(project, {
        setupCommand: template.setupCommand,
        devCommand: template.devCommand,
        buildCommand: template.buildCommand,
        outputDir: template.outputDir,
        workingDir: null,
      });
    } catch (error) {
      await this.templates.discard(directory);
      return { ok: false, ...failureOf('project.createFailed', { detail: errorMessage(error) }) };
    }
    this.logger.log(`[Project Created] ${project} from ${template.id}`);
    this.notifier.notify();

    if (input.runSetup === false) {
      return { ok: true, project };
    }
    const installed = await this.setup.run(directory, template.setupCommand);
    return installed.ok ? { ok: true, project } : { ok: true, project, setupError: installed.output };
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
