/** A setup failure whose message is fit to show the person, in plain words. */
export class SpeechSetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SpeechSetupError';
  }
}
