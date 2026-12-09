import { StubGitAvailability } from '../../requirements/testing/stub-git-availability.js';
import { StubWorkspacePort } from '../../workspace/testing/stub-workspace.port.js';
import { PROJECT_TEMPLATES } from '../constants/project-templates.constant.js';
import { StubProjectRepositoryPort, StubProjectSettingsPort, StubProjectSetupPort, StubProjectTemplatesPort, StubProjectsChangeNotifierPort } from '../testing/stub-project-ports.js';

import { CreateProjectFromTemplateUseCase } from './create-project-from-template.use-case.js';


describe('CreateProjectFromTemplateUseCase', () => {
  let workspace: StubWorkspacePort;
  let templates: StubProjectTemplatesPort;
  let repository: StubProjectRepositoryPort;
  let settings: StubProjectSettingsPort;
  let setup: StubProjectSetupPort;
  let notifier: StubProjectsChangeNotifierPort;
  let git: StubGitAvailability;
  let useCase: CreateProjectFromTemplateUseCase;

  beforeEach(() => {
    workspace = new StubWorkspacePort(['api']);
    templates = new StubProjectTemplatesPort();
    repository = new StubProjectRepositoryPort();
    settings = new StubProjectSettingsPort();
    setup = new StubProjectSetupPort();
    notifier = new StubProjectsChangeNotifierPort();
    git = new StubGitAvailability();
    useCase = new CreateProjectFromTemplateUseCase(workspace, templates, repository, settings, setup, notifier, git);
  });

  it('should copy the template, start the repository, keep the commands and run the setup', async () => {
    const result = await useCase.execute({ template: 'web-app', name: 'My Shop' });

    expect(result).toEqual({ ok: true, project: 'my-shop' });
    expect(templates.copied).toEqual([{ template: 'web-app', directory: '/workspaces/my-shop' }]);
    expect(repository.initialized).toEqual(['/workspaces/my-shop']);
    expect(await settings.get('my-shop')).toEqual({
      setupCommand: PROJECT_TEMPLATES['web-app'].setupCommand,
      devCommand: PROJECT_TEMPLATES['web-app'].devCommand,
      buildCommand: 'pnpm build',
      outputDir: 'dist',
      workingDir: null,
      previewPort: null,
    });
    expect(setup.runs).toEqual([{ directory: '/workspaces/my-shop', command: 'pnpm install' }]);
    expect(notifier.notifications).toBe(1);
  });

  it('should skip running setup when runSetup is false and still notify', async () => {
    const result = await useCase.execute({ template: 'web-app', name: 'My Shop', runSetup: false });

    expect(result).toEqual({ ok: true, project: 'my-shop' });
    expect(setup.runs).toHaveLength(0);
    expect(notifier.notifications).toBe(1);
  });

  it('should refuse a name without letters or numbers', async () => {
    await expect(useCase.execute({ template: 'web-app', name: '?!' })).resolves.toMatchObject({ ok: false, error: 'Use letters or numbers in the project name' });
    expect(templates.copied).toHaveLength(0);
  });

  it('should refuse a project that already exists', async () => {
    await expect(useCase.execute({ template: 'web-app', name: 'API' })).resolves.toMatchObject({ ok: false, error: 'A project named "api" already exists' });
    expect(templates.copied).toHaveLength(0);
  });

  it('should report a copy that fails and leave the folder alone', async () => {
    templates.copyError = new Error('EEXIST');

    await expect(useCase.execute({ template: 'web-app', name: 'shop' })).resolves.toMatchObject({ ok: false, error: 'The project could not be created: EEXIST' });
    expect(templates.discarded).toEqual([]);
  });

  it('should remove the folder when the repository cannot start', async () => {
    repository.error = new Error('git init failed');

    await expect(useCase.execute({ template: 'web-app', name: 'shop' })).resolves.toMatchObject({ ok: false, error: 'The project could not be created: git init failed' });
    expect(templates.discarded).toEqual(['/workspaces/shop']);
    expect(setup.runs).toHaveLength(0);
    expect(notifier.notifications).toBe(0);
  });

  it('should refuse without a git that runs, in words the web app translates, before copying anything', async () => {
    git.available = false;

    await expect(useCase.execute({ template: 'web-app', name: 'shop' })).resolves.toMatchObject({ ok: false, code: 'project.gitMissing' });
    expect(templates.copied).toEqual([]);
    expect(repository.initialized).toEqual([]);
  });

  it('should keep the project and report the output of a setup that fails', async () => {
    setup.result = { ok: false, output: 'pnpm: command not found' };

    await expect(useCase.execute({ template: 'web-app', name: 'shop' })).resolves.toEqual({ ok: true, project: 'shop', setupError: 'pnpm: command not found' });
    expect(templates.discarded).toEqual([]);
  });

  it('should describe a thrown value that is not an error', async () => {
    templates.copyError = 'denied';

    await expect(useCase.execute({ template: 'web-app', name: 'shop' })).resolves.toMatchObject({ ok: false, error: 'The project could not be created: denied' });
  });
});
