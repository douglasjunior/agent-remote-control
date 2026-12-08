import { Injectable } from '@nestjs/common';
import { networkInterfaces } from 'node:os';

import type { ILanAddressPort } from '../ports/lan-address.port.js';


const PRIVATE_RANGE = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;

@Injectable()
export class OsLanAddressAdapter implements ILanAddressPort {
  addresses(): readonly string[] {
    const external = Object.values(networkInterfaces())
      .flatMap(entries => entries ?? [])
      .filter(entry => entry.family === 'IPv4' && !entry.internal)
      .map(entry => entry.address);
    const unique = [...new Set(external)];
    return [...unique.filter(address => PRIVATE_RANGE.test(address)), ...unique.filter(address => !PRIVATE_RANGE.test(address))];
  }
}
