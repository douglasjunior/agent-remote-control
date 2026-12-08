import type { ILanAddressPort } from '../ports/lan-address.port.js';


export const lanAddressesAt = (...addresses: string[]): ILanAddressPort => ({ addresses: () => addresses });
