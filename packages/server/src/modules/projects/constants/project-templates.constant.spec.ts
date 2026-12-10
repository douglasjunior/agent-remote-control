import { projectPreviewSchema } from '../utils/project-preview.util.js';

import { PROJECT_TEMPLATES } from './project-templates.constant.js';


describe('PROJECT_TEMPLATES', () => {
  it.each(Object.values(PROJECT_TEMPLATES))('should give the $id template a preview an agent could record', (template) => {
    expect(projectPreviewSchema.parse(template.preview)).toEqual(template.preview);
  });
});
