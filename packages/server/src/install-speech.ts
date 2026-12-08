import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { loadEnvironment } from './env-config.js';
import { ISpeechSetupPort } from './modules/speech-to-text/ports/speech-setup.port.js';
import { SpeechToTextModule } from './modules/speech-to-text/speech-to-text.module.js';


/** Downloads what speech recognition lacks without starting the server, as the Docker entrypoint does on start. */
@Module({
  imports: [loadEnvironment(), SpeechToTextModule],
})
class InstallSpeechModule {}

const app = await NestFactory.createApplicationContext(InstallSpeechModule);
const setup = app.get<ISpeechSetupPort>(ISpeechSetupPort);
await setup.install();
const state = setup.state();
await app.close();
if (state.state === 'failed') {
  console.error(`[install-speech] ${state.reason}`);
  process.exitCode = 1;
}
