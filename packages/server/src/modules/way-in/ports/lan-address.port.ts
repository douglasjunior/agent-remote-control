export const ILanAddressPort = Symbol('ILanAddressPort');

/** The address other devices on the local network reach this machine at. */
export interface ILanAddressPort {
  /** Null when the machine has no network address besides its own loopback. */
  current(): string | null;
}
