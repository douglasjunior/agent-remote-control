import { StubRequirementCatalog } from '../testing/stub-requirement-catalog.js';

import { RequirementCatalogService } from './requirement-catalog.service.js';


describe('RequirementCatalogService', () => {
  it('should read the platform of the machine', () => {
    expect(new RequirementCatalogService().platform()).toBe(process.platform);
  });

  it('should offer the Xcode Command Line Tools on macOS only', () => {
    expect(new StubRequirementCatalog('darwin').installers()).toEqual([{ name: 'xcode-clt', command: 'xcode-select', args: ['--install'] }]);
    expect(new StubRequirementCatalog('win32').installers()).toEqual([]);
    expect(new StubRequirementCatalog('linux').installers()).toEqual([]);
  });

  it('should tell what to do about git on each platform', () => {
    expect(new StubRequirementCatalog('darwin').gitHint()).toMatchObject({ code: 'requirement.gitWithXcode' });
    expect(new StubRequirementCatalog('win32').gitHint()).toMatchObject({ code: 'requirement.gitForWindows', params: { url: 'https://git-scm.com/download/win' } });
    expect(new StubRequirementCatalog('linux').gitHint()).toMatchObject({ code: 'requirement.gitWithPackageManager' });
  });
});
