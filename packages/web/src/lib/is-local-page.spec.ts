import { isLocalPage } from './is-local-page.js';


describe('isLocalPage', () => {
  it.each(['localhost', '127.0.0.1', '[::1]'])('should accept %s', (hostname) => {
    expect(isLocalPage(hostname)).toBe(true);
  });

  it.each(['192.168.1.20', 'arc.example.com', '127.0.0.1.example.com'])('should refuse %s', (hostname) => {
    expect(isLocalPage(hostname)).toBe(false);
  });

  it('should read the address of the page by default', () => {
    expect(isLocalPage()).toBe(window.location.hostname === 'localhost');
  });
});
