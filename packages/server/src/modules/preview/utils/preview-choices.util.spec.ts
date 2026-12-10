import type { PreviewService } from '../../projects/models/project-preview.model.js';
import { previewService } from '../../projects/testing/project-preview.fixture.js';

import { previewChoices } from './preview-choices.util.js';


const page = (fields: Partial<PreviewService> & Pick<PreviewService, 'name'>): PreviewService => previewService({ command: 'serve --port {port}', web: true, ...fields });

describe('previewChoices', () => {
  const preview = {
    setup: [],
    services: [page({ name: 'api', web: false }), page({ name: 'store', buildCommand: 'pnpm build' }), page({ name: 'admin' })],
  };

  it('should offer the web services in dev, and only the ones with a build in bundled', () => {
    expect(previewChoices(preview, 'dev')).toEqual(['store', 'admin']);
    expect(previewChoices(preview, 'bundled')).toEqual(['store']);
  });

  it('should offer none while the project has recorded no preview', () => {
    expect(previewChoices(null, 'dev')).toEqual([]);
  });
});
