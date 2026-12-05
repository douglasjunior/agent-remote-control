import { Injectable } from '@nestjs/common';
import { networkInterfaces } from 'node:os';

import type { ILanAddressPort } from '../ports/lan-address.port.js';


const PRIVATE_RANGE = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;

@Injectable()
export class OsLanAddressAdapter implements ILanAddressPort {
  /** The first external IPv4 address, preferring the private ranges a router hands out over any other. */
  current(): string | null {
    const addresses = Object.values(networkInterfaces())
      .flatMap(entries => entries ?? [])
      .filter(entry => entry.family === 'IPv4' && !entry.internal)
      .map(entry => entry.address);
    return addresses.find(address => PRIVATE_RANGE.test(address)) ?? addresses[0] ?? null;
  }
}
