import { isLoopbackHostname } from './loopback.js';


describe('isLoopbackHostname', () => {
  it.each(['127.0.0.1', 'localhost', 'LocalHost', '::1', '[::1]'])('should accept %s', (hostname) => {
    expect(isLoopbackHostname(hostname)).toBe(true);
  });

  it.each(['192.168.0.2', '0.0.0.0', 'arc.local', '127.0.0.1:4400', 'localhost.example.com', ''])('should refuse %s', (hostname) => {
    expect(isLoopbackHostname(hostname)).toBe(false);
  });
});
