import type { IMicrophonePermission } from '../microphone/microphone-permission.port.js';

import { originOf } from './origin.js';


export type PermissionRequest = {
  permission: string;
  /** The address of the page or frame that asks. */
  requestingUrl: string;
  /** What `media` asks for; unset when the request does not say. */
  mediaTypes?: readonly string[];
};

export type PermissionCheck = {
  permission: string;
  /** The origin of the page or frame that is checked. */
  requestingUrl: string;
  /** What a `media` check is about; Chromium leaves it unset or `unknown` when the check does not say. */
  mediaType?: string;
};

/**
 * The permissions the window grants: the microphone (the composer's voice input) and notifications, and only to the web
 * renderer's origin. Every other permission, and any other page or frame such as the preview, is denied.
 */
export class PermissionPolicy {
  constructor(
    private readonly origins: readonly string[],
    private readonly microphone: Pick<IMicrophonePermission, 'allow'>,
    /** Writes a line to the desktop log. */
    private readonly log: (text: string) => void,
  ) {}

  /**
   * A request the page makes: the microphone also needs the system's permission. Never rejects, since Electron waits for
   * the answer: a failure to read or ask the system is logged and refuses the microphone.
   */
  async decide(request: PermissionRequest): Promise<boolean> {
    if (!this.allows(request)) {
      return false;
    }
    if (request.permission !== 'media') {
      return true;
    }
    try {
      return await this.microphone.allow();
    } catch (error) {
      this.log(`Reading the microphone permission failed: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }

  allows({ permission, requestingUrl, mediaTypes }: PermissionRequest): boolean {
    const origin = originOf(requestingUrl);
    if (origin === undefined || !this.origins.includes(origin)) {
      return false;
    }
    if (permission === 'media') {
      return mediaTypes?.length === 1 && mediaTypes[0] === 'audio';
    }
    return permission === 'notifications';
  }

  /** A check asks about one kind of media at a time: the microphone, or an unspecified one, passes; the camera does not. */
  allowsCheck({ permission, requestingUrl, mediaType }: PermissionCheck): boolean {
    if (permission !== 'media') {
      return this.allows({ permission, requestingUrl });
    }
    const forMicrophone = mediaType === undefined || mediaType === 'unknown' || mediaType === 'audio';
    return forMicrophone && this.allows({ permission, requestingUrl, mediaTypes: ['audio'] });
  }
}
