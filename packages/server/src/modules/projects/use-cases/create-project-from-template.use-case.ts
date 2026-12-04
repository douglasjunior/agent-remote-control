import type { ProjectTemplateId } from '@agent-remote-control/protocol/project';
import { Inject, Injectable, Logger } from '@nestjs/common';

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
  | { readonly ok: false; readonly error: string };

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
  ) {}

  async execute(input: { readonly template: ProjectTemplateId; readonly name: string; readonly runSetup?: boolean }): Promise<CreateProjectResult> {
    const project = projectSlug(input.name);
    if (project === null) {
      return { ok: false, error: 'Use letters or numbers in the project name' };
    }
    if ((await this.workspace.listProjectFolders()).includes(project)) {
      return { ok: false, error: `A project named "${project}" already exists` };
    }
    const template = PROJECT_TEMPLATES[input.template];
    const directory = this.workspace.resolveRepositoryPath(project);

    try {
      await this.templates.copy(template, directory);
    } catch (error) {
      return { ok: false, error: `The project could not be created: ${errorMessage(error)}` };
    }
    try {
      await this.repository.initialize(directory);
      await this.settings.save(project, {
        setupCommand: template.setupCommand,
        devCommand: template.devCommand,
        buildCommand: template.buildCommand,
        outputDir: template.outputDir,
        workingDir: null,
        recordedBy: 'template',
      });
    } catch (error) {
      await this.templates.discard(directory);
      return { ok: false, error: `The project could not be created: ${errorMessage(error)}` };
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
