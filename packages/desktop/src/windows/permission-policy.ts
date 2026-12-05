export type PermissionRequest = {
  permission: string;
  /** The address of the page or frame that asks. */
  requestingUrl: string;
  /** What `media` asks for; unset when the request does not say. */
  mediaTypes?: readonly string[];
};

/**
 * The permissions the window grants: the microphone (the composer's voice input) and notifications, and only to the web
 * app of the server. Every other permission, and any other page or frame such as the preview, is denied.
 */
export class PermissionPolicy {
  constructor(private readonly origin: () => string | undefined) {}

  allows({ permission, requestingUrl, mediaTypes }: PermissionRequest): boolean {
    const origin = this.origin();
    if (origin === undefined || !URL.canParse(requestingUrl) || new URL(requestingUrl).origin !== origin) {
      return false;
    }
    if (permission === 'media') {
      return mediaTypes?.length === 1 && mediaTypes[0] === 'audio';
    }
    return permission === 'notifications';
  }
}
