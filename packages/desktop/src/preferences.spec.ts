import { IPreferencesFile, Preferences } from './preferences.js';


class MemoryFile implements IPreferencesFile {
  writes: string[] = [];

  constructor(public text?: string) {}

  read() {
    return this.text;
  }

  write(text: string) {
    this.text = text;
    this.writes.push(text);
  }
}

describe('Preferences', () => {
  it('should start with the defaults when there is no file', () => {
    expect(new Preferences(new MemoryFile()).get()).toEqual({ startAtLogin: false, trayNoticeShown: false });
  });

  it.each([['not json'], ['{"startAtLogin":"x"}'], ['[]']])('should fall back to the defaults for %s', (text) => {
    expect(new Preferences(new MemoryFile(text)).get()).toEqual({ startAtLogin: false, trayNoticeShown: false });
  });

  it('should read the saved values and drop what the app no longer keeps', () => {
    const preferences = new Preferences(new MemoryFile('{"port":4400,"projectsFolder":"/p","lanAccess":true,"prereleases":true,"startAtLogin":true}'));
    expect(preferences.get()).toEqual({ projectsFolder: '/p', startAtLogin: true, trayNoticeShown: false });
  });

  it('should save every change and keep the other values', () => {
    const file = new MemoryFile('{"startAtLogin":true}');
    const preferences = new Preferences(file);

    preferences.update({ projectsFolder: '/projects' });

    const expected = { projectsFolder: '/projects', startAtLogin: true, trayNoticeShown: false };
    expect(preferences.get()).toEqual(expected);
    expect(JSON.parse(file.writes[0])).toEqual(expected);
    expect(new Preferences(file).get().projectsFolder).toBe('/projects');
  });

  it('should keep the port the server listened on last and drop one that is not a port', () => {
    expect(new Preferences(new MemoryFile('{"serverPort":4321}')).get().serverPort).toBe(4321);
    expect(new Preferences(new MemoryFile('{"serverPort":70000,"projectsFolder":"/p"}')).get()).toMatchObject({ projectsFolder: '/p', serverPort: undefined });
  });

  it('should keep the language the person chose and drop one the app is not translated into', () => {
    expect(new Preferences(new MemoryFile('{"language":"pt"}')).get().language).toBe('pt');
    expect(new Preferences(new MemoryFile('{"language":"fr","projectsFolder":"/p"}')).get()).toMatchObject({ projectsFolder: '/p', language: undefined });
  });
});
