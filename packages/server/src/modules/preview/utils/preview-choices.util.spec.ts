import type { PreviewService } from '../../projects/models/project-preview.model.js';

import { previewChoices } from './preview-choices.util.js';


function service(fields: Partial<PreviewService> & Pick<PreviewService, 'name'>): PreviewService {
  return { command: 'serve --port {port}', directory: null, web: true, dependsOn: [], readyPort: null, buildCommand: null, outputDir: null, ...fields };
}

describe('previewChoices', () => {
  const preview = {
    setup: [],
    services: [service({ name: 'api', web: false }), service({ name: 'store', buildCommand: 'pnpm build' }), service({ name: 'admin' })],
  };

  it('should offer the web services in dev, and only the ones with a build in bundled', () => {
    expect(previewChoices(preview, 'dev')).toEqual(['store', 'admin']);
    expect(previewChoices(preview, 'bundled')).toEqual(['store']);
  });

  it('should offer none while the project has recorded no preview', () => {
    expect(previewChoices(null, 'dev')).toEqual([]);
  });
});
