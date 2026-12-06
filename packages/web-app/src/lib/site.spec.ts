import { isCrossSite } from './site.js';


describe('isCrossSite', () => {
  it('should ignore the port', () => {
    expect(isCrossSite('http://127.0.0.1:5173/c/1', 'http://127.0.0.1:4400')).toBe(false);
    expect(isCrossSite('http://localhost:4317/', 'http://localhost:6200')).toBe(false);
  });

  it('should tell another scheme apart, as the desktop page is to a loopback proxy', () => {
    expect(isCrossSite('app://arc/', 'http://127.0.0.1:4400')).toBe(true);
    expect(isCrossSite('https://arc.local/', 'http://arc.local:4400')).toBe(true);
  });

  it('should tell another host apart', () => {
    expect(isCrossSite('http://localhost:5173/', 'http://127.0.0.1:4400')).toBe(true);
    expect(isCrossSite('http://a.example.com/', 'http://b.example.com:4400')).toBe(true);
  });
});
