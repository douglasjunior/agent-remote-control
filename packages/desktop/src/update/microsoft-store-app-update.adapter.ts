import { z } from 'zod';

import { AppUpdateEvent, IAppUpdateOperations } from './app-update.port.js';


/** The app in Partner Center (Product identity): the Store ID and the package identity name of `appx` in `electron-builder.yml`. */
const PRODUCT_ID = '9NQPBTZB29N2';
const IDENTITY_NAME = 'DouglasNassif.AgentRemoteControl';

/** The public catalog the Store itself reads; the market and language only choose the texts of the listing. */
const CATALOG_URL = `https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${PRODUCT_ID}&market=US&languages=en-us`;
const STORE_PAGE_URL = `ms-windows-store://pdp/?productid=${PRODUCT_ID}`;
/** A stalled request would hold the workflow in `checking`, which skips every later check. */
const CATALOG_TIMEOUT_MS = 30_000;

const catalogSchema = z.object({
  Products: z.array(z.object({
    DisplaySkuAvailabilities: z.array(z.object({
      Sku: z.object({
        Properties: z.object({
          Packages: z.array(z.object({ PackageFullName: z.string() })).default([]),
        }),
      }),
    })),
  })).min(1),
});

/** `<name>_<version>_<architecture>_<resource id>_<publisher id>`; the Store's version is `<major>.<minor>.<patch>.0`. */
const PACKAGE_FULL_NAME = /^([^_]+)_([^_]+)_/;
const VERSION = /^(\d+)\.(\d+)\.(\d+)/;

type Version = readonly [major: number, minor: number, patch: number];

export type MicrosoftStoreAppUpdateDependencies = {
  /** The running version, `<major>.<minor>.<patch>`. */
  currentVersion: string;
  fetch(url: string, init: { signal: AbortSignal }): Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
  /** A signal that aborts after `ms` milliseconds (`AbortSignal.timeout`). */
  deadline(ms: number): AbortSignal;
  /** Opens an address with the application the system gives it: the Store for `ms-windows-store:`. */
  openExternal(url: string): Promise<void>;
};

/**
 * The updates of a Microsoft Store package. The Store downloads and installs them by itself, sometimes long after a
 * release, so the app reads the Store catalog for a newer version and offers to open its Store page.
 */
export class MicrosoftStoreAppUpdateAdapter implements IAppUpdateOperations {
  readonly delivery = 'store';
  private readonly listeners: ((event: AppUpdateEvent) => void)[] = [];

  constructor(private readonly deps: MicrosoftStoreAppUpdateDependencies) {}

  onEvent(listener: (event: AppUpdateEvent) => void): void {
    this.listeners.push(listener);
  }

  async check(): Promise<void> {
    const latest = this.latestVersion(await this.readCatalog());
    const current = this.parseVersion(this.deps.currentVersion);
    if (!current) {
      throw new Error(`the app version ${this.deps.currentVersion} is not <major>.<minor>.<patch>`);
    }
    if (this.compare(latest, current) > 0) {
      this.emit({ kind: 'available', version: latest.join('.') });
    }
  }

  async download(): Promise<void> {
    // The Store downloads the versions it installs.
  }

  async install(): Promise<void> {
    await this.deps.openExternal(STORE_PAGE_URL);
  }

  private async readCatalog(): Promise<z.infer<typeof catalogSchema>> {
    const response = await this.deps.fetch(CATALOG_URL, { signal: this.deps.deadline(CATALOG_TIMEOUT_MS) });
    if (!response.ok) {
      throw new Error(`the Store catalog answered ${response.status}`);
    }
    const catalog = catalogSchema.safeParse(await response.json());
    if (!catalog.success) {
      throw new Error('the Store catalog answered in an unexpected shape');
    }
    return catalog.data;
  }

  private latestVersion(catalog: z.infer<typeof catalogSchema>): Version {
    const versions = catalog.Products[0].DisplaySkuAvailabilities
      .flatMap(availability => availability.Sku.Properties.Packages)
      .map(({ PackageFullName }) => this.packageVersion(PackageFullName))
      .filter(version => version !== undefined);
    if (versions.length === 0) {
      throw new Error(`the Store catalog lists no package of ${IDENTITY_NAME}`);
    }
    return versions.reduce((latest, version) => (this.compare(version, latest) > 0 ? version : latest));
  }

  /** The version of a package of this app; another app's package or an unreadable name has none. */
  private packageVersion(fullName: string): Version | undefined {
    const match = PACKAGE_FULL_NAME.exec(fullName);
    return match?.[1] === IDENTITY_NAME ? this.parseVersion(match[2]) : undefined;
  }

  private parseVersion(text: string): Version | undefined {
    const match = VERSION.exec(text);
    return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined;
  }

  private compare(a: Version, b: Version): number {
    return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  }

  private emit(event: AppUpdateEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}
