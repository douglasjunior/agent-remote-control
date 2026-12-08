import { AppUpdateDelivery, AppUpdateEvent, IAppUpdatePort } from '../app-update.port.js';


/** An update port the test drives: it records the calls and emits the events the test asks for. */
export class FakeAppUpdate implements IAppUpdatePort {
  calls: string[] = [];
  checkError?: Error;
  downloadError?: Error;
  installError?: Error;
  private listeners: ((event: AppUpdateEvent) => void)[] = [];

  constructor(readonly delivery: AppUpdateDelivery = 'download') {}

  onEvent(listener: (event: AppUpdateEvent) => void): void {
    this.listeners.push(listener);
  }

  emit(event: AppUpdateEvent): void {
    this.listeners.forEach(listener => listener(event));
  }

  async check(): Promise<void> {
    this.calls.push('check');
    if (this.checkError) {
      throw this.checkError;
    }
  }

  async download(): Promise<void> {
    this.calls.push('download');
    if (this.downloadError) {
      throw this.downloadError;
    }
  }

  async install(): Promise<void> {
    this.calls.push('install');
    if (this.installError) {
      throw this.installError;
    }
  }
}
