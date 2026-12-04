/** The loopback interface, the only one a preview binds or is reached on. */
export const PREVIEW_HOST = '127.0.0.1';

export interface IPreviewNetworkPort {
  /** A port nothing listens on at `PREVIEW_HOST`, trying `preferredPort` first when given. */
  findFreePort(preferredPort?: number): Promise<number>;
  /** Whether something accepts connections on the port at `PREVIEW_HOST`. */
  isListening(port: number): Promise<boolean>;
}

export const IPreviewNetworkPort = Symbol('IPreviewNetworkPort');
