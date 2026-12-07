import { beforeEach, describe, expect, it } from '@rstest/core';

import { StubProcessRunner } from '../../child-processes/testing/stub-process-runner.port.js';
import { SpeechSetupError } from '../models/speech-setup.error.js';
import { speechCatalogOf } from '../testing/speech-catalog.fixture.js';

import { SpeechToolsLockService } from './speech-tools-lock.service.js';


describe('SpeechToolsLockService', () => {
  let runner: StubProcessRunner;

  beforeEach(() => {
    runner = new StubProcessRunner();
  });

  it('should not look at the processes outside Windows', async () => {
    await new SpeechToolsLockService(runner, speechCatalogOf()).assertUnlocked();

    expect(runner.runs).toEqual([]);
  });

  it('should pass on Windows while no whisper-cli.exe runs', async () => {
    runner.runResult = async () => ({ exitCode: 0, output: 'INFO: No tasks are running which match the specified criteria.' });

    await new SpeechToolsLockService(runner, speechCatalogOf({ platform: 'win32' })).assertUnlocked();

    expect(runner.runs[0]!.command).toBe('tasklist');
    expect(runner.runs[0]!.args).toEqual(['/FI', 'IMAGENAME eq whisper-cli.exe', '/NH']);
  });

  it('should refuse on Windows while a whisper-cli.exe runs', async () => {
    runner.runResult = async () => ({ exitCode: 0, output: 'Whisper-CLI.exe     1234 Console 1   58,000 K' });

    await expect(new SpeechToolsLockService(runner, speechCatalogOf({ platform: 'win32' })).assertUnlocked())
      .rejects.toBeInstanceOf(SpeechSetupError);
  });
});
