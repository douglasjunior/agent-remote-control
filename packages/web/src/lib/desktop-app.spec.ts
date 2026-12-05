import { isDesktopApp } from './desktop-app.js';


describe('isDesktopApp', () => {
  afterEach(() => {
    rs.restoreAllMocks();
  });

  it('should tell the desktop app window by its user agent marker', () => {
    rs.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Chrome/140.0 Electron/38.0 ARCDesktop/0.1.0');
    expect(isDesktopApp()).toBe(true);
  });

  it('should treat any other browser as a device that subscribes to push', () => {
    rs.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone) Safari/605.1.15');
    expect(isDesktopApp()).toBe(false);
  });
});
