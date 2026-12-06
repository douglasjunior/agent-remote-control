import { isLoopbackHost } from './loopback-host.util.js';


describe('isLoopbackHost', () => {
  it.each(['127.0.0.1', 'localhost', 'LocalHost', '[::1]'])('should accept %s', (host) => {
    expect(isLoopbackHost(host)).toBe(true);
  });

  it.each(['192.168.0.2', 'arc.local', '[fe80::1]', '127.0.0.1.example.com'])('should refuse %s', (host) => {
    expect(isLoopbackHost(host)).toBe(false);
  });
});
