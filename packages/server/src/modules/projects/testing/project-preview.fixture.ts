import type { PreviewService, ProjectPreview } from '../models/project-preview.model.js';


/** A service with what a spec does not name at its default: the project folder, no page, no dependency, no ready port, no preparation, no build. */
export function previewService(fields: Partial<PreviewService> & Pick<PreviewService, 'name' | 'command'>): PreviewService {
  return { directory: null, web: false, dependsOn: [], readyPort: null, prepareCommand: null, buildCommand: null, outputDir: null, ...fields };
}

/** A preview with no setup and one page, `web`, on its own port. */
export const SINGLE_WEB_PREVIEW: ProjectPreview = {
  setup: [],
  services: [previewService({ name: 'web', command: 'vite --port {port}', web: true })],
};
