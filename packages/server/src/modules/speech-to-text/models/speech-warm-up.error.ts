import { SpeechSetupError } from './speech-setup.error.js';


/** The warm-up transcription that ends the setup failed, so the files are there but speech recognition does not run. */
export class SpeechWarmUpError extends SpeechSetupError {
  constructor(...args: ConstructorParameters<typeof SpeechSetupError>) {
    super(...args);
    this.name = 'SpeechWarmUpError';
  }
}
