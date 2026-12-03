import { isFingerprintOf } from '@agent-remote-control/protocol/remote-link';

import { AccessTokenStore } from './access-token-store.js';


const FINGERPRINT_KEY = /^arc\.remote\.([0-9a-f]{20})\.fingerprint$/;
const MAX_NAME_LENGTH = 60;

/** A host this browser opened before: the instance id and pinned fingerprint of its link, and the name the user gave it. */
export type KnownHost = {
  readonly instanceId: string;
  readonly fingerprint: string;
  readonly name: string | null;
  /** Whether the access token of the host is still kept; it is cleared when the host refuses it. */
  readonly hasToken: boolean;
};

export function displayName(host: Pick<KnownHost, 'instanceId' | 'name'>): string {
  return host.name ?? `Computer ${host.instanceId.slice(0, 6)}`;
}

export function tokenStoreOf(instanceId: string): AccessTokenStore {
  return new AccessTokenStore(`arc.accessToken.${instanceId}`);
}

/**
 * The hosts of the hosted web app, read from what each opened link left in `localStorage`: the pinned fingerprint
 * (`arc.remote.<instance id>.fingerprint`), the access token (`arc.accessToken.<instance id>`) and the name
 * (`arc.remote.<instance id>.name`). The list belongs to this browser. Storage may be blocked, which leaves it empty.
 */
export class KnownHostStore {
  list(): KnownHost[] {
    return this.instanceIds()
      .flatMap((instanceId) => {
        const fingerprint = this.read(this.fingerprintKey(instanceId));
        return fingerprint && isFingerprintOf(instanceId, fingerprint)
          ? [{ instanceId, fingerprint, name: this.read(this.nameKey(instanceId)), hasToken: tokenStoreOf(instanceId).read() !== null }]
          : [];
      })
      .toSorted((first, second) => displayName(first).localeCompare(displayName(second)) || first.instanceId.localeCompare(second.instanceId));
  }

  /** An empty name gives the host its default name back. */
  rename(instanceId: string, name: string): void {
    const trimmed = name.trim().slice(0, MAX_NAME_LENGTH);
    if (trimmed) {
      this.write(this.nameKey(instanceId), trimmed);
    } else {
      this.erase(this.nameKey(instanceId));
    }
  }

  /** Forgets the host: its token, its pinned fingerprint and its name. */
  remove(instanceId: string): void {
    tokenStoreOf(instanceId).clear();
    this.erase(this.fingerprintKey(instanceId));
    this.erase(this.nameKey(instanceId));
  }

  private instanceIds(): string[] {
    try {
      return Array.from({ length: localStorage.length }, (_, index) => FINGERPRINT_KEY.exec(localStorage.key(index) ?? '')?.[1]).filter(id => id !== undefined);
    } catch {
      return [];
    }
  }

  private fingerprintKey(instanceId: string): string {
    return `arc.remote.${instanceId}.fingerprint`;
  }

  private nameKey(instanceId: string): string {
    return `arc.remote.${instanceId}.name`;
  }

  private read(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private write(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // With storage blocked the name is not kept.
    }
  }

  private erase(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      // Nothing to erase when storage is unavailable.
    }
  }
}
