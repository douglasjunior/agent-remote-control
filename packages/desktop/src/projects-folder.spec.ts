import { IFolderFileSystem, ProjectsFolder } from './projects-folder.js';


class FakeFolders implements IFolderFileSystem {
  ensured: string[] = [];
  directories = new Set<string>();
  failure?: 'ensure' | 'write';

  async ensure(path: string) {
    if (this.failure === 'ensure') {
      throw new Error('EACCES');
    }
    this.ensured.push(path);
    this.directories.add(path);
  }

  async assertWritable() {
    if (this.failure === 'write') {
      throw new Error('EACCES');
    }
  }

  async isDirectory(path: string) {
    return this.directories.has(path);
  }
}

function create(platform: NodeJS.Platform, home: string, appFolders: string[] = []) {
  const fileSystem = new FakeFolders();
  return { fileSystem, folder: new ProjectsFolder({ platform, home, appFolders, fileSystem }) };
}

describe('ProjectsFolder', () => {
  it('should suggest ARC Projects in the home folder of each system', () => {
    expect(create('linux', '/home/ana').folder.suggested()).toBe('/home/ana/ARC Projects');
    expect(create('win32', 'C:\\Users\\Ana').folder.suggested()).toBe('C:\\Users\\Ana\\ARC Projects');
  });

  it('should tell whether the folder is still there', async () => {
    const { folder, fileSystem } = create('linux', '/home/ana');
    fileSystem.directories.add('/home/ana/p');

    expect(await folder.exists('/home/ana/p')).toBe(true);
    expect(await folder.exists('/home/ana/gone')).toBe(false);
  });

  it('should create and accept a folder with a space and an accent in its name', async () => {
    const { folder, fileSystem } = create('linux', '/home/ana');

    expect(await folder.check('/home/ana/Projetos Ação')).toEqual({});
    expect(fileSystem.ensured).toEqual(['/home/ana/Projetos Ação']);
  });

  it('should refuse a relative path', async () => {
    expect((await create('linux', '/h').folder.check('projects')).problem).toMatch(/full path/);
  });

  it.each([
    ['linux', '/'],
    ['linux', '/Applications'],
    ['linux', '/Applications/ARC.app/projects'],
    ['darwin', '/usr/local/projects'],
    ['win32', 'C:\\'],
    ['win32', 'c:\\windows\\Temp'],
    ['win32', 'C:\\Program Files\\ARC'],
  ] as const)('should refuse the system folder %s %s', async (platform, path) => {
    const { folder, fileSystem } = create(platform, '/h');

    expect((await folder.check(path)).problem).toMatch(/system folder/);
    expect(fileSystem.ensured).toEqual([]);
  });

  it('should refuse the folders of the app itself and what is inside them', async () => {
    const { folder } = create('linux', '/home/ana', ['/opt/ARC/resources', '/home/ana/.config/ARC']);

    expect((await folder.check('/home/ana/.config/ARC')).problem).toMatch(/belongs to ARC/);
    expect((await folder.check('/opt/ARC/resources/projects')).problem).toMatch(/belongs to ARC/);
    expect(await folder.check('/home/ana/.config/ARC-projects')).toEqual({});
  });

  it.each(['ensure', 'write'] as const)('should name a folder that cannot be used when %s fails', async (failure) => {
    const { folder, fileSystem } = create('linux', '/home/ana');
    fileSystem.failure = failure;

    expect((await folder.check('/home/ana/p')).problem).toMatch(/cannot write/);
  });

  it.each([
    ['darwin', '/Users/ana/Library/Mobile Documents/com~apple~CloudDocs/p'],
    ['win32', 'C:\\Users\\Ana\\OneDrive - Work\\p'],
    ['linux', '/home/ana/Dropbox/p'],
    ['linux', '/home/ana/Google Drive/p'],
  ] as const)('should warn about a cloud-synced folder %s %s', async (platform, path) => {
    expect((await create(platform, '/h').folder.check(path)).warning).toMatch(/synced to the cloud/);
  });

  it('should warn about a long path on Windows only', async () => {
    const long = `C:\\Users\\Ana\\${'a'.repeat(60)}`;

    expect((await create('win32', 'C:\\Users\\Ana').folder.check(long)).warning).toMatch(/long/);
    expect(await create('linux', '/h').folder.check(`/${'a'.repeat(70)}`)).toEqual({});
  });
});
