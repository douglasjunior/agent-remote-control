import { windowTitle } from './window-title.js';


describe('windowTitle', () => {
  it('should keep the page title while there is no folder', () => {
    expect(windowTitle('Agent Remote Control', undefined, '/Users/ana', 'darwin')).toBe('Agent Remote Control');
  });

  it('should write the home folder as ~', () => {
    expect(windowTitle('Agent Remote Control', '/Users/ana/ARC Projects', '/Users/ana', 'darwin')).toBe('Agent Remote Control — ~/ARC Projects');
    expect(windowTitle('ARC', '/Users/ana', '/Users/ana', 'linux')).toBe('ARC — ~');
  });

  it('should keep the full path outside the home folder, or for a sibling that only shares its prefix', () => {
    expect(windowTitle('ARC', '/mnt/drive/p', '/Users/ana', 'linux')).toBe('ARC — /mnt/drive/p');
    expect(windowTitle('ARC', '/Users/anabel/p', '/Users/ana', 'linux')).toBe('ARC — /Users/anabel/p');
  });

  it('should keep the full path on Windows', () => {
    expect(windowTitle('ARC', '/Users/ana/p', '/Users/ana', 'win32')).toBe('ARC — /Users/ana/p');
  });
});
