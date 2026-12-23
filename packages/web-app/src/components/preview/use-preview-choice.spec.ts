import type { OfferedPreview } from '@agent-remote-control/protocol/preview';

import { requestedPreview } from './use-preview-choice.js';


const offered = (...names: string[]): OfferedPreview[] => names.map(name => ({ name, bundled: false }));

describe('requestedPreview', () => {
  it('should ask for the wanted preview while the project offers it, or before the server said what it offers', () => {
    expect(requestedPreview('admin', undefined, null)).toBe('admin');
    expect(requestedPreview('admin', undefined, offered('store', 'admin'))).toBe('admin');
  });

  it('should leave the choice to the server for no wanted preview, a refused one or one the project no longer offers', () => {
    expect(requestedPreview(undefined, undefined, offered('store'))).toBeUndefined();
    expect(requestedPreview('admin', 'admin', null)).toBeUndefined();
    expect(requestedPreview('admin', undefined, offered('store'))).toBeUndefined();
  });
});
