import { parseStoredPreview } from './stored-preview.util.js';


const SERVICE = { name: 'web', command: 'vite --port {port}', directory: null, web: true, dependsOn: [], cleanupCommand: null, prepareCommand: null, buildCommand: null, outputDir: null };

describe('parseStoredPreview', () => {
  it('should read a stored preview', () => {
    const preview = { setup: [], services: [SERVICE] };

    expect(parseStoredPreview(JSON.stringify(preview))).toEqual(preview);
  });

  it('should give none for a text that is not JSON', () => {
    expect(parseStoredPreview('{"setup": [')).toBeNull();
  });

  it('should give none for JSON that is not a preview', () => {
    expect(parseStoredPreview(JSON.stringify({ devCommand: 'pnpm dev' }))).toBeNull();
  });
});
