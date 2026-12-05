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
    expect(new Preferences(new MemoryFile()).get()).toEqual({ lanAccess: false, prereleases: false });
  });

  it.each([['not json'], ['{"port":"x"}'], ['[]']])('should fall back to the defaults for %s', (text) => {
    expect(new Preferences(new MemoryFile(text)).get()).toEqual({ lanAccess: false, prereleases: false });
  });

  it('should read the saved values', () => {
    const preferences = new Preferences(new MemoryFile('{"port":4400,"projectsFolder":"/p","lanAccess":true}'));
    expect(preferences.get()).toEqual({ port: 4400, projectsFolder: '/p', lanAccess: true, prereleases: false });
  });

  it('should save every change and keep the other values', () => {
    const file = new MemoryFile('{"port":4400}');
    const preferences = new Preferences(file);

    preferences.update({ projectsFolder: '/projects' });

    expect(preferences.get()).toEqual({ port: 4400, projectsFolder: '/projects', lanAccess: false, prereleases: false });
    expect(JSON.parse(file.writes[0])).toEqual({ port: 4400, projectsFolder: '/projects', lanAccess: false, prereleases: false });
    expect(new Preferences(file).get().projectsFolder).toBe('/projects');
  });
});
