import { APP_USER_MODEL_ID, desktopUserAgent } from './desktop-identity.js';


describe('desktop identity', () => {
  it('should append the app marker and version to the user agent', () => {
    expect(desktopUserAgent('Mozilla/5.0 Chrome/150', '1.2.3')).toBe('Mozilla/5.0 Chrome/150 ARCDesktop/1.2.3');
  });

  it('should use the id the installer registers on Windows', () => {
    expect(APP_USER_MODEL_ID).toBe('work.douglasjunior.arc');
  });
});
