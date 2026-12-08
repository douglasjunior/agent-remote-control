import { AppUpdateDelivery, AppUpdateEvent, IAppUpdateOperations } from '../app-update.port.js';


/** An update port the test drives: it records the calls and emits the events the test asks for. */
export class FakeAppUpdate implements IAppUpdateOperations {
  calls: string[] = [];
  checkError?: Error;
  downloadError?: Error;
  installError?: Error;
  /** The version a check finds: `available` is emitted before `check()` resolves, as electron-updater does. */
  found?: string;
  private listeners: ((event: AppUpdateEvent) => void)[] = [];

  /** `offReason` is read only for the `none` delivery. */
  constructor(readonly delivery: AppUpdateDelivery = 'download', readonly offReason = '') {}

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
    if (this.found) {
      this.emit({ kind: 'available', version: this.found });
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
