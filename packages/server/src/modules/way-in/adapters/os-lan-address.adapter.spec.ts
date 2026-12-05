import { networkInterfaces } from 'node:os';

import { OsLanAddressAdapter } from './os-lan-address.adapter.js';


type Interfaces = ReturnType<typeof networkInterfaces>;

rs.mock('node:os', () => ({ networkInterfaces: rs.fn() }));

const entry = (address: string, family: 'IPv4' | 'IPv6' = 'IPv4', internal = false) => ({ address, family, internal });

describe('OsLanAddressAdapter', () => {
  const interfaces = (value: Interfaces) => rs.mocked(networkInterfaces).mockReturnValue(value);

  afterEach(() => {
    rs.resetAllMocks();
  });

  it('should prefer a private address over another external one', () => {
    interfaces({
      utun: [entry('100.64.0.2')] as never,
      en0: [entry('fe80::1', 'IPv6'), entry('192.168.1.20')] as never,
    });

    expect(new OsLanAddressAdapter().current()).toBe('192.168.1.20');
  });

  it.each(['10.0.0.5', '172.16.0.9', '172.31.255.1'])('should treat %s as private', (address) => {
    interfaces({ a: [entry('100.64.0.2'), entry(address)] as never });

    expect(new OsLanAddressAdapter().current()).toBe(address);
  });

  it('should fall back to the first external IPv4 address', () => {
    interfaces({ a: [entry('172.32.0.1'), entry('203.0.113.4')] as never });

    expect(new OsLanAddressAdapter().current()).toBe('172.32.0.1');
  });

  it('should be null with only loopback, IPv6 or empty interfaces', () => {
    interfaces({ lo: [entry('127.0.0.1', 'IPv4', true)] as never, down: undefined, v6: [entry('fe80::1', 'IPv6')] as never });

    expect(new OsLanAddressAdapter().current()).toBeNull();
  });
});
