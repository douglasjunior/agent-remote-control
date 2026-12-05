import { SpeechSetupError } from './speech-setup.error.js';


/** The warm-up transcription that ends the setup failed, so the files are there but speech recognition does not run. */
export class SpeechWarmUpError extends SpeechSetupError {
  constructor(message: string) {
    super(message);
    this.name = 'SpeechWarmUpError';
  }
}
