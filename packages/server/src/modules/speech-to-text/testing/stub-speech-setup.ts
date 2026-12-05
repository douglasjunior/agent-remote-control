import type { SpeechSetupState } from '@agent-remote-control/protocol/speech';

import type { ISpeechSetupPort } from '../ports/speech-setup.port.js';


export class StubSpeechSetup implements ISpeechSetupPort {
  current: SpeechSetupState = { state: 'ready' };
  readonly calls: string[] = [];
  private readonly listeners = new Set<() => void>();

  state(): SpeechSetupState {
    return this.current;
  }

  readonly installs: ({ readonly cuda?: boolean } | undefined)[] = [];

  async install(options?: { readonly cuda?: boolean }): Promise<void> {
    this.calls.push('install');
    this.installs.push(options);
  }

  cancel(): void {
    this.calls.push('cancel');
  }

  async remove(): Promise<void> {
    this.calls.push('remove');
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Moves to `state` and tells the listeners. */
  change(state: SpeechSetupState): void {
    this.current = state;
    this.listeners.forEach(listener => listener());
  }
}
