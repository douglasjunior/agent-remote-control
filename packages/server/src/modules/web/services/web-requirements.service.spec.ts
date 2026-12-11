import { Logger } from '@nestjs/common';

import { StubProcessRunner } from '../../child-processes/testing/stub-process-runner.port.js';
import { StubUserShell } from '../../child-processes/testing/stub-user-shell.js';
import { StubGitAvailability } from '../../requirements/testing/stub-git-availability.js';
import { StubRequirementCatalog } from '../../requirements/testing/stub-requirement-catalog.js';
import { CheckRequirementsUseCase } from '../../requirements/use-cases/check-requirements.use-case.js';
import { InstallRequirementUseCase } from '../../requirements/use-cases/install-requirement.use-case.js';
import { StubFileSystem } from '../../storage/testing/stub-file-system.port.js';
import { FakeClientConnection } from '../testing/fake-client-connection.js';

import { WebRequirementsService } from './web-requirements.service.js';


describe('WebRequirementsService', () => {
  let fileSystem: StubFileSystem;
  let runner: StubProcessRunner;
  let git: StubGitAvailability;
  let connection: FakeClientConnection;
  let service: WebRequirementsService;

  beforeEach(() => {
    rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    fileSystem = new StubFileSystem();
    runner = new StubProcessRunner();
    git = new StubGitAvailability(false);
    connection = new FakeClientConnection('requester');
    const catalog = new StubRequirementCatalog('darwin');
    service = new WebRequirementsService(
      new CheckRequirementsUseCase(fileSystem, new StubUserShell(), new StubProcessRunner(), git, catalog),
      new InstallRequirementUseCase(runner, catalog),
    );
  });

  it('should answer the requester with the report, which turns ok once git is found', async () => {
    await service.get(connection);
    git.available = true;
    await service.get(connection, true);

    expect(connection.sent).toEqual([
      expect.objectContaining({ type: 'requirements', git: { ok: false, hint: expect.any(String), code: 'requirement.gitWithXcode' }, installable: ['xcode-clt'] }),
      expect.objectContaining({ type: 'requirements', git: { ok: true }, installable: [] }),
    ]);
  });

  it('should tell the requester that the installer started, or why it did not', async () => {
    await service.install(connection, 'xcode-clt');
    runner.runResult = async () => ({ exitCode: 1, output: 'no luck' });
    await service.install(connection, 'xcode-clt');

    expect(connection.sent).toEqual([
      { type: 'requirements.install', name: 'xcode-clt', state: 'started' },
      { type: 'requirements.install', name: 'xcode-clt', state: 'failed', error: 'no luck' },
    ]);
  });

  it.each([{ viaRemote: true }, { fromNetwork: true }])('should offer and start no installer for a page on another device (%o)', async (traits) => {
    const remote = Object.assign(new FakeClientConnection('phone'), traits);

    await service.get(remote);
    await service.install(remote, 'xcode-clt');

    expect(remote.sent).toEqual([
      expect.objectContaining({ type: 'requirements', git: { ok: false, hint: expect.any(String), code: 'requirement.gitWithXcode' }, installable: [] }),
      { type: 'requirements.install', name: 'xcode-clt', state: 'failed', error: expect.any(String), code: 'requirement.notOnThisMachine' },
    ]);
    expect(runner.runs).toEqual([]);
  });
});
