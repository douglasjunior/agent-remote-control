import type { PreviewService } from '../../projects/models/project-preview.model.js';
import { previewService } from '../../projects/testing/project-preview.fixture.js';

import { previewChoices } from './preview-choices.util.js';


const page = (fields: Partial<PreviewService> & Pick<PreviewService, 'name'>): PreviewService => previewService({ command: 'serve --port {port}', web: true, ...fields });

describe('previewChoices', () => {
  const preview = {
    setup: [],
    services: [page({ name: 'api', web: false }), page({ name: 'store', buildCommand: 'pnpm build' }), page({ name: 'admin' })],
  };

  it('should offer the web services, each with whether it has a build', () => {
    expect(previewChoices(preview)).toEqual([{ name: 'store', bundled: true }, { name: 'admin', bundled: false }]);
  });

  it('should offer none while the project has recorded no preview', () => {
    expect(previewChoices(null)).toEqual([]);
  });
});
