import type { ILanAddressPort } from '../ports/lan-address.port.js';


export const lanAddressAt = (address: string | null): ILanAddressPort => ({ current: () => address });
