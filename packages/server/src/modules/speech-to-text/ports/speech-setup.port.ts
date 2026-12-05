import type { SpeechSetupState } from '@agent-remote-control/protocol/speech';


/** Whether speech recognition can run on this machine, and the setup that downloads what it lacks. */
export interface ISpeechSetupPort {
  /** `ready` only when transcription can run: the executables, the model and, on Apple Silicon, its encoder are there. */
  state(): SpeechSetupState;
  /**
   * Downloads what is missing, with `cuda` the NVIDIA GPU backend too, and ends with a warm-up transcription; callers
   * while a setup runs share it. Never rejects: a failure becomes the `failed` state.
   */
  install(options?: { readonly cuda?: boolean }): Promise<void>;
  /** Stops the running setup; what it downloaded so far is kept to resume. */
  cancel(): void;
  /** Deletes what the setup downloaded, after stopping a running one. Never rejects. */
  remove(): Promise<void>;
  /** Called whenever the state may have changed; returns the function that stops listening. */
  onChange(listener: () => void): () => void;
}

export const ISpeechSetupPort = Symbol('ISpeechSetupPort');
