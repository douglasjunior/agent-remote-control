import type { IPreviewBundlePort, PreviewBundleFile } from '../ports/preview-bundle.port.js';
import type { IPreviewChoicePort, PreviewChoices } from '../ports/preview-choice.port.js';
import type { IPreviewFocusNotifierPort, PreviewFocusEvent, PreviewFocusListener } from '../ports/preview-focus-notifier.port.js';
import type { IPreviewNetworkPort } from '../ports/preview-network.port.js';
import type { IPreviewProcess, IPreviewProcessPort, PreviewProcessOptions } from '../ports/preview-process.port.js';
import type { IPreviewReleasePort } from '../ports/preview-release.port.js';
import type { IPreviewReloadNotifierPort, PreviewReloadEvent, PreviewReloadListener } from '../ports/preview-reload-notifier.port.js';


export class StubPreviewProcess implements IPreviewProcess {
  stopped = false;
  private readonly outputListeners: ((text: string) => void)[] = [];
  private readonly exitListeners: ((code: number | null) => void)[] = [];

  constructor(readonly options: PreviewProcessOptions) {}

  onOutput(listener: (text: string) => void): void {
    this.outputListeners.push(listener);
  }

  onExit(listener: (code: number | null) => void): void {
    this.exitListeners.push(listener);
  }

  async stop(): Promise<void> {
    this.stopped = true;
  }

  print(text: string): void {
    this.outputListeners.forEach(listener => listener(text));
  }

  exit(code: number | null): void {
    this.exitListeners.forEach(listener => listener(code));
  }
}

export class StubPreviewProcessPort implements IPreviewProcessPort {
  readonly started: StubPreviewProcess[] = [];

  start(options: PreviewProcessOptions): IPreviewProcess {
    const process = new StubPreviewProcess(options);
    this.started.push(process);
    return process;
  }
}

export class StubPreviewNetworkPort implements IPreviewNetworkPort {
  nextPort = 5200;
  listening = new Set<number>();
  takenPorts = new Set<number>();
  readonly requestedPreferredPorts: (number | undefined)[] = [];
  findError: Error | null = null;
  /** When set, `findFreePort` waits for it, so a spec can act while the port is still being found. */
  holdFind: Promise<void> | null = null;

  async findFreePort(preferredPort?: number): Promise<number> {
    this.requestedPreferredPorts.push(preferredPort);
    await this.holdFind;
    if (this.findError) {
      throw this.findError;
    }
    if (preferredPort !== undefined && preferredPort > 0 && !this.takenPorts.has(preferredPort)) {
      return preferredPort;
    }
    return this.nextPort++;
  }

  async isListening(port: number): Promise<boolean> {
    return this.listening.has(port);
  }
}

export class StubPreviewBundlePort implements IPreviewBundlePort {
  /** The directories that hold an entry page. */
  readonly entries = new Set<string>();
  /** The files by `directory` + URL path, as in `/workspaces/shop/dist/assets/app.js`. */
  readonly files = new Map<string, PreviewBundleFile>();

  async hasEntry(directory: string): Promise<boolean> {
    return this.entries.has(directory);
  }

  async read(directory: string, urlPath: string): Promise<PreviewBundleFile | null> {
    return this.files.get(`${directory}${urlPath}`) ?? null;
  }
}

export class StubPreviewFocusNotifierPort implements IPreviewFocusNotifierPort {
  readonly events: PreviewFocusEvent[] = [];
  private readonly listeners = new Set<PreviewFocusListener>();

  onFocus(listener: PreviewFocusListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify(event: PreviewFocusEvent): void {
    this.events.push(event);
    for (const listener of this.listeners) {
      void listener(event);
    }
  }
}

export class StubPreviewReloadNotifierPort implements IPreviewReloadNotifierPort {
  readonly events: PreviewReloadEvent[] = [];
  private readonly listeners = new Set<PreviewReloadListener>();

  onReload(listener: PreviewReloadListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify(event: PreviewReloadEvent): void {
    this.events.push(event);
    for (const listener of this.listeners) {
      void listener(event);
    }
  }
}

export class StubPreviewReleasePort implements IPreviewReleasePort {
  readonly folders: string[] = [];
  beforeWork?: (folder: string) => Promise<void> | void;

  async duringRelease<T extends { readonly released: boolean }>(folder: string, work: () => Promise<T>): Promise<T> {
    this.folders.push(folder);
    await this.beforeWork?.(folder);
    return work();
  }
}

export class StubPreviewChoicePort implements IPreviewChoicePort {
  readonly stored = new Map<string, string>();
  private readonly listeners = new Set<(conversationId: string) => void>();

  async all(conversationId: string): Promise<PreviewChoices> {
    const prefix = `${conversationId}\u0000`;
    return Object.fromEntries([...this.stored].filter(([key]) => key.startsWith(prefix)).map(([key, service]) => [key.slice(prefix.length), service]));
  }

  async get(conversationId: string, project: string): Promise<string | null> {
    return this.stored.get(`${conversationId}\u0000${project}`) ?? null;
  }

  async save(conversationId: string, project: string, service: string): Promise<void> {
    const key = `${conversationId}\u0000${project}`;
    if (this.stored.get(key) !== service) {
      this.stored.set(key, service);
      this.listeners.forEach(listener => listener(conversationId));
    }
  }

  onChange(listener: (conversationId: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
