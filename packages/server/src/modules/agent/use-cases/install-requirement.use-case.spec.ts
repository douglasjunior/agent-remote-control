import { Logger } from '@nestjs/common';

import { StubProcessRunner } from '../testing/stub-process-runner.port.js';

import { InstallRequirementUseCase } from './install-requirement.use-case.js';


describe('InstallRequirementUseCase', () => {
  let runner: StubProcessRunner;
  let useCase: InstallRequirementUseCase;

  beforeEach(() => {
    rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    runner = new StubProcessRunner();
    useCase = new InstallRequirementUseCase(runner);
    useCase.platform = 'darwin';
  });

  it('should open the macOS installer of the Command Line Tools', async () => {
    expect(await useCase.execute('xcode-clt')).toEqual({ ok: true });
    expect(runner.runs).toEqual([{ command: 'xcode-select', args: ['--install'], signal: undefined }]);
  });

  it('should refuse outside macOS without running anything', async () => {
    useCase.platform = 'linux';

    expect(await useCase.execute('xcode-clt')).toMatchObject({ ok: false, error: 'This install is only available on macOS.' });
    expect(runner.runs).toEqual([]);
  });

  it('should return what the installer said when it stops, or its code when it said nothing', async () => {
    runner.runResult = async () => ({ exitCode: 1, output: 'xcode-select: error: already installed\n' });
    expect(await useCase.execute('xcode-clt')).toMatchObject({ ok: false, error: 'xcode-select: error: already installed' });

    runner.runResult = async () => ({ exitCode: 2, output: '' });
    expect(await useCase.execute('xcode-clt')).toMatchObject({ ok: false, error: 'The installer stopped with code 2.' });
  });

  it('should turn a command that cannot start into a failure', async () => {
    runner.runResult = () => Promise.reject(new Error('spawn xcode-select ENOENT'));
    expect(await useCase.execute('xcode-clt')).toMatchObject({ ok: false, error: 'spawn xcode-select ENOENT' });

    runner.runResult = () => Promise.reject('boom');
    expect(await useCase.execute('xcode-clt')).toMatchObject({ ok: false, error: 'boom' });
  });
});
