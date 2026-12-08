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

  it('should list every external IPv4 address, the private ones first', () => {
    interfaces({
      utun: [entry('100.64.0.2')] as never,
      en0: [entry('fe80::1', 'IPv6'), entry('192.168.1.20')] as never,
      en1: [entry('10.0.0.5')] as never,
    });

    expect(new OsLanAddressAdapter().addresses()).toEqual(['192.168.1.20', '10.0.0.5', '100.64.0.2']);
  });

  it.each(['10.0.0.5', '172.16.0.9', '172.31.255.1'])('should treat %s as private', (address) => {
    interfaces({ a: [entry('100.64.0.2'), entry(address)] as never });

    expect(new OsLanAddressAdapter().addresses()).toEqual([address, '100.64.0.2']);
  });

  it('should keep the order of the interfaces among addresses outside the private ranges', () => {
    interfaces({ a: [entry('172.32.0.1'), entry('203.0.113.4')] as never });

    expect(new OsLanAddressAdapter().addresses()).toEqual(['172.32.0.1', '203.0.113.4']);
  });

  it('should list an address two interfaces share once', () => {
    interfaces({ a: [entry('192.168.1.20')] as never, b: [entry('192.168.1.20')] as never });

    expect(new OsLanAddressAdapter().addresses()).toEqual(['192.168.1.20']);
  });

  it('should be empty with only loopback, IPv6 or empty interfaces', () => {
    interfaces({ lo: [entry('127.0.0.1', 'IPv4', true)] as never, down: undefined, v6: [entry('fe80::1', 'IPv6')] as never });

    expect(new OsLanAddressAdapter().addresses()).toEqual([]);
  });
});
