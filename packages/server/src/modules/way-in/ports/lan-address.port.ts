export const ILanAddressPort = Symbol('ILanAddressPort');

/** The addresses other devices on the local network reach this machine at. */
export interface ILanAddressPort {
  /** Every external IPv4 address, the private ranges a router hands out first; empty when the machine has only its loopback. */
  addresses(): readonly string[];
}
