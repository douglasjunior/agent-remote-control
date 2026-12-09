import { join } from 'node:path';

import { removeRetiredFiles } from './retired-files.js';


describe('removeRetiredFiles', () => {
  it('should delete the Corepack cache an earlier version left in the user data folder', () => {
    const removed: string[] = [];

    removeRetiredFiles('/data', path => removed.push(path));

    expect(removed).toEqual([join('/data', 'corepack')]);
  });

  it('should let the app start when an entry cannot be deleted now', () => {
    expect(() => removeRetiredFiles('/data', () => {
      throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
    })).not.toThrow();
  });
});
